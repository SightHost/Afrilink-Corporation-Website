// @ts-check
// Holds the Supabase session for one portal app and loads /api/me for it.
// The Supabase client is injectable for tests (`client`); by default it is
// the lazy browser client from client.js. A 401 from /api/me (expired or
// revoked session) counts as signed out. When /api/me cannot be reached
// (NETWORK) but a session exists, the person counts as signed in and
// `offline: true`, with `me` from the session user and no roles or access:
// My Tickets can still show its saved copy, while staff apps refuse
// (RoleGate) until the roles can be read again.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AuthContext } from './useAuth.js';
import { getAuthClient } from './client.js';
import { apiFetch, ApiError } from '../api/client.js';

/**
 * @param {{ client?: any, fetchImpl?: typeof fetch, children?: React.ReactNode }} props
 */
export default function AuthProvider({ client, fetchImpl, children }) {
  const getClient = useCallback(() => (client ? Promise.resolve(client) : getAuthClient()), [client]);
  const [state, setState] = useState(/** @type {{ status: import('./useAuth.js').AuthState['status'], me: any, offline?: boolean }} */ ({ status: 'loading', me: null }));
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

    /** @type {{ id: string, email?: string | null } | null} */
    let sessionUser = null;
    const load = async () => {
      try {
        const c = await getClient();
        const { data, error: sessionError } = await c.auth.getSession();
        // A refresh that could not reach Supabase is not a sign-out: keep the saved tickets
        if (!data?.session && sessionError && (!sessionError.status || sessionError.status >= 500)) throw sessionError;
        if (!data?.session) {
          if (live) setState({ status: 'signed-out', me: null });
          return;
        }
        sessionUser = data.session.user?.id ? data.session.user : null;
        const me = await apiFetch('/api/me', {}, { getAccessToken: async () => data.session.access_token, fetchImpl, onUnauthenticated: null });
        if (live) setState({ status: 'signed-in', me });
      } catch (err) {
        if (!live) return;
        if (err instanceof ApiError && err.status === 401) setState({ status: 'signed-out', me: null });
        else if (err instanceof ApiError && err.code === 'NETWORK' && sessionUser) {
          setState({
            status: 'signed-in',
            offline: true,
            me: {
              user: { id: sessionUser.id, email: sessionUser.email ?? null },
              roles: [],
              access: { console: false, checkin: false, admin: false },
            },
          });
        } else setState({ status: 'error', me: null });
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
    () => ({ status: state.status, me: state.me, offline: Boolean(state.offline), getClient, getAccessToken, signOut, retry }),
    [state, getClient, getAccessToken, signOut, retry]
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
