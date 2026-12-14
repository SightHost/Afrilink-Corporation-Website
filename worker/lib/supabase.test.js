import { afterEach, describe, expect, it, vi } from 'vitest';
import { systemClient, userClient } from './supabase.js';
import { createBackend, env } from '../test/fake-backend.js';

afterEach(() => vi.unstubAllGlobals());

describe('lib/supabase client factories (AD-2, AD-3)', () => {
  it('systemClient sends the secret key', async () => {
    const b = createBackend();
    vi.stubGlobal('fetch', b.fetch);
    await systemClient(env).from('events').select('id');
    expect(b.calls[0].headers.apikey).toBe(env.SUPABASE_SECRET_KEY);
  });

  it('userClient sends the publishable key and forwards the caller authorization', async () => {
    const b = createBackend();
    vi.stubGlobal('fetch', b.fetch);
    await userClient(env, 'Bearer user-access-token').from('events').select('id');
    expect(b.calls[0].headers.apikey).toBe(env.SUPABASE_PUBLISHABLE_KEY);
    expect(b.calls[0].headers.authorization).toBe('Bearer user-access-token');
  });
});
