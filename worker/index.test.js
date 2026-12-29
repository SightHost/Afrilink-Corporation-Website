// Worker contract tests for the Hono app: one block per row of the E02 story's
// I/O matrix (named tickets through PayFast) plus the F0 rows that still hold.
// Supabase, PayFast, DNS, Turnstile and Resend are the in-memory fake in
// test/fake-backend.js, which mirrors the E02 migrations.
import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from './index.js';
import { createBackend, env, IDS, SUPABASE_URL, TURNSTILE_TOKEN, vatOf } from './test/fake-backend.js';
import { ITN_HEADERS, itnBody, payBody, run, runScheduled, VALID_CHECKOUT } from './test/helpers.js';

const JSON_CT = 'application/json; charset=utf-8';
const MIN = 60 * 1000;

/** @param {ReturnType<typeof createBackend>} b */
const supabaseCalls = (b) => b.calls.filter((c) => c.url.startsWith(SUPABASE_URL));
/** @param {ReturnType<typeof createBackend>} b @param {string} fn */
const rpcCalls = (b, fn) => supabaseCalls(b).filter((c) => new URL(c.url).pathname === `/rest/v1/rpc/${fn}`);

const hold = (/** @type {ReturnType<typeof createBackend>} */ b, /** @type {any} */ body = VALID_CHECKOUT) =>
  run(worker, b, { method: 'POST', path: '/api/checkout', body });
const pay = (/** @type {ReturnType<typeof createBackend>} */ b, /** @type {string} */ orderId, /** @type {any} */ body = payBody(), envOverrides = {}) =>
  run(worker, b, { method: 'POST', path: `/api/checkout/${orderId}/pay`, body }, envOverrides);
const itn = async (/** @type {ReturnType<typeof createBackend>} */ b, /** @type {any} */ opts = {}) =>
  run(worker, b, {
    method: 'POST',
    path: '/api/payfast/itn',
    body: await itnBody(opts),
    headers: opts.sourceIp ? { ...ITN_HEADERS, 'CF-Connecting-IP': opts.sourceIp } : ITN_HEADERS,
  });

/** Hold 2 × General and name two delegates: the order is ready for PayFast. */
async function namedOrder(b = createBackend(), emails = ['naledi@example.com', 'sipho.k@example.com']) {
  const h = await hold(b);
  expect(h.status).toBe(200);
  const p = await pay(b, h.json.orderId, payBody({ emails }));
  expect(p.status).toBe(200);
  return { b, orderId: h.json.orderId };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('GET /api/events (F0-REQ-05, E02-REQ-02, E02-REQ-03)', () => {
  it.each(['/api/events', '/api/events/'])('returns upcoming and past published events at %s', async (path) => {
    const b = createBackend();
    const r = await run(worker, b, { method: 'GET', path });
    expect(r.status).toBe(200);
    expect(r.contentType).toBe(JSON_CT);
    expect(r.cacheControl).toBe('public, max-age=60');

    const { upcoming, past, orderLimit } = r.json;
    expect(orderLimit).toBe(10);
    expect(upcoming.map((e) => e.slug)).toEqual(['tech-summit']);
    expect(past.map((e) => e.slug)).toEqual(['past-summit', 'older-past']); // most recent first
    expect(upcoming[0]).not.toHaveProperty('id');
    const types = upcoming[0].ticket_types;
    expect(types.map((t) => t.name)).toEqual(['Early bird', 'General', 'VIP', 'Delegate', 'Late release']);
    expect(types[0]).toMatchObject({ salesOpen: false, remaining: 0, state: 'sales_closed' });
    // 100 - 2 non-void tickets - 2 held seats
    expect(types[1]).toMatchObject({ salesOpen: true, remaining: 96, state: 'on_sale', currentPriceCents: 35000, earlyBirdPriceCents: null });
    // 5 - 2 non-void tickets - 1 held seat
    expect(types[2]).toMatchObject({ salesOpen: true, remaining: 2, state: 'few_left' });
    expect(types[3]).toMatchObject({ state: 'early_bird', currentPriceCents: 250000, price_cents: 350000, earlyBirdPriceCents: 250000, earlyBirdEndsAt: expect.any(String) });
    expect(types[4]).toMatchObject({ state: 'not_yet', salesOpen: false, remaining: 0, salesStartAt: expect.any(String) });
    expect(types[1]).not.toHaveProperty('sort_order');
    expect(types[1]).not.toHaveProperty('sold');
    expect(past[0].event_media).toEqual([
      { url: 'https://cdn.test/a.jpg', caption: 'First' },
      { url: 'https://cdn.test/b.jpg', caption: 'Second' },
    ]);
  });

  it('charges the full price once the early-bird window has passed (E02-REQ-02)', async () => {
    const b = createBackend();
    const t = b.db.ticket_types.find((x) => x.id === 13);
    t.early_bird_ends_at = new Date(Date.now() - MIN).toISOString();
    const r = await run(worker, b, { method: 'GET', path: '/api/events' });
    expect(r.json.upcoming[0].ticket_types[3]).toMatchObject({ state: 'few_left', currentPriceCents: 350000 }); // 10 seats: few left
    const h = await hold(b, { lines: [{ ticketTypeId: 13, quantity: 2 }], turnstileToken: TURNSTILE_TOKEN });
    expect(h.json.lines[0]).toMatchObject({ unitPriceCents: 350000, earlyBird: false });
    expect(h.json).toMatchObject({ totalCents: 700000, vatCents: 91304 });
  });

  it.each(['events', 'ticket_availability', 'settings'])('returns 500 INTERNAL when the %s read fails', async (table) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const b = createBackend({ failTables: { [table]: true } });
    const r = await run(worker, b, { method: 'GET', path: '/api/events' });
    expect(r.status).toBe(500);
    expect(r.json).toEqual({ error: { code: 'INTERNAL', message: 'Something went wrong. Please try again.' } });
    expect(log).toHaveBeenCalledOnce();
  });
});

