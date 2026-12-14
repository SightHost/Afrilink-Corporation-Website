// Worker tests for the Hono app: one block per row of the story's I/O matrix.
// Supabase, PayFast, DNS and Resend are the in-memory fake in test/fake-backend.js.
import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from './index.js';
import { createBackend, env, IDS, SUPABASE_URL } from './test/fake-backend.js';
import { ITN_HEADERS, itnBody, run, runScheduled, VALID_CHECKOUT } from './test/helpers.js';

const JSON_CT = 'application/json; charset=utf-8';

/** @param {ReturnType<typeof createBackend>} b */
const supabaseCalls = (b) => b.calls.filter((c) => c.url.startsWith(SUPABASE_URL));

afterEach(() => vi.restoreAllMocks());

describe('GET /api/events (F0-REQ-05)', () => {
  it.each(['/api/events', '/api/events/'])('returns upcoming and past published events at %s', async (path) => {
    const b = createBackend();
    const r = await run(worker, b, { method: 'GET', path });
    expect(r.status).toBe(200);
    expect(r.contentType).toBe(JSON_CT);
    expect(r.cacheControl).toBe('public, max-age=60');

    const { upcoming, past } = r.json;
    expect(upcoming.map((e) => e.slug)).toEqual(['tech-summit']);
    expect(past.map((e) => e.slug)).toEqual(['past-summit', 'older-past']); // most recent first
    expect(upcoming[0]).not.toHaveProperty('id');
    const types = upcoming[0].ticket_types;
    expect(types.map((t) => t.name)).toEqual(['Early bird', 'General', 'VIP']);
    expect(types[0]).toMatchObject({ salesOpen: false, remaining: 0 });
    expect(types[1]).toMatchObject({ salesOpen: true, remaining: 95 }); // 100 - 3 sold - 2 held
    expect(types[2]).toMatchObject({ salesOpen: true, remaining: 4 });
    expect(types[1]).not.toHaveProperty('sort_order');
    expect(past[0].event_media).toEqual([
      { url: 'https://cdn.test/a.jpg', caption: 'First' },
      { url: 'https://cdn.test/b.jpg', caption: 'Second' },
    ]);
  });

  it.each(['events', 'ticket_availability'])('returns 500 INTERNAL when the %s read fails', async (table) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const b = createBackend({ failTables: { [table]: true } });
    const r = await run(worker, b, { method: 'GET', path: '/api/events' });
    expect(r.status).toBe(500);
    expect(r.json).toEqual({ error: { code: 'INTERNAL', message: 'Something went wrong. Please try again.' } });
    expect(log).toHaveBeenCalledOnce();
  });
});

