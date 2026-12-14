// @ts-check
// POST /api/payfast/itn — PayFast's server-to-server payment notification.
// This is the ONLY place an order becomes "paid". No user: system context (AD-3).
// complete_order enqueues the ticket email in the payment transaction
// (email_outbox, AD-14); the handler then starts a drain without waiting.

import { Hono } from 'hono';
import { systemClient } from '../lib/supabase.js';
import { UUID_RE } from '../lib/http.js';
import { ApiError } from '../middleware/errors.js';
import { validateItn } from '../payfast.js';
import { kickOutbox } from '../jobs/kick.js';

/** @type {Hono<import('../lib/env.js').AppEnv>} */
const routes = new Hono();

routes.post('/payfast/itn', async (c) => {
  const env = c.env;
  const request = c.req.raw;
  const params = new URLSearchParams(await request.text());
  const orderId = params.get('m_payment_id');
  if (!UUID_RE.test(orderId || '')) throw new ApiError(400, 'BAD_REQUEST', 'Bad request');

  const supabase = systemClient(env);
  const { data: order } = await supabase.from('orders').select('*').eq('id', orderId).single();
  if (!order) throw new ApiError(400, 'UNKNOWN_ORDER', 'Unknown order');

  const check = await validateItn({ params, request, env, expectedAmountCents: order.amount_cents });
  if (!check.ok) {
    console.error(`ITN rejected for order ${orderId}: ${check.reason}`);
    throw new ApiError(400, 'INVALID_NOTIFICATION', 'Invalid notification');
  }

  const status = params.get('payment_status');
  if (status === 'COMPLETE') {
    const { data: tickets, error } = await supabase.rpc('complete_order', {
      p_order_id: orderId,
      p_pf_payment_id: params.get('pf_payment_id'),
    });
    if (error) throw error;

    // Empty = this notification was already processed (PayFast retries):
    // nothing was enqueued, so there is nothing to send.
    if (tickets?.length) c.executionCtx.waitUntil(kickOutbox(env));
  } else if (status === 'CANCELLED' || status === 'FAILED') {
    const { error } = await supabase.rpc('fail_order', { p_order_id: orderId });
    if (error) throw error;
  }

  return new Response('OK');
});

export default routes;
