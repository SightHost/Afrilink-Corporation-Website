// GET /api/me (E01): the caller, their own roles and the apps they may open.
import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from '../index.js';
import { bearer, createBackend, USERS } from '../test/fake-backend.js';
import { run } from '../test/helpers.js';

afterEach(() => vi.restoreAllMocks());

const me = async (/** @type {string} */ sub, b = createBackend()) => ({
  b,
  r: await run(worker, b, { method: 'GET', path: '/api/me', headers: { Authorization: await bearer({ sub, email: 'person@example.com' }) } }),
});

describe('GET /api/me', () => {
  it('returns the user, no roles and no access for a plain user (no-store)', async () => {
    const { r } = await me(USERS.PLAIN);
    expect(r.status).toBe(200);
    expect(r.contentType).toBe('application/json; charset=utf-8');
    expect(r.cacheControl).toBe('no-store');
    expect(r.json).toEqual({
      user: { id: USERS.PLAIN, email: 'person@example.com' },
      roles: [],
      access: { console: false, checkin: false, admin: false },
    });
  });

  it('returns event-scoped roles with eventId', async () => {
    const { r } = await me(USERS.CHECKIN);
    expect(r.json.roles).toEqual([{ role: 'checkin_staff', eventId: 1 }]);
    expect(r.json.access).toEqual({ console: false, checkin: true, admin: false });
  });

  it.each([
    ['finance', USERS.FINANCE, { console: true, checkin: false, admin: false }],
    ['event_team', USERS.EVENT_TEAM, { console: true, checkin: true, admin: false }],
  ])('gives %s the console', async (_label, sub, access) => {
    const { r } = await me(sub);
    expect(r.json.access).toEqual(access);
  });

  it('returns only the caller\'s own rows, even for an admin who may read every row', async () => {
    const { b, r } = await me(USERS.ADMIN);
    expect(r.json.roles).toEqual([
      { role: 'admin', eventId: null },
      { role: 'delegate', eventId: null },
    ]);
    expect(r.json.access).toEqual({ console: true, checkin: true, admin: true });
    const call = b.calls.find((c) => c.url.includes('/rest/v1/user_roles'));
    expect(new URL(call.url).searchParams.get('user_id')).toBe(`eq.${USERS.ADMIN}`);
  });

  it('returns 500 INTERNAL when the role read fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { r } = await me(USERS.PLAIN, createBackend({ failTables: { user_roles: true } }));
    expect(r.status).toBe(500);
    expect(r.json.error.code).toBe('INTERNAL');
  });
});