describe('POST /api/checkout', () => {
  it('returns the signed PayFast form for a valid body (F0-REQ-05)', async () => {
    const b = createBackend();
    const r = await run(worker, b, { method: 'POST', path: '/api/checkout', body: VALID_CHECKOUT });
    expect(r.status).toBe(200);
    expect(r.contentType).toBe(JSON_CT);
    expect(r.cacheControl).toBeNull();
    const orderId = 'aaaaaaaa-0000-4000-8000-000000000001';
    expect(r.json.orderId).toBe(orderId);
    expect(r.json.action).toBe('https://sandbox.payfast.co.za/eng/process');
    const fields = Object.fromEntries(r.json.fields);
    expect(fields).toMatchObject({
      merchant_id: env.PAYFAST_MERCHANT_ID,
      return_url: `https://afrilinkcorp.test/events/success/?order=${orderId}`,
      notify_url: 'https://afrilinkcorp.test/api/payfast/itn',
      name_first: 'Naledi',
      name_last: 'van der Merwe',
      email_address: 'Naledi@Example.com',
      m_payment_id: orderId,
      amount: '700.00',
      item_name: 'Tech Summit — 2 x General',
    });
    expect(fields.signature).toMatch(/^[0-9a-f]{32}$/);

    const rpc = supabaseCalls(b).find((c) => c.url.endsWith('/rest/v1/rpc/create_order'));
    expect(JSON.parse(rpc.body)).toEqual({
      p_ticket_type_id: 10,
      p_quantity: 2,
      p_name: 'Naledi  van der Merwe',
      p_email: 'Naledi@Example.com',
      p_phone: '082 555 0000',
    });
  });

  it('accepts numeric strings and sends a missing phone as null', async () => {
    const b = createBackend();
    const r = await run(worker, b, {
      method: 'POST',
      path: '/api/checkout',
      body: { ticketTypeId: '10', quantity: '1', name: 'Jo', email: 'jo@example.co.za' },
    });
    expect(r.status).toBe(200);
    const rpc = supabaseCalls(b).find((c) => c.url.endsWith('/rest/v1/rpc/create_order'));
    expect(JSON.parse(rpc.body)).toMatchObject({ p_ticket_type_id: 10, p_quantity: 1, p_phone: null });
  });

  const invalidCases = [
    ['bad JSON', '{"ticketTypeId": 10,', 'Invalid request.'],
    ['empty body', '', 'Invalid request.'],
    ['JSON null', 'null', 'Please choose a ticket type.'],
    ['missing ticket type', { ...VALID_CHECKOUT, ticketTypeId: undefined }, 'Please choose a ticket type.'],
    ['ticket type 0', { ...VALID_CHECKOUT, ticketTypeId: 0 }, 'Please choose a ticket type.'],
    ['ticket type 1.5', { ...VALID_CHECKOUT, ticketTypeId: 1.5 }, 'Please choose a ticket type.'],
    ['ticket type text', { ...VALID_CHECKOUT, ticketTypeId: 'abc' }, 'Please choose a ticket type.'],
    ['quantity 0', { ...VALID_CHECKOUT, quantity: 0 }, 'Please choose between 1 and 10 tickets.'],
    ['quantity 11', { ...VALID_CHECKOUT, quantity: 11 }, 'Please choose between 1 and 10 tickets.'],
    ['quantity missing', { ...VALID_CHECKOUT, quantity: undefined }, 'Please choose between 1 and 10 tickets.'],
    ['name of one letter', { ...VALID_CHECKOUT, name: ' A ' }, 'Please enter your full name.'],
    ['name missing', { ...VALID_CHECKOUT, name: undefined }, 'Please enter your full name.'],
    ['bad email', { ...VALID_CHECKOUT, email: 'nobody@nowhere' }, 'Please enter a valid email address.'],
    // Several bad fields: the first one in the legacy order wins
    ['everything wrong', { ticketTypeId: -1, quantity: 0, name: '', email: 'x' }, 'Please choose a ticket type.'],
    ['quantity and email wrong', { ...VALID_CHECKOUT, quantity: 50, email: 'x' }, 'Please choose between 1 and 10 tickets.'],
  ];

  it.each(invalidCases)('rejects %s with 400 INVALID_REQUEST (F0-REQ-06)', async (_label, body, message) => {
    const b = createBackend();
    const r = await run(worker, b, { method: 'POST', path: '/api/checkout', body, headers: { 'content-type': 'application/json' } });
    expect(r.status).toBe(400);
    expect(r.contentType).toBe(JSON_CT);
    expect(r.json).toEqual({ error: { code: 'INVALID_REQUEST', message } });
    expect(supabaseCalls(b)).toHaveLength(0);
  });

  const dbCases = [
    ['TICKET_TYPE_NOT_FOUND', { ticketTypeId: 999 }, 404, 'That ticket type no longer exists.'],
    ['EVENT_NOT_AVAILABLE', { ticketTypeId: 30 }, 409, 'This event is not available for booking.'],
    ['SALES_CLOSED', { ticketTypeId: 12 }, 409, 'Ticket sales for this event have closed.'],
    ['SOLD_OUT', { ticketTypeId: 11, quantity: 5 }, 409, 'Sorry, there are not enough tickets left for that quantity.'],
  ];

  it.each(dbCases)('maps the database code %s to its status and message (F0-REQ-06)', async (code, patch, status, message) => {
    const b = createBackend();
    const r = await run(worker, b, { method: 'POST', path: '/api/checkout', body: { ...VALID_CHECKOUT, ...patch } });
    expect(r.status).toBe(status);
    expect(r.json).toEqual({ error: { code, message } });
  });

  it('maps INVALID_QUANTITY raised by the database', async () => {
    const b = createBackend({ rpcError: { status: 400, message: 'INVALID_QUANTITY' } });
    const r = await run(worker, b, { method: 'POST', path: '/api/checkout', body: VALID_CHECKOUT });
    expect(r.status).toBe(400);
    expect(r.json).toEqual({ error: { code: 'INVALID_QUANTITY', message: 'Please choose between 1 and 10 tickets.' } });
  });

  it('returns 500 INTERNAL for an unknown database error', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const b = createBackend({ rpcError: { status: 500, message: 'could not serialize access' } });
    const r = await run(worker, b, { method: 'POST', path: '/api/checkout', body: VALID_CHECKOUT });
    expect(r.status).toBe(500);
    expect(r.json).toEqual({ error: { code: 'INTERNAL', message: 'Something went wrong. Please try again.' } });
    expect(log).toHaveBeenCalledOnce();
  });
});

