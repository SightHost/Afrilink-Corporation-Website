// Account screens (E01-REQ-15, 16, 19; INV-9, INV-13, INV-14, INV-15):
// My Tickets with QR codes (void absent), ticket detail (void → no QR), 403
// copy, the offline copy, profile save / validation / 403, sign-out clears
// the saved copy, the sidebar shell (active item, booker group, drawer), and
// axe on each screen.
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import axe from 'axe-core';
import App from './App.jsx';
import { cacheKey } from './ticketCache.js';
import { fakeAuthClient, jsonResponse, meBody } from '../testAuth.js';

HTMLCanvasElement.prototype.getContext = () => null;

const USER_ID = 'bbbbbbbb-0000-4000-8000-000000000001';
const SESSION = { access_token: 'header.payload.signature', refresh_token: 'r', user: { id: USER_ID, email: 'naledi@example.com' } };
const T1 = 'eeeeeeee-0000-4000-8000-000000000001';
const T2 = '33333333-3333-4333-8333-333333333333';
const VOID = 'eeeeeeee-0000-4000-8000-000000000002';

const event = { title: 'Afrilink Summit 2027', startsAt: '2027-03-14T07:00:00Z', endsAt: null, venue: 'Sandton Convention Centre', city: 'Johannesburg' };
const ticket = (id, state = 'active') => ({ id, state, holderName: 'Naledi Dube', checkedInAt: null, ticketType: 'Delegate', event });

const axeClean = async (node) => {
  const result = await axe.run(node, { rules: { 'color-contrast': { enabled: false }, region: { enabled: false } } });
  return result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
};

/**
 * Route fetch by method + path. A value is a body (200), `{ status, body }`,
 * or 'NETWORK' (the request throws).
 * @param {Record<string, any>} routes
 */
function stubApi(routes) {
  const f = vi.fn(async (url, init = {}) => {
    const key = `${init.method ?? 'GET'} ${String(url)}`;
    const hit = key in routes ? routes[key] : `GET /api/me` === key ? meBody() : undefined;
    if (hit === undefined) throw new Error(`unexpected fetch ${key}`);
    const value = typeof hit === 'function' ? hit(init) : hit;
    if (value === 'NETWORK') throw new TypeError('Failed to fetch');
    if (value && typeof value === 'object' && 'status' in value && 'body' in value) return jsonResponse(value.body, value.status);
    return jsonResponse(value);
  });
  vi.stubGlobal('fetch', f);
  return f;
}

const open = (path, { session = SESSION, navigate = vi.fn() } = {}) => {
  window.history.replaceState({}, '', path);
  const client = fakeAuthClient({ session });
  return { ...render(<App authClient={client} navigate={navigate} />), client, navigate };
};

beforeEach(() => window.localStorage.clear());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState({}, '', '/');
});

