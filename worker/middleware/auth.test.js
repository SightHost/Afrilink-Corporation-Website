// requireUser / requireStaff (AD-2, AD-7; E01-REQ-09, E01-REQ-10,
// E01-REQ-13, E01-REQ-14). Supabase tokens come from the fake backend's ES256
// JWKS; PostgREST calls made with the publishable key run as the token's sub.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { generateKeyPair } from 'jose';
import worker from '../index.js';
import { accessToken, bearer, createBackend, env, IDS, userToken, USERS } from '../test/fake-backend.js';
import { run, VALID_CHECKOUT } from '../test/helpers.js';
import { roleAccess } from '../lib/roles.js';

afterEach(() => vi.restoreAllMocks());

const restCalls = (/** @type {ReturnType<typeof createBackend>} */ b) => b.calls.filter((c) => c.url.includes('/rest/v1/'));

/** @param {ReturnType<typeof createBackend>} b */
const getMe = (b, /** @type {string | undefined} */ authorization) =>
  run(worker, b, { method: 'GET', path: '/api/me', headers: authorization === undefined ? {} : { Authorization: authorization } });

describe('requireUser on /api/me: bad tokens (E01-REQ-09)', () => {
  const otherEs256 = async () => userToken({ key: (await generateKeyPair('ES256')).privateKey });

  it.each([
    ['no Authorization header', async () => undefined],
    ['an empty header', async () => ''],
    ['a non-Bearer scheme', async () => `Basic ${btoa('a:b')}`],
    ['a garbage bearer', async () => 'Bearer not-a-jwt'],
    ['a tampered payload', async () => {
      const [h, , s] = (await userToken()).split('.');
      const forged = btoa(JSON.stringify({ sub: USERS.ADMIN, role: 'authenticated', aud: 'authenticated' })).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
      return `Bearer ${h}.${forged}.${s}`;
    }],
    ['an expired token', async () => bearer({ expiresInS: -60 })],
    ['a token from another issuer', async () => bearer({ issuer: 'https://evil-project.supabase.co/auth/v1' })],
    ['a token for another audience', async () => bearer({ audience: 'anon' })],
    ['an HS256 (legacy shared-secret) token', async () => bearer({ alg: 'HS256' })],
    ['a token signed by another ES256 key', async () => `Bearer ${await otherEs256()}`],
    ['role = anon', async () => bearer({ role: 'anon' })],
    ['role = service_role', async () => bearer({ role: 'service_role' })],
    ['no role claim', async () => bearer({ role: null })],
    ['no sub claim', async () => bearer({ withSub: false })],
  ])('returns 401 UNAUTHENTICATED for %s, with no Supabase data call', async (_label, makeHeader) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const b = createBackend();
    const header = await makeHeader();
    const r = await getMe(b, header);
    expect(r.status).toBe(401);
    expect(r.json).toEqual({ error: { code: 'UNAUTHENTICATED', message: 'Sign in to continue.' } });
    expect(restCalls(b)).toHaveLength(0);
    // One line of JSON with a code; never the token or an email
    expect(log).toHaveBeenCalledTimes(1);
    const line = log.mock.calls[0][0];
    expect(JSON.parse(line)).toMatchObject({ route: 'GET /api/me', code: 'UNAUTHENTICATED' });
    if (header) expect(line).not.toContain(header.replace(/^\S+\s+/, ''));
    expect(line).not.toContain('@');
  });

  it('fails closed with 503, not a sign-out, when SUPABASE_URL is unset', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const b = createBackend();
    const r = await run(worker, b, { method: 'GET', path: '/api/me', headers: { Authorization: await bearer() } }, { SUPABASE_URL: '' });
    expect(r.status).toBe(503);
    expect(r.json.error.code).toBe('AUTH_UNAVAILABLE');
    expect(b.calls).toHaveLength(0);
  });
});

describe('requireUser: a valid token queries as the user (E01-REQ-10)', () => {
  it('sends the publishable key as apikey and the caller\'s own Authorization header', async () => {
    const b = createBackend();
    const authorization = await bearer({ sub: USERS.DELEGATE });
    const r = await getMe(b, authorization);
    expect(r.status).toBe(200);
    const calls = restCalls(b);
    expect(calls.length).toBeGreaterThan(0);
    for (const c of calls) {
      expect(c.headers.apikey).toBe(env.SUPABASE_PUBLISHABLE_KEY);
      expect(c.headers.authorization).toBe(authorization);
      expect(JSON.stringify(c.headers)).not.toContain(env.SUPABASE_SECRET_KEY);
    }
  });

  it('accepts a header with extra spaces after Bearer', async () => {
    const r = await getMe(createBackend(), `Bearer   ${await userToken()}`);
    expect(r.status).toBe(200);
  });
});