describe('GET /api/orders/:id and /api/tickets/:id', () => {
  it('returns a paid order with its tickets, no-store (F0-REQ-05)', async () => {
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
    });
  });

  it('hides tickets of an unpaid order', async () => {
    const r = await run(worker, createBackend(), { method: 'GET', path: `/api/orders/${IDS.PENDING_ORDER}` });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ status: 'pending', tickets: [] });
  });

  it.each([
    ['unknown order', `/api/orders/${IDS.UNKNOWN}`],
    ['non-uuid order', '/api/orders/not-a-uuid'],
    ['unknown ticket', `/api/tickets/${IDS.UNKNOWN}`],
    ['non-uuid ticket', '/api/tickets/123'],
    ['ticket of an unpaid order', `/api/tickets/${IDS.UNPAID_ORDER_TICKET}`],
  ])('returns 404 NOT_FOUND for %s (F0-REQ-06)', async (_label, path) => {
    const r = await run(worker, createBackend(), { method: 'GET', path });
    expect(r.status).toBe(404);
    expect(r.contentType).toBe(JSON_CT);
    expect(r.json).toEqual({ error: { code: 'NOT_FOUND', message: 'Not found' } });
  });

  it('returns a ticket of a paid order, no-store (F0-REQ-05)', async () => {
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
});

describe('POST /api/payfast/itn (F0-REQ-05)', () => {
  const itn = async (b, opts = {}) =>
    run(worker, b, {
      method: 'POST',
      path: '/api/payfast/itn',
      body: await itnBody(opts),
      headers: opts.sourceIp ? { ...ITN_HEADERS, 'CF-Connecting-IP': opts.sourceIp } : ITN_HEADERS,
    });

  it('issues tickets and emails once through the outbox, and answers OK to a repeat notice (F0-REQ-08, F0-REQ-11)', async () => {
    const b = createBackend();
    const first = await itn(b);
    expect(first.status).toBe(200);
    expect(first.text).toBe('OK');
    expect(b.db.orders.find((o) => o.id === IDS.PENDING_ORDER)).toMatchObject({ status: 'paid', pf_payment_id: 'pf-900' });
    expect(b.db.tickets.filter((t) => t.order_id === IDS.PENDING_ORDER && t.id.startsWith('aaaaaaaa'))).toHaveLength(2);

    // complete_order enqueued one row; the kick (waitUntil) drained it
    expect(b.db.email_outbox).toHaveLength(1);
    const row = b.db.email_outbox[0];
    expect(row).toMatchObject({ template: 'ticket-confirmation', recipient: 'thandi@example.com', order_id: IDS.PENDING_ORDER, status: 'sent', attempts: 1 });
    expect(b.emails).toHaveLength(1);
    expect(b.emails[0]).toMatchObject({ from: env.EVENTS_FROM_EMAIL, to: ['thandi@example.com'], subject: 'Your tickets: Tech Summit' });
    expect(b.resendRequests[0].headers['idempotency-key']).toBe(row.id);
    // A kick beats as outbox-kick; only the cron keeps outbox-drain fresh
    expect(b.db.job_heartbeats.map((h) => h.job)).toEqual(['outbox-kick']);
    // The handler no longer reads ticket types for the email
    expect(supabaseCalls(b).some((c) => c.url.includes('/rest/v1/ticket_types'))).toBe(false);

    const repeat = await itn(b);
    expect(repeat.status).toBe(200);
    expect(repeat.text).toBe('OK');
    expect(b.db.tickets.filter((t) => t.id.startsWith('aaaaaaaa'))).toHaveLength(2);
    expect(b.db.email_outbox).toHaveLength(1);
    expect(b.emails).toHaveLength(1);
  });

  it('answers OK even when Resend is down; the row waits for the cron drain', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const b = createBackend({ resendFailures: { count: 1, status: 500 } });
    const r = await itn(b);
    expect(r.status).toBe(200);
    expect(r.text).toBe('OK');
    expect(b.db.email_outbox[0]).toMatchObject({ status: 'pending', attempts: 1, last_error: 'HTTP 500 internal_server_error' });
    expect(b.emails).toHaveLength(0);
  });

  it('answers OK when the kicked drain itself fails (logged, retried by cron)', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const b = createBackend({ failRpcOnce: 'claim_outbox' });
    const r = await itn(b);
    expect(r.status).toBe(200);
    expect(b.db.email_outbox[0].status).toBe('pending');
    expect(log.mock.calls.map(([l]) => JSON.parse(l))).toContainEqual(expect.objectContaining({ code: 'KICK_FAILED' }));
  });

  it('marks a CANCELLED order failed through fail_order', async () => {
    const b = createBackend();
    const r = await itn(b, { orderId: IDS.CANCEL_ORDER, status: 'CANCELLED', amount: '1500.00' });
    expect(r.status).toBe(200);
    expect(r.text).toBe('OK');
    expect(b.db.orders.find((o) => o.id === IDS.CANCEL_ORDER).status).toBe('failed');
    const rpc = supabaseCalls(b).filter((c) => c.url.endsWith('/rest/v1/rpc/fail_order'));
    expect(rpc.map((c) => JSON.parse(c.body))).toEqual([{ p_order_id: IDS.CANCEL_ORDER }]);
    expect(supabaseCalls(b).some((c) => c.method === 'PATCH')).toBe(false);
    expect(b.emails).toHaveLength(0);
    expect(b.db.email_outbox).toHaveLength(0);
  });

  it.each([
    ['a non-uuid id', { orderId: 'nope' }, {}, 'BAD_REQUEST', 'Bad request'],
    ['an unknown order', { orderId: IDS.UNKNOWN }, {}, 'UNKNOWN_ORDER', 'Unknown order'],
    ['a forged signature', { badSignature: true }, {}, 'INVALID_NOTIFICATION', 'Invalid notification'],
    ['a wrong amount', { amount: '1.00' }, {}, 'INVALID_NOTIFICATION', 'Invalid notification'],
    ['a wrong merchant_id', { merchantId: '99999999' }, {}, 'INVALID_NOTIFICATION', 'Invalid notification'],
    ['a source IP that is not PayFast', { sourceIp: '203.0.113.9' }, {}, 'INVALID_NOTIFICATION', 'Invalid notification'],
    ['a validate reply other than VALID', {}, { validateReply: 'INVALID' }, 'INVALID_NOTIFICATION', 'Invalid notification'],
  ])('rejects %s with 400', async (_label, opts, backendOpts, code, message) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const b = createBackend(backendOpts);
    const r = await itn(b, opts);
    expect(r.status).toBe(400);
    expect(r.json).toEqual({ error: { code, message } });
    expect(b.db.orders.find((o) => o.id === IDS.PENDING_ORDER).status).toBe('pending');
  });
});

