// @ts-check
// Template `tax-invoice` (AD-12, AD-14, E02-REQ-45): one email per tax
// invoice, to the buyer, once its PDF is stored. Rendered from the
// email_outbox data snapshot record_document_stored writes. The email carries
// the signed link (90 days), never the PDF.

/**
 * @typedef {object} TaxInvoiceData
 * @property {{ name: string | null }} buyer
 * @property {{ id: string, number: string, gross_cents: number, issued_at: string, size_bytes?: number }} invoice
 * @property {{ id: string }} order
 * @property {string} link_path /api/links/documents/<id>?exp=&sig=
 */

export const key = 'tax-invoice';

/** @param {unknown} s */
const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => /** @type {Record<string, string>} */ ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );

/** "R 1 234,50" @param {number} cents */
export function formatRand(cents) {
  const abs = Math.abs(Math.trunc(cents));
  const rands = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${cents < 0 ? '-' : ''}R ${rands},${String(abs % 100).padStart(2, '0')}`;
}

/**
 * @param {TaxInvoiceData} data
 * @param {{ siteUrl: string }} options
 * @returns {{ subject: string, html: string, text: string }}
 */
export function render(data, { siteUrl }) {
  const { buyer, invoice, order } = data;
  // Only a signed document link for this invoice is ever linked
  if (!/^\/api\/links\/documents\/[0-9a-f-]{36}\?exp=\d{1,12}&sig=[A-Za-z0-9_-]+$/i.test(String(data.link_path ?? ''))) {
    throw new Error('tax-invoice: link_path is not a signed document link');
  }
  const site = siteUrl.replace(/\/$/, '');
  const link = `${site}${data.link_path}`;
  const first = String(buyer?.name ?? '').trim().split(/\s+/)[0];
  const total = formatRand(invoice.gross_cents);

  const html = `
  <div style="font-family:Arial,Helvetica,sans-serif;max-width:600px;margin:0 auto;color:#040922">
    <div style="background:#040922;padding:24px;border-radius:8px 8px 0 0">
      <img src="${site}/brand/logo-dark-bg@2x.png" width="160" alt="Afrilink Corporation" style="display:block;width:160px;height:auto;margin:0 0 12px -6px;border:0">
      <div style="color:#FFD177;font-size:13px;font-weight:600">AFRILINK EVENTS</div>
      <div style="color:#fff;font-size:22px;font-weight:600;margin-top:6px">Your tax invoice</div>
    </div>
    <div style="border:1px solid #EDEDED;border-top:0;padding:24px;border-radius:0 0 8px 8px">
      <p>Hi ${esc(first || 'there')},</p>
      <p>Thank you for your payment. Tax invoice <strong>${esc(invoice.number)}</strong> for <strong>${esc(total)}</strong> (VAT included) is ready.</p>
      <p><a href="${esc(link)}" style="display:inline-block;background:#F37121;color:#040922;font-weight:600;padding:12px 24px;border-radius:9999px;text-decoration:none">Open tax invoice (PDF)</a></p>
      <p style="margin-top:20px">This link works for 90 days. Save the PDF for your records.</p>
      <p style="color:#5A5E6E;font-size:12px">Invoice ${esc(invoice.number)} · Order ${esc(order?.id)}</p>
    </div>
  </div>`;

  const text = [
    `Hi ${first || 'there'},`,
    '',
    `Thank you for your payment. Tax invoice ${invoice.number} for ${total} (VAT included) is ready.`,
    '',
    `Open tax invoice (PDF): ${link}`,
    '',
    'This link works for 90 days. Save the PDF for your records.',
    '',
    `Invoice ${invoice.number} · Order ${order?.id ?? ''}`,
  ].join('\n');

  return { subject: `Tax invoice ${invoice.number} from Afrilink Events`, html, text };
}
