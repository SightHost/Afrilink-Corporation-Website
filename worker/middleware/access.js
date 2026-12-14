// @ts-check
// Cloudflare Access check for /api/admin/* (AD-7, F0-REQ-10).
// Access puts a signed JWT in the `Cf-Access-Jwt-Assertion` header of every
// request it lets through. The Worker verifies it itself (issuer, audience,
// expiry, signature against the team's certs), so a request that reaches the
// Worker some other way is refused. Missing header, bad token or unset
// ACCESS_TEAM_DOMAIN / ACCESS_AUD → 401 UNAUTHORIZED (fail closed).
// https://developers.cloudflare.com/cloudflare-one/identity/authorization-cookie/validating-json/

import { createRemoteJWKSet, jwtVerify } from 'jose';
import { errorResponse } from './errors.js';

/** One key set per team domain; jose caches the keys and refetches on rotation. */
/** @type {Map<string, ReturnType<typeof createRemoteJWKSet>>} */
const keySets = new Map();

/** @param {string} teamDomain */
function keySet(teamDomain) {
  let jwks = keySets.get(teamDomain);
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(`https://${teamDomain}/cdn-cgi/access/certs`));
    keySets.set(teamDomain, jwks);
  }
  return jwks;
}

/** "https://team.cloudflareaccess.com/" → "team.cloudflareaccess.com" */
const normaliseDomain = (/** @type {string | undefined} */ value) =>
  String(value ?? '')
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/+$/, '');

const unauthorized = () => errorResponse(401, 'UNAUTHORIZED', 'Sign in through Cloudflare Access to continue.');

/**
 * Hono middleware.
 * @param {import('hono').Context<import('../lib/env.js').AppEnv>} c
 * @param {import('hono').Next} next
 */
export async function requireAccess(c, next) {
  const teamDomain = normaliseDomain(c.env.ACCESS_TEAM_DOMAIN);
  const audience = String(c.env.ACCESS_AUD ?? '').trim();
  const token = c.req.header('Cf-Access-Jwt-Assertion');

  if (!teamDomain || !audience) {
    console.error(JSON.stringify({ route: `${c.req.method} ${c.req.path}`, code: 'ACCESS_NOT_CONFIGURED' }));
    return unauthorized();
  }
  if (!token) return unauthorized();

  try {
    await jwtVerify(token, keySet(teamDomain), {
      issuer: `https://${teamDomain}`,
      audience,
      algorithms: ['RS256'],
      requiredClaims: ['exp'],
    });
  } catch (err) {
    const code = /** @type {{ code?: unknown }} */ (err)?.code;
    console.error(
      JSON.stringify({ route: `${c.req.method} ${c.req.path}`, code: 'ACCESS_DENIED', reason: typeof code === 'string' ? code : 'invalid' })
    );
    return unauthorized();
  }
  await next();
}
