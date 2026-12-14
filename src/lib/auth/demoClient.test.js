// Demo auth client (docs/DEMO.md): the same auth calls as supabase-js,
// backed by the demo Worker's /api/demo/auth/* and localStorage.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDemoAuthClient } from './demoClient.js';

const DEMO = { code: '123456', accounts: [{ key: 'delegate', home: '/account/', email: 'delegate@demo.afrilink', label: 'Delegate', description: 'x' }] };
const SESSION = { access_token: 'a.b.c', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: 'd0000000-0000-4000-8000-000000000001', email: 'delegate@demo.afrilink' } };
const res = (body, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));

afterEach(() => localStorage.clear());

describe('createDemoAuthClient', () => {
  it('sends a code, verifies it, stores the session and reports SIGNED_IN', async () => {
    const fetchImpl = vi.fn((url) => (String(url).endsWith('/otp') ? res({ sent: true }) : res({ session: SESSION })));
    const client = createDemoAuthClient(DEMO, { fetchImpl, storageKey: 'k' });
    const events = [];
    client.auth.onAuthStateChange((e) => events.push(e));
    expect(client.demo).toBe(DEMO);
    expect(await client.auth.signInWithOtp({ email: 'delegate@demo.afrilink', options: { captchaToken: 'demo' } })).toEqual({ data: {}, error: null });
    const v = await client.auth.verifyOtp({ email: 'delegate@demo.afrilink', token: '123456', type: 'email' });
    expect(v.error).toBeNull();
    expect(fetchImpl.mock.calls.map(([u]) => u)).toEqual(['/api/demo/auth/otp', '/api/demo/auth/verify']);
    expect(JSON.parse(fetchImpl.mock.calls[1][1].body)).toEqual({ email: 'delegate@demo.afrilink', token: '123456' });
    expect((await client.auth.getSession()).data.session).toEqual(SESSION);
    expect(events).toEqual(['SIGNED_IN']);
  });

  it('returns the error envelope as { error } and stores nothing', async () => {
    const client = createDemoAuthClient(DEMO, { fetchImpl: () => res({ error: { code: 'INVALID_CODE', message: 'Wrong' } }, 400), storageKey: 'k' });
    const v = await client.auth.verifyOtp({ email: 'delegate@demo.afrilink', token: '000000' });
    expect(v.error).toMatchObject({ status: 400, code: 'INVALID_CODE' });
    expect((await client.auth.getSession()).data.session).toBeNull();
  });

  it('signs out (SIGNED_OUT) and forgets an expired session', async () => {
    const client = createDemoAuthClient(DEMO, { fetchImpl: () => res({ session: SESSION }), storageKey: 'k' });
    await client.auth.verifyOtp({ email: 'delegate@demo.afrilink', token: '123456' });
    const cb = vi.fn();
    const { data } = client.auth.onAuthStateChange(cb);
    await client.auth.signOut({ scope: 'local' });
    expect(cb).toHaveBeenCalledWith('SIGNED_OUT', null);
    expect((await client.auth.getSession()).data.session).toBeNull();
    data.subscription.unsubscribe();
    localStorage.setItem('k-demo', JSON.stringify({ ...SESSION, expires_at: 1 }));
    expect((await client.auth.getSession()).data.session).toBeNull();
    expect(localStorage.getItem('k-demo')).toBeNull();
  });

  it('keeps the demo session apart from the Supabase session key', async () => {
    const client = createDemoAuthClient(DEMO, { fetchImpl: () => res({ session: SESSION }), storageKey: 'afrilink-portal-auth' });
    await client.auth.verifyOtp({ email: 'delegate@demo.afrilink', token: '123456' });
    expect(localStorage.getItem('afrilink-portal-auth')).toBeNull();
    expect(localStorage.getItem('afrilink-portal-auth-demo')).not.toBeNull();
  });
});

describe('config and client selection', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('a demo /api/config needs no Supabase values, and getAuthClient returns the demo client', async () => {
    const { loadAuthConfig, resetAuthConfig } = await import('./config.js');
    resetAuthConfig();
    const body = { supabaseUrl: '', supabasePublishableKey: '', turnstileSiteKey: '', demo: DEMO };
    vi.stubGlobal('fetch', vi.fn(() => res(body)));
    expect(await loadAuthConfig()).toEqual(body);
    const { getAuthClient } = await import('./client.js');
    const client = await getAuthClient();
    expect(client.demo).toEqual(DEMO);
    resetAuthConfig();
  });

  it('a real /api/config without Supabase values is still refused', async () => {
    const { loadAuthConfig, resetAuthConfig } = await import('./config.js');
    resetAuthConfig();
    await expect(loadAuthConfig(() => res({ supabaseUrl: '', supabasePublishableKey: '', turnstileSiteKey: '' }))).rejects.toThrow('CONFIG_INCOMPLETE');
    resetAuthConfig();
  });
});
