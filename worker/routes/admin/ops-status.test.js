// GET /api/admin/ops-status (F0-REQ-10, F0-REQ-27, E01-REQ-13) and the
// Cloudflare Access guard in front of every /api/admin/* path (AD-7). Moved
// from worker/jobs/status.test.js: the read now runs as the signed-in admin
// through admin_ops_status() under RLS instead of the secret key.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { generateKeyPair } from 'jose';
import worker from '../../index.js';
import { buildOpsStatus } from './ops-status.js';
import { accessToken, ACCESS_TEAM_DOMAIN, bearer, createBackend, env, USERS } from '../../test/fake-backend.js';
import { run } from '../../test/helpers.js';

afterEach(() => vi.restoreAllMocks());

const MIN = 60 * 1000;
const ago = (ms) => new Date(Date.now() - ms).toISOString();

/**
 * @param {ReturnType<typeof createBackend>} b
 * @param {{ token?: string | null, user?: string | null, headers?: Record<string, string>, envOverrides?: Record<string, unknown>, path?: string }} [o]
 *   token: Access JWT (undefined = a valid one, '' = none); user: a USERS id for the bearer (null = no bearer)
 */
const opsStatus = async (b, { token, user = USERS.ADMIN, headers = {}, envOverrides = {}, path = '/api/admin/ops-status' } = {}) =>
  run(
    worker,
    b,
    {
      method: 'GET',
      path,
      headers: {
        ...(token === undefined ? { 'Cf-Access-Jwt-Assertion': await accessToken() } : token ? { 'Cf-Access-Jwt-Assertion': token } : {}),
        ...(user ? { Authorization: await bearer({ sub: user }) } : {}),
        ...headers,
      },
    },
    envOverrides
  );

const outboxRow = (overrides) => ({
  id: crypto.randomUUID(), template: 'ticket-confirmation', recipient: 'x@example.com', data: {}, order_id: null,
  status: 'pending', attempts: 0, next_attempt_at: ago(0), claimed_at: null, sent_at: null, provider_id: null,
  last_error: null, created_at: ago(0), ...overrides,
});

describe('GET /api/admin/ops-status', () => {
  it('returns aggregates and no warnings when all is well (no-store)', async () => {
    const b = createBackend();
    b.db.job_heartbeats.push({ job: 'outbox-drain', last_beat_at: ago(1 * MIN), details: {} });
    b.db.email_outbox.push(outboxRow({ created_at: ago(2 * MIN) }), outboxRow({ status: 'sent', created_at: ago(60 * MIN) }));
    const r = await opsStatus(b);
    expect(r.status).toBe(200);
    expect(r.contentType).toBe('application/json; charset=utf-8');
    expect(r.cacheControl).toBe('no-store');
    expect(r.json).toEqual({
      outbox: { pending: 1, stalePending: 0, oldestPendingAt: expect.any(String), failed: 0 },
      heartbeat: { job: 'outbox-drain', lastBeatAt: expect.any(String) },
      refusedInvoices: [],
      warnings: [],
      checkedAt: expect.any(String),
    });
    expect(r.text).not.toContain('@');
  });

  it('reads as the admin through admin_ops_status with the publishable key, never the secret key', async () => {
    const b = createBackend();
    const authorization = await bearer({ sub: USERS.ADMIN });
    const r = await run(worker, b, {
      method: 'GET',
      path: '/api/admin/ops-status',
      headers: { 'Cf-Access-Jwt-Assertion': await accessToken(), Authorization: authorization },
    });
    expect(r.status).toBe(200);
    const rest = b.calls.filter((c) => c.url.includes('/rest/v1/'));
    expect(rest.map((c) => new URL(c.url).pathname)).toEqual(['/rest/v1/user_roles', '/rest/v1/rpc/admin_ops_status']);
    for (const c of rest) {
      expect(c.headers.apikey).toBe(env.SUPABASE_PUBLISHABLE_KEY);
      expect(c.headers.authorization).toBe(authorization);
    }
    expect(b.calls.some((c) => c.url.includes('/rpc/outbox_status'))).toBe(false);
  });

  it('warns OUTBOX_STALE for a pending or sending row created 16 minutes ago (F0-REQ-10)', async () => {
    const b = createBackend();
    b.db.job_heartbeats.push({ job: 'outbox-drain', last_beat_at: ago(MIN), details: {} });
    b.db.email_outbox.push(outboxRow({ created_at: ago(16 * MIN) }), outboxRow({ status: 'sending', created_at: ago(17 * MIN) }));
    const r = await opsStatus(b);
    expect(r.json.outbox).toMatchObject({ pending: 2, stalePending: 2 });
    expect(r.json.warnings).toEqual([{ code: 'OUTBOX_STALE', message: '2 emails have waited more than 15 minutes to send.' }]);
  });

  it.each([
    ['last beat 61 minutes ago', [{ job: 'outbox-drain', last_beat_at: ago(61 * MIN), details: {} }], 'The email sender has not run for over an hour.'],
    ['no beat at all', [], 'The email sender has never run.'],
  ])('warns HEARTBEAT_STALE when the %s (F0-REQ-27)', async (_label, beats, message) => {
    const b = createBackend();
    b.db.job_heartbeats.push(...beats);
    const r = await opsStatus(b);
    expect(r.json.warnings).toEqual([{ code: 'HEARTBEAT_STALE', message }]);
  });

  it('warns OUTBOX_FAILED when rows failed', async () => {
    const b = createBackend();
    b.db.job_heartbeats.push({ job: 'outbox-drain', last_beat_at: ago(MIN), details: {} });
    b.db.email_outbox.push(outboxRow({ status: 'failed', created_at: ago(120 * MIN) }));
    const r = await opsStatus(b);
    expect(r.json.outbox.failed).toBe(1);
    expect(r.json.warnings).toEqual([{ code: 'OUTBOX_FAILED', message: '1 email could not be sent after every retry.' }]);
  });

  it('returns 500 INTERNAL when the status read fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const r = await opsStatus(createBackend({ failRpcOnce: 'admin_ops_status' }));
    expect(r.status).toBe(500);
    expect(r.json.error.code).toBe('INTERNAL');
  });

  it.each([
    ['event_team', USERS.EVENT_TEAM],
    ['finance', USERS.FINANCE],
  ])('returns 403 FORBIDDEN from the database for %s (admins only, E01-REQ-13)', async (_label, user) => {
    const b = createBackend();
    const r = await opsStatus(b, { user });
    expect(r.status).toBe(403);
    expect(r.json.error.code).toBe('FORBIDDEN');
    // The staff gate let them through; the database function refused
    expect(b.calls.some((c) => c.url.includes('/rpc/admin_ops_status'))).toBe(true);
  });
});

