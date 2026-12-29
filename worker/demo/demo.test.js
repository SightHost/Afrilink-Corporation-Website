// Client demo (docs/DEMO.md): the switch's safety, the demo sign-in, the
// fixture-backed API and the demo checkout. Real mode is checked too: no demo
// behaviour without DEMO_MODE "1", or on afrilinkcorp.co.za.
import { beforeEach, describe, expect, it } from 'vitest';
import { SignJWT } from 'jose';
import worker from '../index.js';
import { isDemoRequest, isProductionHost, DEMO_HEADER } from './gate.js';
import { DEMO_CODE, verifyDemoToken } from './auth.js';
import { DEMO_ACCOUNTS, DEMO_EVENT_ID, DEMO_USERS, PAST_EVENT_ID, createDemoData, vatOf } from './fixtures.js';
import { resetDemoData } from './store.js';
import { RIBBON_ID } from './html.js';
import { accessToken, bearer, createBackend, env, USERS } from '../test/fake-backend.js';
import { makeCtx, run } from '../test/helpers.js';

const DEMO = { DEMO_MODE: '1' };

beforeEach(() => {
  resetDemoData();
});

/**
 * Call the Worker in demo mode at any host and return status, headers and body.
 * @param {string} path
 * @param {RequestInit & { host?: string, envOverrides?: Record<string, unknown> }} [init]
 */
async function call(path, { host = 'afrilink-corporation-demo.example.workers.dev', envOverrides = DEMO, ...init } = {}) {
  const res = await worker.fetch(new Request(`https://${host}${path}`, init), { ...env, ...envOverrides }, makeCtx());
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  return { status: res.status, headers: res.headers, text, json };
}

const postJson = (/** @type {string} */ path, /** @type {unknown} */ body, /** @type {Record<string, string>} */ headers = {}) =>
  call(path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });

/** Sign in as a demo account through the same two steps the page uses. */
async function signIn(/** @type {string} */ email) {
  const otp = await postJson('/api/demo/auth/otp', { email });
  expect(otp.status).toBe(200);
  const verify = await postJson('/api/demo/auth/verify', { email, token: DEMO_CODE });
  expect(verify.status).toBe(200);
  return { Authorization: `Bearer ${verify.json.session.access_token}` };
}

const get = (/** @type {string} */ path, /** @type {Record<string, string>} */ headers = {}) => call(path, { headers });

// ---------------------------------------------------------------------------

describe('demo switch (gate.js)', () => {
  it('is on only for DEMO_MODE exactly "1" on a non-production host', () => {
    const url = 'https://afrilink-corporation-demo.x.workers.dev/api/config';
    expect(isDemoRequest({ DEMO_MODE: '1' }, url)).toBe(true);
    expect(isDemoRequest({ DEMO_MODE: '1' }, 'http://localhost:8790/')).toBe(true);
    for (const v of [undefined, '', '0', 'true', 'yes', 1, true]) expect(isDemoRequest({ DEMO_MODE: /** @type {any} */ (v) }, url)).toBe(false);
    expect(isDemoRequest(undefined, url)).toBe(false);
  });

  it('never activates on afrilinkcorp.co.za, www or any subdomain', () => {
    for (const host of ['afrilinkcorp.co.za', 'www.afrilinkcorp.co.za', 'WWW.AfrilinkCorp.co.za', 'demo.afrilinkcorp.co.za', 'afrilinkcorp.co.za.']) {
      expect(isProductionHost(host)).toBe(true);
      expect(isDemoRequest({ DEMO_MODE: '1' }, `https://${host}/api/config`)).toBe(false);
    }
    expect(isProductionHost('afrilinkcorp.co.za.evil.example')).toBe(false);
    expect(isProductionHost('notafrilinkcorp.co.za')).toBe(false);
  });

  it('DEMO_MODE "1" on the production host still serves the real API', async () => {
    const r = await call('/api/config', { host: 'www.afrilinkcorp.co.za' });
    expect(r.status).toBe(200);
    expect(r.json.demo).toBeUndefined();
    expect(r.json.supabaseUrl).toBe(env.SUPABASE_URL);
    expect(r.headers.get(DEMO_HEADER)).toBeNull();
  });

  it('without DEMO_MODE the demo routes do not exist and nothing is marked', async () => {
    const r = await call('/api/demo/auth/otp', { method: 'POST', envOverrides: {}, body: '{}', headers: { 'content-type': 'application/json' } });
    expect(r.status).toBe(404);
    expect(r.headers.get(DEMO_HEADER)).toBeNull();
    const cfg = await call('/api/config', { envOverrides: {} });
    expect(cfg.json).toEqual({ supabaseUrl: env.SUPABASE_URL, supabasePublishableKey: env.SUPABASE_PUBLISHABLE_KEY, turnstileSiteKey: env.TURNSTILE_SITE_KEY });
  });
});

