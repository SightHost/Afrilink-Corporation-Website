// @ts-check
// Fetch client for /api (AD-4): sends the Supabase access token as a bearer
// token and turns the error envelope { error: { code, message } } into an
// ApiError. A 401 UNAUTHENTICATED (no or expired session) sends the person to
// sign-in and back here afterwards; a 401 UNAUTHORIZED from Cloudflare Access
// (the console's second layer, AD-7) is returned as an error instead, since
// signing in again would not help.
import { BASE_PATH, withBase } from '../paths';
import { currentAccessToken } from '../auth/client.js';
import { currentNext, signInPath } from '../auth/safeNext.js';

export class ApiError extends Error {
  /**
   * @param {number} status
   * @param {string} code
   * @param {string} message
   */
  constructor(status, code, message) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

/** Send the browser to sign-in, returning to the current page. */
export function redirectToSignIn() {
  window.location.assign(withBase(signInPath(currentNext(BASE_PATH))));
}

/**
 * @typedef {object} ApiOptions
 * @property {() => Promise<string | null>} [getAccessToken] default: the Supabase session's token
 * @property {typeof fetch} [fetchImpl]
 * @property {(() => void) | null} [onUnauthenticated] default redirectToSignIn; null to only throw
 */

/**
 * @param {string} path root-relative API path, e.g. "/api/me"
 * @param {RequestInit} [init]
 * @param {ApiOptions} [options]
 * @returns {Promise<any>} the parsed JSON body (null when there is none)
 */
export async function apiFetch(path, init = {}, { getAccessToken = currentAccessToken, fetchImpl, onUnauthenticated = redirectToSignIn } = {}) {
  const token = await getAccessToken().catch(() => null);
  const headers = new Headers(init.headers);
  if (!headers.has('accept')) headers.set('accept', 'application/json');
  if (token) headers.set('authorization', `Bearer ${token}`);

  const doFetch = fetchImpl ?? fetch;
  let res;
  try {
    res = await doFetch(withBase(path), { credentials: 'same-origin', ...init, headers });
  } catch {
    throw new ApiError(0, 'NETWORK', "Couldn't reach Afrilink. Check your connection and try again.");
  }

  const text = await res.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  if (res.ok) return body;

  const code = typeof body?.error?.code === 'string' ? body.error.code : `HTTP_${res.status}`;
  const message = typeof body?.error?.message === 'string' ? body.error.message : 'Something went wrong. Please try again.';
  if (res.status === 401 && code === 'UNAUTHENTICATED') onUnauthenticated?.();
  throw new ApiError(res.status, code, message);
}
