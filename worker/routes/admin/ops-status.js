// @ts-check
// GET /api/admin/ops-status (F0-REQ-10, F0-REQ-27, AD-28; E01-REQ-13): outbox
// and drain heartbeat aggregates for the console warning, plus the tax
// invoices the render job refused (E02-REQ-44). Counts, times and invoice
// numbers only, no personal data.
//
// Mounted by worker/index.js behind requireAccess → requireUser →
// requireStaff. It reads as the caller (userClient), through the database
// function admin_ops_status(), which raises FORBIDDEN unless the caller has
// has_role('admin'); so event_team and finance get 403 from the database.

import { Hono } from 'hono';
import { json } from '../../lib/http.js';
import { throwDbError } from '../../lib/db-errors.js';

export const STALE_HEARTBEAT_MS = 60 * 60 * 1000; // 1 hour (AD-28)

/** The drain's job name (worker/jobs/outbox.js DRAIN_JOB; outbox_status() reads the same row). */
export const DRAIN_JOB = 'outbox-drain';

/**
 * @typedef {object} OpsStatus
 * @property {{ pending: number, stalePending: number, oldestPendingAt: string | null, failed: number }} outbox
 * @property {{ job: string, lastBeatAt: string | null }} heartbeat
 * @property {string[]} refusedInvoices numbers of tax invoices with no PDF: the snapshot lacks a required tax field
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
  const refusedInvoices = Array.isArray(row?.refused_invoices) ? row.refused_invoices.map(String) : [];
  if (refusedInvoices.length > 0) {
    warnings.push({
      code: 'INVOICE_RENDER_REFUSED',
      message:
        refusedInvoices.length === 1
          ? `Tax invoice ${refusedInvoices[0]} has no PDF: a required tax field is missing. The buyer has not been sent it.`
          : `Tax invoices ${refusedInvoices.join(', ')} have no PDF: a required tax field is missing. The buyers have not been sent them.`,
    });
  }

  return {
    outbox,
    heartbeat: { job: DRAIN_JOB, lastBeatAt },
    refusedInvoices,
    warnings,
    checkedAt: new Date(now).toISOString(),
  };
}

/** @type {Hono<import('../../lib/env.js').AppEnv>} */
const routes = new Hono();

routes.get('/ops-status', async (c) => {
  const { data, error } = await c.var.db.rpc('admin_ops_status');
  if (error) throwDbError(error);
  return json(buildOpsStatus(data), 200, { 'cache-control': 'no-store' });
});

export default routes;
