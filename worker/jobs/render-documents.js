// @ts-check
// Tax invoice render job (AD-12, AD-15; E02-REQ-42..45). Runs from the
// Worker's scheduled() handler every minute and from kickAfterPayment() right
// after a payment. System context (AD-3: everything under worker/jobs/).
//
// Each run takes the tax invoices that have no render record yet
// (pending_document_renders) and, for each one:
//   - a snapshot missing a required SA tax field is recorded as refused
//     (record_document_refused): no PDF is stored and the console warns,
//     naming the invoice. A refused invoice is not tried again.
//   - otherwise the PDF is rendered from the snapshot alone and uploaded to
//     the private `documents` bucket with `upsert: false`, so Storage itself
//     refuses a second write. record_document_stored then records the path
//     once and queues the buyer's email with the 90-day signed link in the
//     same transaction. The link is signed here: the database holds no secret.
// A PDF left behind by a run that died before recording it is kept as it is
// and recorded on the next run. Any other failure leaves the invoice pending
// for the next run. A heartbeat is written on every run.

import { systemClient } from '../lib/supabase.js';
import { signLink } from '../lib/signed-link.js';
import { missingTaxFields, renderTaxDocument } from '../pdf/tax-invoice.js';
import { embeddedFonts } from '../pdf/fonts.js';

export const RENDER_JOB = 'document-render';
export const DOCUMENTS_BUCKET = 'documents';
const DEFAULT_BATCH = 20;
/** The cron run shares its minute with the outbox drain (45 s): leave it room. */
const DEFAULT_DEADLINE_MS = 10_000;

/**
 * @typedef {object} DocumentRow a `documents` row
 * @property {string} id
 * @property {string} kind
 * @property {string} number
 * @property {string} issued_at
 * @property {any} supplier
 * @property {any} buyer
 * @property {any[]} lines
 * @property {number} gross_cents
 * @property {number} vat_cents
 */

/**
 * @typedef {object} RenderSummary
 * @property {number} pending invoices found waiting
 * @property {number} stored PDFs recorded by this run
 * @property {number} refused snapshots refused by this run
 * @property {number} errors invoices left pending after a failure
 */

/** Where a document's PDF lives in the bucket. @param {{ kind: string, id: string }} row */
export const storagePathFor = (row) => `${row.kind}/${row.id}.pdf`;

/** The renderer's input, built from the snapshot row and nothing else. @param {DocumentRow} row */
export const toRenderDoc = (row) => ({
  kind: row.kind,
  number: row.number,
  issued_at: row.issued_at,
  supplier: row.supplier,
  buyer: row.buyer,
  lines: row.lines,
  totals: { gross_cents: row.gross_cents, vat_cents: row.vat_cents },
});

/** @param {Record<string, unknown>} fields one-line JSON log; ids, numbers and codes only */
const log = (fields) => console.log(JSON.stringify({ job: RENDER_JOB, ...fields }));
/** @param {Record<string, unknown>} fields */
const logError = (fields) => console.error(JSON.stringify({ job: RENDER_JOB, ...fields }));

/** @param {unknown} err */
const errorMessage = (err) =>
  err instanceof Error ? err.message : String(/** @type {{ message?: unknown }} */ (err)?.message ?? err);

/** Storage refused the upload because the object is already there. @param {any} err */
const isDuplicate = (err) =>
  String(err?.statusCode) === '409' || err?.status === 409 || /already exists|duplicate/i.test(String(err?.message ?? ''));

/**
 * @param {import('../lib/env.js').Env} env
 * @param {{ batchSize?: number, deadlineMs?: number }} [opts] deadlineMs: stop taking further
 *   invoices after this long, so a slow Storage never holds up the email drain that runs next
 * @returns {Promise<RenderSummary>}
 */
export async function renderDocuments(env, opts = {}) {
  const deadline = Date.now() + (opts.deadlineMs ?? DEFAULT_DEADLINE_MS);
  /** @type {RenderSummary} */
  const summary = { pending: 0, stored: 0, refused: 0, errors: 0 };
  const supabase = systemClient(env);
  const bucket = supabase.storage.from(DOCUMENTS_BUCKET);
  let ok = false;

  /** @param {DocumentRow} row */
  const renderOne = async (row) => {
    const doc = toRenderDoc(row);
    const missing = missingTaxFields(doc);
    if (missing.length) {
      const { data: recorded, error } = await supabase.rpc('record_document_refused', { p_document_id: row.id, p_missing: missing });
      if (error) throw error;
      if (recorded) {
        summary.refused++;
        logError({ documentId: row.id, number: row.number, code: 'INVOICE_RENDER_REFUSED', missing });
      }
      return;
    }

    // Sign first: a bad LINK_SIGNING_SECRET must fail before a PDF is stored
    const linkPath = await signLink(env.LINK_SIGNING_SECRET, { purpose: 'documents', id: row.id });
    const bytes = await renderTaxDocument(doc, { fonts: embeddedFonts });
    const path = storagePathFor(row);
    let size = bytes.byteLength;
    // cacheControl 0: the PDF carries billing details, so a signed URL's response is not cached
    const { error: uploadError } = await bucket.upload(path, bytes, { contentType: 'application/pdf', upsert: false, cacheControl: '0' });
    if (uploadError) {
      if (!isDuplicate(uploadError)) throw uploadError;
      // An earlier run stored this PDF and died before recording it: keep that file
      const { data: existing, error: readError } = await bucket.download(path);
      if (readError) throw readError;
      size = existing.size;
    }

    const { data: recorded, error } = await supabase.rpc('record_document_stored', {
      p_document_id: row.id,
      p_storage_path: path,
      p_size_bytes: size,
      p_link_path: linkPath,
    });
    if (error) throw error;
    if (recorded) {
      summary.stored++;
      log({ documentId: row.id, number: row.number, code: 'INVOICE_STORED', sizeBytes: size });
    }
  };

  try {
    const { data: rows, error } = await supabase.rpc('pending_document_renders', { p_limit: opts.batchSize ?? DEFAULT_BATCH });
    if (error) throw error;
    summary.pending = rows?.length ?? 0;
    for (const row of /** @type {DocumentRow[]} */ (rows ?? [])) {
      // Out of time: the rest stay pending for the next run
      if (Date.now() >= deadline) break;
      try {
        await renderOne(row);
      } catch (err) {
        summary.errors++;
        logError({ documentId: row.id, number: row.number, code: 'INVOICE_RENDER_FAILED', message: errorMessage(err) });
      }
    }
    ok = true;
    return summary;
  } finally {
    try {
      const { error } = await supabase.rpc('record_heartbeat', { p_job: RENDER_JOB, p_details: { ...summary, ok } });
      if (error) logError({ code: 'HEARTBEAT_FAILED', message: error.message });
    } catch (err) {
      logError({ code: 'HEARTBEAT_FAILED', message: errorMessage(err) });
    }
  }
}
