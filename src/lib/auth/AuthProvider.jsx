// @ts-check
// Holds the Supabase session for one portal app and loads /api/me for it.
// The Supabase client is injectable for tests (`client`); by default it is
// the lazy browser client from client.js. A 401 from /api/me (expired or
// revoked session) counts as signed out.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AuthContext } from './useAuth.js';
import { getAuthClient } from './client.js';
import { apiFetch, ApiError } from '../api/client.js';

/**
 * @param {{ client?: any, fetchImpl?: typeof fetch, children?: React.ReactNode }} props
 */
export default function AuthProvider({ client, fetchImpl, children }) {
  const getClient = useCallback(() => (client ? Promise.resolve(client) : getAuthClient()), [client]);
  const [state, setState] = useState(/** @type {{ status: import('./useAuth.js').AuthState['status'], me: any }} */ ({ status: 'loading', me: null }));
  const [attempt, setAttempt] = useState(0);

  const getAccessToken = useCallback(async () => {
    const c = await getClient();
    const { data } = await c.auth.getSession();
    return data?.session?.access_token ?? null;
  }, [getClient]);

  useEffect(() => {
    let live = true;
    /** @type {{ unsubscribe: () => void } | null} */
    let subscription = null;

    const load = async () => {
      try {
        const c = await getClient();
        const { data } = await c.auth.getSession();
        if (!data?.session) {
          if (live) setState({ status: 'signed-out', me: null });
          return;
        }
        const me = await apiFetch('/api/me', {}, { getAccessToken: async () => data.session.access_token, fetchImpl, onUnauthenticated: null });
        if (live) setState({ status: 'signed-in', me });
      } catch (err) {
        if (!live) return;
        if (err instanceof ApiError && err.status === 401) setState({ status: 'signed-out', me: null });
        else setState({ status: 'error', me: null });
      }
    };

    getClient()
      .then((c) => {
        if (!live) return;
        const res = c.auth.onAuthStateChange((/** @type {string} */ event) => {
          if (event === 'SIGNED_OUT' && live) setState({ status: 'signed-out', me: null });
        });
        subscription = res?.data?.subscription ?? null;
      })
      .catch(() => {});
    load();

    return () => {
      live = false;
      subscription?.unsubscribe();
    };
  }, [getClient, fetchImpl, attempt]);

  const signOut = useCallback(async () => {
    try {
      const c = await getClient();
      await c.auth.signOut({ scope: 'local' }); // this browser only
    } finally {
      setState({ status: 'signed-out', me: null });
    }
  }, [getClient]);

  const retry = useCallback(() => {
    setState({ status: 'loading', me: null });
    setAttempt((n) => n + 1);
  }, []);

  const value = useMemo(
    () => ({ status: state.status, me: state.me, getClient, getAccessToken, signOut, retry }),
    [state, getClient, getAccessToken, signOut, retry]
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
