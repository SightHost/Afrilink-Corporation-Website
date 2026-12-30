// @ts-check
// POST /api/payfast/itn — PayFast's server-to-server payment notification.
// No user: system context (AD-3). AD-10, in order:
//   1. Store the raw body and source IP (record_payment_notice) before any
//      check; if that fails → 500 so PayFast retries.
//   2. m_payment_id not a UUID → bad_request, 400.
//   3. Unknown order → unknown_order, 400.
//   4. Five checks (checkItn): signature, merchant, sourceIp, amount, validate.
//   5. Record them on the notice. Any check that could not run → check_error,
//      500 (retry). A content failure → rejected, 400. Only the source IP
//      failed → one finance alert per pf_payment_id, ip_rejected, 400.
//   6. COMPLETE → apply_payment (the only way an order becomes paid, INV-2);
//      CANCELLED / FAILED → fail_order (failed_order when it changed the
//      order, else ignored); anything else → ignored. Reply "OK".
// De-duplication is apply_payment's job (method, pf_payment_id), so a forged
// or failed notice never blocks a genuine one.

import { Hono } from 'hono';
import { systemClient } from '../lib/supabase.js';
import { UUID_RE } from '../lib/http.js';
import { ApiError } from '../middleware/errors.js';
import { checkItn, feeCents, parseCents, sourceIpOf } from '../payfast.js';
import { kickAfterPayment, kickOutbox } from '../jobs/kick.js';

const ROUTE = 'POST /api/payfast/itn';
const MAX_NOTICE_CHARS = 64 * 1024;
/**
 * apply_payment refusals that a retry cannot change: logged, answered 200.
 * INVALID_PAYMENT (e.g. a COMPLETE notice without pf_payment_id) is not one of
 * them: it is an internal error (500), so PayFast retries.
 */
const NOT_APPLICABLE = new Set(['ORDER_NOT_PAYABLE', 'AMOUNT_MISMATCH']);

/** One-line JSON log, ids and codes only (never names, emails or notice bodies). */
const log = (/** @type {Record<string, unknown>} */ o) => console.log(JSON.stringify({ route: ROUTE, ...o }));

/** @type {Hono<import('../lib/env.js').AppEnv>} */
const routes = new Hono();

