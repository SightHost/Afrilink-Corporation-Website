// @ts-check
// Guest checkout (E02 story 1). No user: system context after Turnstile (AD-3).
//
//   POST /api/checkout                { lines: [{ ticketTypeId, quantity }], turnstileToken, replacesOrderId? }
//     → Turnstile (403 TURNSTILE_FAILED, no order) → create_checkout_order:
//       a pending order holding the seats for 30 minutes. replacesOrderId (the
//       buyer's earlier order, on a re-hold) is expired and its seats released
//       first, so one buyer never holds two sets of seats.
//     ← { orderId, holdExpiresAt, totalCents, vatCents, event, lines }
//   POST /api/checkout/:orderId/pay   { buyer, delegates, consent }
//     → submit_checkout_details: named delegates, buyer, consent row.
//       buyer may carry billingAddress { line1, line2?, city, postalCode } and
//       vatNumber for the tax invoice; the address is required above R5,000.
//     ← { action, fields, orderId, receiptKey }: the signed PayFast form
//       (E02-REQ-18) and the buyer's receipt key (lib/receipt-key.js), which
//       the result page uses to show the tax invoice link (E02-REQ-49).
//
// Value rules live in SQL; zod checks shape and generous caps at the edge.
// Database error codes map exactly (no substring matching).

import { Hono } from 'hono';
import { systemClient } from '../lib/supabase.js';
import { json, UUID_RE } from '../lib/http.js';
import { ApiError } from '../middleware/errors.js';
import { verifyTurnstile, TURNSTILE_FAILED_MESSAGE } from '../middleware/turnstile.js';
import { payfastHost, signCheckoutFields } from '../payfast.js';
import { CHECKOUT_ERRORS, HoldBody, PayBody } from '../lib/checkout-contract.js';
import { issueReceiptKey } from '../lib/receipt-key.js';

export { CHECKOUT_ERRORS, HoldBody, PayBody };

const invalid = (/** @type {string} */ message) => new ApiError(400, 'INVALID_REQUEST', message);

/**
 * Map a function error to the envelope; anything unknown is rethrown (INTERNAL).
 * @param {unknown} error a supabase-js (PostgREST) error
 * @returns {never}
 */
function throwCheckoutError(error) {
  const code = String(/** @type {{ message?: unknown }} */ (error)?.message ?? '');
  if (Object.hasOwn(CHECKOUT_ERRORS, code)) {
    const [status, message] = CHECKOUT_ERRORS[/** @type {keyof typeof CHECKOUT_ERRORS} */ (code)];
    throw new ApiError(/** @type {number} */ (status), code, /** @type {string} */ (message));
  }
  throw error;
}

/**
 * @param {import('hono').Context} c
 * @returns {Promise<unknown>}
 */
async function readJson(c) {
  try {
    return await c.req.json();
  } catch {
    throw invalid('Invalid request.');
  }
}

/** @type {Hono<import('../lib/env.js').AppEnv>} */
const routes = new Hono();

routes.post('/checkout', async (c) => {
  const env = c.env;
  const body = await readJson(c);

  // Turnstile first: a failed bot check never reaches the database (E02-REQ-13)
  const token = body !== null && typeof body === 'object' ? /** @type {Record<string, unknown>} */ (body).turnstileToken : undefined;
  if (!(await verifyTurnstile(env, token, c.req.header('CF-Connecting-IP')))) {
    throw new ApiError(403, 'TURNSTILE_FAILED', TURNSTILE_FAILED_MESSAGE);
  }

  const parsed = HoldBody.safeParse(body);
  if (!parsed.success) throw invalid('Choose a ticket type and how many tickets you want.');

  const supabase = systemClient(env);
  const { data, error } = await supabase.rpc('create_checkout_order', {
    p_lines: parsed.data.lines.map((l) => ({ ticket_type_id: l.ticketTypeId, quantity: l.quantity })),
    p_replaces_order_id: parsed.data.replacesOrderId ? parsed.data.replacesOrderId.toLowerCase() : null,
  });
  if (error) throwCheckoutError(error);

  const r = /** @type {any} */ (data);
  return json({
    orderId: r.order_id,
    holdExpiresAt: r.hold_expires_at,
    totalCents: r.amount_cents,
    vatCents: r.vat_cents,
    event: { slug: r.event?.slug, title: r.event?.title },
    lines: (r.lines ?? []).map((/** @type {any} */ l) => ({
      ticketTypeId: l.ticket_type_id,
      name: l.name,
      quantity: l.quantity,
      unitPriceCents: l.unit_price_cents,
      lineTotalCents: l.line_total_cents,
      earlyBird: l.early_bird,
    })),
  });
});

routes.post('/checkout/:orderId/pay', async (c) => {
  const env = c.env;
  const orderId = c.req.param('orderId');
  if (!UUID_RE.test(orderId)) {
    const [status, message] = CHECKOUT_ERRORS.ORDER_NOT_FOUND;
    throw new ApiError(/** @type {number} */ (status), 'ORDER_NOT_FOUND', /** @type {string} */ (message));
  }
  const parsed = PayBody.safeParse(await readJson(c));
  if (!parsed.success) throw invalid('Check the buyer, delegate and consent details.');
  const { buyer, delegates, consent } = parsed.data;

  const supabase = systemClient(env);
  const { data, error } = await supabase.rpc('submit_checkout_details', {
    p_order_id: orderId.toLowerCase(),
    p_buyer: {
      first_name: buyer.firstName,
      last_name: buyer.lastName,
      email: buyer.email,
      phone: buyer.phone ?? null,
      billing_address: buyer.billingAddress
        ? { line1: buyer.billingAddress.line1, line2: buyer.billingAddress.line2 ?? null, city: buyer.billingAddress.city, postal_code: buyer.billingAddress.postalCode }
        : null,
      vat_number: buyer.vatNumber ?? null,
    },
    p_delegates: delegates.map((d) => ({ ticket_type_id: d.ticketTypeId, first_name: d.firstName, last_name: d.lastName, email: d.email })),
    p_consent: { given: consent.given, wording_version: consent.wordingVersion },
  });
  if (error) throwCheckoutError(error);

  const r = /** @type {any} */ (data);
  const site = env.SITE_URL.replace(/\/$/, '');
  const id = String(r.order_id);
  const what = (r.lines ?? []).map((/** @type {any} */ l) => `${l.quantity} x ${l.name}`).join(', ');
  /** @type {Array<[string, string]>} */
  const fields = /** @type {Array<[string, string]>} */ (
    [
      // Field order matters for the signature — this is PayFast's documented order
      ['merchant_id', env.PAYFAST_MERCHANT_ID],
      ['merchant_key', env.PAYFAST_MERCHANT_KEY],
      ['return_url', `${site}/events/success/?order=${id}`],
      ['cancel_url', `${site}/events/cancelled/?order=${id}`],
      ['notify_url', `${site}/api/payfast/itn`],
      ['name_first', r.buyer?.first_name],
      ['name_last', r.buyer?.last_name],
      ['email_address', r.buyer?.email],
      ['m_payment_id', id],
      ['amount', (Number(r.amount_cents) / 100).toFixed(2)],
      ['item_name', `${r.event_title ?? 'Event'} — ${what || 'Tickets'}`.slice(0, 100)],
    ].filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== '')
  );

  const signature = await signCheckoutFields(fields, env.PAYFAST_PASSPHRASE);
  fields.push(['signature', signature]);

  const receiptKey = await issueReceiptKey(env.LINK_SIGNING_SECRET, id);
  return json({ action: `https://${payfastHost(env)}/eng/process`, fields, orderId: id, receiptKey });
});

export default routes;