describe('scheduled() Cron Trigger (F0-REQ-09, F0-REQ-26)', () => {
  it('drains due outbox rows and writes a heartbeat', async () => {
    const b = createBackend();
    // A paid order whose kick never ran: the row is waiting in the outbox
    await run(worker, b, { method: 'POST', path: '/api/payfast/itn', body: await itnBody(), headers: ITN_HEADERS }, { RESEND_API_KEY: undefined });
    vi.spyOn(console, 'log').mockImplementation(() => {});
    expect(b.db.email_outbox[0].status).toBe('pending');
    expect(b.emails).toHaveLength(0);

    await runScheduled(worker, b);
    expect(b.db.email_outbox[0]).toMatchObject({ status: 'sent', attempts: 1 });
    expect(b.emails).toHaveLength(1);
    expect(b.db.job_heartbeats.map((h) => h.job).sort()).toEqual(['outbox-drain', 'outbox-kick']);
  });

  it('logs DRAIN_FAILED as one-line JSON when the claim fails, and still beats', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const b = createBackend({ failRpcOnce: 'claim_outbox' });
    await expect(runScheduled(worker, b)).resolves.toBeTruthy();
    expect(log.mock.calls.map(([l]) => JSON.parse(l))).toContainEqual(expect.objectContaining({ job: 'outbox-drain', code: 'DRAIN_FAILED' }));
    expect(b.db.job_heartbeats.map((h) => h.job)).toEqual(['outbox-drain']);
  });

  it('writes a heartbeat even when there is nothing to send', async () => {
    const b = createBackend();
    await runScheduled(worker, b);
    expect(b.db.job_heartbeats).toHaveLength(1);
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
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const r = await run(worker, createBackend(), { method: 'POST', path: '/api/checkout', body: VALID_CHECKOUT }, { SITE_URL: undefined });
    expect(r.status).toBe(500);
    expect(r.json).toEqual({ error: { code: 'INTERNAL', message: 'Something went wrong. Please try again.' } });
    expect(log).toHaveBeenCalledOnce();
    const line = JSON.parse(log.mock.calls[0][0]);
    expect(line).toMatchObject({ route: 'POST /api/checkout', code: 'INTERNAL' });
    expect(log.mock.calls[0][0]).not.toContain('Naledi');
  });
});

describe('Supabase keys (F0-REQ-03, INV-8)', () => {
  it('every Supabase call uses the secret key and never the legacy key', async () => {
    const b = createBackend();
    await run(worker, b, { method: 'GET', path: '/api/events' });
    await run(worker, b, { method: 'POST', path: '/api/checkout', body: VALID_CHECKOUT });
    await run(worker, b, { method: 'POST', path: '/api/payfast/itn', body: await itnBody(), headers: ITN_HEADERS });
    await run(worker, b, { method: 'GET', path: `/api/orders/${IDS.PAID_ORDER}` });
    const calls = supabaseCalls(b);
    expect(calls.length).toBeGreaterThan(5);
    for (const c of calls) {
      expect(c.headers.apikey).toBe(env.SUPABASE_SECRET_KEY);
      expect(JSON.stringify(c.headers)).not.toContain(env.SUPABASE_SERVICE_ROLE_KEY);
    }
  });
});
