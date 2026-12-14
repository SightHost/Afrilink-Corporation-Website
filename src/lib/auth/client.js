// @ts-check
// The browser's Supabase client, for Auth only (AD-4): send code, verify code,
// refresh and sign out. Business data always goes through /api (src/lib/api).
// Loaded lazily, so pages that never sign in do not download supabase-js.
// In the client demo (/api/config has `demo`, docs/DEMO.md) it is the demo
// stand-in from demoClient.js instead, with the same auth calls.
import { loadAuthConfig } from './config.js';
import { createDemoAuthClient } from './demoClient.js';

/** Shared by the three portal apps on the same origin, so one sign-in serves all. */
export const AUTH_STORAGE_KEY = 'afrilink-portal-auth';

/** @type {Promise<any> | null} */
let pending = null;

/** @returns {Promise<any>} a supabase-js client, or the demo stand-in with the same auth calls */
export function getAuthClient() {
  if (!pending) {
    // Fetched side by side as before; the demo simply ignores supabase-js
    pending = Promise.all([import('@supabase/supabase-js'), loadAuthConfig()])
      .then(([{ createClient }, cfg]) => {
        if (cfg.demo) return createDemoAuthClient(cfg.demo, { storageKey: AUTH_STORAGE_KEY });
        return createClient(cfg.supabaseUrl, cfg.supabasePublishableKey, {
          auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: false, // codes only, never links (AD-5)
            storageKey: AUTH_STORAGE_KEY,
          },
        });
      })
      .catch((err) => {
        pending = null;
        throw err;
      });
  }
  return pending;
}

/**
 * The current access token, refreshed by supabase-js when it is close to expiry.
 * @param {{ auth: { getSession: () => Promise<{ data: { session: { access_token: string } | null } }> } }} [client]
 * @returns {Promise<string | null>}
 */
export async function currentAccessToken(client) {
  const c = client ?? (await getAuthClient());
  const { data } = await c.auth.getSession();
  return data?.session?.access_token ?? null;
}
