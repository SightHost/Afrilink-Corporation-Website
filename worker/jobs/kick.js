// @ts-check
// kickOutbox (AD-3, AD-14): the only module of worker/jobs/ that routes
// outside the AD-3 allowlist may import. Starts a drain right after a request
// enqueued mail (`c.executionCtx.waitUntil(kickOutbox(env))`) and returns no
// data. Errors are logged and swallowed: the cron drain retries every minute.
// kickAfterPayment renders the new tax invoice first, so its email leaves in
// the same drain (E02-REQ-42, 45).

import { drainOutbox } from './outbox.js';
import { renderDocuments, RENDER_JOB } from './render-documents.js';

/** A kick runs inside waitUntil, which allows ~30 s after the response. */
const KICK_DEADLINE_MS = 20_000;
const KICK_BATCH_SIZE = 10;
/** Kicks beat under their own name, so a dead Cron Trigger still shows as HEARTBEAT_STALE. */
export const KICK_JOB = 'outbox-kick';
/** The invoice render's share of a kick; the drain gets what is left, and never under this. */
const KICK_RENDER_DEADLINE_MS = 8_000;
const KICK_MIN_DRAIN_MS = 5_000;

/**
 * @param {import('../lib/env.js').Env} env
 * @param {number} [deadlineMs]
 * @returns {Promise<void>}
 */
export async function kickOutbox(env, deadlineMs = KICK_DEADLINE_MS) {
  try {
    await drainOutbox(env, { deadlineMs, batchSize: KICK_BATCH_SIZE, job: KICK_JOB });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(/** @type {any} */ (err)?.message ?? err);
    console.error(JSON.stringify({ job: KICK_JOB, code: 'KICK_FAILED', message }));
  }
}

/**
 * After a payment: render and store the tax invoice, then drain the outbox
 * (ticket emails and the invoice email). The cron run picks up anything this
 * misses.
 * @param {import('../lib/env.js').Env} env
 * @returns {Promise<void>}
 */
export async function kickAfterPayment(env) {
  const started = Date.now();
  try {
    await renderDocuments(env, { batchSize: 5, deadlineMs: KICK_RENDER_DEADLINE_MS });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(/** @type {any} */ (err)?.message ?? err);
    console.error(JSON.stringify({ job: RENDER_JOB, code: 'KICK_FAILED', message }));
  }
  // The render used part of the waitUntil window: the drain must still stop before it closes
  await kickOutbox(env, Math.max(KICK_MIN_DRAIN_MS, KICK_DEADLINE_MS - (Date.now() - started)));
}
