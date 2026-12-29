// One-page tax invoice / credit note PDF rendered with pdf-lib from an
// immutable document snapshot (AD-12). Called by worker/jobs/render-documents.js.
//
// The renderer only reads the snapshot. It never looks up live delegate or
// company rows, so the same snapshot always produces the same document
// (INV-16). Buyer details above R5,000 are checked here as a last guard; the
// issuing Postgres function is the real gate.

import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { formatCents, formatDate } from './money.js';

export const FULL_DETAILS_THRESHOLD_CENTS = 500000; // R5,000 incl. VAT

const INK = rgb(0.016, 0.035, 0.133); // #040922, site foreground
const MUTED = rgb(0.29, 0.33, 0.39);
const RULE = rgb(0.82, 0.84, 0.87);

/**
 * The SA tax fields a snapshot lacks; empty when it may be rendered
 * (E02-REQ-43). Names only, never values.
 * @param {any} doc
 * @returns {string[]}
 */
export function missingTaxFields(doc) {
  /** @type {string[]} */
  const gaps = [];
  const need = (/** @type {unknown} */ ok, /** @type {string} */ name) => ok || gaps.push(name);
  need(doc?.number, 'number');
  need(doc?.issued_at, 'issued_at');
  need(doc?.supplier?.legal_name, 'supplier.legal_name');
  need(doc?.supplier?.address_lines?.length, 'supplier.address_lines');
  need(doc?.supplier?.vat_number, 'supplier.vat_number');
  need(doc?.buyer?.name, 'buyer.name');
  const lines = Array.isArray(doc?.lines) ? doc.lines : [];
  need(lines.length, 'lines');
  for (const [i, l] of lines.entries()) {
    need(l?.description, `lines[${i}].description`);
    need(Number.isInteger(l?.quantity) && l.quantity > 0, `lines[${i}].quantity`);
    need(Number.isInteger(l?.gross_cents), `lines[${i}].gross_cents`);
    need(Number.isInteger(l?.vat_cents), `lines[${i}].vat_cents`);
    need(Number.isInteger(l?.vat_rate_bp), `lines[${i}].vat_rate_bp`);
  }
  const gross = lines.reduce((/** @type {number} */ s, /** @type {any} */ l) => s + (l?.gross_cents ?? 0), 0);
  const vat = lines.reduce((/** @type {number} */ s, /** @type {any} */ l) => s + (l?.vat_cents ?? 0), 0);
  need(doc?.totals?.gross_cents === gross, 'totals.gross_cents = sum of lines');
  need(doc?.totals?.vat_cents === vat, 'totals.vat_cents = sum of lines');
  if (Math.abs(gross) > FULL_DETAILS_THRESHOLD_CENTS) {
    need(doc?.buyer?.address_lines?.length, 'buyer.address_lines (over R5,000)');
    // A buyer VAT number is only required when the buyer is a VAT vendor; the
    // snapshot records that choice as buyer.is_vat_vendor.
    if (doc?.buyer?.is_vat_vendor) need(doc?.buyer?.vat_number, 'buyer.vat_number (VAT vendor)');
  }
  return gaps;
}

/**
 * Throws with the list of gaps rather than rendering a non-compliant document.
 * @param {any} doc
 */
export function assertTaxFields(doc) {
  const gaps = missingTaxFields(doc);
  if (gaps.length) throw new Error(`Tax document is missing: ${gaps.join(', ')}`);
}

/**
 * @param {any} doc  document snapshot (see spikes/pdf/sample-invoice.js)
 * @param {object} [opts]
 * @param {{regular: ArrayBuffer|Uint8Array, bold: ArrayBuffer|Uint8Array}} [opts.fonts]
 *        TTF bytes. Omit to use the PDF standard fonts (Helvetica).
 * @param {boolean} [opts.subset=true]  subset embedded fonts (smaller file)
 * @returns {Promise<Uint8Array>}
 */
