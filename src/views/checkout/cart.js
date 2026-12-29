// @ts-check
// Checkout cart kept in sessionStorage (E02-REQ-28: the cart survives a trip
// to PayFast and back while the hold lasts). One key per event:
// `afrilink-checkout:v1:<slug>`. Cleared by the result page once paid.
// The receipt key the pay step returns is kept per order under
// `afrilink-receipt:v1:<order id>`: it lets this browser, and only this one,
// show the tax invoice link on the result page (E02-REQ-49).

export const CART_PREFIX = 'afrilink-checkout:v1:';
export const RECEIPT_PREFIX = 'afrilink-receipt:v1:';

/** Orders above this total (R5,000 including VAT) need a billing address (E02-REQ-40). */
export const FULL_DETAILS_ABOVE_CENTS = 500000;

/**
 * @typedef {{ firstName: string, lastName: string, email: string }} Person
 * @typedef {{ line1: string, line2: string, city: string, postalCode: string, vatNumber: string }} Billing
 * @typedef {object} Cart
 * @property {string} slug
 * @property {number | null} ticketTypeId
 * @property {number} quantity
 * @property {Person[]} delegates
 * @property {boolean} firstIsBuyer "This is me" on delegate 1
 * @property {Person & { phone: string }} buyer
 * @property {Billing} billing for the tax invoice; the address is required above R5,000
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
    billing: { line1: '', line2: '', city: '', postalCode: '', vatNumber: '' },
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
    const empty = emptyCart(slug);
    return { ...empty, ...parsed, billing: { ...empty.billing, ...(parsed?.billing ?? {}) }, slug };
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

export const POSTAL_RE = /^[A-Za-z0-9 -]{3,12}$/;
/** SA VAT numbers: 10 digits starting with 4 (spaces ignored). */
export const VAT_NUMBER_RE = /^4[0-9]{9}$/;

/** @param {Billing} b */
export const hasBillingAddress = (b) => Boolean(b.line1.trim() || b.line2.trim() || b.city.trim() || b.postalCode.trim());

/**
 * Field errors for the billing details. The address is checked when it is
 * required (order total above R5,000) or when any part of it was typed.
 * @param {Billing} b
 * @param {number} totalCents
 * @returns {{ billingLine1?: string, billingLine2?: string, billingCity?: string, billingPostalCode?: string, billingVatNumber?: string }}
 */
export function billingErrors(b, totalCents) {
  /** @type {ReturnType<typeof billingErrors>} */
  const e = {};
  if (totalCents > FULL_DETAILS_ABOVE_CENTS || hasBillingAddress(b)) {
    if (!b.line1.trim()) e.billingLine1 = 'Enter the street address for your tax invoice.';
    else if (b.line1.trim().length > 120) e.billingLine1 = 'Use up to 120 characters.';
    if (b.line2.trim().length > 120) e.billingLine2 = 'Use up to 120 characters.';
    if (!b.city.trim()) e.billingCity = 'Enter the city or town.';
    else if (b.city.trim().length > 80) e.billingCity = 'Use up to 80 characters.';
    if (!POSTAL_RE.test(b.postalCode.trim())) e.billingPostalCode = 'Enter the postal code, like 2196.';
  }
  const vat = b.vatNumber.replace(/\s/g, '');
  if (vat && !VAT_NUMBER_RE.test(vat)) e.billingVatNumber = 'A VAT number has 10 digits and starts with 4.';
  return e;
}

/**
 * The billing part of the pay request: `billingAddress` (or null) and `vatNumber` (or null).
 * @param {Billing} b
 */
export function billingPayload(b) {
  return {
    billingAddress: hasBillingAddress(b)
      ? { line1: b.line1.trim(), line2: b.line2.trim() || null, city: b.city.trim(), postalCode: b.postalCode.trim() }
      : null,
    vatNumber: b.vatNumber.replace(/\s/g, '') || null,
  };
}

/** @param {string} orderId @param {string} key */
export function saveReceiptKey(orderId, key) {
  try {
    window.sessionStorage.setItem(`${RECEIPT_PREFIX}${orderId}`, key);
  } catch {
    // storage full or blocked: the invoice still arrives by email
  }
}

/** @param {string} orderId @returns {string | null} */
export function loadReceiptKey(orderId) {
  try {
    return window.sessionStorage.getItem(`${RECEIPT_PREFIX}${orderId}`);
  } catch {
    return null;
  }
}
