// @ts-check
// Job status panel for the event console (F0-REQ-10, F0-REQ-27, AD-28):
// reads /api/admin/ops-status (behind Cloudflare Access) and shows a warning
// for a stale email outbox, failed emails, or a drain that has not run for
// over an hour. Built only from src/ui (INV-13); times in SAST (INV-15).
import React, { useEffect, useState } from 'react';
import { Alert, Badge, Spinner } from '../../ui/index.js';
import { withBase } from '../../lib/paths';
import { formatSast, OPS_STATUS_PATH } from './opsStatusFormat.js';

/**
 * Response of GET /api/admin/ops-status (worker/jobs/status.js).
 * @typedef {object} OpsStatusData
 * @property {{ pending: number, stalePending: number, oldestPendingAt: string | null, failed: number }} outbox
 * @property {{ job: string, lastBeatAt: string | null }} heartbeat
 * @property {Array<{ code: string, message: string }>} warnings
 * @property {string} checkedAt
 */

/**
 * @typedef {{ state: 'loading' }
 *   | { state: 'unauthorized' }
 *   | { state: 'error' }
 *   | { state: 'ready', data: OpsStatusData }} OpsState
 */

/**
 * @param {{ fetchImpl?: typeof fetch }} [props] fetch is injectable for tests
 */
export default function OpsStatus({ fetchImpl } = {}) {
  /** @type {[OpsState, (s: OpsState) => void]} */
  const [status, setStatus] = useState(/** @type {OpsState} */ ({ state: 'loading' }));

  useEffect(() => {
    // The GitHub Pages preview has no Worker (PortalShell hides this panel there)
    if (typeof window !== 'undefined' && window.location.hostname.endsWith('.github.io')) return undefined;
    let live = true;
    const doFetch = fetchImpl ?? fetch;
    doFetch(withBase(OPS_STATUS_PATH), { headers: { accept: 'application/json' }, credentials: 'same-origin' })
      .then(async (res) => {
        if (!live) return;
        if (res.status === 401 || res.status === 403) return setStatus({ state: 'unauthorized' });
        if (!res.ok) return setStatus({ state: 'error' });
        const data = await res.json();
        if (live) setStatus({ state: 'ready', data });
      })
      .catch(() => {
        if (live) setStatus({ state: 'error' });
      });
    return () => {
      live = false;
    };
  }, [fetchImpl]);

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