export async function renderTaxDocument(doc, opts = {}) {
  assertTaxFields(doc);
  const isCredit = doc.kind === 'credit_note';
  const title = isCredit ? 'Credit Note' : 'Tax Invoice';

  const pdf = await PDFDocument.create();
  // Fixed metadata so a re-render of the same snapshot is byte-stable apart
  // from the document ID pdf-lib generates.
  const issued = new Date(doc.issued_at);
  pdf.setTitle(`${title} ${doc.number}`);
  pdf.setAuthor(doc.supplier.legal_name);
  pdf.setSubject(`${title} ${doc.number}`);
  pdf.setProducer('Afrilink Conference Portal');
  pdf.setCreator('pdf-lib');
  pdf.setCreationDate(issued);
  pdf.setModificationDate(issued);

  let regular;
  let bold;
  if (opts.fonts) {
    pdf.registerFontkit(fontkit);
    const subset = opts.subset ?? true;
    regular = await pdf.embedFont(opts.fonts.regular, { subset });
    bold = await pdf.embedFont(opts.fonts.bold, { subset });
  } else {
    regular = await pdf.embedFont(StandardFonts.Helvetica);
    bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  }

  const page = pdf.addPage([595.28, 841.89]); // A4 portrait
  const M = 48;
  const W = page.getWidth() - 2 * M;
  let y = page.getHeight() - M;

  const text = (s, x, yy, { f = regular, size = 9, color = INK, align = 'left' } = {}) => {
    const str = String(s);
    const w = f.widthOfTextAtSize(str, size);
    const xx = align === 'right' ? x - w : x;
    page.drawText(str, { x: xx, y: yy, size, font: f, color });
  };
  const wrap = (s, f, size, maxW) => {
    const words = String(s).split(/\s+/);
    const out = [];
    let line = '';
    for (const w of words) {
      const next = line ? `${line} ${w}` : w;
      if (f.widthOfTextAtSize(next, size) > maxW && line) {
        out.push(line);
        line = w;
      } else line = next;
    }
    if (line) out.push(line);
    return out;
  };
  const rule = (yy) =>
    page.drawLine({ start: { x: M, y: yy }, end: { x: M + W, y: yy }, thickness: 0.6, color: RULE });

  // Header: supplier on the left, document title and number on the right.
  text(doc.supplier.legal_name, M, y - 12, { f: bold, size: 13 });
  text(title, M + W, y - 16, { f: bold, size: 20, align: 'right' });
  y -= 30;
  let sy = y;
  for (const l of doc.supplier.address_lines) {
    text(l, M, sy, { size: 8.5, color: MUTED });
    sy -= 11;
  }
  text(`VAT number: ${doc.supplier.vat_number}`, M, sy, { size: 8.5 });
  sy -= 11;
  if (doc.supplier.registration_number) {
    text(`Company registration: ${doc.supplier.registration_number}`, M, sy, { size: 8.5, color: MUTED });
    sy -= 11;
  }

  const meta = [
    [isCredit ? 'Credit note number' : 'Invoice number', doc.number],
    ['Date of issue', formatDate(doc.issued_at)],
    ...(doc.order_ref ? [['Order', doc.order_ref]] : []),
    ...(doc.payment_ref ? [['Payment reference', doc.payment_ref]] : []),
    ...(isCredit && doc.credits_number ? [['Credits tax invoice', doc.credits_number]] : []),
  ];
  let my = y;
  for (const [k, v] of meta) {
    text(k, M + W - 120, my, { size: 8.5, color: MUTED, align: 'right' });
    text(v, M + W, my, { f: bold, size: 8.5, align: 'right' });
    my -= 11;
  }
  y = Math.min(sy, my) - 14;
  rule(y);
  y -= 18;

  // Buyer.
  text('Bill to', M, y, { f: bold, size: 8.5, color: MUTED });
  y -= 13;
  text(doc.buyer.name, M, y, { f: bold, size: 10 });
  y -= 12;
  for (const l of doc.buyer.address_lines ?? []) {
    text(l, M, y, { size: 8.5 });
    y -= 11;
  }
  if (doc.buyer.vat_number) {
    text(`Buyer VAT number: ${doc.buyer.vat_number}`, M, y, { size: 8.5 });
    y -= 11;
  }
  y -= 14;

  // Line table. Columns: description | qty | unit (incl.) | VAT | amount (incl.)
  const cQty = M + W * 0.56;
  const cUnit = M + W * 0.72;
  const cVat = M + W * 0.85;
  const cAmt = M + W;
  page.drawRectangle({ x: M, y: y - 5, width: W, height: 18, color: rgb(0.95, 0.96, 0.97) });
  text('Description', M + 6, y, { f: bold, size: 8.5 });
  text('Qty', cQty, y, { f: bold, size: 8.5, align: 'right' });
  text('Unit price', cUnit, y, { f: bold, size: 8.5, align: 'right' });
  text('VAT', cVat, y, { f: bold, size: 8.5, align: 'right' });
  text('Amount', cAmt - 6, y, { f: bold, size: 8.5, align: 'right' });
  y -= 22;
  for (const l of doc.lines) {
    const desc = wrap(l.description, regular, 9, W * 0.5);
    const unit = l.unit_gross_cents ?? Math.round(l.gross_cents / l.quantity);
    desc.forEach((d, i) => text(d, M + 6, y - i * 11, { size: 9 }));
    text(l.quantity, cQty, y, { size: 9, align: 'right' });
    text(formatCents(unit), cUnit, y, { size: 9, align: 'right' });
    text(formatCents(l.vat_cents), cVat, y, { size: 9, align: 'right' });
    text(formatCents(l.gross_cents), cAmt - 6, y, { size: 9, align: 'right' });
    y -= desc.length * 11 + 8;
    rule(y + 4);
    y -= 6;
  }

  // Totals.
  y -= 6;
  const rate = doc.lines[0].vat_rate_bp / 100;
  const totals = [
    ['Total excluding VAT', formatCents(doc.totals.gross_cents - doc.totals.vat_cents), regular],
    [`VAT at ${rate}%`, formatCents(doc.totals.vat_cents), regular],
    ['Total including VAT', formatCents(doc.totals.gross_cents), bold],
  ];
  for (const [k, v, f] of totals) {
    text(k, cVat, y, { f, size: 9.5, align: 'right' });
    text(v, cAmt - 6, y, { f, size: 9.5, align: 'right' });
    y -= 15;
  }

  // Footer.
  const foot = isCredit
    ? 'This credit note reverses the tickets listed above. Amounts include VAT.'
    : 'All prices include VAT. This tax invoice was issued when payment was received.';
  text(foot, M, M + 14, { size: 7.5, color: MUTED });
  text(`${doc.supplier.legal_name} · ${doc.number}`, M, M + 3, { size: 7.5, color: MUTED });

  return pdf.save({ useObjectStreams: true });
}
