// @ts-check
// Where to go after sign-in. Only same-site portal paths are allowed
// (/account, /admin, /checkin), never the sign-in page itself, another host,
// a protocol-relative URL or a backslash trick; anything else → /account/.
// Paths are without the site base (withBase adds it when navigating).

export const DEFAULT_NEXT = '/account/';
const PORTAL_PATH = /^\/(account|admin|checkin)(\/|$)/;
const ORIGIN = 'https://portal.invalid';

/**
 * @param {unknown} next
 * @returns {string}
 */
export function safeNext(next) {
  if (typeof next !== 'string' || next.length > 512) return DEFAULT_NEXT;
  // Control characters (incl. tab and newline) and backslashes are refused
  // before URL parsing, which would otherwise strip or rewrite them.
  for (let i = 0; i < next.length; i++) {
    const code = next.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return DEFAULT_NEXT;
  }
  if (!next.startsWith('/') || next.startsWith('//') || next.includes('\\')) return DEFAULT_NEXT;
  let url;
  try {
    url = new URL(next, ORIGIN);
  } catch {
    return DEFAULT_NEXT;
  }
  if (url.origin !== ORIGIN) return DEFAULT_NEXT;
  if (!PORTAL_PATH.test(url.pathname)) return DEFAULT_NEXT;
  if (/^\/account\/sign-in(\/|$)/.test(url.pathname)) return DEFAULT_NEXT;
  return `${url.pathname}${url.search}${url.hash}`;
}

/**
 * The current location as a `next` value: path without the site base.
 * @param {string} base site base path ("" or "/Afrilink-Corporation-Website")
 * @param {{ pathname: string, search: string, hash: string }} [loc]
 */
export function currentNext(base, loc = window.location) {
  const path = base && loc.pathname.startsWith(base) ? loc.pathname.slice(base.length) || '/' : loc.pathname;
  return `${path}${loc.search}${loc.hash}`;
}

/** Sign-in path (without base) that returns to `next`. */
export const signInPath = (/** @type {string} */ next) => `/account/sign-in?next=${encodeURIComponent(safeNext(next))}`;
