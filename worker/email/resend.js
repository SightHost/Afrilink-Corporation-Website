// @ts-check
// Resend REST client for the outbox drain (AD-14).
// https://resend.com/docs/api-reference/emails/send-email
// The Idempotency-Key is the outbox row id, so a row sent again after a crash
// is delivered once. Errors carry the HTTP status and Resend's error name
// only: never the response message, which can echo addresses.

const RESEND_URL = 'https://api.resend.com/emails';
const PERMANENT_STATUSES = new Set([400, 422]);
/** A hung Resend call must not outlast the drain deadline or the row's lease. */
export const SEND_TIMEOUT_MS = 10_000;

/**
 * @typedef {{ ok: true, id: string } | { ok: false, status: number, error: string, permanent: boolean }} SendResult
 */

/**
 * @param {{ RESEND_API_KEY?: string }} env
 * @param {{ idempotencyKey: string, from: string, to: string | string[], subject: string, html: string, text?: string }} message
 * @param {{ timeoutMs?: number }} [options]
 * @returns {Promise<SendResult>}
 */
export async function sendEmail(env, { idempotencyKey, from, to, subject, html, text }, { timeoutMs = SEND_TIMEOUT_MS } = {}) {
  /** @type {Record<string, unknown>} */
  const body = { from, to, subject, html };
  if (text !== undefined) body.text = text;

  let res;
  try {
    res = await fetch(RESEND_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'content-type': 'application/json',
        'Idempotency-Key': idempotencyKey,
        'User-Agent': 'afrilink-portal',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    const timedOut = /** @type {{ name?: unknown }} */ (err)?.name === 'TimeoutError';
    return { ok: false, status: 0, error: timedOut ? 'TIMEOUT' : 'NETWORK_ERROR', permanent: false };
  }

  /** @type {any} */
  let payload = null;
  try {
    payload = await res.json();
  } catch {
    payload = null;
  }

  if (res.ok && typeof payload?.id === 'string') return { ok: true, id: payload.id };

  const name = typeof payload?.name === 'string' && /^[a-z0-9_]{1,64}$/i.test(payload.name) ? payload.name : 'unknown_error';
  return {
    ok: false,
    status: res.status,
    error: `HTTP ${res.status} ${res.ok ? 'missing_id' : name}`,
    permanent: PERMANENT_STATUSES.has(res.status),
  };
}
