// Browser-side helpers for the Events pages. All data comes from the
// Cloudflare Worker under /api (worker/index.js), which talks to Supabase.
import { withBase } from './paths';
import { postHiddenForm } from '../ui/index.js';

const api = (path) => withBase(`/api${path}`);

let eventsPromise = null;

/** { upcoming: Event[], past: Event[] } — cached for the page's lifetime */
export function fetchEvents() {
  if (!eventsPromise) {
    eventsPromise = fetch(api('/events'))
      .then((res) => {
        if (!res.ok) throw new Error(`Events request failed (${res.status})`);
        return res.json();
      })
      .catch((err) => {
        eventsPromise = null; // allow a retry
        throw err;
      });
  }
  return eventsPromise;
}

export async function fetchOrder(id) {
  const res = await fetch(api(`/orders/${encodeURIComponent(id)}`));
  if (!res.ok) throw new Error('Order not found');
  return res.json();
}

/**
 * The paid order's tax invoice link, for the browser that paid (E02-REQ-49).
 * `key` is the receipt key the pay step returned.
 * @param {string} id order id
 * @param {string} key
 * @returns {Promise<{ status: 'ready', number: string, url: string, sizeBytes: number } | { status: 'pending' } | { status: 'unavailable' }>}
 */
export async function fetchOrderInvoice(id, key) {
  const res = await fetch(api(`/orders/${encodeURIComponent(id)}/invoice?key=${encodeURIComponent(key)}`));
  if (!res.ok) throw new Error('Invoice not available');
  return res.json();
}

export async function fetchTicket(id) {
  const res = await fetch(api(`/tickets/${encodeURIComponent(id)}`));
  if (!res.ok) throw new Error('Ticket not found');
  return res.json();
}

/** An API error with the envelope's stable code (e.g. SOLD_OUT, HOLD_EXPIRED). */
export class CheckoutError extends Error {
  /** @param {string} code @param {string} message @param {number} status */
  constructor(code, message, status) {
    super(message);
    this.name = 'CheckoutError';
    this.code = code;
    this.status = status;
  }
}

async function postJson(path, body) {
  let res;
  try {
    res = await fetch(api(path), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new CheckoutError('NETWORK', "We couldn't reach the server. Check your connection and try again.", 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = data?.error ?? {};
    throw new CheckoutError(err.code || 'INTERNAL', err.message || 'Could not continue. Please try again.', res.status);
  }
  return data;
}

/**
 * Step 1 of checkout (E02): hold the seats for 30 minutes. On a re-hold,
 * `replacesOrderId` names the buyer's earlier order; the server expires it and
 * releases its seats first, so the buyer never holds two sets of seats.
 * @param {{ lines: Array<{ ticketTypeId: number, quantity: number }>, turnstileToken: string, replacesOrderId?: string }} body
 * @returns {Promise<{ orderId: string, holdExpiresAt: string, totalCents: number, vatCents: number, event: { slug: string, title: string }, lines: Array<{ ticketTypeId: number, name: string, quantity: number, unitPriceCents: number, lineTotalCents: number, earlyBird: boolean }> }>}
 */
export function holdSeats(body) {
  return postJson('/checkout', body);
}

/**
 * Final step: name the delegates, record consent and get the signed PayFast
 * form for the order total. Throws CheckoutError.
 * @param {string} orderId
 * @param {{ buyer: object, delegates: object[], consent: { given: boolean, wordingVersion: string } }} body
 * @returns {Promise<{ action: string, fields: Array<[string, string]>, orderId: string, receiptKey?: string }>}
 */
export function submitCheckout(orderId, body) {
  return postJson(`/checkout/${encodeURIComponent(orderId)}/pay`, body);
}

/** Hand the browser to PayFast with the signed form the server returned. */
export function goToPayFast({ action, fields }) {
  postHiddenForm(action, fields);
}

// ---------------------------------------------------------------------------
// Formatting (South African conventions)
// ---------------------------------------------------------------------------
const TZ = 'Africa/Johannesburg';

export function formatZAR(cents) {
  return new Intl.NumberFormat('en-ZA', { style: 'currency', currency: 'ZAR' }).format(cents / 100);
}

export function formatEventDate(iso, opts = {}) {
  return new Intl.DateTimeFormat('en-ZA', { dateStyle: 'full', timeZone: TZ, ...opts }).format(new Date(iso));
}

export function formatEventTime(iso) {
  return new Intl.DateTimeFormat('en-ZA', { hour: '2-digit', minute: '2-digit', timeZone: TZ }).format(new Date(iso));
}

/** { day: '14', month: 'MAR', year: '2027' } for date badges */
export function dateBadge(iso) {
  const d = new Date(iso);
  const part = (o) => new Intl.DateTimeFormat('en-ZA', { ...o, timeZone: TZ }).format(d);
  return { day: part({ day: 'numeric' }), month: part({ month: 'short' }).toUpperCase(), year: part({ year: 'numeric' }) };
}

export function lowestPrice(event) {
  const prices = (event.ticket_types || []).map((t) => t.currentPriceCents ?? t.price_cents);
  return prices.length ? Math.min(...prices) : null;
}

export function ticketsLeft(event) {
  return (event.ticket_types || []).reduce((sum, t) => sum + (t.remaining || 0), 0);
}

export function placeLabel(event) {
  return [event.venue, event.city].filter(Boolean).join(', ');
}
