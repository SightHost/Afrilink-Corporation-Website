// apiFetch (AD-4): bearer from the session, error envelope → ApiError, and a
// sign-in redirect only for an expired Supabase session.
import { describe, expect, it, vi } from 'vitest';
import { apiFetch, ApiError } from './client.js';

const res = (body, status = 200) => Promise.resolve(new Response(body == null ? '' : JSON.stringify(body), { status }));

describe('apiFetch', () => {
  it('sends the bearer token and returns the JSON body', async () => {
    const fetchImpl = vi.fn(() => res({ ok: true }));
    const data = await apiFetch('/api/me', {}, { fetchImpl, getAccessToken: async () => 'tok' });
    expect(data).toEqual({ ok: true });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('/api/me');
    expect(init.headers.get('authorization')).toBe('Bearer tok');
    expect(init.headers.get('accept')).toBe('application/json');
    expect(init.credentials).toBe('same-origin');
  });

  it('sends no Authorization header without a session', async () => {
    const fetchImpl = vi.fn(() => res({}));
    await apiFetch('/api/events', {}, { fetchImpl, getAccessToken: async () => null });
    expect(fetchImpl.mock.calls[0][1].headers.has('authorization')).toBe(false);
  });

  it('turns the error envelope into an ApiError', async () => {
    const err = await apiFetch('/api/x', {}, { fetchImpl: () => res({ error: { code: 'FORBIDDEN', message: 'No.' } }, 403), getAccessToken: async () => 't' }).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect({ status: err.status, code: err.code, message: err.message }).toEqual({ status: 403, code: 'FORBIDDEN', message: 'No.' });
  });

  it('redirects to sign-in on 401 UNAUTHENTICATED, but not on an Access 401 UNAUTHORIZED', async () => {
    const onUnauthenticated = vi.fn();
    await expect(
      apiFetch('/api/me', {}, { fetchImpl: () => res({ error: { code: 'UNAUTHENTICATED', message: 'x' } }, 401), getAccessToken: async () => 't', onUnauthenticated })
    ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    expect(onUnauthenticated).toHaveBeenCalledTimes(1);
    await expect(
      apiFetch('/api/admin/x', {}, { fetchImpl: () => res({ error: { code: 'UNAUTHORIZED', message: 'x' } }, 401), getAccessToken: async () => 't', onUnauthenticated })
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    expect(onUnauthenticated).toHaveBeenCalledTimes(1);
  });

  it('reports a network failure as NETWORK', async () => {
    await expect(apiFetch('/api/x', {}, { fetchImpl: () => Promise.reject(new TypeError('offline')), getAccessToken: async () => null })).rejects.toMatchObject({
      status: 0,
      code: 'NETWORK',
    });
  });
});
