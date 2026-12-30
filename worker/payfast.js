// @ts-check
// PayFast helpers: request signing and ITN (Instant Transaction Notification) checks.
// Docs: https://developers.payfast.co.za/docs#step_1_form_fields and #step_4_confirm_payment
//
// checkItn() runs AD-10's five checks and returns each result
// (pass | fail | error | skipped) so the ITN handler can store them on the
// notice row. The source-IP check is a hard check: an IP inside a configured
// range passes without DNS; otherwise the PayFast hosts' A records decide.
// The ranges are configuration (PAYFAST_ITN_SOURCE_RANGES), not a switch.

const HOSTS = {
  sandbox: 'sandbox.payfast.co.za',
  live: 'www.payfast.co.za',
};

// Hosts PayFast sends ITNs from (their docs validate the sender against these)
export const ITN_SOURCE_HOSTS = ['www.payfast.co.za', 'sandbox.payfast.co.za', 'w1w.payfast.co.za', 'w2w.payfast.co.za'];

/** PayFast's published ITN source ranges; PAYFAST_ITN_SOURCE_RANGES replaces the list. */
export const DEFAULT_ITN_SOURCE_RANGES = [
  '197.97.145.144/28',
  '198.27.127.184/29',
  '41.74.179.192/27',
  '102.216.36.0/28',
  '102.216.36.128/28',
  '144.126.193.139/32',
  '13.245.74.0/24',
];

/** @param {{ PAYFAST_MODE?: string }} env */
export function payfastHost(env) {
  return env.PAYFAST_MODE === 'live' ? HOSTS.live : HOSTS.sandbox;
}

/**
 * Matches PHP's urlencode(), which PayFast uses server-side to compute signatures.
 * @param {unknown} value
 */
