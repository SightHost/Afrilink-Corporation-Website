// @ts-check
// Error envelope (AD-23): every API error is
//   { "error": { "code": "<UPPER_CASE>", "message": "<user-facing text>" } }
// with a matching HTTP status. Unexpected errors are logged and become INTERNAL.

import { json } from '../lib/http.js';

export const INTERNAL_MESSAGE = 'Something went wrong. Please try again.';

/** An error that maps straight to an API error response. */
export class ApiError extends Error {
  /**
   * @param {number} status HTTP status
   * @param {string} code stable upper-case code
   * @param {string} message user-facing text
   */
  constructor(status, code, message) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

/**
 * @param {number} status
 * @param {string} code
 * @param {string} message
 */
export const errorResponse = (status, code, message) => json({ error: { code, message } }, status);

/**
 * First middleware of the app. Hono passes only `Error` instances to
 * `onError` and rethrows anything else out of `fetch()`, but supabase-js
 * returns plain error objects that routes rethrow. Wrap those so every failure
 * reaches `onError` and becomes the INTERNAL envelope.
 * @param {import('hono').Context} _c
 * @param {import('hono').Next} next
 */
export async function wrapNonErrors(_c, next) {
  try {
    await next();
  } catch (err) {
    if (err instanceof Error) throw err;
    const message = /** @type {{ message?: unknown }} */ (err)?.message;
    throw new Error(typeof message === 'string' ? message : String(err), { cause: err });
  }
}

/**
 * Hono `onError` handler.
 * @param {unknown} err
 * @param {import('hono').Context} c
 */
export function onError(err, c) {
  if (err instanceof ApiError) return errorResponse(err.status, err.code, err.message);
  const message = err instanceof Error ? err.message : String(err);
  // One-line JSON log; never personal data (consistency conventions)
  console.error(JSON.stringify({ route: `${c.req.method} ${c.req.path}`, code: 'INTERNAL', message }));
  return errorResponse(500, 'INTERNAL', INTERNAL_MESSAGE);
}

/**
 * Hono `notFound` handler: unknown API paths (and wrong methods) get the
 * envelope; anything else falls through to the static assets.
 * @param {import('hono').Context} c
 */
export function notFound(c) {
  if (c.req.path.startsWith('/api')) return errorResponse(404, 'NOT_FOUND', 'Not found');
  return c.env.ASSETS.fetch(c.req.raw);
}
