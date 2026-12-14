// Console job status panel (F0-REQ-10, F0-REQ-27): each state of
// /api/admin/ops-status, with times in SAST whatever the device zone (TZ=UTC here).
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import axe from 'axe-core';
import OpsStatus from './OpsStatus.jsx';
import { formatSast, OPS_STATUS_PATH } from './opsStatusFormat.js';
import App from './App.jsx';
import { fakeAuthClient, meBody, SESSION } from '../testAuth.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

HTMLCanvasElement.prototype.getContext = () => null;

const jsonResponse = (body, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));

/** OpsStatus with a fixed session token (inside the console it comes from AuthProvider). */
const Ops = (props) => <OpsStatus getAccessToken={async () => 'access-token'} {...props} />;

const status = (overrides = {}) => ({
  outbox: { pending: 0, stalePending: 0, oldestPendingAt: null, failed: 0 },
  heartbeat: { job: 'outbox-drain', lastBeatAt: '2027-03-14T07:00:00Z' },
  warnings: [],
  checkedAt: '2027-03-14T07:00:30Z',
  ...overrides,
});

describe('OpsStatus', () => {
  it('shows a spinner while loading, then a success badge when there are no warnings', async () => {
    let resolve;
    const fetchImpl = vi.fn(() => new Promise((r) => (resolve = r)));
    render(<Ops fetchImpl={fetchImpl} />);
    expect(screen.getByRole('status').textContent).toContain('Checking job status');
    await waitFor(() => expect(fetchImpl).toHaveBeenCalledWith(OPS_STATUS_PATH, expect.objectContaining({ credentials: 'same-origin' })));
    expect(fetchImpl.mock.calls[0][1].headers.get('authorization')).toBe('Bearer access-token');

    resolve(await jsonResponse(status()));
    expect(await screen.findByText('Email sending is running normally')).toBeTruthy();
    // 07:00 UTC is 09:00 SAST
    expect(screen.getByText(/Email sender last ran 14 Mar 2027, 09:00 SAST\./)).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says job status is for admins on 403 (event team and finance, E01-REQ-13)', async () => {
    render(<Ops fetchImpl={() => jsonResponse({ error: { code: 'FORBIDDEN', message: 'x' } }, 403)} />);
    const alert = await screen.findByText('Job status is shown to admins only.');
    expect(alert.closest('[role="status"]').className).toContain('bg-status-info-bg');
  });

  it('shows the Access sign-in hint on 401', async () => {
    render(<Ops fetchImpl={() => jsonResponse({ error: { code: 'UNAUTHORIZED', message: 'x' } }, 401)} />);
    const alert = await screen.findByText('Sign in through Cloudflare Access to see job status.');
    expect(alert.closest('[role="status"]').className).toContain('bg-status-info-bg');
  });

  it.each([
    ['a 500', () => jsonResponse({ error: { code: 'INTERNAL', message: 'x' } }, 500)],
    ['a network error', () => Promise.reject(new TypeError('offline'))],
  ])('shows an info alert for %s', async (_label, fetchImpl) => {
    render(<Ops fetchImpl={fetchImpl} />);
    const alert = await screen.findByText(/Job status is not available right now/);
    expect(alert.closest('[role="status"]').className).toContain('bg-status-info-bg');
  });

  it('shows one warning alert per warning (stale outbox, stale heartbeat)', async () => {
    const warnings = [
      { code: 'OUTBOX_STALE', message: '2 emails have waited more than 15 minutes to send.' },
      { code: 'HEARTBEAT_STALE', message: 'The email sender has not run for over an hour.' },
    ];
    const { container } = render(
      <Ops fetchImpl={() => jsonResponse(status({ warnings, outbox: { pending: 2, stalePending: 2, oldestPendingAt: null, failed: 0 } }))} />
    );
    for (const w of warnings) {
      const el = await screen.findByText(w.message);
      const alert = el.closest('[data-code]');
      expect(alert.getAttribute('data-code')).toBe(w.code);
      expect(alert.className).toContain('bg-status-warning-bg');
    }
    expect(screen.queryByText('Email sending is running normally')).toBeNull();
    expect(screen.getByText(/2 waiting to send\./)).toBeTruthy();

    const result = await axe.run(container, { rules: { 'color-contrast': { enabled: false }, region: { enabled: false } } });
    expect(result.violations.map((v) => v.id)).toEqual([]);
  });

  it('says so when the sender has never run', async () => {
    const warnings = [{ code: 'HEARTBEAT_STALE', message: 'The email sender has never run.' }];
    render(<Ops fetchImpl={() => jsonResponse(status({ warnings, heartbeat: { job: 'outbox-drain', lastBeatAt: null } }))} />);
    expect(await screen.findByText('The email sender has never run.')).toBeTruthy();
    expect(screen.getByText('The email sender has not run yet.')).toBeTruthy();
  });
});

describe('OpsStatus on the GitHub Pages preview', () => {
  it('does not call the API', async () => {
    const original = window.location;
    Object.defineProperty(window, 'location', { configurable: true, value: { ...original, hostname: 'afrilink.github.io' } });
    try {
      const fetchImpl = vi.fn(() => jsonResponse(status()));
      render(<Ops fetchImpl={fetchImpl} />);
      await new Promise((r) => setTimeout(r, 0));
      expect(fetchImpl).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(window, 'location', { configurable: true, value: original });
    }
  });
});

describe('formatSast', () => {
  it('formats in Africa/Johannesburg whatever the device zone', () => {
    expect(new Date().getTimezoneOffset()).toBe(0); // the UI config forces TZ=UTC
    expect(formatSast('2027-12-31T22:30:00Z')).toMatch(/^0?1 Jan 2028, 00:30 SAST$/); // ICU may pad the day
    expect(formatSast(null)).toBeNull();
    expect(formatSast('not a date')).toBeNull();
  });
});

describe('console App', () => {
  it('renders the job status panel for signed-in staff, with their bearer token', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url) => (url === '/api/me' ? jsonResponse(meBody({ roles: [{ role: 'admin', eventId: null }], access: { console: true, checkin: true, admin: true } })) : jsonResponse(status())))
    );
    render(<App authClient={fakeAuthClient({ session: SESSION })} navigate={vi.fn()} />);
    expect(screen.getByRole('heading', { name: 'Afrilink event console' })).toBeTruthy();
    expect(await screen.findByRole('heading', { name: 'Job status' })).toBeTruthy();
    expect(await screen.findByText('Email sending is running normally')).toBeTruthy();
    const call = fetch.mock.calls.find((c) => c[0] === OPS_STATUS_PATH);
    expect(call[1].headers.get('authorization')).toBe(`Bearer ${SESSION.access_token}`);
    expect(screen.getByRole('link', { name: 'My tickets' }).getAttribute('href')).toBe('/account/');
  });
});
