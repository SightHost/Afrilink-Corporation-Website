// @ts-check
// Checkout cart kept in sessionStorage (E02-REQ-28: the cart survives a trip
// to PayFast and back while the hold lasts). One key per event:
// `afrilink-checkout:v1:<slug>`. Cleared by the result page once paid.

export const CART_PREFIX = 'afrilink-checkout:v1:';

/**
 * @typedef {{ firstName: string, lastName: string, email: string }} Person
 * @typedef {object} Cart
 * @property {string} slug
 * @property {number | null} ticketTypeId
 * @property {number} quantity
 * @property {Person[]} delegates
 * @property {boolean} firstIsBuyer "This is me" on delegate 1
 * @property {Person & { phone: string }} buyer
 * @property {boolean} consent future-event emails (starts unticked, E02-REQ-14)
 * @property {boolean} agreed terms and POPIA notice
 * @property {string | null} orderId
 * @property {string | null} holdExpiresAt
 * @property {{ ticketTypeId: number, quantity: number } | null} heldChoice what the live hold is for
 * @property {Array<{ ticketTypeId: number, name: string, quantity: number, unitPriceCents: number, lineTotalCents: number, earlyBird: boolean }>} lines
 * @property {number} totalCents
 * @property {number} vatCents
 */

/** @param {string} slug @returns {Cart} */
export function emptyCart(slug) {
  return {
    slug,
    ticketTypeId: null,
    quantity: 1,
    delegates: [],
    firstIsBuyer: false,
    buyer: { firstName: '', lastName: '', email: '', phone: '' },
    consent: false,
    agreed: false,
    orderId: null,
    holdExpiresAt: null,
    heldChoice: null,
    lines: [],
    totalCents: 0,
    vatCents: 0,
  };
}

/** @param {string} slug */
const keyOf = (slug) => `${CART_PREFIX}${slug}`;

/** @param {string} slug @returns {Cart} */
export function loadCart(slug) {
  try {
    const raw = window.sessionStorage.getItem(keyOf(slug));
    if (!raw) return emptyCart(slug);
    const parsed = JSON.parse(raw);
    return { ...emptyCart(slug), ...parsed, slug };
  } catch {
    return emptyCart(slug);
  }
}

/** @param {Cart} cart */
export function saveCart(cart) {
  try {
    window.sessionStorage.setItem(keyOf(cart.slug), JSON.stringify(cart));
  } catch {
    // storage full or blocked: the checkout still works for this page view
  }
}

/** @param {string} slug */
export function clearCart(slug) {
  try {
    window.sessionStorage.removeItem(keyOf(slug));
  } catch {
    // nothing to clear
  }
}

/** Is the cart's hold still live at `now`? @param {Cart} cart @param {number} [now] */
export function holdIsLive(cart, now = Date.now()) {
  return Boolean(cart.orderId && cart.holdExpiresAt && Date.parse(cart.holdExpiresAt) > now);
}

/** The delegates list resized to `quantity`, keeping what was typed. @param {Person[]} list @param {number} quantity */
export function sizeDelegates(list, quantity) {
  const out = list.slice(0, quantity);
  while (out.length < quantity) out.push({ firstName: '', lastName: '', email: '' });
  return out;
}

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const PHONE_RE = /^[0-9 +()-]{6,30}$/;

/**
 * Field errors for one person (names 1..100, valid email).
 * @param {Person} p
 * @returns {{ firstName?: string, lastName?: string, email?: string }}
 */
export function personErrors(p) {
  /** @type {{ firstName?: string, lastName?: string, email?: string }} */
  const e = {};
  if (!p.firstName.trim()) e.firstName = 'Enter a first name.';
  else if (p.firstName.trim().length > 100) e.firstName = 'Use up to 100 characters.';
  if (!p.lastName.trim()) e.lastName = 'Enter a last name.';
  else if (p.lastName.trim().length > 100) e.lastName = 'Use up to 100 characters.';
  if (!EMAIL_RE.test(p.email.trim()) || p.email.trim().length > 200) e.email = 'Enter an email address like name@example.com.';
  return e;
}
