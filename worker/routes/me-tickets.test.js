// My Tickets (E01-REQ-15, E01-REQ-16, E01-REQ-18, E01-REQ-20; OKR-3; AD-3).
import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from '../index.js';
import { bearer, createBackend, env, IDS, USERS } from '../test/fake-backend.js';
import { run } from '../test/helpers.js';

afterEach(() => vi.restoreAllMocks());

const get = async (/** @type {string} */ path, /** @type {string | null} */ sub, b = createBackend()) => ({
  b,
  r: await run(worker, b, { method: 'GET', path, headers: sub ? { Authorization: await bearer({ sub }) } : {} }),
});

const rpcCalls = (/** @type {ReturnType<typeof createBackend>} */ b, /** @type {string} */ fn) =>
  b.calls.filter((c) => new URL(c.url).pathname === `/rest/v1/rpc/${fn}`);

const EVENT = {
  title: 'Tech Summit',
  venue: 'Hall A',
  city: 'Johannesburg',
};

describe('GET /api/me/tickets (E01-REQ-15)', () => {
  it('returns the live named ticket and the bought legacy one, not the void one (no-store)', async () => {
    const { b, r } = await get('/api/me/tickets', USERS.DELEGATE);
    expect(r.status).toBe(200);
    expect(r.cacheControl).toBe('no-store');
    const ev = b.db.events.find((e) => e.id === 1);
    expect(r.json).toEqual({
      tickets: [
        {
          id: IDS.NAMED_TICKET,
          state: 'checked_in',
          holderName: 'Sipho Dlamini',
          checkedInAt: b.db.tickets.find((t) => t.id === IDS.NAMED_TICKET)?.checked_in_at,
          ticketType: 'VIP',
          event: { ...EVENT, startsAt: ev?.starts_at, endsAt: ev?.ends_at },
        },
        {
          id: IDS.PAID_TICKET,
          state: 'active',
          holderName: 'Sipho Dlamini',
          checkedInAt: null,
          ticketType: 'General',
          event: { ...EVENT, startsAt: ev?.starts_at, endsAt: ev?.ends_at },
        },
      ],
    });
    expect(r.json.tickets.map((/** @type {any} */ t) => t.id)).not.toContain(IDS.VOID_TICKET);
    expect(r.json.tickets.map((/** @type {any} */ t) => t.id)).not.toContain(IDS.OTHER_TICKET);
  });

  it('records one tickets_listed portal action, ids only (E01-REQ-20)', async () => {
    const { b } = await get('/api/me/tickets', USERS.DELEGATE);
    expect(b.db.portal_actions).toEqual([
      expect.objectContaining({ user_id: USERS.DELEGATE, delegate_id: IDS.DELEGATE_RECORD, action: 'tickets_listed', ticket_id: null }),
    ]);
    expect(JSON.parse(rpcCalls(b, 'record_portal_action')[0].body)).toEqual({ p_action: 'tickets_listed' });
  });

  it('returns { tickets: [] } and records nothing for a person with no tickets', async () => {
    const { b, r } = await get('/api/me/tickets', USERS.PLAIN);
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ tickets: [] });
    expect(rpcCalls(b, 'record_portal_action')).toHaveLength(0);
    expect(b.db.portal_actions).toHaveLength(0);
  });

  it('queries as the caller (publishable key and bearer), never the secret key (AD-3)', async () => {
    const { b } = await get('/api/me/tickets', USERS.DELEGATE);
    const supabaseCalls = b.calls.filter((c) => c.url.includes('/rest/v1/'));
    expect(supabaseCalls.length).toBeGreaterThan(0);
    for (const c of supabaseCalls) {
      expect(c.headers.apikey).toBe(env.SUPABASE_PUBLISHABLE_KEY);
      expect(c.headers.authorization).toMatch(/^Bearer /);
    }
  });

  it('a recording failure is logged and does not fail the list', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { r } = await get('/api/me/tickets', USERS.DELEGATE, createBackend({ failRpcOnce: 'record_portal_action' }));
    expect(r.status).toBe(200);
    expect(r.json.tickets).toHaveLength(2);
    const lines = log.mock.calls.map((c) => String(c[0]));
    expect(lines).toContain(JSON.stringify({ route: 'GET /api/me/tickets', code: 'PORTAL_ACTION_FAILED' }));
    expect(lines.join('\n')).not.toMatch(/@|Sipho/);
  });

  it('returns 500 INTERNAL when my_tickets fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { r } = await get('/api/me/tickets', USERS.DELEGATE, createBackend({ failRpcOnce: 'my_tickets' }));
    expect(r.status).toBe(500);
    expect(r.json.error.code).toBe('INTERNAL');
  });

  it('answers 401 UNAUTHENTICATED without a token, before any data call', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { b, r } = await get('/api/me/tickets', null);
    expect(r.status).toBe(401);
    expect(r.json.error.code).toBe('UNAUTHENTICATED');
    expect(b.calls.filter((c) => c.url.includes('/rest/v1/'))).toHaveLength(0);
  });
});

