// @ts-check
// Demo switch (docs/DEMO.md). The client-demo build runs the same Worker with
// fixture data instead of Supabase, PayFast and Resend. It is on only when
// BOTH hold:
//   1. env.DEMO_MODE is exactly "1" (set only by `env.demo` in wrangler.jsonc;
//      scripts/check-demo-mode.mjs fails CI if staging or production set it), and
//   2. the request host is not afrilinkcorp.co.za or any subdomain of it, so
//      a mis-set variable on the production Worker still serves live data.
// Everything else in the Worker is untouched by demo code.

/** Hosts that may never serve demo data (the host and all its subdomains). */
export const PRODUCTION_HOSTS = ['afrilinkcorp.co.za'];

/** Response header on every demo response. */
export const DEMO_HEADER = 'X-Afrilink-Demo';
export const DEMO_HEADER_VALUE = 'sample-data';

/**
 * @param {string} hostname
 * @returns {boolean} true for afrilinkcorp.co.za, www.afrilinkcorp.co.za, ...
 */
export function isProductionHost(hostname) {
  const h = String(hostname ?? '').toLowerCase().replace(/\.$/, '');
  return PRODUCTION_HOSTS.some((p) => h === p || h.endsWith(`.${p}`));
}

/**
 * Is this request served in demo mode?
 * @param {{ DEMO_MODE?: unknown } | undefined} env
 * @param {Request | string} request the request or its URL
 */
export function isDemoRequest(env, request) {
  if (!env || env.DEMO_MODE !== '1') return false;
  let url;
  try {
    url = new URL(typeof request === 'string' ? request : request.url);
  } catch {
    return false;
  }
  return !isProductionHost(url.hostname);
}
