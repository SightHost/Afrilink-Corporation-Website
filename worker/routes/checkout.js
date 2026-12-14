// @ts-check
// POST /api/checkout — reserve seats and return a signed PayFast form.
// Guest checkout has no user, so it runs in a system context (AD-3).

import { Hono } from 'hono';
import { z } from 'zod';
import { systemClient } from '../lib/supabase.js';
import { json, EMAIL_RE } from '../lib/http.js';
import { ApiError } from '../middleware/errors.js';
import { payfastHost, signCheckoutFields } from '../payfast.js';

/** Codes raised by create_order(), mapped to HTTP status and user-facing text. */
export const CHECKOUT_ERRORS = {
  TICKET_TYPE_NOT_FOUND: [404, 'That ticket type no longer exists.'],
  EVENT_NOT_AVAILABLE: [409, 'This event is not available for booking.'],
  SALES_CLOSED: [409, 'Ticket sales for this event have closed.'],
  INVALID_QUANTITY: [400, 'Please choose between 1 and 10 tickets.'],
  SOLD_OUT: [409, 'Sorry, there are not enough tickets left for that quantity.'],
};

/** @param {unknown} v */
const text = (v, /** @type {number} */ max) => String(v || '').trim().slice(0, max);

/**
 * Checkout body. The preprocess step reproduces the legacy coercion exactly
 * (Number() for ids, trimmed and truncated strings); the schema then applies
 * the legacy checks with the legacy messages. Fields are declared in the
 * legacy check order, so the first issue is the one the legacy handler reported.
 */
export const CheckoutBody = z.preprocess(
  (v) => {
    // The legacy handler read properties off whatever JSON value arrived
    const b = /** @type {Record<string, unknown>} */ (v !== null && typeof v === 'object' ? v : {});
    return {
      ticketTypeId: Number(b.ticketTypeId),
      quantity: Number(b.quantity),
      name: text(b.name, 120),
      email: text(b.email, 200),
      phone: text(b.phone, 30),
    };
  },
  z.object({
    ticketTypeId: z
      .number({ error: 'Please choose a ticket type.' })
      // Number.isInteger, not zod's .int(), which also rejects unsafe integers the legacy check let through
      .refine(Number.isInteger, 'Please choose a ticket type.')
      .positive('Please choose a ticket type.'),
    quantity: z
      .number({ error: CHECKOUT_ERRORS.INVALID_QUANTITY[1] })
      .refine(Number.isInteger, CHECKOUT_ERRORS.INVALID_QUANTITY[1])
      .min(1, CHECKOUT_ERRORS.INVALID_QUANTITY[1])
      .max(10, CHECKOUT_ERRORS.INVALID_QUANTITY[1]),
    name: z.string().min(2, 'Please enter your full name.'),
    email: z.string().regex(EMAIL_RE, 'Please enter a valid email address.'),
    phone: z.string(),
  })
);

const invalid = (/** @type {string} */ message) => new ApiError(400, 'INVALID_REQUEST', message);

/** @type {Hono<import('../lib/env.js').AppEnv>} */
const routes = new Hono();

routes.post('/checkout', async (c) => {
  const env = c.env;
  let body;
  try {
    body = await c.req.json();
  } catch {
    throw invalid('Invalid request.');
  }
  const parsed = CheckoutBody.safeParse(body);
  if (!parsed.success) throw invalid(parsed.error.issues[0].message);
  const { ticketTypeId, quantity, name, email, phone } = parsed.data;

  const supabase = systemClient(env);
  const { data: order, error } = await supabase.rpc('create_order', {
    p_ticket_type_id: ticketTypeId,
    p_quantity: quantity,
    p_name: name,
    p_email: email,
    p_phone: phone || null,
  });
  if (error) {
    const known = /** @type {(keyof typeof CHECKOUT_ERRORS) | undefined} */ (
      Object.keys(CHECKOUT_ERRORS).find((code) => error.message?.includes(code))
    );
    if (known) {
      const [status, message] = CHECKOUT_ERRORS[known];
      throw new ApiError(/** @type {number} */ (status), known, /** @type {string} */ (message));
    }
    throw error;
  }

  const { data: tt } = await supabase
    .from('ticket_types')
    .select('name, events(title)')
    .eq('id', ticketTypeId)
    .single();

  const site = env.SITE_URL.replace(/\/$/, '');
  const [first, ...rest] = name.split(/\s+/);
  // Field order matters for the signature — this is PayFast's documented order
  const fields = [
    ['merchant_id', env.PAYFAST_MERCHANT_ID],
    ['merchant_key', env.PAYFAST_MERCHANT_KEY],
    ['return_url', `${site}/events/success/?order=${order.id}`],
    ['cancel_url', `${site}/events/cancelled/?order=${order.id}`],
    ['notify_url', `${site}/api/payfast/itn`],
    ['name_first', first],
    ['name_last', rest.join(' ')],
    ['email_address', email],
    ['m_payment_id', order.id],
    ['amount', (order.amount_cents / 100).toFixed(2)],
    ['item_name', `${tt?.events?.title ?? 'Event'} — ${quantity} x ${tt?.name ?? 'Ticket'}`.slice(0, 100)],
  ].filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== '');

  const signature = await signCheckoutFields(fields, env.PAYFAST_PASSPHRASE);
  fields.push(['signature', signature]);

  return json({ action: `https://${payfastHost(env)}/eng/process`, fields, orderId: order.id });
});

export default routes;