describe('demo sign-in', () => {
  it('/api/config says demo, lists one account per role and never touches Supabase', async () => {
    const b = createBackend();
    const r = await run(worker, b, { method: 'GET', path: '/api/config' }, DEMO);
    expect(r.status).toBe(200);
    expect(r.json.demo.code).toBe('123456');
    expect(r.json.demo.accounts.map((/** @type {any} */ a) => a.email)).toEqual([
      'delegate@demo.afrilink',
      'booker@demo.afrilink',
      'events@demo.afrilink',
      'finance@demo.afrilink',
      'checkin@demo.afrilink',
      'admin@demo.afrilink',
    ]);
    expect(r.json.supabaseUrl).toBe('');
    expect(r.json.turnstileSiteKey).toBe('');
    expect(b.calls).toHaveLength(0);
  });

  it('every demo response carries the demo header', async () => {
    const r = await get('/api/events');
    expect(r.headers.get(DEMO_HEADER)).toBe('sample-data');
    expect(r.headers.get('X-Robots-Tag')).toContain('noindex');
  });

  it('refuses addresses that are not test accounts, and a wrong code', async () => {
    expect((await postJson('/api/demo/auth/otp', { email: 'someone@example.com' })).json.error.code).toBe('NOT_A_DEMO_ACCOUNT');
    expect((await postJson('/api/demo/auth/otp', { email: 'not-an-email' })).status).toBe(400);
    const wrong = await postJson('/api/demo/auth/verify', { email: 'delegate@demo.afrilink', token: '654321' });
    expect(wrong.status).toBe(400);
    expect(wrong.json.error.code).toBe('INVALID_CODE');
  });

  it.each([
    ['delegate@demo.afrilink', ['delegate'], { console: false, checkin: false, admin: false }],
    ['booker@demo.afrilink', ['company_booker', 'delegate'], { console: false, checkin: false, admin: false }],
    ['events@demo.afrilink', ['event_team'], { console: true, checkin: true, admin: false }],
    ['finance@demo.afrilink', ['finance'], { console: true, checkin: false, admin: false }],
    ['checkin@demo.afrilink', ['checkin_staff'], { console: false, checkin: true, admin: false }],
    ['admin@demo.afrilink', ['admin'], { console: true, checkin: true, admin: true }],
  ])('%s signs in with the demo code and /api/me has the role', async (email, roles, access) => {
    const me = await get('/api/me', await signIn(email));
    expect(me.status).toBe(200);
    expect(me.json.user.email).toBe(email);
    expect(me.json.roles.map((/** @type {any} */ r) => r.role)).toEqual(roles);
    expect(me.json.access).toEqual(access);
  });

  it('the check-in account is scoped to the 2027 summit', async () => {
    const me = await get('/api/me', await signIn('checkin@demo.afrilink'));
    expect(me.json.roles).toEqual([{ role: 'checkin_staff', eventId: DEMO_EVENT_ID }]);
  });

  it('the session is an HS256 token signed by this Worker; a forged or Supabase-style token is refused', async () => {
    const headers = await signIn('delegate@demo.afrilink');
    const token = headers.Authorization.slice(7);
    expect(await verifyDemoToken(DEMO, token)).toEqual({ id: DEMO_USERS.delegate.id, email: 'delegate@demo.afrilink' });
    const forged = await new SignJWT({ email: 'admin@demo.afrilink', role: 'authenticated', demo: true })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuer('afrilink-demo')
      .setAudience('afrilink-demo')
      .setSubject(DEMO_USERS.admin.id)
      .setExpirationTime('1h')
      .sign(new TextEncoder().encode('x'.repeat(32)));
    expect((await get('/api/me', { Authorization: `Bearer ${forged}` })).status).toBe(401);
    expect((await get('/api/me', { Authorization: await bearer({ sub: USERS.ADMIN }) })).status).toBe(401);
    expect((await get('/api/me')).status).toBe(401);
  });

  it('a configured DEMO_SIGNING_KEY signs sessions that survive across isolates', async () => {
    const key = { DEMO_SIGNING_KEY: 'k'.repeat(40) };
    const verify = await call('/api/demo/auth/verify', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'admin@demo.afrilink', token: DEMO_CODE }),
      envOverrides: { ...DEMO, ...key },
    });
    expect(await verifyDemoToken(key, verify.json.session.access_token)).toMatchObject({ id: DEMO_USERS.admin.id });
    expect(await verifyDemoToken({}, verify.json.session.access_token)).toBeNull();
  });

  it('real mode refuses a demo session token (requireUser accepts only the Supabase JWKS)', async () => {
    const headers = await signIn('admin@demo.afrilink');
    const b = createBackend();
    const r = await run(worker, b, { method: 'GET', path: '/api/me', headers });
    expect(r.status).toBe(401);
    expect(r.json.error.code).toBe('UNAUTHENTICATED');
  });
});

