// @ts-check
// Receipt key (E02-REQ-49): proof that a browser is the one that paid for an
// order. The pay step hands it to the buyer's browser; the result page sends
// it back to fetch the tax invoice link. An order id alone is not enough:
// every named delegate learns it from their ticket email, and the invoice
// carries the buyer's billing details.
//
// The key is `<exp>.<sig>`, an HMAC over "order-invoice:<order id>:<exp>" made
// with lib/signed-link.js. The `order-invoice` purpose is never routed by
// /api/links, so a receipt key cannot be replayed as a document link.

import { signLink, verifyLink } from './signed-link.js';

export const RECEIPT_PURPOSE = 'order-invoice';
export const RECEIPT_KEY_TTL_S = 24 * 60 * 60;

/**
 * @param {string} secret LINK_SIGNING_SECRET
 * @param {string} orderId
 * @param {number} [now]
 * @returns {Promise<string>}
 */
export async function issueReceiptKey(secret, orderId, now = Date.now()) {
  const path = await signLink(secret, { purpose: RECEIPT_PURPOSE, id: orderId.toLowerCase(), ttlSeconds: RECEIPT_KEY_TTL_S, now });
  const query = new URLSearchParams(path.slice(path.indexOf('?') + 1));
  return `${query.get('exp')}.${query.get('sig')}`;
}

/**
 * @param {string} secret LINK_SIGNING_SECRET
 * @param {string} orderId
 * @param {string | null | undefined} key
 * @param {number} [now]
 * @returns {Promise<boolean>}
 */
export async function checkReceiptKey(secret, orderId, key, now = Date.now()) {
  const [exp, sig, ...rest] = String(key ?? '').split('.');
  if (!exp || !sig || rest.length) return false;
  const check = await verifyLink(secret, { purpose: RECEIPT_PURPOSE, id: orderId.toLowerCase(), exp, sig, now });
  return check.ok;
}
