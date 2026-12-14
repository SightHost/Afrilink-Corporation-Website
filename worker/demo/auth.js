// @ts-check
// Demo sign-in (docs/DEMO.md). Stands in for Supabase Auth in demo mode only:
// the same two steps (email, then a 6-digit code), with the code always
// DEMO_CODE and only the fixture accounts allowed. A verified code returns an
// HS256 session token signed by the Worker.
//
// The signing key is per isolate (random, made on first use) unless the
// optional secret DEMO_SIGNING_KEY (32+ characters) is set, which keeps
// sessions valid across isolates on a shared workers.dev demo.
//
// The real requireUser (middleware/auth.js) accepts only ES256 tokens from the
// Supabase JWKS, so a demo token is refused outside demo mode; and
// requireDemoUser runs only inside the demo app (worker/demo/app.js), which
// worker/index.js reaches only when gate.js isDemoRequest() is true.

import { jwtVerify, SignJWT } from 'jose';
import { errorResponse } from '../middleware/errors.js';
import { UNAUTHENTICATED_MESSAGE } from '../middleware/auth.js';

export const DEMO_CODE = '123456';
export const DEMO_ISSUER = 'afrilink-demo';
export const DEMO_AUDIENCE = 'afrilink-demo';
export const DEMO_SESSION_SECONDS = 8 * 60 * 60;

/** @type {Uint8Array | null} */
let isolateKey = null;

/**
 * @param {{ DEMO_SIGNING_KEY?: unknown }} env
 * @returns {Uint8Array}
 */
export function demoKey(env) {
  const configured = typeof env?.DEMO_SIGNING_KEY === 'string' ? env.DEMO_SIGNING_KEY : '';
  if (configured.length >= 32) return new TextEncoder().encode(configured);
  if (!isolateKey) isolateKey = crypto.getRandomValues(new Uint8Array(32));
  return isolateKey;
}

/**
 * @param {any} env
 * @param {{ id: string, email: string }} user
 * @returns {Promise<{ access_token: string, token_type: 'bearer', expires_in: number, expires_at: number, user: { id: string, email: string } }>}
 */
export async function issueDemoSession(env, user) {
  const now = Math.floor(Date.now() / 1000);
  const accessToken = await new SignJWT({ email: user.email, role: 'authenticated', demo: true })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setIssuer(DEMO_ISSUER)
    .setAudience(DEMO_AUDIENCE)
    .setSubject(user.id)
    .setIssuedAt(now)
    .setExpirationTime(now + DEMO_SESSION_SECONDS)
    .sign(demoKey(env));
  return {
    access_token: accessToken,
    token_type: 'bearer',
    expires_in: DEMO_SESSION_SECONDS,
    expires_at: now + DEMO_SESSION_SECONDS,
    user: { id: user.id, email: user.email },
  };
}

/**
 * @param {any} env
 * @param {string} token
 * @returns {Promise<{ id: string, email: string | null } | null>}
 */
export async function verifyDemoToken(env, token) {
  try {
    const { payload } = await jwtVerify(token, demoKey(env), {
      issuer: DEMO_ISSUER,
      audience: DEMO_AUDIENCE,
      algorithms: ['HS256'],
      requiredClaims: ['exp', 'sub'],
    });
    if (payload.role !== 'authenticated' || payload.demo !== true || typeof payload.sub !== 'string') return null;
    return { id: payload.sub, email: typeof payload.email === 'string' ? payload.email : null };
  } catch {
    return null;
  }
}

const BEARER_RE = /^Bearer[ ]+([A-Za-z0-9\-_=]+\.[A-Za-z0-9\-_=]+\.[A-Za-z0-9\-_=]*)$/;

/**
 * Demo twin of requireUser: sets c.var.user from a demo session token.
 * @param {import('hono').Context<any>} c
 * @param {import('hono').Next} next
 */
export async function requireDemoUser(c, next) {
  const match = BEARER_RE.exec((c.req.header('Authorization') ?? '').trim());
  const user = match ? await verifyDemoToken(c.env, match[1]) : null;
  if (!user) return errorResponse(401, 'UNAUTHENTICATED', UNAUTHENTICATED_MESSAGE);
  c.set('user', user);
  await next();
}
