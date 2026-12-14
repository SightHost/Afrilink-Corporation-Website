// Own delegate details (E01-REQ-19; OKR-3; AD-16).
import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from '../index.js';
import { bearer, createBackend, IDS, USERS } from '../test/fake-backend.js';
import { run } from '../test/helpers.js';

afterEach(() => vi.restoreAllMocks());

/**
 * @param {string} method
 * @param {string | null} sub
 * @param {unknown} [body]
 */
const call = async (method, sub, body, b = createBackend()) => ({
  b,
  r: await run(worker, b, {
    method,
    path: '/api/me/profile',
    headers: { ...(sub ? { Authorization: await bearer({ sub }) } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
    body,
  }),
});

const rpcCalls = (/** @type {ReturnType<typeof createBackend>} */ b, /** @type {string} */ fn) =>
  b.calls.filter((c) => new URL(c.url).pathname === `/rest/v1/rpc/${fn}`);

const VALID = { firstName: ' Sipho ', lastName: 'Dlamini-Khumalo', phone: '+27 82 000-0000', jobTitle: 'Engineer', company: '' };

describe('GET /api/me/profile', () => {
  it('returns the caller\'s own delegate details (no-store)', async () => {
    const { b, r } = await call('GET', USERS.DELEGATE);
    expect(r.status).toBe(200);
    expect(r.cacheControl).toBe('no-store');
    expect(r.json).toEqual({
      profile: { email: 'sipho@example.com', firstName: 'Sipho', lastName: 'Dlamini', phone: '0820000000', jobTitle: null, company: null },
    });
    const read = b.calls.find((c) => c.url.includes('/rest/v1/delegates'));
    expect(new URL(read.url).searchParams.get('user_id')).toBe(`eq.${USERS.DELEGATE}`);
  });

  it('returns { profile: null } for a person with no delegate record', async () => {
    const { r } = await call('GET', USERS.PLAIN);
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ profile: null });
  });

  it('returns only the caller\'s row even for event team, who may read every delegate', async () => {
    const { r } = await call('GET', USERS.EVENT_TEAM);
    expect(r.json).toEqual({ profile: null });
  });

  it('answers 401 without a token', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { r } = await call('GET', null);
    expect(r.status).toBe(401);
  });
});

describe('PUT /api/me/profile (E01-REQ-19)', () => {
  it('updates only the caller\'s row, audits the changed field names and records details_saved', async () => {
    const { b, r } = await call('PUT', USERS.DELEGATE, VALID);
    expect(r.status).toBe(200);
    expect(r.cacheControl).toBe('no-store');
    expect(r.json).toEqual({
      profile: { email: 'sipho@example.com', firstName: 'Sipho', lastName: 'Dlamini-Khumalo', phone: '+27 82 000-0000', jobTitle: 'Engineer', company: null },
    });
    expect(JSON.parse(rpcCalls(b, 'update_my_details')[0].body)).toEqual({
      p_first_name: ' Sipho ', p_last_name: 'Dlamini-Khumalo', p_phone: '+27 82 000-0000', p_job_title: 'Engineer', p_company: '',
    });
    expect(b.db.delegates.find((d) => d.id === IDS.OFFICE_DELEGATE)).toMatchObject({ first_name: 'Office', last_name: 'Manager' });
    expect(b.db.audit_log).toEqual([
      expect.objectContaining({ action: 'update_my_details', entity_id: IDS.DELEGATE_RECORD, changed_fields: ['last_name', 'phone', 'job_title'] }),
    ]);
    expect(b.db.portal_actions).toEqual([expect.objectContaining({ delegate_id: IDS.DELEGATE_RECORD, action: 'details_saved', ticket_id: null })]);
  });

  it('accepts missing optional fields as null', async () => {
    const { b, r } = await call('PUT', USERS.DELEGATE, { firstName: 'Sipho', lastName: 'Dlamini' });
    expect(r.status).toBe(200);
    expect(JSON.parse(rpcCalls(b, 'update_my_details')[0].body)).toMatchObject({ p_phone: null, p_job_title: null, p_company: null });
  });

  it.each([
    ['an email key', { ...VALID, email: 'new@example.com' }],
    ['an unknown key', { ...VALID, userId: USERS.ADMIN }],
    ['a missing last name', { firstName: 'Sipho' }],
    ['a number for a name', { firstName: 1, lastName: 'Dlamini' }],
    ['a body that is not an object', ['Sipho']],
  ])('refuses %s with 400 INVALID_REQUEST and changes nothing', async (_label, body) => {
    const { b, r } = await call('PUT', USERS.DELEGATE, body);
    expect(r.status).toBe(400);
    expect(r.json.error.code).toBe('INVALID_REQUEST');
    expect(rpcCalls(b, 'update_my_details')).toHaveLength(0);
    expect(b.db.delegates.find((d) => d.id === IDS.DELEGATE_RECORD)?.email).toBe('sipho@example.com');
  });

  it('refuses a body that is not JSON with 400 INVALID_REQUEST', async () => {
    const { r } = await call('PUT', USERS.DELEGATE, '{not json');
    expect(r.status).toBe(400);
    expect(r.json.error.code).toBe('INVALID_REQUEST');
  });

  it.each([
    ['an empty first name', { ...VALID, firstName: '  ' }],
    ['a phone with letters', { ...VALID, phone: 'call me maybe' }],
    ['a job title over 120 characters', { ...VALID, jobTitle: 'x'.repeat(121) }],
  ])('maps the function\'s INVALID_DETAILS for %s to 400 with a message', async (_label, body) => {
    const { b, r } = await call('PUT', USERS.DELEGATE, body);
    expect(r.status).toBe(400);
    expect(r.json.error.code).toBe('INVALID_DETAILS');
    expect(r.json.error.message).toMatch(/first and last name are required/);
    expect(b.db.portal_actions).toHaveLength(0);
  });

  it('answers 403 FORBIDDEN for a person with no delegate record', async () => {
    const { r } = await call('PUT', USERS.PLAIN, VALID);
    expect(r.status).toBe(403);
    expect(r.json.error.code).toBe('FORBIDDEN');
  });

  it('answers 401 without a token, before any data call', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { b, r } = await call('PUT', null, VALID);
    expect(r.status).toBe(401);
    expect(b.calls.filter((c) => c.url.includes('/rest/v1/'))).toHaveLength(0);
  });
});
