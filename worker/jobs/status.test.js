// GET /api/admin/ops-status (F0-REQ-10, F0-REQ-27) and its Cloudflare Access
// guard (AD-7). Access certs come from the fake backend's JWKS endpoint.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { generateKeyPair } from 'jose';
import worker from '../index.js';
import { buildOpsStatus } from './status.js';
import { accessToken, ACCESS_TEAM_DOMAIN, createBackend } from '../test/fake-backend.js';
import { run } from '../test/helpers.js';

afterEach(() => vi.restoreAllMocks());

const MIN = 60 * 1000;
const ago = (ms) => new Date(Date.now() - ms).toISOString();

/** @param {ReturnType<typeof createBackend>} b */
const opsStatus = async (b, { token, headers = {}, envOverrides = {}, path = '/api/admin/ops-status' } = {}) =>
  run(worker, b, {
    method: 'GET',
    path,
    headers: { ...(token === undefined ? { 'Cf-Access-Jwt-Assertion': await accessToken() } : token ? { 'Cf-Access-Jwt-Assertion': token } : {}), ...headers },
  }, envOverrides);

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
      warnings: [],
      checkedAt: expect.any(String),
    });
    expect(r.text).not.toContain('@');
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
    const r = await opsStatus(createBackend({ failRpcOnce: 'outbox_status' }));
    expect(r.status).toBe(500);
    expect(r.json.error.code).toBe('INTERNAL');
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
  ])('returns 401 UNAUTHORIZED for %s', async (_label, makeToken) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const b = createBackend();
    const r = await opsStatus(b, { token: (await makeToken()) ?? '' });
    expect(r.status).toBe(401);
    expect(r.json).toEqual({ error: { code: 'UNAUTHORIZED', message: 'Sign in through Cloudflare Access to continue.' } });
    expect(b.calls.filter((c) => c.url.includes('/rpc/'))).toHaveLength(0);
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
    const r = await opsStatus(createBackend(), { token: '', path: '/api/admin/nope' });
    expect(r.status).toBe(401);
    const ok = await opsStatus(createBackend(), { path: '/api/admin/nope' });
    expect(ok.status).toBe(404);
    expect(ok.json.error.code).toBe('NOT_FOUND');
  });
});
