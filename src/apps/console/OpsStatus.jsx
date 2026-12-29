// @ts-check
// Job status panel for the event console (F0-REQ-10, F0-REQ-27, AD-28):
// reads /api/admin/ops-status (Cloudflare Access, then the signed-in staff
// session; admins only, E01-REQ-13) and shows a warning for a stale email
// outbox, failed emails, or a drain that has not run for over an hour.
// Built only from src/ui (INV-13); times in SAST (INV-15).
import React, { useEffect, useState } from 'react';
import { Alert, Badge, Spinner } from '../../ui/index.js';
import { apiFetch, ApiError } from '../../lib/api/client.js';
import { useOptionalAuth } from '../../lib/auth/useAuth.js';
import { formatSast, OPS_STATUS_PATH } from './opsStatusFormat.js';

/**
 * Response of GET /api/admin/ops-status (worker/routes/admin/ops-status.js).
 * @typedef {object} OpsStatusData
 * @property {{ pending: number, stalePending: number, oldestPendingAt: string | null, failed: number }} outbox
 * @property {{ job: string, lastBeatAt: string | null }} heartbeat
 * @property {Array<{ code: string, message: string }>} warnings
 * @property {string} checkedAt
 */

/**
 * @typedef {{ state: 'loading' }
 *   | { state: 'unauthorized' }
 *   | { state: 'forbidden' }
 *   | { state: 'error' }
 *   | { state: 'ready', data: OpsStatusData }} OpsState
 */

/** The jobs beat every minute; the panel re-reads at the same pace. */
const REFRESH_MS = 60_000;

/**
 * @param {{ fetchImpl?: typeof fetch, getAccessToken?: () => Promise<string | null> }} [props]
 *   injectable for tests; inside the console the session comes from AuthProvider
 */
export default function OpsStatus({ fetchImpl, getAccessToken } = {}) {
  /** @type {[OpsState, (s: OpsState) => void]} */
  const [status, setStatus] = useState(/** @type {OpsState} */ ({ state: 'loading' }));
  const auth = useOptionalAuth();
  const tokenGetter = getAccessToken ?? auth?.getAccessToken;

  useEffect(() => {
    // The GitHub Pages preview has no Worker (PortalShell hides this panel there)
    if (typeof window !== 'undefined' && window.location.hostname.endsWith('.github.io')) return undefined;
    let live = true;
    const load = () =>
      apiFetch(OPS_STATUS_PATH, {}, { fetchImpl, ...(tokenGetter ? { getAccessToken: tokenGetter } : {}) })
        .then((data) => {
          if (live) setStatus({ state: 'ready', data });
        })
        .catch((err) => {
          if (!live) return;
          if (err instanceof ApiError && err.status === 403) setStatus({ state: 'forbidden' });
          else if (err instanceof ApiError && err.status === 401) setStatus({ state: 'unauthorized' });
          else setStatus({ state: 'error' });
        });
    load();
    // Refresh while the tab stays open, so a warning that appears later is shown (F0-REQ-27)
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [fetchImpl, tokenGetter]);

  return (
    <section aria-labelledby="ops-status-title" className="mt-6 text-left">
      <h2 id="ops-status-title" className="text-title-sm text-text">
        Job status
      </h2>
      <div className="mt-3 space-y-3">
        <OpsStatusBody status={status} />
      </div>
    </section>
  );
}

/** @param {{ status: OpsState }} props */
function OpsStatusBody({ status }) {
  if (status.state === 'loading') return <Spinner label="Checking job status" />;
  if (status.state === 'unauthorized') {
    return <Alert tone="info">Sign in through Cloudflare Access to see job status.</Alert>;
  }
  if (status.state === 'forbidden') {
    return <Alert tone="info">Job status is shown to admins only.</Alert>;
  }
  if (status.state === 'error') {
    return <Alert tone="info">Job status is not available right now. Try again in a minute.</Alert>;
  }

  const { data } = status;
  const lastBeat = formatSast(data.heartbeat?.lastBeatAt);
  return (
    <>
      {data.warnings.length === 0 ? (
        <Badge tone="success" dot>
          Email sending is running normally
        </Badge>
      ) : (
        data.warnings.map((w) => (
          <Alert key={w.code} tone="warning" data-code={w.code}>
            {w.message}
          </Alert>
        ))
      )}
      <p className="text-body-sm text-text-secondary">
        {lastBeat ? `Email sender last ran ${lastBeat}.` : 'The email sender has not run yet.'}
        {data.outbox.pending > 0 ? ` ${data.outbox.pending} waiting to send.` : ''}
      </p>
    </>
  );
}