describe('My Tickets (E01-REQ-15)', () => {
  it('shows each ticket with its QR code, SAST date and an Open ticket link; axe clean', async () => {
    stubApi({ 'GET /api/me/tickets': { tickets: [ticket(T1), ticket(T2, 'checked_in')] } });
    const { container } = open('/account/');
    const list = await screen.findByRole('list', { name: 'Your tickets' });
    const passes = within(list).getAllByRole('article');
    expect(passes).toHaveLength(2);
    expect(within(passes[0]).getByRole('img', { name: `QR code for ticket ${T1}` }).getAttribute('data-qr-value')).toBe(`AFRILINK-TICKET:${T1}`);
    expect(within(passes[1]).getByText('Checked in')).toBeTruthy();
    expect(within(passes[0]).getAllByText('Sunday, 14 March 2027, 09:00 SAST')).toHaveLength(1);
    const openLink = within(passes[0]).getByRole('link', { name: /Open ticket/ });
    expect(openLink.getAttribute('href')).toBe(`/account/tickets/${T1}`);
    expect(screen.queryByText(VOID)).toBeNull();
    expect(await axeClean(container)).toEqual([]);
  });

  it('shows the empty state when there are no tickets', async () => {
    stubApi({ 'GET /api/me/tickets': { tickets: [] } });
    const { container } = open('/account/');
    expect(await screen.findByRole('heading', { name: 'No tickets yet.' })).toBeTruthy();
    expect(screen.getByText('Tickets you buy, or that a company books for you, appear here.')).toBeTruthy();
    expect(await axeClean(container)).toEqual([]);
  });

  it('saves the list, and offline shows the saved copy under the offline Alert (INV-14)', async () => {
    stubApi({ 'GET /api/me/tickets': { tickets: [ticket(T1)] } });
    open('/account/');
    expect(await screen.findByRole('img', { name: `QR code for ticket ${T1}` })).toBeTruthy();
    expect(JSON.parse(window.localStorage.getItem(cacheKey(USER_ID))).tickets[0].id).toBe(T1);
    cleanup();

    // No connection at all: /api/me and the list both fail
    stubApi({ 'GET /api/me': 'NETWORK', 'GET /api/me/tickets': 'NETWORK' });
    const { container } = open('/account/');
    expect(await screen.findByText("You're offline. Your tickets below are the last saved copy.")).toBeTruthy();
    expect(screen.getByRole('img', { name: `QR code for ticket ${T1}` })).toBeTruthy();
    expect(await axeClean(container)).toEqual([]);
  });

  it('offline with no saved copy shows an error with a retry', async () => {
    const f = stubApi({ 'GET /api/me': 'NETWORK', 'GET /api/me/tickets': 'NETWORK' });
    open('/account/');
    expect(await screen.findByText("We couldn't load your tickets.")).toBeTruthy();
    expect(screen.getByText(/no saved copy/)).toBeTruthy();
    const before = f.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(f.mock.calls.length).toBeGreaterThan(before));
  });

  it('opening a ticket navigates in the app (no page load) to the detail', async () => {
    stubApi({ 'GET /api/me/tickets': { tickets: [ticket(T1)] }, [`GET /api/me/tickets/${T1}`]: { ticket: ticket(T1) } });
    open('/account/');
    fireEvent.click(await screen.findByRole('link', { name: /Open ticket/ }));
    expect(await screen.findByRole('heading', { name: 'Your ticket', level: 1 })).toBeTruthy();
    expect(window.location.pathname).toBe(`/account/tickets/${T1}`);
  });
});

describe('Ticket detail (E01-REQ-16)', () => {
  it('shows a printable pass with Print ticket and Back to my tickets; axe clean', async () => {
    stubApi({ [`GET /api/me/tickets/${T1}`]: { ticket: ticket(T1) } });
    const { container } = open(`/account/tickets/${T1}`);
    expect(await screen.findByRole('img', { name: `QR code for ticket ${T1}` })).toBeTruthy();
    window.print = vi.fn();
    fireEvent.click(screen.getByRole('button', { name: 'Print ticket' }));
    expect(window.print).toHaveBeenCalled();
    expect(screen.getByRole('link', { name: 'Back to my tickets' }).getAttribute('href')).toBe('/account/');
    expect(await axeClean(container)).toEqual([]);
  });

  it('a void ticket shows no QR code and says so', async () => {
    stubApi({ [`GET /api/me/tickets/${VOID}`]: { ticket: ticket(VOID, 'void') } });
    open(`/account/tickets/${VOID}`);
    expect(await screen.findByText('This ticket is void.')).toBeTruthy();
    expect(screen.queryByRole('img', { name: /QR code/ })).toBeNull();
    expect(screen.getByText('Void')).toBeTruthy();
  });

  it('403 → "This ticket isn\'t on your account." with a link back; axe clean', async () => {
    stubApi({ [`GET /api/me/tickets/${T2}`]: { status: 403, body: { error: { code: 'FORBIDDEN', message: "This ticket isn't on your account." } } } });
    const { container } = open(`/account/tickets/${T2}`);
    expect(await screen.findByText("This ticket isn't on your account.")).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Back to my tickets' })).toBeTruthy();
    expect(screen.queryByRole('img', { name: /QR code/ })).toBeNull();
    expect(await axeClean(container)).toEqual([]);
  });

  it('offline falls back to the saved ticket', async () => {
    window.localStorage.setItem(cacheKey(USER_ID), JSON.stringify({ savedAt: '2027-03-13T10:00:00Z', tickets: [ticket(T1)] }));
    stubApi({ 'GET /api/me': 'NETWORK', [`GET /api/me/tickets/${T1}`]: 'NETWORK' });
    open(`/account/tickets/${T1}`);
    expect(await screen.findByText("You're offline. Your tickets below are the last saved copy.")).toBeTruthy();
    expect(screen.getByRole('img', { name: `QR code for ticket ${T1}` })).toBeTruthy();
  });
});

