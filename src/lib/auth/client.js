// @ts-check
// The browser's Supabase client, for Auth only (AD-4): send code, verify code,
// refresh and sign out. Business data always goes through /api (src/lib/api).
// Loaded lazily, so pages that never sign in do not download supabase-js.
import { loadAuthConfig } from './config.js';

/** Shared by the three portal apps on the same origin, so one sign-in serves all. */
export const AUTH_STORAGE_KEY = 'afrilink-portal-auth';

/** @type {Promise<import('@supabase/supabase-js').SupabaseClient> | null} */
let pending = null;

/** @returns {Promise<import('@supabase/supabase-js').SupabaseClient>} */
export function getAuthClient() {
  if (!pending) {
    pending = Promise.all([import('@supabase/supabase-js'), loadAuthConfig()])
      .then(([{ createClient }, cfg]) =>
        createClient(cfg.supabaseUrl, cfg.supabasePublishableKey, {
          auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: false, // codes only, never links (AD-5)
            storageKey: AUTH_STORAGE_KEY,
          },
        })
      )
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
