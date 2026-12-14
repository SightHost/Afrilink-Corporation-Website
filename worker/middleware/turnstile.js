// @ts-check
// Server-side Turnstile check (AD-23: checkout verifies a token before any
// order is created, E02-REQ-13). The secret stays in the Worker (INV-8).
// https://developers.cloudflare.com/turnstile/get-started/server-side-validation/

export const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
export const TURNSTILE_FAILED_MESSAGE = "We couldn't confirm you're a person. Please try again.";

/**
 * Verify a Turnstile token. Returns true only when Cloudflare answers
 * `success: true`. A missing secret or token, or a siteverify failure, is
 * false (logged, no token or personal data in the log).
 * @param {{ TURNSTILE_SECRET_KEY?: string }} env
 * @param {unknown} token
 * @param {string | null | undefined} ip the caller's CF-Connecting-IP
 * @returns {Promise<boolean>}
 */
export async function verifyTurnstile(env, token, ip) {
  if (!env.TURNSTILE_SECRET_KEY) {
    console.error(JSON.stringify({ route: 'turnstile', code: 'TURNSTILE_NOT_CONFIGURED' }));
    return false;
  }
  if (typeof token !== 'string' || token.trim() === '' || token.length > 2048) return false;

  const body = new URLSearchParams({ secret: env.TURNSTILE_SECRET_KEY, response: token });
  if (ip) body.set('remoteip', ip);
  try {
    const res = await fetch(SITEVERIFY_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    if (!res.ok) {
      console.error(JSON.stringify({ route: 'turnstile', code: 'TURNSTILE_UNAVAILABLE', status: res.status }));
      return false;
    }
    const data = /** @type {{ success?: unknown }} */ (await res.json());
    return data.success === true;
  } catch {
    console.error(JSON.stringify({ route: 'turnstile', code: 'TURNSTILE_UNAVAILABLE' }));
    return false;
  }
}
