// @ts-check
// Supabase session check (AD-2, E01-REQ-09, E01-REQ-10, E01-REQ-13).
//
// requireUser: the browser sends `Authorization: Bearer <Supabase access
// token>`. The Worker verifies it against the project's JWKS (ES256 only,
// AD-25): issuer `${SUPABASE_URL}/auth/v1`, audience `authenticated`, an
// expiry and a subject, and a `role` claim of `authenticated`. It then sets
// `c.var.user` ({ id, email }) and `c.var.db`, a userClient that forwards the
// same header with the publishable key, so every query runs under the
// caller's RLS. Any failure → 401 UNAUTHENTICATED before any data call.
//
// requireStaff: after requireUser. Reads the caller's own user_roles rows
// (RLS: own rows) and lets event_team, finance and admin through; anyone else
// gets 403 FORBIDDEN. The database still checks each function's caller
// (AD-27); this only keeps non-staff out of the console API.
//
// Logs are one-line JSON with the route and a code; never the token or email.

import { createRemoteJWKSet, jwtVerify } from 'jose';
import { errorResponse, ApiError } from './errors.js';
import { userClient } from '../lib/supabase.js';
import { roleAccess } from '../lib/roles.js';

export const UNAUTHENTICATED_MESSAGE = 'Sign in to continue.';
export const STAFF_ONLY_MESSAGE = 'This page is for the Afrilink event team.';

/** One key set per Supabase project; jose caches the keys and refetches on rotation. */
/** @type {Map<string, ReturnType<typeof createRemoteJWKSet>>} */
const keySets = new Map();

/** @param {string} supabaseUrl without a trailing slash */
function keySet(supabaseUrl) {
  let jwks = keySets.get(supabaseUrl);
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(`${supabaseUrl}/auth/v1/.well-known/jwks.json`));
    keySets.set(supabaseUrl, jwks);
  }
  return jwks;
}

const BEARER_RE = /^Bearer[ ]+([A-Za-z0-9\-_=]+\.[A-Za-z0-9\-_=]+\.[A-Za-z0-9\-_=]*)$/;

/**
 * @param {import('hono').Context} c
 * @param {string} reason
 */
function unauthenticated(c, reason) {
  console.error(JSON.stringify({ route: `${c.req.method} ${c.req.path}`, code: 'UNAUTHENTICATED', reason }));
  return errorResponse(401, 'UNAUTHENTICATED', UNAUTHENTICATED_MESSAGE);
}

/** The key set could not be loaded or parsed: our fault or Supabase's, never the caller's. */
const KEY_SET_FAILURES = new Set(['ERR_JWKS_TIMEOUT', 'ERR_JWKS_INVALID', 'ERR_JOSE_GENERIC']);
export const AUTH_UNAVAILABLE_MESSAGE = "We couldn't check your sign-in. Try again in a minute.";

/**
 * A failure on our side answers 503, so the browser shows an error and does
 * not treat the person as signed out.
 * @param {import('hono').Context} c
 * @param {string} reason
 */
function unavailable(c, reason) {
  console.error(JSON.stringify({ route: `${c.req.method} ${c.req.path}`, code: 'AUTH_UNAVAILABLE', reason }));
  return errorResponse(503, 'AUTH_UNAVAILABLE', AUTH_UNAVAILABLE_MESSAGE);
}

/**
 * Hono middleware.
 * @param {import('hono').Context<import('../lib/env.js').AppEnv>} c
 * @param {import('hono').Next} next
 */
export async function requireUser(c, next) {
  const supabaseUrl = String(c.env.SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
  if (!supabaseUrl) return unavailable(c, 'not_configured');

  const header = c.req.header('Authorization') ?? '';
  const match = BEARER_RE.exec(header.trim());
  if (!match) return unauthenticated(c, header ? 'malformed' : 'missing');
  const token = match[1];

  /** @type {import('jose').JWTPayload} */
  let payload;
  try {
    ({ payload } = await jwtVerify(token, keySet(supabaseUrl), {
      issuer: `${supabaseUrl}/auth/v1`,
      audience: 'authenticated',
      algorithms: ['ES256'],
      requiredClaims: ['exp', 'sub'],
    }));
  } catch (err) {
    const code = /** @type {{ code?: unknown }} */ (err)?.code;
    // No jose code means the key fetch itself threw (network)
    if (typeof code !== 'string' || !code.startsWith('ERR_J')) return unavailable(c, 'key_fetch');
    if (KEY_SET_FAILURES.has(code)) return unavailable(c, code);
    return unauthenticated(c, code);
  }
  if (payload.role !== 'authenticated') return unauthenticated(c, 'role');
  if (typeof payload.sub !== 'string' || !payload.sub) return unauthenticated(c, 'sub');

  c.set('user', { id: payload.sub, email: typeof payload.email === 'string' ? payload.email : null });
  c.set('db', userClient(c.env, `Bearer ${token}`));
  await next();
}

/**
 * Hono middleware; runs after requireUser.
 * @param {import('hono').Context<import('../lib/env.js').AppEnv>} c
 * @param {import('hono').Next} next
 */
export async function requireStaff(c, next) {
  const { data, error } = await c.var.db.from('user_roles').select('role, event_id').eq('user_id', c.var.user.id);
  if (error) throw error;
  const rows = /** @type {Array<{ role: string, event_id: number | null }>} */ (data ?? []);
  if (!roleAccess(rows).console) throw new ApiError(403, 'FORBIDDEN', STAFF_ONLY_MESSAGE);
  c.set('roles', rows);
  await next();
}