describe('Profile (E01-REQ-19)', () => {
  const PROFILE = { email: 'naledi@example.com', firstName: 'Naledi', lastName: 'Dube', phone: null, jobTitle: null, company: null };

  it('shows labelled fields with autocomplete and the read-only email; axe clean', async () => {
    stubApi({ 'GET /api/me/profile': { profile: PROFILE } });
    const { container } = open('/account/profile');
    const first = await screen.findByLabelText('First name');
    expect(first.getAttribute('autocomplete')).toBe('given-name');
    expect(screen.getByLabelText('Last name').getAttribute('autocomplete')).toBe('family-name');
    expect(screen.getByLabelText('Phone (optional)').getAttribute('type')).toBe('tel');
    expect(screen.getByLabelText('Phone (optional)').getAttribute('autocomplete')).toBe('tel');
    expect(screen.getByLabelText('Job title (optional)').getAttribute('autocomplete')).toBe('organization-title');
    expect(screen.getByLabelText('Company (optional)').getAttribute('autocomplete')).toBe('organization');
    expect(screen.queryByLabelText(/Email/)).toBeNull();
    expect(screen.getAllByText('naledi@example.com').length).toBeGreaterThan(0);
    expect(screen.getByText('To change your email address, contact the Afrilink events team.')).toBeTruthy();
    expect(await axeClean(container)).toEqual([]);
  });

  it('saves the details (no email in the body) and confirms', async () => {
    const f = stubApi({
      'GET /api/me/profile': { profile: PROFILE },
      'PUT /api/me/profile': (init) => ({ profile: { ...PROFILE, ...JSON.parse(init.body) } }),
    });
    open('/account/profile');
    fireEvent.change(await screen.findByLabelText('Job title (optional)'), { target: { value: 'Project manager' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save details' }));
    });
    expect(await screen.findByText('Your details are saved.')).toBeTruthy();
    const put = f.mock.calls.find((c) => c[1]?.method === 'PUT');
    expect(JSON.parse(put[1].body)).toEqual({ firstName: 'Naledi', lastName: 'Dube', phone: '', jobTitle: 'Project manager', company: '' });
    expect(put[1].headers.get('authorization')).toBe(`Bearer ${SESSION.access_token}`);
  });

  it('explains missing names and a bad phone in text, without calling the API', async () => {
    const f = stubApi({ 'GET /api/me/profile': { profile: PROFILE } });
    const { container } = open('/account/profile');
    fireEvent.change(await screen.findByLabelText('First name'), { target: { value: '  ' } });
    fireEvent.change(screen.getByLabelText('Phone (optional)'), { target: { value: 'call me' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save details' }));
    expect(await screen.findByText('Enter your first name.')).toBeTruthy();
    expect(screen.getByText(/Use digits, spaces/)).toBeTruthy();
    expect(screen.getByLabelText('First name').getAttribute('aria-invalid')).toBe('true');
    expect(f.mock.calls.some((c) => c[1]?.method === 'PUT')).toBe(false);
    expect(await axeClean(container)).toEqual([]);
  });

  it('shows the server\'s INVALID_DETAILS message', async () => {
    stubApi({
      'GET /api/me/profile': { profile: PROFILE },
      'PUT /api/me/profile': { status: 400, body: { error: { code: 'INVALID_DETAILS', message: 'Check your details.' } } },
    });
    open('/account/profile');
    await screen.findByLabelText('First name');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save details' }));
    });
    expect(await screen.findByText('Check your details.')).toBeTruthy();
  });

  it('no delegate record yet → a plain note instead of the form', async () => {
    stubApi({ 'GET /api/me/profile': { profile: null } });
    open('/account/profile');
    expect(await screen.findByText('Your details appear here after your first booking.')).toBeTruthy();
    expect(screen.queryByLabelText('First name')).toBeNull();
  });

  it('a 403 on save says the details appear after the first booking', async () => {
    stubApi({
      'GET /api/me/profile': { profile: PROFILE },
      'PUT /api/me/profile': { status: 403, body: { error: { code: 'FORBIDDEN', message: 'x' } } },
    });
    open('/account/profile');
    await screen.findByLabelText('First name');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save details' }));
    });
    expect(await screen.findByText('Your details appear here after your first booking.')).toBeTruthy();
  });
});

