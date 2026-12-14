// @ts-check
// Public sign-in settings from GET /api/config (E01, INV-8): the Supabase URL,
// the publishable key and the Turnstile site key. One build serves staging and
// production, so these are read at run time, once per page load.
import { withBase } from '../paths';

/**
 * @typedef {object} AuthConfig
 * @property {string} supabaseUrl
 * @property {string} supabasePublishableKey
 * @property {string} turnstileSiteKey
 * @property {import('./demoClient.js').DemoInfo} [demo] present only when the Worker runs the client demo (docs/DEMO.md)
 */

/** @type {Promise<AuthConfig> | null} */
let pending = null;

/**
 * @param {typeof fetch} [fetchImpl]
 * @returns {Promise<AuthConfig>}
 */
export function loadAuthConfig(fetchImpl) {
  if (!pending) {
    const doFetch = fetchImpl ?? fetch;
    pending = doFetch(withBase('/api/config'), { headers: { accept: 'application/json' }, credentials: 'same-origin' })
      .then(async (res) => {
        if (!res.ok) throw new Error(`CONFIG_${res.status}`);
        const cfg = /** @type {AuthConfig} */ (await res.json());
        if (!cfg.demo && (!cfg.supabaseUrl || !cfg.supabasePublishableKey)) throw new Error('CONFIG_INCOMPLETE');
        return cfg;
      })
      .catch((err) => {
        pending = null; // let the next attempt retry
        throw err;
      });
  }
  return pending;
}

/** Tests only: forget the cached config. */
export function resetAuthConfig() {
  pending = null;
}