describe('POST /api/checkout — seat hold (E02-REQ-04..07, E02-REQ-12, E02-REQ-13)', () => {
  it('holds the seats for 30 minutes and returns the order without asking for an account', async () => {
    const b = createBackend();
    const before = Date.now();
    const r = await hold(b, { lines: [{ ticketTypeId: 13, quantity: 2 }], turnstileToken: TURNSTILE_TOKEN });
    expect(r.status).toBe(200);
    expect(r.contentType).toBe(JSON_CT);
    expect(r.json).toEqual({
      orderId: expect.stringMatching(/^aaaaaaaa-/),
      holdExpiresAt: expect.any(String),
      totalCents: 500000,
      vatCents: 2 * vatOf(250000),
      event: { slug: 'tech-summit', title: 'Tech Summit' },
      lines: [{ ticketTypeId: 13, name: 'Delegate', quantity: 2, unitPriceCents: 250000, lineTotalCents: 500000, earlyBird: true }],
    });
    const ms = Date.parse(r.json.holdExpiresAt) - before;
    expect(ms).toBeGreaterThanOrEqual(30 * MIN - 1000);
    expect(ms).toBeLessThanOrEqual(30 * MIN + 1000);
    const order = b.db.orders.find((o) => o.id === r.json.orderId);
    expect(order).toMatchObject({ status: 'pending', buyer_email: null, quantity: 2, amount_cents: 500000 });
    expect(b.db.seat_holds.filter((h) => h.ticket_type_id === 13)).toHaveLength(1);
    // availability 10 → 8
    const ev = await run(worker, b, { method: 'GET', path: '/api/events' });
    expect(ev.json.upcoming[0].ticket_types[3].remaining).toBe(8);
    // Turnstile was verified server-side with the secret
    expect(b.turnstileRequests).toEqual([{ secret: env.TURNSTILE_SECRET_KEY, response: TURNSTILE_TOKEN }]);
    expect(JSON.parse(rpcCalls(b, 'create_checkout_order')[0].body)).toEqual({ p_lines: [{ ticket_type_id: 13, quantity: 2 }], p_replaces_order_id: null });
  });

  it('a re-hold with replacesOrderId expires the earlier order and frees its seats first (review loop 1, A)', async () => {
    const b = createBackend();
    // Type 11 has 2 seats: the buyer holds both, then changes to 1
    const first = await hold(b, { lines: [{ ticketTypeId: 11, quantity: 2 }], turnstileToken: TURNSTILE_TOKEN });
    expect(first.status).toBe(200);
    const again = await hold(b, { lines: [{ ticketTypeId: 11, quantity: 1 }], turnstileToken: TURNSTILE_TOKEN, replacesOrderId: first.json.orderId.toUpperCase() });
    expect(again.status).toBe(200);
    expect(JSON.parse(rpcCalls(b, 'create_checkout_order')[1].body).p_replaces_order_id).toBe(first.json.orderId);
    expect(b.db.orders.find((o) => o.id === first.json.orderId).status).toBe('expired');
    const firstLine = b.db.order_lines.find((l) => l.order_id === first.json.orderId).id;
    expect(b.db.seat_holds.find((h) => h.order_line_id === firstLine).released_at).not.toBeNull();
    // Only the new hold counts: one seat is left for another buyer
    expect((await hold(b, { lines: [{ ticketTypeId: 11, quantity: 1 }], turnstileToken: TURNSTILE_TOKEN })).status).toBe(200);
  });

  it('ignores a replacesOrderId that is unknown or no longer pending', async () => {
    const b = createBackend();
    const r = await hold(b, { ...VALID_CHECKOUT, replacesOrderId: IDS.PAID_ORDER });
    expect(r.status).toBe(200);
    expect(b.db.orders.find((o) => o.id === IDS.PAID_ORDER).status).toBe('paid');
    expect((await hold(b, { ...VALID_CHECKOUT, replacesOrderId: IDS.UNKNOWN })).status).toBe(200);
  });

  it('passes the caller IP to siteverify when Cloudflare sends one', async () => {
    const b = createBackend();
    await run(worker, b, { method: 'POST', path: '/api/checkout', body: VALID_CHECKOUT, headers: { 'CF-Connecting-IP': '198.51.100.7' } });
    expect(b.turnstileRequests[0].remoteip).toBe('198.51.100.7');
  });

  it.each([
    ['a missing token', { lines: VALID_CHECKOUT.lines }, {}],
    ['a token siteverify refuses', { ...VALID_CHECKOUT, turnstileToken: 'bad-token' }, {}],
    ['siteverify down', VALID_CHECKOUT, { turnstile: 'down' }],
  ])('refuses %s with 403 TURNSTILE_FAILED and creates no order (E02-REQ-13)', async (_label, body, opts) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const b = createBackend(/** @type {any} */ (opts));
    const orders = b.db.orders.length;
    const r = await hold(b, body);
    expect(r.status).toBe(403);
    expect(r.json).toEqual({ error: { code: 'TURNSTILE_FAILED', message: "We couldn't confirm you're a person. Please try again." } });
    expect(b.db.orders).toHaveLength(orders);
    expect(rpcCalls(b, 'create_checkout_order')).toHaveLength(0);
  });

  it('fails closed when TURNSTILE_SECRET_KEY is missing (logged)', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const b = createBackend();
    const r = await run(worker, b, { method: 'POST', path: '/api/checkout', body: VALID_CHECKOUT }, { TURNSTILE_SECRET_KEY: undefined });
    expect(r.status).toBe(403);
    expect(JSON.parse(log.mock.calls[0][0])).toMatchObject({ code: 'TURNSTILE_NOT_CONFIGURED' });
  });

  it('refuses 11 tickets with the ORDER_LIMIT envelope and no order (E02-REQ-07)', async () => {
    const b = createBackend();
    const orders = b.db.orders.length;
    const r = await hold(b, { lines: [{ ticketTypeId: 10, quantity: 11 }], turnstileToken: TURNSTILE_TOKEN });
    expect(r.status).toBe(400);
    expect(r.json).toEqual({ error: { code: 'ORDER_LIMIT', message: 'That is more tickets than one order allows. Choose fewer tickets.' } });
    expect(b.db.orders).toHaveLength(orders);
  });

  it('gives the last seat to the first hold and SOLD_OUT to the next (E02-REQ-06)', async () => {
    const b = createBackend();
    const one = { lines: [{ ticketTypeId: 11, quantity: 1 }], turnstileToken: TURNSTILE_TOKEN };
    expect((await hold(b, one)).status).toBe(200);
    expect((await hold(b, one)).status).toBe(200);
    const third = await hold(b, one);
    expect(third.status).toBe(409);
    expect(third.json).toEqual({ error: { code: 'SOLD_OUT', message: 'Those seats have just gone. Choose again.' } });
  });

  it('releases seats when a hold lapses (E02-REQ-09)', async () => {
    const b = createBackend();
    const two = { lines: [{ ticketTypeId: 11, quantity: 2 }], turnstileToken: TURNSTILE_TOKEN };
    expect((await hold(b, two)).status).toBe(200);
    expect((await hold(b, two)).status).toBe(409);
    for (const h of b.db.seat_holds) h.expires_at = new Date(Date.now() - MIN).toISOString();
    expect((await hold(b, two)).status).toBe(200);
  });

  const invalidCases = [
    ['bad JSON', '{"lines": [', 'Invalid request.'],
    ['empty body', '', 'Invalid request.'],
    ['no lines', { turnstileToken: TURNSTILE_TOKEN }, 'Choose a ticket type and how many tickets you want.'],
    ['empty lines', { lines: [], turnstileToken: TURNSTILE_TOKEN }, 'Choose a ticket type and how many tickets you want.'],
    ['quantity 0', { lines: [{ ticketTypeId: 10, quantity: 0 }], turnstileToken: TURNSTILE_TOKEN }, 'Choose a ticket type and how many tickets you want.'],
    ['quantity 1.5', { lines: [{ ticketTypeId: 10, quantity: 1.5 }], turnstileToken: TURNSTILE_TOKEN }, 'Choose a ticket type and how many tickets you want.'],
    ['ticket type as text', { lines: [{ ticketTypeId: '10', quantity: 1 }], turnstileToken: TURNSTILE_TOKEN }, 'Choose a ticket type and how many tickets you want.'],
    ['an unknown key', { ...VALID_CHECKOUT, name: 'Old modal' }, 'Choose a ticket type and how many tickets you want.'],
    ['replacesOrderId not a UUID', { ...VALID_CHECKOUT, replacesOrderId: 'nope' }, 'Choose a ticket type and how many tickets you want.'],
  ];

  it.each(invalidCases)('rejects %s with 400 INVALID_REQUEST and no database call', async (_label, body, message) => {
    const b = createBackend();
    const r = await run(worker, b, { method: 'POST', path: '/api/checkout', body, headers: { 'content-type': 'application/json' } });
    expect(r.status).toBe(400);
    expect(r.json).toEqual({ error: { code: 'INVALID_REQUEST', message } });
    expect(supabaseCalls(b)).toHaveLength(0);
  });

  const dbCases = [
    ['TICKET_TYPE_NOT_FOUND', [{ ticketTypeId: 999, quantity: 1 }], 404, 'That ticket type no longer exists.'],
    ['EVENT_NOT_AVAILABLE', [{ ticketTypeId: 30, quantity: 1 }], 409, 'This event is not available for booking.'],
    ['SALES_CLOSED', [{ ticketTypeId: 12, quantity: 1 }], 409, 'Ticket sales for this ticket type have closed.'],
    ['SALES_NOT_OPEN', [{ ticketTypeId: 14, quantity: 1 }], 409, 'Ticket sales for this ticket type have not opened yet.'],
    ['SOLD_OUT', [{ ticketTypeId: 11, quantity: 5 }], 409, 'Those seats have just gone. Choose again.'],
    ['INVALID_LINES', [{ ticketTypeId: 10, quantity: 1 }, { ticketTypeId: 10, quantity: 1 }], 400, 'Choose a ticket type and how many tickets you want.'],
    ['MIXED_EVENTS', [{ ticketTypeId: 10, quantity: 1 }, { ticketTypeId: 20, quantity: 1 }], 400, 'All tickets in one order must be for the same event.'],
  ];

  it.each(dbCases)('maps the database code %s to its status and message exactly', async (code, lines, status, message) => {
    const b = createBackend();
    const r = await hold(b, { lines, turnstileToken: TURNSTILE_TOKEN });
    expect(r.status).toBe(status);
    expect(r.json).toEqual({ error: { code, message } });
  });

  it('does not match codes by substring: an unknown message containing SOLD_OUT is INTERNAL', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const b = createBackend({ rpcError: { status: 500, message: 'deadlock while checking SOLD_OUT' } });
    const r = await hold(b);
    expect(r.status).toBe(500);
    expect(r.json).toEqual({ error: { code: 'INTERNAL', message: 'Something went wrong. Please try again.' } });
    expect(log).toHaveBeenCalledOnce();
  });
});

