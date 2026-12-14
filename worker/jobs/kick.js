// @ts-check
// kickOutbox (AD-3, AD-14): the only export of worker/jobs/ that routes
// outside the AD-3 allowlist may import. Starts a drain right after a request
// enqueued mail (`c.executionCtx.waitUntil(kickOutbox(env))`) and returns no
// data. Errors are logged and swallowed: the cron drain retries every minute.

import { drainOutbox } from './outbox.js';

/** A kick runs inside waitUntil, which allows ~30 s after the response. */
const KICK_DEADLINE_MS = 20_000;
const KICK_BATCH_SIZE = 10;
/** Kicks beat under their own name, so a dead Cron Trigger still shows as HEARTBEAT_STALE. */
export const KICK_JOB = 'outbox-kick';

/**
 * @param {import('../lib/env.js').Env} env
 * @returns {Promise<void>}
 */
export async function kickOutbox(env) {
  try {
    await drainOutbox(env, { deadlineMs: KICK_DEADLINE_MS, batchSize: KICK_BATCH_SIZE, job: KICK_JOB });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(/** @type {any} */ (err)?.message ?? err);
    console.error(JSON.stringify({ job: KICK_JOB, code: 'KICK_FAILED', message }));
  }
}