describe('demo data for the signed-in person', () => {
  it('My Tickets: the delegate sees her 2027 VIP ticket, the colleague she bought for, and her 2026 ticket', async () => {
    const r = await get('/api/me/tickets', await signIn('delegate@demo.afrilink'));
    expect(r.status).toBe(200);
    const t = r.json.tickets;
    expect(t.map((/** @type {any} */ x) => x.holderName)).toEqual(['Thandi Mokoena', 'Thandi Mokoena', 'Lebo Mahlangu']);
    expect(t[0]).toMatchObject({ state: 'checked_in', ticketType: 'Standard delegate', event: { title: 'Afrilink Africa Investment Summit 2026' } });
    expect(t[1]).toMatchObject({ state: 'active', ticketType: 'VIP delegate', event: { title: 'Afrilink Africa Investment Summit 2027', venue: 'Sandton Convention Centre' } });
    for (const x of t) expect(x.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it('a ticket on the account opens; someone else\'s is 403 FORBIDDEN', async () => {
    const thandi = await signIn('delegate@demo.afrilink');
    const mine = (await get('/api/me/tickets', thandi)).json.tickets[1].id;
    expect((await get(`/api/me/tickets/${mine}`, thandi)).json.ticket.id).toBe(mine);
    const pieters = (await get('/api/me/tickets', await signIn('booker@demo.afrilink'))).json.tickets;
    expect(pieters.length).toBeGreaterThan(0);
    const r = await get(`/api/me/tickets/${pieters[0].id}`, thandi);
    expect(r.status).toBe(403);
    expect(r.json.error.code).toBe('FORBIDDEN');
  });

  it('profile: reads and saves in memory; email cannot change', async () => {
    const h = await signIn('delegate@demo.afrilink');
    expect((await get('/api/me/profile', h)).json.profile).toMatchObject({ email: 'delegate@demo.afrilink', firstName: 'Thandi', lastName: 'Mokoena' });
    const put = (/** @type {unknown} */ body) => call('/api/me/profile', { method: 'PUT', headers: { ...h, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const saved = await put({ firstName: 'Thandiwe', lastName: 'Mokoena', phone: '082 555 0199', jobTitle: 'Senior Analyst', company: 'Sandton Capital Advisors' });
    expect(saved.status).toBe(200);
    expect(saved.json.profile).toMatchObject({ firstName: 'Thandiwe', jobTitle: 'Senior Analyst' });
    expect((await get('/api/me/profile', h)).json.profile.firstName).toBe('Thandiwe');
    expect((await put({ firstName: 'T', lastName: 'M', email: 'x@example.com' })).status).toBe(400);
    expect((await put({ firstName: ' ', lastName: 'M' })).json.error.code).toBe('INVALID_DETAILS');
    // staff without a delegate record
    expect((await get('/api/me/profile', await signIn('finance@demo.afrilink'))).json.profile).toBeNull();
  });

  it('company booker sees the Kalahari Platinum booking: 20 seats, 14 named, 6 unassigned', async () => {
    const h = await signIn('booker@demo.afrilink');
    const list = await get('/api/company/bookings', h);
    expect(list.json.items).toHaveLength(1);
    const b = list.json.items[0];
    expect(b).toMatchObject({ reference: 'CB-2027-0001', seats: 20, named: 14, unassigned: 6, status: 'paid' });
    expect(b.company.name).toBe('Kalahari Platinum Mining (Pty) Ltd');
    const detail = await get(`/api/company/bookings/${b.id}`, h);
    expect(detail.json.booking.tickets.filter((/** @type {any} */ t) => !t.assigned)).toHaveLength(6);
    expect((await get('/api/company/bookings', await signIn('delegate@demo.afrilink'))).status).toBe(403);
  });

  it('check-in staff see only their event; a delegate is refused', async () => {
    const r = await get('/api/checkin/events', await signIn('checkin@demo.afrilink'));
    expect(r.json.items.map((/** @type {any} */ e) => e.id)).toEqual([DEMO_EVENT_ID]);
    expect((await get(`/api/checkin/events/${PAST_EVENT_ID}/attendance`, await signIn('checkin@demo.afrilink'))).status).toBe(403);
    expect((await get('/api/checkin/events', await signIn('delegate@demo.afrilink'))).status).toBe(403);
  });
});

describe('demo console API (/api/admin/*)', () => {
  it('needs a session, then a staff role', async () => {
    expect((await get('/api/admin/orders')).status).toBe(401);
    const r = await get('/api/admin/orders', await signIn('delegate@demo.afrilink'));
    expect(r.status).toBe(403);
    expect(r.json.error.code).toBe('FORBIDDEN');
    expect((await get('/api/admin/orders', await signIn('checkin@demo.afrilink'))).status).toBe(403);
  });

  it('event team reads orders with filters, search and paging', async () => {
    const h = await signIn('events@demo.afrilink');
    const all = await get('/api/admin/orders?limit=5', h);
    expect(all.status).toBe(200);
    expect(all.json.items).toHaveLength(5);
    expect(all.json.total).toBeGreaterThan(40);
    const statuses = new Set((await get('/api/admin/orders?limit=200', h)).json.items.map((/** @type {any} */ o) => o.status));
    for (const s of ['paid', 'pending', 'on_hold', 'refunded', 'partially_refunded', 'awaiting_eft', 'expired', 'failed']) expect(statuses.has(s)).toBe(true);
    const held = await get('/api/admin/orders?status=on_hold', h);
    expect(held.json.items).toHaveLength(1);
    expect(held.json.items[0].holdReason).toContain('R 6 500,00');
    const search = await get('/api/admin/orders?q=kalahari', h);
    expect(search.json.items[0].company.name).toContain('Kalahari');
    const one = await get(`/api/admin/orders/${search.json.items[0].id}`, h);
    expect(one.json.order.tickets).toHaveLength(20);
    expect(one.json.order.documents.map((/** @type {any} */ d) => d.kind).sort()).toEqual(['pro_forma', 'tax_invoice']);
  });

  it('money is integer cents including VAT', async () => {
    const h = await signIn('finance@demo.afrilink');
    for (const o of (await get('/api/admin/orders?limit=200', h)).json.items) {
      expect(Number.isInteger(o.amountCents)).toBe(true);
      expect(o.amountCents).toBe(o.lines.reduce((s, /** @type {any} */ l) => s + l.lineTotalCents, 0));
      expect(o.vatCents).toBe(vatOf(o.amountCents));
    }
  });

  it('events: the 2027 summit has four ticket types with capacity and sold counts; the past edition has archive photos', async () => {
    const h = await signIn('events@demo.afrilink');
    const list = await get('/api/admin/events', h);
    expect(list.json.items.map((/** @type {any} */ e) => e.status).sort()).toEqual(['draft', 'on_sale', 'past']);
    const e = (await get(`/api/admin/events/${DEMO_EVENT_ID}`, h)).json.event;
    expect(e.ticketTypes.map((/** @type {any} */ t) => t.name)).toEqual(['Early bird', 'Standard delegate', 'VIP delegate', 'Investor pass']);
    for (const t of e.ticketTypes) expect(t.sold + t.held + t.remaining).toBe(t.capacity);
    expect(e.checkinStaff.map((/** @type {any} */ s) => s.email)).toEqual(['checkin@demo.afrilink']);
    const past = (await get(`/api/admin/events/${PAST_EVENT_ID}`, h)).json.event;
    expect(past.media.length).toBeGreaterThanOrEqual(4);
  });

  it('finance reads payments awaiting EFT match, refunds and invoices', async () => {
    const h = await signIn('finance@demo.afrilink');
    expect((await get('/api/admin/payments?status=unmatched', h)).json.total).toBe(3);
    const refunds = (await get('/api/admin/refunds', h)).json.items;
    expect(new Set(refunds.map((/** @type {any} */ r) => r.status))).toEqual(new Set(['requested', 'refunded', 'declined']));
    const credit = (await get('/api/admin/invoices?kind=credit_note', h)).json.items;
    expect(credit.map((/** @type {any} */ d) => d.number)).toEqual(['AFR-CN-000008', 'AFR-CN-000007']);
  });

  it('delegates with history, bookings, attendance and overview', async () => {
    const h = await signIn('events@demo.afrilink');
    const thandi = (await get('/api/admin/delegates?q=thandi', h)).json.items[0];
    expect(thandi.returning).toBe(true);
    const detail = (await get(`/api/admin/delegates/${thandi.id}`, h)).json.delegate;
    expect(detail.history.map((/** @type {any} */ x) => x.eventId)).toEqual([DEMO_EVENT_ID, PAST_EVENT_ID]);
    expect(detail.history[1].attended).toBe(true);
    expect((await get('/api/admin/bookings', h)).json.total).toBe(3);
    const att = (await get(`/api/admin/attendance?eventId=${PAST_EVENT_ID}`, h)).json;
    expect(att.checkedIn).toBeGreaterThan(0);
    expect(att.checkedIn).toBeLessThan(att.tickets);
    expect(att.records.some((/** @type {any} */ r) => r.result === 'refused_already_in')).toBe(true);
    const overview = (await get('/api/admin/overview', h)).json;
    expect(overview.todo).toMatchObject({ eftToMatch: 3, heldPayments: 1, refundRequests: 1, unassignedSeats: 6, awaitingEft: 1 });
  });

  it('users, audit and ops status are admin only', async () => {
    const events = await signIn('events@demo.afrilink');
    const admin = await signIn('admin@demo.afrilink');
    for (const path of ['/api/admin/users', '/api/admin/audit', '/api/admin/ops-status']) {
      expect((await get(path, events)).status).toBe(403);
      expect((await get(path, admin)).status).toBe(200);
    }
    expect((await get('/api/admin/users', admin)).json.total).toBe(DEMO_ACCOUNTS.length);
    expect((await get('/api/admin/ops-status', admin)).json.warnings).toEqual([]);
  });
});

describe('demo checkout', () => {
  /** Buy one Investor pass for the signed-in delegate's email; returns the order id. */
  async function buy() {
    const events = await get('/api/events');
    const summit = events.json.upcoming.find((/** @type {any} */ e) => e.slug === 'africa-investment-summit-2027');
    const investor = summit.ticket_types.find((/** @type {any} */ t) => t.name === 'Investor pass');
    expect(investor.state).toBe('on_sale');
    const hold = await postJson('/api/checkout', { lines: [{ ticketTypeId: investor.id, quantity: 1 }], turnstileToken: 'demo' });
    expect(hold.status).toBe(200);
    expect(hold.json).toMatchObject({ totalCents: 1995000, vatCents: vatOf(1995000), event: { slug: 'africa-investment-summit-2027' } });
    const details = {
      buyer: { firstName: 'Thandi', lastName: 'Mokoena', email: 'delegate@demo.afrilink', phone: null },
      delegates: [{ ticketTypeId: investor.id, firstName: 'Thandi', lastName: 'Mokoena', email: 'delegate@demo.afrilink' }],
      consent: { given: true, wordingVersion: 'event-invitations-2026-12' },
    };
    // R 19 950,00 is above R 5 000,00: the same billing address rule as the real checkout (E02-REQ-40)
    const noAddress = await postJson(`/api/checkout/${hold.json.orderId}/pay`, details);
    expect(noAddress.status).toBe(400);
    expect(noAddress.json.error.code).toBe('BILLING_ADDRESS_REQUIRED');
    const pay = await postJson(`/api/checkout/${hold.json.orderId}/pay`, {
      ...details,
      buyer: { ...details.buyer, billingAddress: { line1: '12 Example Road', line2: null, city: 'Johannesburg', postalCode: '2196' }, vatNumber: null },
    });
    expect(pay.status).toBe(200);
    expect(pay.json.action).toBe('https://afrilink-corporation-demo.example.workers.dev/api/demo/payfast');
    expect(pay.json.action).not.toContain('payfast.co.za');
    return { orderId: hold.json.orderId, fields: pay.json.fields };
  }

  it('hold, details, the stand-in payment page, approve → paid with a named ticket', async () => {
    const { orderId, fields } = await buy();
    expect((await get(`/api/orders/${orderId}`)).json.status).toBe('pending');
    const form = new URLSearchParams(fields).toString();
    const page = await call('/api/demo/payfast', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: form });
    expect(page.status).toBe(200);
    expect(page.text).toContain('Approve payment of R');
    expect(page.text).toContain('no money moves');
    const approve = await call('/api/demo/payfast/approve', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `m_payment_id=${orderId}`, redirect: 'manual' });
    expect(approve.status).toBe(303);
    expect(approve.headers.get('location')).toBe(`/events/success/?order=${orderId}`);
    const order = (await get(`/api/orders/${orderId}`)).json;
    expect(order.status).toBe('paid');
    expect(order.delegateTickets).toEqual([{ id: expect.any(String), holderName: 'Thandi Mokoena' }]);
    const ticket = (await get(`/api/tickets/${order.delegateTickets[0].id}`)).json;
    expect(ticket).toMatchObject({ holder: 'Thandi Mokoena', ticketType: 'Investor pass' });
    // It is on her account now
    const mine = (await get('/api/me/tickets', await signIn('delegate@demo.afrilink'))).json.tickets;
    expect(mine.map((/** @type {any} */ t) => t.id)).toContain(order.delegateTickets[0].id);
  });

  it('refuses more than the order limit and an unknown order', async () => {
    const events = await get('/api/events');
    const investor = events.json.upcoming[0].ticket_types.find((/** @type {any} */ t) => t.name === 'Investor pass');
    const r = await postJson('/api/checkout', { lines: [{ ticketTypeId: investor.id, quantity: 11 }], turnstileToken: 'x' });
    expect(r.status).toBe(400);
    expect(r.json.error.code).toBe('ORDER_LIMIT');
    const missing = await postJson('/api/checkout/00000000-0000-4000-8000-000000000000/pay', {
      buyer: { firstName: 'A', lastName: 'B', email: 'a@example.com' },
      delegates: [{ ticketTypeId: investor.id, firstName: 'A', lastName: 'B', email: 'a@example.com' }],
      consent: { given: false, wordingVersion: 'v' },
    });
    expect(missing.json.error.code).toBe('ORDER_NOT_FOUND');
  });

  it('admin reset drops demo purchases; other roles cannot reset', async () => {
    const { orderId } = await buy();
    await call('/api/demo/payfast/approve', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `m_payment_id=${orderId}`, redirect: 'manual' });
    expect((await call('/api/admin/demo/reset', { method: 'POST', headers: await signIn('events@demo.afrilink') })).status).toBe(403);
    const reset = await call('/api/admin/demo/reset', { method: 'POST', headers: await signIn('admin@demo.afrilink') });
    expect(reset.status).toBe(200);
    expect((await get(`/api/orders/${orderId}`)).status).toBe(404);
  });
});

describe('demo pages', () => {
  it('every HTML page gets the "Demo — sample data" badge and noindex', async () => {
    const ASSETS = { fetch: async () => new Response('<!doctype html><html><head><title>x</title></head><body><p>Events</p></body></html>', { headers: { 'content-type': 'text/html; charset=utf-8' } }) };
    const r = await call('/events/', { envOverrides: { ...DEMO, ASSETS } });
    expect(r.status).toBe(200);
    expect(r.text).toContain(`id="${RIBBON_ID}"`);
    expect(r.text).toContain('Demo — sample data');
    expect(r.text).toContain('<meta name="robots" content="noindex, nofollow">');
    // and not in real mode
    const real = await call('/account/', { envOverrides: { ASSETS } });
    expect(real.text).not.toContain(RIBBON_ID);
  });
});

describe('real mode: console reads the demo serves first answer 501 NOT_IMPLEMENTED', () => {
  it('/api/admin/orders behind Access and a staff session', async () => {
    const b = createBackend();
    const r = await run(worker, b, {
      method: 'GET',
      path: '/api/admin/orders',
      headers: { 'Cf-Access-Jwt-Assertion': await accessToken(), Authorization: await bearer({ sub: USERS.ADMIN }) },
    });
    expect(r.status).toBe(501);
    expect(r.json.error.code).toBe('NOT_IMPLEMENTED');
  });

  it('/api/admin/orders still needs Access first', async () => {
    const r = await run(worker, createBackend(), { method: 'GET', path: '/api/admin/orders' });
    expect(r.status).toBe(401);
  });

  it('portal endpoints outside /api/admin stay 404 in real mode', async () => {
    for (const path of ['/api/me/orders', '/api/company/bookings', '/api/checkin/events']) {
      const r = await run(worker, createBackend(), { method: 'GET', path });
      expect(r.status).toBe(404);
    }
  });
});

describe('fixtures', () => {
  it('build the same data every time (seeded)', () => {
    const a = createDemoData(Date.parse('2026-12-14T10:00:00+02:00'));
    const b = createDemoData(Date.parse('2026-12-14T10:00:00+02:00'));
    expect(a.tickets.map((t) => t.id)).toEqual(b.tickets.map((t) => t.id));
    expect(a.orders.length).toBeGreaterThan(40);
  });

  it('use only demo or example.com addresses', () => {
    const d = createDemoData();
    for (const e of [...d.delegates.map((x) => x.email), ...d.users.map((x) => x.email), ...d.orders.map((o) => o.buyer.email)]) {
      expect(e).toMatch(/(@|\.)demo\.afrilink$|@example\.com$/);
    }
  });
});