describe('POST /api/checkout/:orderId/pay (E02-REQ-10, 11, 14, 15, 18)', () => {
  it('names one delegate per ticket, records consent and returns the signed PayFast form', async () => {
    const b = createBackend();
    const h = await hold(b);
    const orderId = h.json.orderId;
    const r = await pay(b, orderId, payBody({ emails: ['A@x.co ', 'a@x.co'] }));
    expect(r.status).toBe(200);
    expect(r.json.orderId).toBe(orderId);
    expect(r.json.action).toBe('https://sandbox.payfast.co.za/eng/process');
    const fields = Object.fromEntries(r.json.fields);
    expect(fields).toMatchObject({
      merchant_id: env.PAYFAST_MERCHANT_ID,
      return_url: `https://afrilinkcorp.test/events/success/?order=${orderId}`,
      cancel_url: `https://afrilinkcorp.test/events/cancelled/?order=${orderId}`,
      notify_url: 'https://afrilinkcorp.test/api/payfast/itn',
      name_first: 'Naledi',
      name_last: 'van der Merwe',
      email_address: 'naledi@example.com',
      m_payment_id: orderId,
      amount: '700.00',
      item_name: 'Tech Summit — 2 x General',
    });
    expect(fields.signature).toMatch(/^[0-9a-f]{32}$/);

    // One delegate record for "A@x.co " and "a@x.co"; two named seats (E02-REQ-11)
    expect(b.db.delegates.filter((d) => d.email === 'a@x.co')).toHaveLength(1);
    const line = b.db.order_lines.find((l) => l.order_id === orderId);
    expect(b.db.order_delegates.filter((od) => od.order_line_id === line.id).map((od) => od.seat_no)).toEqual([1, 2]);
    // Buyer filled at the pay step; consent row not given (E02-REQ-14, E02-REQ-15)
    expect(b.db.orders.find((o) => o.id === orderId)).toMatchObject({ buyer_name: 'Naledi van der Merwe', buyer_email: 'naledi@example.com' });
    expect(b.db.consents).toEqual([expect.objectContaining({ status: 'not_given', wording_version: 'event-invitations-2026-12', order_id: orderId })]);

    expect(JSON.parse(rpcCalls(b, 'submit_checkout_details')[0].body)).toEqual({
      p_order_id: orderId,
      p_buyer: { first_name: ' Naledi ', last_name: 'van der Merwe', email: ' Naledi@Example.com ', phone: '082 555 0000', billing_address: null, vat_number: null },
      p_delegates: [
        { ticket_type_id: 10, first_name: 'Delegate1', last_name: 'Mokoena', email: 'A@x.co ' },
        { ticket_type_id: 10, first_name: 'Delegate2', last_name: 'Mokoena', email: 'a@x.co' },
      ],
      p_consent: { given: false, wording_version: 'event-invitations-2026-12' },
    });
  });

  it('appends a second consent row on a repeat (back from PayFast), now given', async () => {
    const b = createBackend();
    const h = await hold(b);
    await pay(b, h.json.orderId, payBody({ consent: false }));
    const again = await pay(b, h.json.orderId, payBody({ consent: true }));
    expect(again.status).toBe(200);
    expect(b.db.consents.map((c) => c.status)).toEqual(['not_given', 'given']);
  });

  it.each([
    ['a delegate without a first name', (/** @type {any} */ p) => (p.delegates[0].firstName = '  '), 'INVALID_CHECKOUT_DETAILS', 400],
    ['a delegate without an email', (/** @type {any} */ p) => (p.delegates[1].email = ''), 'INVALID_CHECKOUT_DETAILS', 400],
    ['one delegate for two tickets', (/** @type {any} */ p) => p.delegates.pop(), 'DELEGATE_COUNT', 400],
  ])('refuses %s with %s', async (_label, mutate, code, status) => {
    const b = createBackend();
    const h = await hold(b);
    const body = payBody();
    mutate(body);
    const r = await pay(b, h.json.orderId, body);
    expect(r.status).toBe(status);
    expect(r.json.error.code).toBe(code);
    expect(b.db.consents).toHaveLength(0);
  });

  it('refuses a lapsed hold with HOLD_EXPIRED (409)', async () => {
    const b = createBackend();
    const h = await hold(b);
    b.db.orders.find((o) => o.id === h.json.orderId).hold_expires_at = new Date(Date.now() - MIN).toISOString();
    const r = await pay(b, h.json.orderId);
    expect(r.status).toBe(409);
    expect(r.json).toEqual({ error: { code: 'HOLD_EXPIRED', message: 'Your seats were released after 30 minutes. Choose your tickets again.' } });
  });

  it('refuses an order that is no longer pending with ORDER_NOT_PENDING (409)', async () => {
    const r = await pay(createBackend(), IDS.PAID_ORDER, payBody({ emails: ['x@example.com'] }));
    expect(r.status).toBe(409);
    expect(r.json.error.code).toBe('ORDER_NOT_PENDING');
  });

  it.each([
    ['an unknown order', IDS.UNKNOWN],
    ['a non-uuid order', 'not-a-uuid'],
  ])('answers 404 ORDER_NOT_FOUND for %s', async (_label, id) => {
    const r = await pay(createBackend(), id);
    expect(r.status).toBe(404);
    expect(r.json.error.code).toBe('ORDER_NOT_FOUND');
  });

  it('rejects an unknown body key with 400 INVALID_REQUEST', async () => {
    const b = createBackend();
    const h = await hold(b);
    const r = await pay(b, h.json.orderId, { ...payBody(), promoCode: 'X' });
    expect(r.status).toBe(400);
    expect(r.json.error.code).toBe('INVALID_REQUEST');
  });
});

