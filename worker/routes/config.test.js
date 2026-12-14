// GET /api/config (E01, INV-8): only public sign-in values reach the browser.
import { describe, expect, it } from 'vitest';
import worker from '../index.js';
import { createBackend, env } from '../test/fake-backend.js';
import { run } from '../test/helpers.js';

describe('GET /api/config', () => {
  it('returns the Supabase URL, publishable key and Turnstile site key, cached 5 minutes', async () => {
    const b = createBackend();
    const r = await run(worker, b, { method: 'GET', path: '/api/config' });
    expect(r.status).toBe(200);
    expect(r.contentType).toBe('application/json; charset=utf-8');
    expect(r.cacheControl).toBe('public, max-age=300');
    expect(r.json).toEqual({
      supabaseUrl: env.SUPABASE_URL,
      supabasePublishableKey: env.SUPABASE_PUBLISHABLE_KEY,
      turnstileSiteKey: env.TURNSTILE_SITE_KEY,
    });
    expect(b.calls).toHaveLength(0);
  });

  it('never carries a secret', async () => {
    const r = await run(worker, createBackend(), { method: 'GET', path: '/api/config' });
    for (const name of ['SUPABASE_SECRET_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'PAYFAST_PASSPHRASE', 'PAYFAST_MERCHANT_KEY', 'RESEND_API_KEY', 'LINK_SIGNING_SECRET']) {
      expect(r.text).not.toContain(env[name]);
    }
  });

  it('answers with empty strings rather than failing when a value is unset', async () => {
    const r = await run(worker, createBackend(), { method: 'GET', path: '/api/config' }, { TURNSTILE_SITE_KEY: undefined });
    expect(r.status).toBe(200);
    expect(r.json.turnstileSiteKey).toBe('');
  });
});
