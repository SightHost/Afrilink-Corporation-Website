// @ts-check
// Demo stand-in for the Supabase Auth client (docs/DEMO.md). Used only when
// GET /api/config says `demo` (the Worker's demo mode); client.js picks it.
// It has the same calls the apps use: auth.getSession, onAuthStateChange,
// signInWithOtp, verifyOtp and signOut, with the same result shapes
// ({ data, error }). Codes go to the demo Worker (/api/demo/auth/*), which
// accepts only the test accounts and the fixed code; the session it returns
// is a Worker-signed demo token that only the demo Worker accepts.
// `client.demo` carries the test accounts and code for the sign-in page.
import { withBase } from '../paths';

/**
 * @typedef {object} DemoInfo
 * @property {string} code the fixed sign-in code
 * @property {Array<{ key: string, home: string, email: string, label: string, description: string }>} accounts `home`: the app path the role lands on
 */

/**
 * @typedef {object} DemoSession
 * @property {string} access_token
 * @property {string} token_type
 * @property {number} expires_in
 * @property {number} expires_at seconds since the epoch
 * @property {{ id: string, email: string }} user
 */

/**
 * @param {DemoInfo} demo
 * @param {{ fetchImpl?: typeof fetch, storage?: Storage, storageKey: string }} options
 */
export function createDemoAuthClient(demo, { fetchImpl, storage, storageKey }) {
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  const key = `${storageKey}-demo`;
  /** @type {Set<(event: string, session: DemoSession | null) => void>} */
  const listeners = new Set();
  const emit = (/** @type {string} */ event, /** @type {DemoSession | null} */ session) => {
    for (const cb of [...listeners]) {
      try {
        cb(event, session);
      } catch {
        // a listener's error is its own
      }
    }
  };

  /** @returns {DemoSession | null} */
  const read = () => {
    try {
      const s = JSON.parse(store?.getItem(key) ?? 'null');
      if (!s?.access_token || !s?.user?.id) return null;
      if (typeof s.expires_at === 'number' && s.expires_at * 1000 <= Date.now()) {
        store?.removeItem(key);
        return null;
      }
      return s;
    } catch {
      return null;
    }
  };

  /**
   * @param {string} path
   * @param {unknown} body
   * @returns {Promise<{ ok: boolean, status: number, body: any }>}
   */
  const post = async (path, body) => {
    const res = await (fetchImpl ?? fetch)(withBase(path), {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(body),
    });
    return { ok: res.ok, status: res.status, body: await res.json().catch(() => null) };
  };

  /** @param {{ status: number, body: any }} r */
  const errorOf = (r) => ({ status: r.status, code: r.body?.error?.code ?? `HTTP_${r.status}`, message: r.body?.error?.message ?? 'Something went wrong.' });

  return {
    demo,
    auth: {
      async getSession() {
        return { data: { session: read() }, error: null };
      },
      /** @param {(event: string, session: DemoSession | null) => void} cb */
      onAuthStateChange(cb) {
        listeners.add(cb);
        return { data: { subscription: { unsubscribe: () => void listeners.delete(cb) } } };
      },
      /** @param {{ email: string }} params captchaToken and other options are ignored */
      async signInWithOtp({ email }) {
        try {
          const r = await post('/api/demo/auth/otp', { email });
          return r.ok ? { data: {}, error: null } : { data: {}, error: errorOf(r) };
        } catch {
          return { data: {}, error: { status: 0, code: 'NETWORK', message: 'Network error' } };
        }
      },
      /** @param {{ email: string, token: string }} params */
      async verifyOtp({ email, token }) {
        try {
          const r = await post('/api/demo/auth/verify', { email, token });
          if (!r.ok || !r.body?.session) return { data: { session: null, user: null }, error: errorOf(r) };
          const session = /** @type {DemoSession} */ (r.body.session);
          store?.setItem(key, JSON.stringify(session));
          emit('SIGNED_IN', session);
          return { data: { session, user: session.user }, error: null };
        } catch {
          return { data: { session: null, user: null }, error: { status: 0, code: 'NETWORK', message: 'Network error' } };
        }
      },
      async signOut() {
        store?.removeItem(key);
        emit('SIGNED_OUT', null);
        return { error: null };
      },
    },
  };
}
