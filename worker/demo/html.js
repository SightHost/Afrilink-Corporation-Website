// @ts-check
// Server-rendered bits of the demo (docs/DEMO.md):
//   - the "Demo — sample data" badge, injected into every HTML page the demo
//     Worker serves (HTMLRewriter), styled with the site's colour variables;
//   - the PayFast stand-in page, where the client approves or cancels a demo
//     payment instead of paying (no money, no PayFast account).

/** @param {unknown} s */
export const escapeHtml = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] ?? ch);

const FONT = "'Plus Jakarta Sans', system-ui, -apple-system, 'Segoe UI', sans-serif";

export const RIBBON_ID = 'afrilink-demo-ribbon';
export const RIBBON_TEXT = 'Demo — sample data';

/** The badge: bottom-right (clear of the portal sidebar), small, ignores the pointer so it never blocks a control. */
export const RIBBON_HTML =
  `<div id="${RIBBON_ID}" role="note" aria-label="Demo site: sample data, not live" ` +
  `style="position:fixed;right:12px;bottom:12px;z-index:2147483000;pointer-events:none;` +
  `display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:9999px;` +
  `background:var(--color-navy,#040922);color:var(--color-gold,#FFD177);` +
  `border:1px solid rgba(255,209,119,.45);box-shadow:0 4px 14px rgba(4,9,34,.25);` +
  `font:600 12px/1.2 ${FONT};letter-spacing:.02em">` +
  `<span aria-hidden="true" style="width:8px;height:8px;border-radius:9999px;background:var(--color-orange,#F37121)"></span>` +
  `${RIBBON_TEXT}</div>`;

/**
 * Add the badge (and noindex) to an HTML response; other responses pass through.
 * @param {Response} res
 * @returns {Response}
 */
export function withRibbon(res) {
  const type = res.headers.get('content-type') ?? '';
  if (!type.includes('text/html') || !res.body) return res;
  return new HTMLRewriter()
    .on('head', {
      element(el) {
        el.append('<meta name="robots" content="noindex, nofollow">', { html: true });
      },
    })
    .on('body', {
      element(el) {
        el.append(RIBBON_HTML, { html: true });
      },
    })
    .transform(res);
}

/**
 * @param {{ orderId: string, orderNumber: string, itemName: string, amountCents: number, buyerEmail: string }} o
 */
export function payfastStandInPage({ orderId, orderNumber, itemName, amountCents, buyerEmail }) {
  const amount = new Intl.NumberFormat('en-ZA', { style: 'currency', currency: 'ZAR' }).format(amountCents / 100);
  const id = escapeHtml(orderId);
  return `<!doctype html>
<html lang="en-ZA">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Demo payment — Afrilink</title>
<style>
  :root { --navy:#040922; --orange:#F37121; --gold:#FFD177; --cream:#F9EFE0; --text:#0B1230; --muted:#4A5270; }
  * { box-sizing: border-box; }
  body { margin:0; min-height:100vh; background:var(--cream); color:var(--text); font:16px/1.5 ${FONT}; display:flex; align-items:center; justify-content:center; padding:24px; }
  main { background:#fff; border-radius:24px; max-width:520px; width:100%; padding:40px 32px; box-shadow:0 10px 30px rgba(4,9,34,.08); }
  .eyebrow { color:#A84A0E; font-weight:700; text-transform:uppercase; letter-spacing:.12em; font-size:12px; margin:0 0 8px; }
  h1 { font-size:26px; line-height:1.2; margin:0 0 16px; color:var(--navy); }
  .note { background:var(--navy); color:var(--gold); border-radius:16px; padding:12px 16px; font-size:14px; margin:0 0 24px; }
  dl { display:grid; grid-template-columns:auto 1fr; gap:8px 16px; margin:0 0 28px; }
  dt { color:var(--muted); } dd { margin:0; font-weight:600; text-align:right; }
  .total { font-size:22px; color:var(--navy); }
  .actions { display:flex; flex-wrap:wrap; gap:12px; align-items:center; }
  .pay { border:0; cursor:pointer; border-radius:9999px; padding:14px 28px; font:700 16px ${FONT}; color:#fff; background:var(--orange); }
  .pay:hover { background:#F27304; }
  .pay:focus-visible, .cancel:focus-visible { outline:3px solid var(--navy); outline-offset:3px; }
  .cancel { color:var(--navy); font-weight:600; border-radius:9999px; padding:12px 16px; }
</style>
</head>
<body>
<main>
  <p class="eyebrow">Demo payment</p>
  <h1>Approve this payment</h1>
  <p class="note">This is the demo. PayFast is not involved and no money moves. Approving issues the tickets with sample data.</p>
  <dl>
    <dt>Order</dt><dd>${escapeHtml(orderNumber)}</dd>
    <dt>For</dt><dd>${escapeHtml(itemName)}</dd>
    <dt>Buyer</dt><dd>${escapeHtml(buyerEmail)}</dd>
    <dt>Total</dt><dd class="total">${escapeHtml(amount)}</dd>
  </dl>
  <form method="post" action="/api/demo/payfast/approve" class="actions">
    <input type="hidden" name="m_payment_id" value="${id}">
    <button type="submit" class="pay">Approve payment of ${escapeHtml(amount)}</button>
    <a class="cancel" href="/events/cancelled/?order=${encodeURIComponent(orderId)}">Cancel</a>
  </form>
</main>
${RIBBON_HTML}
</body>
</html>`;
}
