// @ts-check
// HMAC-signed links (AD-12, AD-14): /api/links/<purpose>/:id?exp=&sig=
// Served by worker/routes/links.js. Purposes: documents (AD-12), unsubscribe (AD-14).
//
// sig = base64url(HMAC-SHA256(LINK_SIGNING_SECRET, "<purpose>:<id>:<exp>"))
// exp is a Unix time in seconds. The purpose prefix stops a signature made
// for one link type (e.g. unsubscribe) being replayed on another.

export const DOCUMENT_LINK_TTL_S = 90 * 24 * 60 * 60; // 90 days (AD-12)

const enc = new TextEncoder();

/** @param {ArrayBuffer} bytes */
function b64url(bytes) {
  let s = '';
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** @param {string} str */
function fromB64url(str) {
  if (!/^[A-Za-z0-9_-]+$/.test(str)) return null;
  const pad = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  try {
    const bin = atob(pad);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

/** @param {string | undefined} secret */
async function key(secret) {
  if (!secret || secret.length < 32) throw new Error('LINK_SIGNING_SECRET must be at least 32 characters');
  return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
    'verify',
  ]);
}

const message = (/** @type {string} */ purpose, /** @type {string} */ id, /** @type {string | number} */ exp) => enc.encode(`${purpose}:${id}:${exp}`);

/**
 * Build the path and query for a signed link.
 * @param {string} secret
 * @param {{ purpose?: string, id: string, ttlSeconds?: number, now?: number }} opts
 */
export async function signLink(secret, { purpose = 'documents', id, ttlSeconds = DOCUMENT_LINK_TTL_S, now = Date.now() }) {
  const exp = Math.floor(now / 1000) + ttlSeconds;
  const sig = await crypto.subtle.sign('HMAC', await key(secret), message(purpose, id, exp));
  return `/api/links/${purpose}/${encodeURIComponent(id)}?exp=${exp}&sig=${b64url(sig)}`;
}

/**
 * Check a signed link. Returns { ok: true } or { ok: false, status, reason }.
 * crypto.subtle.verify compares in constant time.
 * @param {string} secret
 * @param {{ purpose?: string, id: string, exp?: string | null, sig?: string | null, now?: number }} opts
 * @returns {Promise<{ ok: true } | { ok: false, status: number, reason: string }>}
 */
export async function verifyLink(secret, { purpose = 'documents', id, exp, sig, now = Date.now() }) {
  if (!/^\d{1,12}$/.test(String(exp ?? ''))) return { ok: false, status: 400, reason: 'bad exp' };
  const sigBytes = fromB64url(String(sig ?? ''));
  if (!sigBytes || sigBytes.length !== 32) return { ok: false, status: 403, reason: 'bad signature' };
  const valid = await crypto.subtle.verify('HMAC', await key(secret), sigBytes, message(purpose, id, exp));
  if (!valid) return { ok: false, status: 403, reason: 'bad signature' };
  // Check expiry after the signature, so a forged exp cannot probe the clock.
  if (Number(exp) * 1000 < now) return { ok: false, status: 410, reason: 'expired' };
  return { ok: true };
}
