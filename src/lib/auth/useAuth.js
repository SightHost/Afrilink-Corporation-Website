// @ts-check
// Session context for the portal apps (E01). AuthProvider.jsx fills it.
import { createContext, useContext } from 'react';

/**
 * @typedef {object} Me response of GET /api/me
 * @property {{ id: string, email: string | null }} user
 * @property {Array<{ role: string, eventId: number | null }>} roles
 * @property {{ console: boolean, checkin: boolean, admin: boolean }} access
 */

/**
 * @typedef {object} AuthState
 * @property {'loading' | 'signed-out' | 'signed-in' | 'error'} status
 * @property {Me | null} me
 * @property {boolean} offline /api/me was unreachable; `me` comes from the session (no roles)
 * @property {() => Promise<any>} getClient the Supabase Auth client (sign-in screens)
 * @property {() => Promise<string | null>} getAccessToken for apiFetch
 * @property {() => Promise<void>} signOut
 * @property {() => void} retry reload the session after an error
 */

/** @type {import('react').Context<AuthState | null>} */
export const AuthContext = createContext(/** @type {AuthState | null} */ (null));

/** @returns {AuthState} */
export function useAuth() {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error('useAuth must be used inside <AuthProvider>');
  return auth;
}

/** The session context, or null outside an AuthProvider. */
export const useOptionalAuth = () => useContext(AuthContext);