routes.post('/payfast/itn', async (c) => {
  const env = c.env;
  const request = c.req.raw;
  const raw = await request.text();
  // A real notice is a few KB. Larger bodies are refused unstored: the table is kept 5 years
  if (raw.length > MAX_NOTICE_CHARS) throw new ApiError(413, 'NOTICE_TOO_LARGE', 'Notice too large.');
  const sourceIp = sourceIpOf(request);
  const supabase = systemClient(env);

  // 1. Raw notice first
  const { data: noticeId, error: captureError } = await supabase.rpc('record_payment_notice', {
    p_raw_body: raw,
    p_source_ip: sourceIp || null,
  });
  if (captureError || !noticeId) throw captureError ?? new Error('NOTICE_NOT_STORED');

  const params = new URLSearchParams(raw);
  const pfPaymentId = params.get('pf_payment_id') || null;
  const paymentStatus = params.get('payment_status') || null;

  /**
   * @param {string | null} orderId
   * @param {Record<string, string> | null} checks
   * @param {string} outcome
   * @param {string | null} [paymentId]
   */
  const record = async (orderId, checks, outcome, paymentId = null) => {
    const { error } = await supabase.rpc('record_notice_result', {
      p_notice_id: noticeId,
      p_order_id: orderId,
      p_pf_payment_id: pfPaymentId,
      p_payment_status: paymentStatus,
      p_checks: checks,
      p_outcome: outcome,
      p_payment_id: paymentId,
    });
    if (error) throw error;
  };

  // 2. Order id shape
  const rawOrderId = params.get('m_payment_id') || '';
  if (!UUID_RE.test(rawOrderId)) {
    await record(null, null, 'bad_request');
    log({ noticeId, code: 'BAD_REQUEST' });
    throw new ApiError(400, 'BAD_REQUEST', 'Bad request');
  }
  const orderId = rawOrderId.toLowerCase();

  // 3. Known order
  const { data: order, error: orderError } = await supabase
    .from('orders')
    .select('id, amount_cents')
    .eq('id', orderId)
    .maybeSingle();
  if (orderError) throw orderError;
  if (!order) {
    await record(null, null, 'unknown_order');
    log({ noticeId, orderId, code: 'UNKNOWN_ORDER' });
    throw new ApiError(400, 'UNKNOWN_ORDER', 'Unknown order');
  }

  // 4 + 5. Five checks, recorded on the notice
  const checks = await checkItn({ params, sourceIp, env, expectedAmountCents: order.amount_cents });
  const results = Object.values(checks);
  if (results.includes('error')) {
    await record(orderId, checks, 'check_error');
    log({ noticeId, orderId, code: 'CHECK_ERROR', checks });
    throw new ApiError(500, 'CHECK_ERROR', 'A notification check could not run. Please retry.');
  }
  const failed = Object.entries(checks).filter(([, v]) => v === 'fail').map(([k]) => k);
  if (failed.length && !(failed.length === 1 && failed[0] === 'sourceIp')) {
    await record(orderId, checks, 'rejected');
    log({ noticeId, orderId, code: 'INVALID_NOTIFICATION', failed });
    throw new ApiError(400, 'INVALID_NOTIFICATION', 'Invalid notification');
  }
  if (failed.length) {
    // Everything else passed: likely a new PayFast range. Alert finance once
    // per payment; PayFast retries, and adding the range lets a retry pass.
    const { data: queued, error: alertError } = await supabase.rpc('raise_finance_alert', {
      p_kind: 'itn_source_ip',
      p_ref: pfPaymentId ?? String(noticeId),
      p_order_id: orderId,
      p_data: { notice_id: noticeId, source_ip: sourceIp || null },
    });
    if (alertError) throw alertError;
    await record(orderId, checks, 'ip_rejected');
    log({ noticeId, orderId, code: 'ITN_SOURCE_IP_REJECTED' });
    if (queued) c.executionCtx.waitUntil(kickOutbox(env));
    throw new ApiError(400, 'INVALID_NOTIFICATION', 'Invalid notification');
  }

  // 6. Act on the status
  if (paymentStatus === 'COMPLETE') {
    const { data: result, error } = await supabase.rpc('apply_payment', {
      p_order_id: orderId,
      p_method: 'payfast',
      p_source_ref: pfPaymentId ?? '',
      p_amount_cents: parseCents(params.get('amount_gross')),
      p_fee_cents: feeCents(params.get('amount_fee')),
      p_notice_id: noticeId,
    });
    if (error) {
      const code = String(error.message ?? '');
      if (!NOT_APPLICABLE.has(code)) {
        // Keep the order link and the five check results on the row before PayFast retries
        await record(orderId, checks, 'check_error').catch(() => {});
        throw error;
      }
      await record(orderId, checks, 'not_applicable');
      log({ noticeId, orderId, code });
    } else {
      const paymentId = /** @type {any} */ (result)?.payment_id ?? null;
      await record(orderId, checks, 'applied', paymentId);
      log({ noticeId, orderId, code: 'APPLIED' });
      // apply_payment queued the ticket emails and issued the tax invoice in
      // its transaction: render the invoice, then send. A repeat finds nothing new
      c.executionCtx.waitUntil(kickAfterPayment(env));
    }
  } else if (paymentStatus === 'CANCELLED' || paymentStatus === 'FAILED') {
    const { data: changed, error } = await supabase.rpc('fail_order', { p_order_id: orderId });
    if (error) {
      await record(orderId, checks, 'check_error').catch(() => {});
      throw error;
    }
    // fail_order returns false when the order was not pending (already paid,
    // expired or failed): nothing changed, so the notice is ignored
    await record(orderId, checks, changed === true ? 'failed_order' : 'ignored');
    if (changed !== true) log({ noticeId, orderId, code: 'FAIL_NOT_PENDING' });
  } else {
    await record(orderId, checks, 'ignored');
    log({ noticeId, orderId, code: 'IGNORED_STATUS' });
  }

  return new Response('OK');
});

export default routes;