describe('GET /api/orders/:id and /api/tickets/:id (E02-REQ-27, E02-REQ-29)', () => {
  it('returns a legacy paid order with its old keys plus the E02 fields, no-store', async () => {
    const r = await run(worker, createBackend(), { method: 'GET', path: `/api/orders/${IDS.PAID_ORDER}` });
    expect(r.status).toBe(200);
    expect(r.contentType).toBe(JSON_CT);
    expect(r.cacheControl).toBe('no-store');
    expect(r.json).toEqual({
      id: IDS.PAID_ORDER,
      status: 'paid',
      quantity: 1,
      amountCents: 35000,
      ticketType: 'General',
      event: { title: 'Tech Summit', starts_at: expect.any(String) },
      tickets: [IDS.PAID_TICKET],
      holdExpiresAt: expect.any(String),
      eventSlug: 'tech-summit',
      lines: [{ ticketType: 'General', quantity: 1, unitPriceCents: 35000 }],
      delegateTickets: [{ id: IDS.PAID_TICKET, holderName: null }],
    });
  });

  it('hides tickets of an unpaid order but tells the result page when the hold ends', async () => {
    const r = await run(worker, createBackend(), { method: 'GET', path: `/api/orders/${IDS.PENDING_ORDER}` });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ status: 'pending', tickets: [], delegateTickets: [], holdExpiresAt: expect.any(String), eventSlug: 'tech-summit' });
  });

  it.each([
    ['unknown order', `/api/orders/${IDS.UNKNOWN}`],
    ['non-uuid order', '/api/orders/not-a-uuid'],
    ['unknown ticket', `/api/tickets/${IDS.UNKNOWN}`],
    ['non-uuid ticket', '/api/tickets/123'],
    ['ticket of an unpaid order', `/api/tickets/${IDS.UNPAID_ORDER_TICKET}`],
  ])('returns 404 NOT_FOUND for %s', async (_label, path) => {
    const r = await run(worker, createBackend(), { method: 'GET', path });
    expect(r.status).toBe(404);
    expect(r.contentType).toBe(JSON_CT);
    expect(r.json).toEqual({ error: { code: 'NOT_FOUND', message: 'Not found' } });
  });

  it('returns a legacy ticket with the same response as before (E02-REQ-29)', async () => {
    const r = await run(worker, createBackend(), { method: 'GET', path: `/api/tickets/${IDS.PAID_TICKET}` });
    expect(r.status).toBe(200);
    expect(r.cacheControl).toBe('no-store');
    expect(r.json).toEqual({
      id: IDS.PAID_TICKET,
      checkedInAt: null,
      holder: 'Sipho Dlamini',
      orderId: IDS.PAID_ORDER,
      ticketType: 'General',
      event: { title: 'Tech Summit', starts_at: expect.any(String), ends_at: expect.any(String), venue: 'Hall A', city: 'Johannesburg' },
    });
  });

  it('names the delegate as holder on a named ticket', async () => {
    const r = await run(worker, createBackend(), { method: 'GET', path: `/api/tickets/${IDS.NAMED_TICKET}` });
    expect(r.json).toMatchObject({ holder: 'Sipho Dlamini', ticketType: 'VIP', orderId: IDS.OFFICE_ORDER });
  });
});