describe('requireStaff on /api/admin/* (E01-REQ-13)', () => {
  /**
   * @param {string | null} user
   * @param {string} [path]
   */
  const admin = async (user, path = '/api/admin/nope') => {
    const b = createBackend();
    const r = await run(worker, b, {
      method: 'GET',
      path,
      headers: { 'Cf-Access-Jwt-Assertion': await accessToken(), ...(user ? { Authorization: await bearer({ sub: user }) } : {}) },
    });
    return { b, r };
  };

  it('returns 401 UNAUTHENTICATED with Access but no bearer', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { b, r } = await admin(null);
    expect(r.status).toBe(401);
    expect(r.json.error.code).toBe('UNAUTHENTICATED');
    expect(restCalls(b)).toHaveLength(0);
  });

  it.each([
    ['a plain user', USERS.PLAIN],
    ['a delegate', USERS.DELEGATE],
    ['check-in staff', USERS.CHECKIN],
  ])('returns 403 FORBIDDEN for %s', async (_label, user) => {
    const { r } = await admin(user);
    expect(r.status).toBe(403);
    expect(r.json).toEqual({ error: { code: 'FORBIDDEN', message: 'This page is for the Afrilink event team.' } });
  });

  it.each([
    ['finance', USERS.FINANCE],
    ['event_team', USERS.EVENT_TEAM],
    ['admin', USERS.ADMIN],
  ])('lets %s through to the admin routes (an unknown path then answers 404)', async (_label, user) => {
    const { b, r } = await admin(user);
    expect(r.status).toBe(404);
    expect(r.json.error.code).toBe('NOT_FOUND');
    // It read only the caller's own role rows
    const roleCall = restCalls(b).find((c) => c.url.includes('/rest/v1/user_roles'));
    expect(new URL(roleCall.url).searchParams.get('user_id')).toBe(`eq.${user}`);
  });

  it('checks Access before the session: a valid session without Access is 401 UNAUTHORIZED', async () => {
    const b = createBackend();
    const r = await run(worker, b, { method: 'GET', path: '/api/admin/ops-status', headers: { Authorization: await bearer({ sub: USERS.ADMIN }) } });
    expect(r.status).toBe(401);
    expect(r.json.error.code).toBe('UNAUTHORIZED');
    expect(b.calls.some((c) => c.url.includes('/auth/v1/'))).toBe(false);
  });

  it('returns 500 INTERNAL when the role read fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const b = createBackend({ failTables: { user_roles: true } });
    const r = await run(worker, b, {
      method: 'GET',
      path: '/api/admin/ops-status',
      headers: { 'Cf-Access-Jwt-Assertion': await accessToken(), Authorization: await bearer({ sub: USERS.ADMIN }) },
    });
    expect(r.status).toBe(500);
    expect(r.json.error.code).toBe('INTERNAL');
  });
});

describe('Access scope (E01-REQ-14)', () => {
  it.each(['/checkin', '/checkin/', '/checkin/42/scan'])('serves %s without any Access check', async (path) => {
    const b = createBackend();
    const r = await run(worker, b, { method: 'GET', path });
    expect(r.status).toBe(200);
    expect(b.calls.some((c) => c.url.includes('cloudflareaccess'))).toBe(false);
  });

  it('answers /api/checkin/* without Access (404 until E05 adds the routes)', async () => {
    const b = createBackend();
    const r = await run(worker, b, { method: 'GET', path: '/api/checkin/events' });
    expect(r.status).toBe(404);
    expect(r.json.error.code).toBe('NOT_FOUND');
    expect(b.calls.some((c) => c.url.includes('cloudflareaccess'))).toBe(false);
  });
});

describe('public routes need no sign-in and ignore any token', () => {
  it.each([
    ['GET /api/events', '/api/events'],
    ['GET /api/orders/:id', `/api/orders/${IDS.PAID_ORDER}`],
    ['GET /api/tickets/:id', `/api/tickets/${IDS.PAID_TICKET}`],
    ['GET /api/config', '/api/config'],
  ])('%s answers 200 with no token, and the same with a garbage one', async (_label, path) => {
    const plain = await run(worker, createBackend(), { method: 'GET', path });
    expect(plain.status).toBe(200);
    const withJunk = await run(worker, createBackend(), { method: 'GET', path, headers: { Authorization: 'Bearer junk' } });
    expect(withJunk.status).toBe(200);
    expect(withJunk.text).toBe(plain.text);
  });

  it('guest checkout still works with no token', async () => {
    const r = await run(worker, createBackend(), {
      method: 'POST',
      path: '/api/checkout',
      headers: { 'content-type': 'application/json' },
      body: VALID_CHECKOUT, // E02-REQ-12: no Authorization header
    });
    expect(r.status).toBe(200);
  });
});

describe('roleAccess mirrors has_role (screen choice only)', () => {
  it.each([
    [[], { console: false, checkin: false, admin: false }],
    [[{ role: 'delegate' }], { console: false, checkin: false, admin: false }],
    [[{ role: 'company_booker' }], { console: false, checkin: false, admin: false }],
    [[{ role: 'checkin_staff' }], { console: false, checkin: true, admin: false }],
    [[{ role: 'finance' }], { console: true, checkin: false, admin: false }],
    [[{ role: 'event_team' }], { console: true, checkin: true, admin: false }],
    [[{ role: 'admin' }], { console: true, checkin: true, admin: true }],
  ])('%j → %j', (rows, expected) => {
    expect(roleAccess(rows)).toEqual(expected);
  });
});
