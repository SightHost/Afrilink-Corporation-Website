// @ts-check
// Invisible Turnstile for the sign-in form (AD-5, INV-14: no puzzle). The
// browser only obtains a token; Supabase Auth verifies it (supabase/config.jsonc
// `auth.captcha`). Tokens are single-use, so every send (and verify) asks
// getToken() for a fresh one. getToken() rejects on a widget error, an expired
// challenge or after 20 s, and the caller then sends nothing.
// https://developers.cloudflare.com/turnstile/get-started/client-side-rendering/

export const TURNSTILE_SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
export const TOKEN_TIMEOUT_MS = 20_000;

/**
 * @typedef {object} TurnstileApi
 * @property {(el: HTMLElement, opts: Record<string, unknown>) => string} render
 * @property {(id: string) => void} execute
 * @property {(id: string) => void} reset
 * @property {(id: string) => void} remove
 */

/** @type {Promise<TurnstileApi> | null} */
let scriptPromise = null;

/** Load the Turnstile script once. */
export function loadTurnstile() {
  const w = /** @type {any} */ (window);
  if (w.turnstile) return Promise.resolve(/** @type {TurnstileApi} */ (w.turnstile));
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = TURNSTILE_SCRIPT;
      script.async = true;
      script.onload = () => (w.turnstile ? resolve(w.turnstile) : reject(new Error('TURNSTILE_UNAVAILABLE')));
      script.onerror = () => {
        scriptPromise = null;
        script.remove();
        reject(new Error('TURNSTILE_UNAVAILABLE'));
      };
      document.head.appendChild(script);
    });
  }
  return scriptPromise;
}

/**
 * One invisible widget, executed on demand.
 * @param {{ siteKey: string, loader?: () => Promise<TurnstileApi>, timeoutMs?: number, action?: string }} options
 */
export function createTurnstile({ siteKey, loader = loadTurnstile, timeoutMs = TOKEN_TIMEOUT_MS, action = 'sign-in' }) {
  /** @type {string | null} */
  let widgetId = null;
  /** @type {HTMLElement | null} */
  let slot = null;
  /** @type {{ resolve: (t: string) => void, reject: (e: Error) => void, timer: ReturnType<typeof setTimeout> } | null} */
  let waiting = null;

  /** @param {Error | null} err @param {string} [token] */
  const settle = (err, token) => {
    const w = waiting;
    waiting = null;
    if (!w) return;
    clearTimeout(w.timer);
    if (err) w.reject(err);
    else w.resolve(/** @type {string} */ (token));
  };

  /** @returns {Promise<string>} a fresh, single-use token */
  function getToken() {
    if (waiting) settle(new Error('TURNSTILE_SUPERSEDED'));
    return new Promise((resolve, reject) => {
      if (!siteKey) {
        reject(new Error('TURNSTILE_NOT_CONFIGURED'));
        return;
      }
      waiting = { resolve, reject, timer: setTimeout(() => settle(new Error('TURNSTILE_TIMEOUT')), timeoutMs) };
      const mine = waiting;
      loader()
        .then((api) => {
          if (waiting !== mine) return;
          if (widgetId == null) {
            slot = document.createElement('div');
            slot.dataset.turnstile = 'sign-in';
            document.body.appendChild(slot);
            widgetId = api.render(slot, {
              sitekey: siteKey,
              action,
              execution: 'execute',
              appearance: 'interaction-only',
              'refresh-expired': 'never',
              callback: (/** @type {string} */ token) => settle(null, token),
              'error-callback': () => {
                settle(new Error('TURNSTILE_ERROR'));
                return true; // handled: no console noise from Turnstile
              },
              'expired-callback': () => settle(new Error('TURNSTILE_EXPIRED')),
              'timeout-callback': () => settle(new Error('TURNSTILE_TIMEOUT')),
            });
          } else {
            api.reset(widgetId);
          }
          api.execute(/** @type {string} */ (widgetId));
        })
        .catch((err) => {
          if (waiting === mine) settle(err instanceof Error ? err : new Error('TURNSTILE_UNAVAILABLE'));
        });
    });
  }

  /** Remove the widget (unmount). */
  async function remove() {
    if (waiting) settle(new Error('TURNSTILE_SUPERSEDED'));
    if (widgetId != null) {
      try {
        (await loader()).remove(widgetId);
      } catch {
        // already gone
      }
    }
    slot?.remove();
    widgetId = null;
    slot = null;
  }

  return { getToken, remove };
}