export function pfEncode(value) {
  return encodeURIComponent(String(value))
    .replace(/[!'()*~]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase())
    .replace(/%20/g, '+');
}

/** @param {string} input */
async function md5Hex(input) {
  // Cloudflare Workers support MD5 in crypto.subtle (needed by PayFast's signature scheme)
  const digest = await crypto.subtle.digest('MD5', new TextEncoder().encode(input));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * @param {string} paramString
 * @param {string | undefined} passphrase
 */
function withPassphrase(paramString, passphrase) {
  return passphrase ? `${paramString}&passphrase=${pfEncode(passphrase.trim())}` : paramString;
}

/**
 * Signature for the checkout form. Fields must be in PayFast's documented order;
 * empty values are left out.
 * @param {Array<[string, unknown]>} fields
 * @param {string | undefined} passphrase
 */
export async function signCheckoutFields(fields, passphrase) {
  const paramString = fields
    .filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== '')
    .map(([k, v]) => `${k}=${pfEncode(String(v).trim())}`)
    .join('&');
  return md5Hex(withPassphrase(paramString, passphrase));
}

/**
 * The param string from an ITN body: every field, in the order received, up
 * to (not including) "signature". Empty fields are kept.
 * @param {URLSearchParams} params
 */
function itnParamString(params) {
  const parts = [];
  for (const [k, v] of params) {
    if (k === 'signature') break;
    parts.push(`${k}=${pfEncode(v)}`);
  }
  return parts.join('&');
}

/**
 * A records of `host` through Cloudflare DNS-over-HTTPS. Throws when the
 * lookup cannot run (so the caller records `error`, and PayFast retries).
 * @param {string} host
 * @returns {Promise<string[]>}
 */
async function resolveA(host) {
  const res = await fetch(`https://cloudflare-dns.com/dns-query?name=${host}&type=A`, {
    headers: { accept: 'application/dns-json' },
  });
  if (!res.ok) throw new Error(`DOH_${res.status}`);
  const json = /** @type {{ Answer?: Array<{ type: number, data: string }> }} */ (await res.json());
  return (json.Answer || []).filter((a) => a.type === 1).map((a) => a.data);
}

/**
 * Dotted IPv4 → unsigned 32-bit number, or null.
 * @param {string} ip
 */
function ipv4ToInt(ip) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip.trim());
  if (!m) return null;
  const parts = m.slice(1).map(Number);
  if (parts.some((p) => p > 255)) return null;
  return ((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3];
}

/**
 * Is `ip` inside the IPv4 CIDR `cidr`? Malformed input → false.
 * @param {string} ip
 * @param {string} cidr e.g. "197.97.145.144/28"
 */
export function ipInCidr(ip, cidr) {
  const [base, bitsText = '32'] = cidr.trim().split('/');
  if (!/^\d{1,2}$/.test(bitsText)) return false;
  const bits = Number(bitsText);
  const a = ipv4ToInt(ip);
  const b = ipv4ToInt(base);
  if (a === null || b === null || !Number.isInteger(bits) || bits < 0 || bits > 32) return false;
  const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
  return ((a & mask) >>> 0) === ((b & mask) >>> 0);
}

/**
 * The configured ranges: PAYFAST_ITN_SOURCE_RANGES (comma-separated CIDRs)
 * when set, else PayFast's published list.
 * @param {{ PAYFAST_ITN_SOURCE_RANGES?: string }} env
 */
export function itnSourceRanges(env) {
  const configured = (env.PAYFAST_ITN_SOURCE_RANGES || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return configured.length ? configured : DEFAULT_ITN_SOURCE_RANGES;
}

/**
 * The address the notice came from (Cloudflare sets CF-Connecting-IP).
 * @param {Request} request
 */
export function sourceIpOf(request) {
  return (request.headers.get('CF-Connecting-IP') || '').trim();
}

/**
 * Source-IP check: inside a range → pass, no DNS; else a PayFast host's A
 * record → pass; else fail. A DNS failure → error.
 * @param {string} ip
 * @param {{ PAYFAST_ITN_SOURCE_RANGES?: string }} env
 * @returns {Promise<'pass' | 'fail' | 'error'>}
 */
export async function checkSourceIp(ip, env) {
  if (!ip) return 'fail';
  if (itnSourceRanges(env).some((range) => ipInCidr(ip, range))) return 'pass';
  try {
    const lists = await Promise.all(ITN_SOURCE_HOSTS.map(resolveA));
    return lists.flat().includes(ip) ? 'pass' : 'fail';
  } catch {
    return 'error';
  }
}

/**
 * Rand amount text ("700.00", "-16.10", "7") → integer cents, or null.
 * Exact decimal parsing, no floats (INV-17).
 * @param {string | null | undefined} text
 */
export function parseCents(text) {
  const m = /^(-)?(\d{1,9})(?:\.(\d{1,2}))?$/.exec(String(text ?? '').trim());
  if (!m) return null;
  const cents = Number(m[2]) * 100 + Number((m[3] || '0').padEnd(2, '0'));
  return m[1] ? -cents : cents;
}

/**
 * PayFast amount_fee ("-16.10") → positive fee cents (1610); missing → 0.
 * @param {string | null | undefined} text
 */
export function feeCents(text) {
  if (text == null || String(text).trim() === '') return 0;
  const cents = parseCents(text);
  return cents === null ? 0 : Math.abs(cents);
}

/**
 * @typedef {'pass' | 'fail' | 'error' | 'skipped'} CheckResult
 * @typedef {{ signature: CheckResult, merchant: CheckResult, sourceIp: CheckResult, amount: CheckResult, validate: CheckResult }} ItnChecks
 */

/**
 * AD-10's five checks. The validate postback runs only when signature,
 * merchant and amount pass.
 * @param {{ params: URLSearchParams, sourceIp: string, env: Record<string, any>, expectedAmountCents: number }} input
 * @returns {Promise<ItnChecks>}
 */
export async function checkItn({ params, sourceIp, env, expectedAmountCents }) {
  const paramString = itnParamString(params);

  // 1. Signature
  const expected = await md5Hex(withPassphrase(paramString, env.PAYFAST_PASSPHRASE));
  const signature = expected === params.get('signature') ? 'pass' : 'fail';

  // 2. Merchant
  const merchant = params.get('merchant_id') === env.PAYFAST_MERCHANT_ID ? 'pass' : 'fail';

  // 3. Source IP
  const sourceIpResult = await checkSourceIp(sourceIp, env);

  // 4. Amount (exact cents)
  const amount = parseCents(params.get('amount_gross')) === expectedAmountCents ? 'pass' : 'fail';

  // 5. Validate postback: ask PayFast whether it really sent this notification
  /** @type {CheckResult} */
  let validate = 'skipped';
  if (signature === 'pass' && merchant === 'pass' && amount === 'pass') {
    try {
      const res = await fetch(`https://${payfastHost(env)}/eng/query/validate`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: paramString,
      });
      if (!res.ok) validate = 'error';
      else validate = (await res.text()).trim() === 'VALID' ? 'pass' : 'fail';
    } catch {
      validate = 'error';
    }
  }

  return { signature, merchant, sourceIp: sourceIpResult, amount, validate };
}

/**
 * The pre-E02 pass/fail wrapper, kept for the frozen legacy router
 * (worker/test/legacy-index.js). New code uses checkItn().
 * @param {{ params: URLSearchParams, request: Request, env: Record<string, any>, expectedAmountCents: number }} input
 * @returns {Promise<{ ok: true } | { ok: false, reason: string }>}
 */
export async function validateItn({ params, request, env, expectedAmountCents }) {
  const checks = await checkItn({ params, sourceIp: sourceIpOf(request), env, expectedAmountCents });
  const failed = Object.entries(checks).find(([, v]) => v === 'fail' || v === 'error');
  return failed ? { ok: false, reason: `${failed[0]} ${failed[1]}` } : { ok: true };
}
