// @ts-check
// GET /api/admin/ops-status (F0-REQ-10, F0-REQ-27, AD-28): outbox and drain
// heartbeat aggregates for the console warning. Mounted by worker/index.js
// behind requireAccess (Cloudflare Access, AD-7).
//
// It lives under worker/jobs/ (a system-context module, AD-3) because the
// console needs this read before E01 brings staff roles. It returns counts and
// times only, no personal data. E01/E06 should move it to routes/admin/ on
// userClient with has_role('admin').

import { Hono } from 'hono';
import { systemClient } from '../lib/supabase.js';
import { json } from '../lib/http.js';
import { DRAIN_JOB } from './outbox.js';

export const STALE_HEARTBEAT_MS = 60 * 60 * 1000; // 1 hour (AD-28)

/**
 * @typedef {object} OpsStatus
 * @property {{ pending: number, stalePending: number, oldestPendingAt: string | null, failed: number }} outbox
 * @property {{ job: string, lastBeatAt: string | null }} heartbeat
 * @property {Array<{ code: string, message: string }>} warnings
 * @property {string} checkedAt
 */

/**
 * Turn the outbox_status() row into the API shape with warnings.
 * @param {any} row
 * @param {number} [now]
 * @returns {OpsStatus}
 */
export function buildOpsStatus(row, now = Date.now()) {
  const outbox = {
    pending: Number(row?.pending ?? 0),
    stalePending: Number(row?.stale_pending ?? 0),
    oldestPendingAt: row?.oldest_pending_at ?? null,
    failed: Number(row?.failed ?? 0),
  };
  const lastBeatAt = row?.last_beat_at ?? null;
  const warnings = [];

  if (outbox.stalePending > 0) {
    warnings.push({
      code: 'OUTBOX_STALE',
      message: `${outbox.stalePending} ${outbox.stalePending === 1 ? 'email has' : 'emails have'} waited more than 15 minutes to send.`,
    });
  }
  if (!lastBeatAt || now - Date.parse(lastBeatAt) > STALE_HEARTBEAT_MS) {
    warnings.push({
      code: 'HEARTBEAT_STALE',
      message: lastBeatAt
        ? 'The email sender has not run for over an hour.'
        : 'The email sender has never run.',
    });
  }
  if (outbox.failed > 0) {
    warnings.push({
      code: 'OUTBOX_FAILED',
      message: `${outbox.failed} ${outbox.failed === 1 ? 'email' : 'emails'} could not be sent after every retry.`,
    });
  }

  return {
    outbox,
    heartbeat: { job: DRAIN_JOB, lastBeatAt },
    warnings,
    checkedAt: new Date(now).toISOString(),
  };
}

/** @type {Hono<import('../lib/env.js').AppEnv>} */
const routes = new Hono();

routes.get('/admin/ops-status', async (c) => {
  const { data, error } = await systemClient(c.env).rpc('outbox_status');
  if (error) throw error;
  return json(buildOpsStatus(data), 200, { 'cache-control': 'no-store' });
});

export default routes;
