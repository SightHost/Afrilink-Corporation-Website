// @ts-check
// Outbox drain (AD-14, AD-15, AD-28). Runs from the Worker's scheduled()
// handler every minute and from kickOutbox() after a payment. System context
// (AD-3: everything under worker/jobs/ may use systemClient).
//
// Each run: claim a batch (claim_outbox leases rows for 5 minutes with
// `for update skip locked`), render each row's template, send through Resend
// with the row id as Idempotency-Key, then mark_outbox_sent or
// mark_outbox_failed (backoff, 8 attempts). Sends are sequential and paced
// for Resend's default 2 requests/s. A heartbeat is written in `finally` on
// every run, even with no Resend key or when the claim fails (fail-open).

import { systemClient } from '../lib/supabase.js';
import { getTemplate } from '../email/templates/index.js';
import { sendEmail } from '../email/resend.js';

export const DRAIN_JOB = 'outbox-drain';

export const DRAIN_DEFAULTS = Object.freeze({
  /** rows per claim_outbox call */
  batchSize: 25,
  /** gap between two sends, ms (Resend default limit: 2 requests/s) */
  paceMs: 550,
  /** stop claiming after this long, ms */
  deadlineMs: 45_000,
});

/**
 * @typedef {object} DrainOptions
 * @property {number} [batchSize]
 * @property {number} [paceMs]
 * @property {number} [deadlineMs]
 * @property {string} [job] heartbeat job name (default DRAIN_JOB; kicks use their own,
 *   so only cron runs keep the `outbox-drain` heartbeat fresh)
 * @property {(ms: number) => Promise<void>} [sleep] injectable for tests
 */

/**
 * @typedef {object} DrainSummary
 * @property {number} claimed
 * @property {number} sent
 * @property {number} retried rows returned to pending for a later attempt
 * @property {number} failed rows marked failed (permanent or attempts exhausted)
 * @property {number} unmarked rows whose mark_outbox_* call failed (lease reclaim retries them)
 * @property {string | null} skipped reason the run sent nothing on purpose
 */

/** @param {number} ms */
const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));


/** @param {unknown} err */
const errorMessage = (err) =>
  err instanceof Error ? err.message : String(/** @type {{ message?: unknown }} */ (err)?.message ?? err);

/**
 * Drain due outbox rows.
 * @param {import('../lib/env.js').Env} env
 * @param {DrainOptions} [opts]
 * @returns {Promise<DrainSummary>}
 */
export async function drainOutbox(env, opts = {}) {
  const { batchSize, paceMs, deadlineMs } = { ...DRAIN_DEFAULTS, ...opts };
  const sleep = opts.sleep ?? defaultSleep;
  const job = opts.job ?? DRAIN_JOB;
  // One-line JSON logs, ids and codes only, under the run's own job name (cron or kick)
  /** @param {Record<string, unknown>} fields */
  const log = (fields) => console.log(JSON.stringify({ job, ...fields }));
  /** @param {Record<string, unknown>} fields */
  const logError = (fields) => console.error(JSON.stringify({ job, ...fields }));
  const deadline = Date.now() + deadlineMs;
  /** @type {DrainSummary} */
  const summary = { claimed: 0, sent: 0, retried: 0, failed: 0, unmarked: 0, skipped: null };
  const supabase = systemClient(env);
  let ok = false;
  let sends = 0;

  /**
   * @param {string} id
   * @param {string} error
   * @param {boolean} permanent
   */
  const markFailed = async (id, error, permanent) => {
    const { data: status, error: rpcError } = await supabase.rpc('mark_outbox_failed', {
      p_id: id,
      p_error: error,
      p_permanent: permanent,
    });
    if (rpcError) {
      summary.unmarked++;
      logError({ outboxId: id, code: 'MARK_FAILED_ERROR', message: rpcError.message });
    } else if (status === 'failed') summary.failed++;
    else summary.retried++;
  };

  try {
    if (!env.RESEND_API_KEY) {
      summary.skipped = 'RESEND_NOT_CONFIGURED';
      log({ code: 'RESEND_NOT_CONFIGURED', message: 'RESEND_API_KEY not set; outbox not drained' });
      ok = true;
      return summary;
    }

    while (true) {
      // Claim only what fits in the time left, so no row sits leased unsent
      const remaining = deadline - Date.now();
      const fits = paceMs > 0 ? Math.floor(remaining / paceMs) : batchSize;
      const batch = Math.min(batchSize, fits);
      if (remaining <= 0 || batch < 1) break;

      const { data: rows, error } = await supabase.rpc('claim_outbox', { p_batch: batch });
      if (error) throw error;
      if (!rows?.length) break;
      summary.claimed += rows.length;

      for (const row of rows) {
        const template = getTemplate(row.template);
        if (!template) {
          logError({ outboxId: row.id, code: 'UNKNOWN_TEMPLATE', template: row.template });
          await markFailed(row.id, 'UNKNOWN_TEMPLATE', true);
          continue;
        }

        let message;
        try {
          message = template.render(row.data, { siteUrl: env.SITE_URL });
        } catch (err) {
          logError({ outboxId: row.id, code: 'RENDER_ERROR', message: errorMessage(err) });
          await markFailed(row.id, 'RENDER_ERROR', false);
          continue;
        }

        if (sends++ > 0 && paceMs > 0) await sleep(paceMs);
        const result = await sendEmail(env, {
          idempotencyKey: row.id,
          from: env.EVENTS_FROM_EMAIL,
          to: [row.recipient],
          subject: message.subject,
          html: message.html,
          ...(message.text !== undefined ? { text: message.text } : {}),
        });

        if (result.ok) {
          const { error: markError } = await supabase.rpc('mark_outbox_sent', { p_id: row.id, p_provider_id: result.id });
          if (markError) {
            // Resend has the email; the lease expires and the same
            // Idempotency-Key makes the re-send a no-op at Resend.
            summary.unmarked++;
            logError({ outboxId: row.id, code: 'MARK_SENT_ERROR', message: markError.message });
          } else summary.sent++;
        } else {
          logError({ outboxId: row.id, code: 'SEND_FAILED', status: result.status, error: result.error });
          await markFailed(row.id, result.error, result.permanent);
        }
      }

      if (rows.length < batch) break;
    }
    ok = true;
    return summary;
  } finally {
    try {
      const { error } = await supabase.rpc('record_heartbeat', {
        p_job: job,
        p_details: { ...summary, ok },
      });
      if (error) logError({ code: 'HEARTBEAT_FAILED', message: error.message });
    } catch (err) {
      logError({ code: 'HEARTBEAT_FAILED', message: errorMessage(err) });
    }
  }
}
