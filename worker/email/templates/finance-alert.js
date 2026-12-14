// @ts-check
// Template `finance-alert` (AD-10, AD-14): tells finance that a PayFast
// notice needs a look (e.g. it passed every check but came from an
// unlisted source IP). Ids only, no personal data. Queued once per
// (kind, ref) by raise_finance_alert().

/**
 * @typedef {object} FinanceAlertData
 * @property {string} kind e.g. "itn_source_ip"
 * @property {string | null} order_id
 * @property {string | null} [notice_id]
 * @property {string | null} [source_ip]
 */

export const key = 'finance-alert';

/** @param {unknown} s */
const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => /** @type {Record<string, string>} */ ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );

const EXPLAIN = {
  itn_source_ip:
    'A PayFast payment notice passed its signature, merchant, amount and validate checks but came from an IP address outside the configured PayFast ranges. The order is not marked paid. If the address belongs to PayFast, add its range to PAYFAST_ITN_SOURCE_RANGES; PayFast retries and the next notice will apply the payment.',
};

/**
 * @param {FinanceAlertData} data
 * @param {{ siteUrl: string }} _options
 * @returns {{ subject: string, html: string, text: string }}
 */
export function render(data, _options) {
  const explain = /** @type {Record<string, string>} */ (EXPLAIN)[data.kind] ?? 'A PayFast payment notice needs a look.';
  const rows = [
    ['Kind', data.kind],
    ['Order', data.order_id],
    ['Notice', data.notice_id],
    ['Source IP', data.source_ip],
  ].filter(([, v]) => v != null && v !== '');
  const html = `
  <div style="font-family:Arial,Helvetica,sans-serif;max-width:600px;margin:0 auto;color:#040922">
    <p style="font-size:18px;font-weight:600">PayFast notice needs a look</p>
    <p>${esc(explain)}</p>
    <table style="border-collapse:collapse">${rows
      .map(([k, v]) => `<tr><td style="padding:4px 12px 4px 0;color:#5A5E6E">${esc(k)}</td><td style="font-family:monospace">${esc(v)}</td></tr>`)
      .join('')}</table>
  </div>`;
  const text = [explain, '', ...rows.map(([k, v]) => `${k}: ${v}`)].join('\n');
  return { subject: `PayFast notice needs a look (${data.kind})`, html, text };
}
