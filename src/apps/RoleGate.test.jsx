// RoleGate (E01-REQ-13): every branch, and no app data before access is known.
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import axe from 'axe-core';
import AuthProvider from '../lib/auth/AuthProvider.jsx';
import RoleGate from './RoleGate.jsx';
import ConsoleApp from './console/App.jsx';
import CheckinApp from './checkin/App.jsx';
import { fakeAuthClient, jsonResponse, meBody, SESSION } from './testAuth.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState({}, '', '/');
});

HTMLCanvasElement.prototype.getContext = () => null;

const STAFF = { console: true, checkin: true, admin: false };
const CHECKIN = { console: false, checkin: true, admin: false };
const NONE = { console: false, checkin: false, admin: false };

/** @param {{ need: any, session?: any, me?: any, meStatus?: number, redirect?: any }} o */
function gate({ need, session = SESSION, me = meBody(), meStatus = 200, redirect = vi.fn() }) {
  vi.stubGlobal('fetch', vi.fn(() => jsonResponse(meStatus === 200 ? me : { error: { code: 'UNAUTHENTICATED', message: 'x' } }, meStatus)));
  const utils = render(
    <AuthProvider client={fakeAuthClient({ session })}>
      <RoleGate need={need} redirect={redirect}>
        <p>Secret app content</p>
      </RoleGate>
    </AuthProvider>
  );
  return { ...utils, redirect };
}

describe('RoleGate', () => {
  it('shows a loading status first and no content', () => {
    gate({ need: 'console', me: meBody({ access: STAFF }) });
    expect(screen.getByRole('status').textContent).toContain('Checking your sign-in');
    expect(screen.queryByText('Secret app content')).toBeNull();
  });

  it('sends a signed-out visitor to sign-in with the current path as next', async () => {
    window.history.replaceState({}, '', '/admin/events?tab=1');
    const { redirect } = gate({ need: 'console', session: null });
    await waitFor(() => expect(redirect).toHaveBeenCalledWith('/account/sign-in?next=%2Fadmin%2Fevents%3Ftab%3D1'));
    expect(screen.queryByText('Secret app content')).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('treats a 401 from /api/me (expired or revoked session) as signed out', async () => {
    window.history.replaceState({}, '', '/checkin/');
    const { redirect } = gate({ need: 'checkin', meStatus: 401 });
    await waitFor(() => expect(redirect).toHaveBeenCalledWith('/account/sign-in?next=%2Fcheckin%2F'));
  });

  it('shows an error with a retry when /api/me fails', async () => {
    gate({ need: 'signed-in', meStatus: 500 });
    expect(await screen.findByText("We couldn't check your sign-in.")).toBeTruthy();
    fetch.mockImplementation(() => jsonResponse(meBody()));
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Secret app content')).toBeTruthy();
  });

  it.each([
    ['signed-in', NONE],
    ['console', STAFF],
    ['checkin', CHECKIN],
    ['checkin', STAFF],
  ])('shows the app for need=%s with access %j', async (need, access) => {
    gate({ need, me: meBody({ access }) });
    expect(await screen.findByText('Secret app content')).toBeTruthy();
  });

  it.each([
    ['console', NONE, 'This page is for the Afrilink event team.'],
    ['console', CHECKIN, 'This page is for the Afrilink event team.'],
    ['checkin', NONE, 'This page is for Afrilink check-in staff.'],
  ])('refuses need=%s with access %j, with a link home and no content', async (need, access, message) => {
    const { container } = gate({ need, me: meBody({ access }) });
    expect(await screen.findByText(message)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Go to your account' }).getAttribute('href')).toBe('/account/');
    expect(screen.queryByText('Secret app content')).toBeNull();
    const result = await axe.run(container, { rules: { 'color-contrast': { enabled: false }, region: { enabled: false } } });
    expect(result.violations.map((v) => v.id)).toEqual([]);
  });
});

describe('RoleGate offline (AuthProvider cannot reach /api/me)', () => {
  /** @param {any} need */
  const offlineGate = (need) => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))));
    return render(
      <AuthProvider client={fakeAuthClient({ session: { ...SESSION, user: { id: 'u', email: 'naledi@example.com' } } })}>
        <RoleGate need={need} redirect={vi.fn()}>
          <p>Secret app content</p>
        </RoleGate>
      </AuthProvider>
    );
  };

  it('lets a signed-in app carry on with the session user', async () => {
    offlineGate('signed-in');
    expect(await screen.findByText('Secret app content')).toBeTruthy();
  });

  it.each(['console', 'checkin'])('treats offline as the error state for need=%s', async (need) => {
    offlineGate(need);
    expect(await screen.findByText("We couldn't check your sign-in.")).toBeTruthy();
    expect(screen.queryByText('Secret app content')).toBeNull();
  });
});

describe('console and check-in apps are gated', () => {
  it('console: a delegate sees the refusal and the ops-status API is never called', async () => {
    vi.stubGlobal('fetch', vi.fn(() => jsonResponse(meBody({ roles: [{ role: 'delegate', eventId: null }] }))));
    render(<ConsoleApp authClient={fakeAuthClient({ session: SESSION })} navigate={vi.fn()} />);
    expect(await screen.findByText('This page is for the Afrilink event team.')).toBeTruthy();
    expect(fetch.mock.calls.map((c) => c[0])).toEqual(['/api/me']);
  });

  it('console: signed out → sign-in with next=/admin/', async () => {
    window.history.replaceState({}, '', '/admin/');
    const navigate = vi.fn();
    render(<ConsoleApp authClient={fakeAuthClient()} navigate={navigate} />);
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/account/sign-in?next=%2Fadmin%2F'));
  });

  it('check-in: check-in staff get the app; a delegate does not', async () => {
    vi.stubGlobal('fetch', vi.fn(() => jsonResponse(meBody({ roles: [{ role: 'checkin_staff', eventId: 5 }], access: CHECKIN }))));
    render(<CheckinApp authClient={fakeAuthClient({ session: SESSION })} navigate={vi.fn()} />);
    expect(await screen.findByText(/Ticket scanning for your events/)).toBeTruthy();
    cleanup();
    vi.stubGlobal('fetch', vi.fn(() => jsonResponse(meBody())));
    render(<CheckinApp authClient={fakeAuthClient({ session: SESSION })} navigate={vi.fn()} />);
    expect(await screen.findByText('This page is for Afrilink check-in staff.')).toBeTruthy();
  });
});