describe('GET /api/me/tickets/:id (E01-REQ-16)', () => {
  it('returns one of the caller\'s tickets and records ticket_viewed with its id', async () => {
    const { b, r } = await get(`/api/me/tickets/${IDS.PAID_TICKET}`, USERS.DELEGATE);
    expect(r.status).toBe(200);
    expect(r.cacheControl).toBe('no-store');
    expect(r.json.ticket).toMatchObject({ id: IDS.PAID_TICKET, state: 'active', holderName: 'Sipho Dlamini', ticketType: 'General' });
    expect(r.json.ticket.event).toMatchObject(EVENT);
    expect(b.db.portal_actions).toEqual([
      expect.objectContaining({ delegate_id: IDS.DELEGATE_RECORD, action: 'ticket_viewed', ticket_id: IDS.PAID_TICKET }),
    ]);
  });

  it('returns a void ticket by id, with state void', async () => {
    const { r } = await get(`/api/me/tickets/${IDS.VOID_TICKET}`, USERS.DELEGATE);
    expect(r.status).toBe(200);
    expect(r.json.ticket).toMatchObject({ id: IDS.VOID_TICKET, state: 'void' });
  });

  it('accepts an upper-case id and asks for the lower-case one', async () => {
    const { b, r } = await get(`/api/me/tickets/${IDS.NAMED_TICKET.toUpperCase()}`, USERS.DELEGATE);
    expect(r.status).toBe(200);
    expect(JSON.parse(rpcCalls(b, 'my_tickets')[0].body)).toEqual({ p_ticket_id: IDS.NAMED_TICKET });
  });

  it.each([
    ['another person\'s ticket', IDS.OTHER_TICKET, USERS.DELEGATE],
    ['an unknown id', IDS.UNKNOWN, USERS.DELEGATE],
    ['an unpaid order\'s ticket', IDS.UNPAID_ORDER_TICKET, USERS.DELEGATE],
    ['any ticket, for a person with no delegate record', IDS.PAID_TICKET, USERS.PLAIN],
    ['any ticket, for staff (staff read is not My Tickets)', IDS.PAID_TICKET, USERS.ADMIN],
  ])('answers 403 FORBIDDEN for %s, the same body every time, and records nothing', async (_label, id, sub) => {
    const { b, r } = await get(`/api/me/tickets/${id}`, sub);
    expect(r.status).toBe(403);
    expect(r.json).toEqual({ error: { code: 'FORBIDDEN', message: "This ticket isn't on your account." } });
    expect(rpcCalls(b, 'record_portal_action')).toHaveLength(0);
  });

  it('answers 404 NOT_FOUND for a malformed id, without a data call', async () => {
    const { b, r } = await get('/api/me/tickets/not-a-uuid', USERS.DELEGATE);
    expect(r.status).toBe(404);
    expect(r.json.error.code).toBe('NOT_FOUND');
    expect(b.calls.filter((c) => c.url.includes('/rest/v1/'))).toHaveLength(0);
  });

  it('a recording failure is logged with the ticket id only and does not fail the view', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { r } = await get(`/api/me/tickets/${IDS.NAMED_TICKET}`, USERS.DELEGATE, createBackend({ failRpcOnce: 'record_portal_action' }));
    expect(r.status).toBe(200);
    expect(r.json.ticket.id).toBe(IDS.NAMED_TICKET);
    expect(log.mock.calls.map((c) => String(c[0]))).toContain(
      JSON.stringify({ route: 'GET /api/me/tickets/:id', ticketId: IDS.NAMED_TICKET, code: 'PORTAL_ACTION_FAILED' })
    );
  });

  it('answers 401 without a token', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { r } = await get(`/api/me/tickets/${IDS.PAID_TICKET}`, null);
    expect(r.status).toBe(401);
  });
});

describe('old ticket links keep working (E01-REQ-18, AD-17)', () => {
  it('GET /api/tickets/:id answers the same with and without a bearer token', async () => {
    const { r: anon } = await get(`/api/tickets/${IDS.PAID_TICKET}`, null);
    const { r: signedIn } = await get(`/api/tickets/${IDS.PAID_TICKET}`, USERS.DELEGATE);
    const { r: stranger } = await get(`/api/tickets/${IDS.PAID_TICKET}`, USERS.PLAIN);
    expect(anon.status).toBe(200);
    expect(anon.json).toMatchObject({ id: IDS.PAID_TICKET, holder: 'Sipho Dlamini', orderId: IDS.PAID_ORDER, ticketType: 'General' });
    for (const r of [signedIn, stranger]) {
      expect(r.status).toBe(anon.status);
      expect(r.contentType).toBe(anon.contentType);
      expect(r.cacheControl).toBe(anon.cacheControl);
      expect(r.text).toBe(anon.text);
    }
  });

  it('GET /api/tickets/:id still answers the original keys only (no new ticket columns leak)', async () => {
    const { r } = await get(`/api/tickets/${IDS.NAMED_TICKET}`, null);
    expect(Object.keys(r.json).sort()).toEqual(['checkedInAt', 'event', 'holder', 'id', 'orderId', 'ticketType']);
  });
});