describe('Sidebar shell and sign-out', () => {
  it('marks the active item with aria-current and shows no Company group for a delegate', async () => {
    stubApi({ 'GET /api/me/profile': { profile: null } });
    open('/account/profile');
    await screen.findByText('Your details appear here after your first booking.');
    const nav = screen.getByRole('navigation', { name: 'Account' });
    expect(within(nav).getByRole('link', { name: 'Profile' }).getAttribute('aria-current')).toBe('page');
    expect(within(nav).getByRole('link', { name: 'My tickets' }).getAttribute('aria-current')).toBeNull();
    expect(within(nav).getByRole('link', { name: 'Orders' }).getAttribute('href')).toBe('/account/orders');
    expect(within(nav).queryByText('Company')).toBeNull();
    expect(screen.getByRole('link', { name: 'Back to afrilinkcorp.co.za' }).getAttribute('href')).toBe('/');
  });

  it('shows the Company group to a company booker, and the Orders placeholder', async () => {
    stubApi({ 'GET /api/me': meBody({ roles: [{ role: 'company_booker', eventId: null }] }) });
    const { container } = open('/account/orders');
    expect(await screen.findByRole('heading', { name: 'Your orders appear here.' })).toBeTruthy();
    const nav = screen.getByRole('navigation', { name: 'Account' });
    const group = within(nav).getByRole('list', { name: 'Company' });
    expect(within(group).getByRole('link', { name: 'Company' }).getAttribute('href')).toBe('/account/company');
    expect(within(nav).getByRole('link', { name: 'Bookings' }).getAttribute('href')).toBe('/account/company/bookings');
    expect(within(nav).getByRole('link', { name: 'Orders' }).getAttribute('aria-current')).toBe('page');
    expect(await axeClean(container)).toEqual([]);
  });

  it('the Menu button opens the sidebar in a drawer, and Close menu / Esc close it', async () => {
    stubApi({ 'GET /api/me/tickets': { tickets: [] } });
    open('/account/');
    await screen.findByRole('heading', { name: 'No tickets yet.' });
    const menu = screen.getByRole('button', { name: 'Menu' });
    expect(menu.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(menu);
    const drawer = await screen.findByRole('dialog', { name: 'Menu' });
    expect(within(drawer).getByRole('navigation', { name: 'Account' })).toBeTruthy();
    expect(await axeClean(drawer)).toEqual([]);
    fireEvent.click(within(drawer).getByRole('button', { name: 'Close menu' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    const again = await screen.findByRole('dialog', { name: 'Menu' });
    fireEvent.keyDown(again, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('staff see the console link in the account menu; sign-out clears every saved ticket copy', async () => {
    window.localStorage.setItem('afrilink-my-tickets:v1:someone-else', '{"tickets":[]}');
    window.localStorage.setItem('unrelated', 'keep');
    stubApi({
      'GET /api/me': meBody({ access: { console: true, checkin: false, admin: false } }),
      'GET /api/me/tickets': { tickets: [ticket(T1)] },
    });
    const { client, navigate } = open('/account/');
    await screen.findByRole('img', { name: `QR code for ticket ${T1}` });
    expect(window.localStorage.getItem(cacheKey(USER_ID))).not.toBeNull();
    const nav = screen.getAllByText('Organiser console')[0].closest('a');
    expect(nav.getAttribute('href')).toBe('/admin/');
    expect(screen.queryByText('Check-in')).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    });
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/account/sign-in'));
    expect(client.auth.signOut).toHaveBeenCalled();
    expect(window.localStorage.getItem(cacheKey(USER_ID))).toBeNull();
    expect(window.localStorage.getItem('afrilink-my-tickets:v1:someone-else')).toBeNull();
    expect(window.localStorage.getItem('unrelated')).toBe('keep');
  });

  it('a session that ends any other way (signed-out status) also clears the saved copy', async () => {
    window.localStorage.setItem(cacheKey(USER_ID), JSON.stringify({ savedAt: 'x', tickets: [ticket(T1)] }));
    window.localStorage.setItem('unrelated', 'keep');
    stubApi({ 'GET /api/me': { status: 401, body: { error: { code: 'UNAUTHENTICATED', message: 'Sign in to continue.' } } } });
    const { navigate } = open('/account/');
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/account/sign-in?next=%2Faccount%2F'));
    expect(window.localStorage.getItem(cacheKey(USER_ID))).toBeNull();
    expect(window.localStorage.getItem('unrelated')).toBe('keep');
  });
});