describe('POST /api/payfast/itn (AD-10; E02-REQ-19..26)', () => {
  it('pays a 2-delegate order: two tickets with amounts, the fee, two delegate emails, one result link per delegate', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const { b, orderId } = await namedOrder();
    const r = await itn(b, { orderId, pfPaymentId: 'pf-2001' });
    expect(r.status).toBe(200);
    expect(r.text).toBe('OK');

    expect(b.db.orders.find((o) => o.id === orderId)).toMatchObject({ status: 'paid', pf_payment_id: 'pf-2001' });
    const tickets = b.db.tickets.filter((t) => t.order_id === orderId);
    expect(tickets).toHaveLength(2);
    const naledi = b.db.delegates.find((d) => d.email === 'naledi@example.com');
    const sipho = b.db.delegates.find((d) => d.email === 'sipho.k@example.com');
    expect(tickets.map((t) => t.delegate_id)).toEqual([naledi.id, sipho.id]);
    for (const t of tickets) expect(t).toMatchObject({ ticket_type_id: 10, gross_cents: 35000, vat_cents: vatOf(35000) });
    expect(b.db.payments).toEqual([expect.objectContaining({ order_id: orderId, method: 'payfast', source_ref: 'pf-2001', amount_cents: 70000, fee_cents: 1610 })]);
    const lineId = b.db.order_lines.find((l) => l.order_id === orderId).id;
    expect(b.db.seat_holds.find((h) => h.order_line_id === lineId).released_at).not.toBeNull();

    // The notice row: raw body first, then the five check results and the outcome
    expect(b.db.payment_notices).toEqual([
      expect.objectContaining({
        raw_body: await itnBody({ orderId, pfPaymentId: 'pf-2001' }),
        source_ip: ITN_HEADERS['CF-Connecting-IP'],
        order_id: orderId,
        pf_payment_id: 'pf-2001',
        payment_status: 'COMPLETE',
        checks: { signature: 'pass', merchant: 'pass', sourceIp: 'pass', amount: 'pass', validate: 'pass' },
        outcome: 'applied',
        payment_id: b.db.payments[0].id,
      }),
    ]);
    const itnCalls = b.calls.slice(b.calls.findIndex((c) => c.url.includes('/rpc/record_payment_notice')));
    expect(itnCalls[0].url).toContain('/rpc/record_payment_notice'); // stored before any check
    expect(itnCalls.findIndex((c) => c.url.includes('/rest/v1/orders'))).toBeGreaterThan(0);

    // One delegate-ticket email each, with that ticket's link (E02-REQ-26)
    const rows = b.db.email_outbox.filter((o) => o.template === 'delegate-ticket');
    expect(rows.map((o) => o.recipient)).toEqual(['naledi@example.com', 'sipho.k@example.com']);
    expect(rows.map((o) => o.data.ticket.id)).toEqual(tickets.map((t) => t.id));
    // ...then the buyer's tax invoice email (story 3; covered in routes/documents.test.js)
    expect(b.emails.map((e) => e.to[0])).toEqual(['naledi@example.com', 'sipho.k@example.com', 'naledi@example.com']);
    expect(b.emails[0].subject).toBe('Your ticket for Tech Summit');
    expect(b.emails[0].html).toContain(`/events/ticket/?id=${tickets[0].id}`);

    // Result page data (E02-REQ-27)
    const o = await run(worker, b, { method: 'GET', path: `/api/orders/${orderId}` });
    expect(o.json.delegateTickets).toEqual([
      // Delegate 1 shares the buyer's email: the record made from the buyer's details is kept (AD-16)
      { id: tickets[0].id, holderName: 'Naledi van der Merwe' },
      { id: tickets[1].id, holderName: 'Delegate2 Mokoena' },
    ]);
  });

  it('replayed five times: one payment, two tickets, two ticket emails, one invoice, five notices, every reply 200 (E02-REQ-25)', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const { b, orderId } = await namedOrder();
    for (let i = 0; i < 5; i++) {
      const r = await itn(b, { orderId, pfPaymentId: 'pf-2002' });
      expect(r.status).toBe(200);
      expect(r.text).toBe('OK');
    }
    expect(b.db.payments).toHaveLength(1);
    expect(b.db.tickets.filter((t) => t.order_id === orderId)).toHaveLength(2);
    expect(b.db.email_outbox.filter((o) => o.template === 'delegate-ticket')).toHaveLength(2);
    // One tax invoice, one stored PDF and one invoice email, however often PayFast retries
    expect(b.db.documents).toHaveLength(1);
    expect(b.storage.size).toBe(1);
    expect(b.db.email_outbox.filter((o) => o.template === 'tax-invoice')).toHaveLength(1);
    expect(b.emails).toHaveLength(3);
    expect(b.db.payment_notices).toHaveLength(5);
    expect(b.db.payment_notices.map((n) => n.outcome)).toEqual(Array(5).fill('applied'));
    expect(JSON.parse(rpcCalls(b, 'apply_payment')[0].body)).toEqual({
      p_order_id: orderId, p_method: 'payfast', p_source_ref: 'pf-2002', p_amount_cents: 70000, p_fee_cents: 1610, p_notice_id: b.db.payment_notices[0].id,
    });
  });

  it('marks a CANCELLED order failed through fail_order and releases its hold', async () => {
    const b = createBackend();
    const r = await itn(b, { orderId: IDS.CANCEL_ORDER, status: 'CANCELLED', amount: '1500.00' });
    expect(r.status).toBe(200);
    expect(r.text).toBe('OK');
    expect(b.db.orders.find((o) => o.id === IDS.CANCEL_ORDER).status).toBe('failed');
    expect(b.db.seat_holds.find((h) => h.order_line_id === IDS.LINE_CANCEL).released_at).not.toBeNull();
    expect(b.db.payment_notices[0].outcome).toBe('failed_order');
    expect(b.db.email_outbox).toHaveLength(0);
  });

  it('records ignored when fail_order changed nothing (order not pending) (review loop 1, D)', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const b = createBackend();
    const r = await itn(b, { orderId: IDS.PAID_ORDER, status: 'CANCELLED', amount: '350.00' });
    expect(r.status).toBe(200);
    expect(r.text).toBe('OK');
    expect(b.db.orders.find((o) => o.id === IDS.PAID_ORDER).status).toBe('paid');
    expect(b.db.payment_notices[0].outcome).toBe('ignored');
  });

  it('answers 500 for INVALID_PAYMENT (COMPLETE without pf_payment_id) so PayFast retries (review loop 1, C)', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const b = createBackend();
    // Correctly signed, but with no pf_payment_id field at all
    const body = (await itnBody({ pfPaymentId: '' })).replace('pf_payment_id=&', '');
    expect(body).not.toContain('pf_payment_id');
    const r = await run(worker, b, { method: 'POST', path: '/api/payfast/itn', body, headers: ITN_HEADERS });
    expect(r.status).toBe(500);
    expect(r.json).toEqual({ error: { code: 'INTERNAL', message: 'Something went wrong. Please try again.' } });
    expect(b.db.orders.find((o) => o.id === IDS.PENDING_ORDER).status).toBe('pending');
    expect(b.db.payments).toHaveLength(0);
    expect(b.db.payment_notices[0].outcome).not.toBe('not_applicable');
    expect(err).toHaveBeenCalled();
  });

  it('ignores other statuses with 200 and records it', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const b = createBackend();
    const r = await itn(b, { status: 'PENDING' });
    expect(r.status).toBe(200);
    expect(b.db.payment_notices[0].outcome).toBe('ignored');
    expect(b.db.orders.find((o) => o.id === IDS.PENDING_ORDER).status).toBe('pending');
  });

  it('answers 200 not_applicable when the order cannot take the payment (already paid)', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const b = createBackend();
    const r = await itn(b, { orderId: IDS.PAID_ORDER, amount: '350.00', pfPaymentId: 'pf-late' });
    expect(r.status).toBe(200);
    expect(b.db.payment_notices[0].outcome).toBe('not_applicable');
    expect(b.db.payments).toHaveLength(0);
  });

  it.each([
    ['a non-uuid id', { orderId: 'nope' }, {}, 'BAD_REQUEST', 'Bad request', 'bad_request'],
    ['an unknown order', { orderId: IDS.UNKNOWN }, {}, 'UNKNOWN_ORDER', 'Unknown order', 'unknown_order'],
    ['a forged signature', { badSignature: true }, {}, 'INVALID_NOTIFICATION', 'Invalid notification', 'rejected'],
    ['a wrong amount', { amount: '1.00' }, {}, 'INVALID_NOTIFICATION', 'Invalid notification', 'rejected'],
    ['a wrong merchant_id', { merchantId: '99999999' }, {}, 'INVALID_NOTIFICATION', 'Invalid notification', 'rejected'],
    ['a validate reply other than VALID', {}, { validateReply: 'INVALID' }, 'INVALID_NOTIFICATION', 'Invalid notification', 'rejected'],
  ])('rejects %s with 400, stores the notice and leaves the order unchanged', async (_label, opts, backendOpts, code, message, outcome) => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const b = createBackend(backendOpts);
    const r = await itn(b, opts);
    expect(r.status).toBe(400);
    expect(r.json).toEqual({ error: { code, message } });
    expect(b.db.orders.find((o) => o.id === IDS.PENDING_ORDER).status).toBe('pending');
    expect(b.db.payment_notices).toHaveLength(1);
    expect(b.db.payment_notices[0]).toMatchObject({ outcome, raw_body: expect.any(String) });
    expect(b.db.payments).toHaveLength(0);
  });

  it('records every check result on a forged notice; validate is skipped', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const b = createBackend();
    await itn(b, { badSignature: true });
    expect(b.db.payment_notices[0].checks).toEqual({ signature: 'fail', merchant: 'pass', sourceIp: 'pass', amount: 'pass', validate: 'skipped' });
    expect(b.calls.some((c) => c.url.includes('/eng/query/validate'))).toBe(false);
  });

  it.each([
    ['the DNS lookup fails', { dnsDown: true }, '203.0.113.9', 'sourceIp'],
    ['the validate postback fails', { validateDown: true }, undefined, 'validate'],
  ])('answers 500 check_error when %s, so PayFast retries', async (_label, backendOpts, sourceIp, check) => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const b = createBackend(backendOpts);
    const r = await itn(b, { sourceIp });
    expect(r.status).toBe(500);
    expect(b.db.payment_notices[0].outcome).toBe('check_error');
    expect(b.db.payment_notices[0].checks[check]).toBe('error');
    expect(b.db.orders.find((o) => o.id === IDS.PENDING_ORDER).status).toBe('pending');
  });

  it('answers 500 when the raw notice cannot be stored, before any check', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const b = createBackend({ failNoticeCapture: true });
    const r = await itn(b);
    expect(r.status).toBe(500);
    expect(b.calls.some((c) => c.url.includes('/rest/v1/orders'))).toBe(false);
    expect(b.calls.some((c) => c.url.includes('payfast.co.za'))).toBe(false);
  });

  it('an unlisted source IP with every other check passing: ip_rejected, 400, one finance alert per pf_payment_id', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const { b, orderId } = await namedOrder();
    for (let i = 0; i < 3; i++) {
      const r = await itn(b, { orderId, pfPaymentId: 'pf-3001', sourceIp: '203.0.113.9' });
      expect(r.status).toBe(400);
    }
    expect(b.db.orders.find((o) => o.id === orderId).status).toBe('pending');
    expect(b.db.payment_notices.map((n) => n.outcome)).toEqual(['ip_rejected', 'ip_rejected', 'ip_rejected']);
    expect(b.db.payment_notices[0].checks).toMatchObject({ sourceIp: 'fail', validate: 'pass' });
    const alerts = b.db.email_outbox.filter((o) => o.template === 'finance-alert');
    expect(alerts).toEqual([
      expect.objectContaining({
        recipient: 'finance-alerts@example.invalid',
        dedupe_key: 'itn_source_ip:pf-3001',
        data: { kind: 'itn_source_ip', order_id: orderId, notice_id: b.db.payment_notices[0].id, source_ip: '203.0.113.9' },
      }),
    ]);
    expect(b.emails.map((e) => e.subject)).toEqual(['PayFast notice needs a look (itn_source_ip)']);

    // Adding the range lets the next retry apply the payment
    const ok = await run(
      worker,
      b,
      { method: 'POST', path: '/api/payfast/itn', body: await itnBody({ orderId, pfPaymentId: 'pf-3001' }), headers: { ...ITN_HEADERS, 'CF-Connecting-IP': '203.0.113.9' } },
      { PAYFAST_ITN_SOURCE_RANGES: '203.0.113.0/24' }
    );
    expect(ok.status).toBe(200);
    expect(b.db.orders.find((o) => o.id === orderId).status).toBe('paid');
  });

  it('a source IP outside the ranges passes when a PayFast host resolves to it', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const b = createBackend();
    const r = await run(worker, b, { method: 'POST', path: '/api/payfast/itn', body: await itnBody({ status: 'PENDING' }), headers: ITN_HEADERS }, { PAYFAST_ITN_SOURCE_RANGES: '10.9.9.0/24' });
    expect(r.status).toBe(200);
    expect(b.db.payment_notices[0].checks.sourceIp).toBe('pass');
    expect(b.calls.some((c) => c.url.includes('cloudflare-dns.com'))).toBe(true);
  });

  it('answers OK even when Resend is down; the rows wait for the cron drain', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const { b, orderId } = await namedOrder(createBackend({ resendFailures: { count: 1, status: 500 } }));
    const r = await itn(b, { orderId });
    expect(r.status).toBe(200);
    expect(b.db.email_outbox[0]).toMatchObject({ status: 'pending', attempts: 1, last_error: 'HTTP 500 internal_server_error' });
  });

  it('answers OK when the kicked drain itself fails (logged, retried by cron)', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const { b, orderId } = await namedOrder(createBackend({ failRpcOnce: 'claim_outbox' }));
    const r = await itn(b, { orderId });
    expect(r.status).toBe(200);
    expect(b.db.email_outbox.every((o) => o.status === 'pending')).toBe(true);
    expect(log.mock.calls.map(([l]) => JSON.parse(l))).toContainEqual(expect.objectContaining({ code: 'KICK_FAILED' }));
  });

  it('logs ids and codes only: no names, emails or notice bodies', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const { b, orderId } = await namedOrder();
    await itn(b, { orderId });
    await itn(b, { orderId, sourceIp: '203.0.113.9', pfPaymentId: 'pf-x' });
    const all = log.mock.calls.map(([l]) => l).join('\n');
    expect(all).not.toMatch(/naledi|sipho|Mokoena|signature=/i);
    for (const [l] of log.mock.calls) expect(() => JSON.parse(l)).not.toThrow();
  });
});

