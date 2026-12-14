// Test helpers for the portal apps: a stand-in Supabase Auth client and
// fetch responses. Not imported by app code.
import { vi } from 'vitest';

export const jsonResponse = (body, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));

/** A /api/me body. */
export const meBody = ({ email = 'naledi@example.com', roles = [], access = { console: false, checkin: false, admin: false } } = {}) => ({
  user: { id: 'bbbbbbbb-0000-4000-8000-000000000001', email },
  roles,
  access,
});

/**
 * A fake supabase-js client exposing the auth calls the apps use.
 * @param {{ session?: any, otpError?: any, verifyError?: any | any[] }} [o]
 *   verifyError: one error, or a list used call by call (null = success)
 */
export function fakeAuthClient({ session = null, otpError = null, verifyError = null } = {}) {
  const verifyErrors = Array.isArray(verifyError) ? [...verifyError] : null;
  return {
    auth: {
      getSession: vi.fn(async () => ({ data: { session }, error: null })),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
      signInWithOtp: vi.fn(async () => ({ data: {}, error: otpError })),
      verifyOtp: vi.fn(async () => ({ data: {}, error: verifyErrors ? verifyErrors.shift() ?? null : verifyError })),
      signOut: vi.fn(async () => ({ error: null })),
    },
  };
}

export const SESSION = { access_token: 'header.payload.signature', refresh_token: 'r', user: { id: 'u' } };