describe('buildOpsStatus', () => {
  it('treats a beat exactly one hour old as fresh and one just over as stale', () => {
    const now = Date.parse('2027-01-01T10:00:00Z');
    expect(buildOpsStatus({ last_beat_at: '2027-01-01T09:00:00Z' }, now).warnings).toEqual([]);
    expect(buildOpsStatus({ last_beat_at: '2027-01-01T08:59:59Z' }, now).warnings.map((w) => w.code)).toEqual(['HEARTBEAT_STALE']);
  });
});

describe('Cloudflare Access guard on /api/admin/* (F0-REQ-10, AD-7)', () => {
  const expired = () => accessToken({ expiresInS: -60 });
  const wrongAud = () => accessToken({ audience: 'another-app' });
  const wrongIssuer = () => accessToken({ issuer: 'https://evil.cloudflareaccess.com' });
  const otherKey = async () => accessToken({ key: (await generateKeyPair('RS256')).privateKey });

  it.each([
    ['no header', async () => null],
    ['a garbage token', async () => 'not-a-jwt'],
    ['an expired token', expired],
    ['a token for another application', wrongAud],
    ['a token from another issuer', wrongIssuer],
    ['a token signed by another key', otherKey],
  ])('returns 401 UNAUTHORIZED for %s, even with a valid admin session', async (_label, makeToken) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const b = createBackend();
    const r = await opsStatus(b, { token: (await makeToken()) ?? '' });
    expect(r.status).toBe(401);
    expect(r.json).toEqual({ error: { code: 'UNAUTHORIZED', message: 'Sign in through Cloudflare Access to continue.' } });
    expect(b.calls.filter((c) => c.url.includes('/rest/v1/'))).toHaveLength(0);
  });

  it.each([
    ['ACCESS_TEAM_DOMAIN', { ACCESS_TEAM_DOMAIN: '' }],
    ['ACCESS_AUD', { ACCESS_AUD: '' }],
    ['both', { ACCESS_TEAM_DOMAIN: undefined, ACCESS_AUD: undefined }],
  ])('fails closed when %s is unset', async (_label, envOverrides) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const r = await opsStatus(createBackend(), { envOverrides });
    expect(r.status).toBe(401);
    expect(r.json.error.code).toBe('UNAUTHORIZED');
    expect(JSON.parse(log.mock.calls[0][0])).toMatchObject({ code: 'ACCESS_NOT_CONFIGURED' });
  });

  it('accepts a team domain written as a URL', async () => {
    const b = createBackend();
    const r = await opsStatus(b, { envOverrides: { ACCESS_TEAM_DOMAIN: `https://${ACCESS_TEAM_DOMAIN}/` } });
    expect(r.status).toBe(200);
  });

  it('guards unknown /api/admin/* paths too', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const r = await opsStatus(createBackend(), { token: '', path: '/api/admin/nope' });
    expect(r.status).toBe(401);
    expect(r.json.error.code).toBe('UNAUTHORIZED');
    const ok = await opsStatus(createBackend(), { path: '/api/admin/nope' });
    expect(ok.status).toBe(404);
    expect(ok.json.error.code).toBe('NOT_FOUND');
  });
});