describe('scheduled() Cron Trigger (F0-REQ-09, F0-REQ-26)', () => {
  it('drains due outbox rows and writes a heartbeat', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const { b, orderId } = await namedOrder();
    // A paid order whose kick never ran: the rows are waiting in the outbox
    await run(worker, b, { method: 'POST', path: '/api/payfast/itn', body: await itnBody({ orderId }), headers: ITN_HEADERS }, { RESEND_API_KEY: undefined });
    // Two ticket emails and the tax invoice email (its PDF was stored by the kick)
    expect(b.db.email_outbox.map((o) => o.status)).toEqual(['pending', 'pending', 'pending']);
    expect(b.emails).toHaveLength(0);

    await runScheduled(worker, b);
    expect(b.db.email_outbox[0]).toMatchObject({ status: 'sent', attempts: 1 });
    expect(b.emails).toHaveLength(3);
    expect(b.db.job_heartbeats.map((h) => h.job).sort()).toEqual(['document-render', 'outbox-drain', 'outbox-kick']);
  });

  it('logs DRAIN_FAILED as one-line JSON when the claim fails, and still beats', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const b = createBackend({ failRpcOnce: 'claim_outbox' });
    await expect(runScheduled(worker, b)).resolves.toBeTruthy();
    expect(log.mock.calls.map(([l]) => JSON.parse(l))).toContainEqual(expect.objectContaining({ job: 'outbox-drain', code: 'DRAIN_FAILED' }));
    expect(b.db.job_heartbeats.map((h) => h.job).sort()).toEqual(['document-render', 'outbox-drain']);
  });

  it('writes a heartbeat even when there is nothing to send', async () => {
    const b = createBackend();
    await runScheduled(worker, b);
    expect(b.db.job_heartbeats.map((h) => h.job).sort()).toEqual(['document-render', 'outbox-drain']);
    expect(b.emails).toHaveLength(0);
  });
});

describe('unknown paths and crashes (F0-REQ-06)', () => {
  it.each([
    ['GET', '/api/nope'],
    ['GET', '/api/checkout'],
    ['POST', '/api/events'],
    ['GET', '/api'],
    ['GET', '/api/orders'],
  ])('%s %s returns 404 NOT_FOUND', async (method, path) => {
    const r = await run(worker, createBackend(), { method, path });
    expect(r.status).toBe(404);
    expect(r.json).toEqual({ error: { code: 'NOT_FOUND', message: 'Not found' } });
  });

  it('serves non-API paths from the static assets', async () => {
    const r = await run(worker, createBackend(), { method: 'GET', path: '/events/' });
    expect(r.status).toBe(200);
    expect(r.text).toBe('static asset');
  });

  it('returns 500 INTERNAL and logs details without personal data when a handler throws', async () => {
    const b = createBackend();
    const h = await hold(b);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const r = await pay(b, h.json.orderId, payBody(), { SITE_URL: undefined });
    expect(r.status).toBe(500);
    expect(r.json).toEqual({ error: { code: 'INTERNAL', message: 'Something went wrong. Please try again.' } });
    expect(log).toHaveBeenCalledOnce();
    const line = JSON.parse(log.mock.calls[0][0]);
    expect(line).toMatchObject({ route: `POST /api/checkout/${h.json.orderId}/pay`, code: 'INTERNAL' });
    expect(log.mock.calls[0][0]).not.toMatch(/Naledi|naledi@/);
  });
});

describe('Supabase keys (F0-REQ-03, INV-8)', () => {
  it('every Supabase call uses the secret key and never the legacy key', async () => {
    const b = createBackend();
    await run(worker, b, { method: 'GET', path: '/api/events' });
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const h = await hold(b);
    await pay(b, h.json.orderId);
    await run(worker, b, { method: 'POST', path: '/api/payfast/itn', body: await itnBody({ orderId: h.json.orderId }), headers: ITN_HEADERS });
    await run(worker, b, { method: 'GET', path: `/api/orders/${IDS.PAID_ORDER}` });
    const calls = supabaseCalls(b);
    expect(calls.length).toBeGreaterThan(5);
    for (const c of calls) {
      expect(c.headers.apikey).toBe(env.SUPABASE_SECRET_KEY);
      expect(JSON.stringify(c.headers)).not.toContain(env.SUPABASE_SERVICE_ROLE_KEY);
    }
  });
});
