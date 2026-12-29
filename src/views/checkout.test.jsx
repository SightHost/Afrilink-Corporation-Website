// Checkout page and result page (E02-REQ-01, 06, 08, 14, 16, 17, 27, 28, 40, 41, 49; INV-13, INV-14).
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import axe from 'axe-core';
import EventCheckoutPage, { HOLD_RELEASED_TEXT, SOLD_OUT_TEXT } from './EventCheckoutPage.jsx';
import EventCheckoutResultPage, { CANCELLED_TEXT, INVOICE_EMAILED_TEXT, INVOICE_UNAVAILABLE_TEXT } from './EventCheckoutResultPage.jsx';
import { CART_PREFIX, RECEIPT_PREFIX, loadCart, loadReceiptKey, saveCart, emptyCart } from './checkout/cart.js';

const SLUG = 'afrilink-summit';
const HOUR = 60 * 60 * 1000;
const iso = (/** @type {number} */ ms) => new Date(Date.now() + ms).toISOString();

const EVENT = {
  slug: SLUG,
  title: 'Afrilink Summit 2027',
  starts_at: '2027-03-14T07:00:00Z',
  venue: 'Sandton Convention Centre',
  city: 'Johannesburg',
  ticket_types: [
    { id: 13, name: 'Delegate', description: null, price_cents: 350000, remaining: 50, salesOpen: true, currentPriceCents: 350000, earlyBirdPriceCents: null, earlyBirdEndsAt: null, salesStartAt: null, state: 'on_sale' },
    { id: 14, name: 'Early-bird delegate', description: null, price_cents: 350000, remaining: 30, salesOpen: true, currentPriceCents: 250000, earlyBirdPriceCents: 250000, earlyBirdEndsAt: '2027-01-31T21:59:00Z', salesStartAt: null, state: 'early_bird' },
    { id: 15, name: 'VIP', description: null, price_cents: 900000, remaining: 0, salesOpen: true, currentPriceCents: 900000, earlyBirdPriceCents: null, earlyBirdEndsAt: null, salesStartAt: null, state: 'sold_out' },
    { id: 16, name: 'Late release', description: null, price_cents: 50000, remaining: 0, salesOpen: false, currentPriceCents: 50000, earlyBirdPriceCents: null, earlyBirdEndsAt: null, salesStartAt: '2027-02-01T00:00:00Z', state: 'not_yet' },
  ],
  event_media: [],
};

/** @type {{ hold: (body: any) => [number, any], pay: (id: string, body: any) => [number, any], order: [number, any], invoice: [number, any] }} */
let api;
/** @type {Array<{ url: string, body: any }>} */
let requests;

beforeEach(() => {
  window.sessionStorage.clear();
  window.history.replaceState(null, '', `/events/checkout/?event=${SLUG}`);
  requests = [];
  api = {
    hold: () => [200, { orderId: 'order-1', holdExpiresAt: iso(HOUR / 2), totalCents: 700000, vatCents: 91304, event: { slug: SLUG, title: EVENT.title }, lines: [{ ticketTypeId: 13, name: 'Delegate', quantity: 2, unitPriceCents: 350000, lineTotalCents: 700000, earlyBird: false }] }],
    pay: (id) => [200, { action: 'https://sandbox.payfast.co.za/eng/process', fields: [['m_payment_id', id], ['signature', 'abc']], orderId: id, receiptKey: '1900000000.receipt-sig' }],
    order: [200, {}],
    invoice: [200, { status: 'pending' }],
  };
  vi.stubGlobal('fetch', async (/** @type {string} */ url, /** @type {RequestInit} */ init = {}) => {
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    requests.push({ url, body });
    let status = 200;
    let data;
    if (url.endsWith('/api/events')) data = { upcoming: [EVENT], past: [], orderLimit: 10 };
    else if (url.endsWith('/api/checkout')) [status, data] = api.hold(body);
    else if (/\/api\/checkout\/[^/]+\/pay$/.test(url)) [status, data] = api.pay(url.split('/').at(-2), body);
    else if (/\/api\/orders\/[^/]+\/invoice\?key=/.test(url)) [status, data] = api.invoice;
    else if (url.includes('/api/orders/')) [status, data] = api.order;
    else throw new Error(`unexpected fetch ${url}`);
    return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
  });
  HTMLFormElement.prototype.submit = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** @param {Element} node */
async function axeViolations(node) {
  const result = await axe.run(node, { rules: { 'color-contrast': { enabled: false }, region: { enabled: false } } });
  return result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
}

const getToken = vi.fn(async () => 'turnstile-token');
const renderPage = () => render(<EventCheckoutPage getTurnstileToken={getToken} />);
const press = (/** @type {RegExp | string} */ name) => fireEvent.click(screen.getByRole('button', { name }));
const type = (/** @type {string} */ id, /** @type {string} */ value) => fireEvent.change(/** @type {Element} */ (document.getElementById(id)), { target: { value } });
const currentStep = () => document.querySelector('[aria-current="step"]')?.textContent;

async function chooseTwoDelegateTickets() {
  renderPage();
  fireEvent.click(await screen.findByRole('radio', { name: /^Delegate/ }));
  const qty = screen.getByRole('textbox', { name: 'How many tickets?' });
  fireEvent.click(screen.getByRole('button', { name: /^More/ }));
  expect(/** @type {HTMLInputElement} */ (qty).value).toBe('2');
  press('Continue');
  await screen.findByRole('heading', { name: 'Who is attending?' });
}

async function fillDelegatesAndDetails() {
  type('delegate-0-firstName', 'Thandi');
  type('delegate-0-lastName', 'Mokoena');
  type('delegate-0-email', 'thandi@example.com');
  fireEvent.click(screen.getByRole('checkbox', { name: 'This is me' }));
  type('delegate-1-firstName', 'Sipho');
  type('delegate-1-lastName', 'Khumalo');
  type('delegate-1-email', 'sipho@example.com');
  press('Continue');
  await screen.findByRole('heading', { name: 'Your details' });
}

/** R 7 000,00 is above R 5 000,00, so "Your details" needs a billing address (E02-REQ-40). */
function fillBillingAddress() {
  type('buyer-billingLine1', '12 Example Road');
  type('buyer-billingCity', 'Johannesburg');
  type('buyer-billingPostalCode', '2196');
}

describe('EventCheckoutPage', () => {
  it('opens on a four-step stepper at Tickets, offering only types on sale (E02-REQ-01, E02-REQ-03)', async () => {
    const { container } = renderPage();
    await screen.findByRole('heading', { name: 'Choose your tickets' });
    const steps = within(screen.getByRole('list', { name: 'Checkout progress' })).getAllByRole('listitem');
    expect(steps.map((s) => s.textContent)).toEqual([expect.stringContaining('Tickets'), expect.stringContaining('Delegates'), expect.stringContaining('Your details'), expect.stringContaining('Review and pay')]);
    expect(currentStep()).toContain('Tickets');
    expect(screen.getByRole('radio', { name: /^VIP/ })).toHaveProperty('disabled', true);
    expect(screen.getByRole('radio', { name: /^Late release/ })).toHaveProperty('disabled', true);
    expect(screen.getByRole('radio', { name: /^Delegate/ })).toHaveProperty('disabled', false);
    expect(screen.getByText('Early-bird ends 31 Jan 2027, 23:59 SAST')).toBeTruthy();
    expect(await axeViolations(container)).toEqual([]);
  });

  it('holds seats with a Turnstile token, then walks Delegates → Your details → Review and pay (E02-REQ-14, 16, 17, 18)', async () => {
    await chooseTwoDelegateTickets();
    expect(getToken).toHaveBeenCalled();
    expect(requests.find((r) => r.url.endsWith('/api/checkout'))?.body).toEqual({ lines: [{ ticketTypeId: 13, quantity: 2 }], turnstileToken: 'turnstile-token' });
    expect(currentStep()).toContain('Delegates');
    expect(screen.getByText(/Seats held for \d\d:\d\d/)).toBeTruthy();

    await fillDelegatesAndDetails();
    // "This is me" prefilled the buyer from delegate 1
    expect(/** @type {HTMLInputElement} */ (document.getElementById('buyer-email')).value).toBe('thandi@example.com');
    // Consent starts unticked (E02-REQ-14)
    const consent = screen.getByRole('checkbox', { name: /Email me about future Afrilink events/ });
    expect(/** @type {HTMLInputElement} */ (consent).checked).toBe(false);
    fireEvent.click(screen.getByRole('checkbox', { name: /I agree to the/ }));
    // R 7 000,00 is above R 5 000,00: the tax invoice needs a billing address (E02-REQ-40)
    fillBillingAddress();
    press('Continue');
    await screen.findByRole('heading', { name: 'Review and pay' });
    expect(screen.getByText('12 Example Road, Johannesburg, 2196')).toBeTruthy();

    // Summary: lines, VAT included, total; no fee line (E02-REQ-16, 17)
    const summaries = screen.getAllByText('VAT included');
    expect(summaries.length).toBeGreaterThan(0);
    expect(screen.getAllByText('R 913,04').length).toBeGreaterThan(0);
    expect(screen.getAllByText('R 7 000,00').length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(/booking fee line|service fee|payment fee/i);
    const payButton = screen.getByRole('button', { name: 'Pay R 7 000,00 with PayFast' });
    fireEvent.click(payButton);
    await waitFor(() => expect(HTMLFormElement.prototype.submit).toHaveBeenCalled());
    const payReq = requests.find((r) => r.url.endsWith('/api/checkout/order-1/pay'));
    expect(payReq?.body).toEqual({
      buyer: {
        firstName: 'Thandi', lastName: 'Mokoena', email: 'thandi@example.com', phone: null,
        billingAddress: { line1: '12 Example Road', line2: null, city: 'Johannesburg', postalCode: '2196' },
        vatNumber: null,
      },
      delegates: [
        { ticketTypeId: 13, firstName: 'Thandi', lastName: 'Mokoena', email: 'thandi@example.com' },
        { ticketTypeId: 13, firstName: 'Sipho', lastName: 'Khumalo', email: 'sipho@example.com' },
      ],
      consent: { given: false, wordingVersion: 'event-invitations-2026-12' },
    });
    // The cart is kept for a return from PayFast (E02-REQ-28)
    expect(loadCart(SLUG)).toMatchObject({ orderId: 'order-1', ticketTypeId: 13, quantity: 2 });
    // ...and this browser keeps the receipt key for the result page's invoice link (E02-REQ-49)
    expect(loadReceiptKey('order-1')).toBe('1900000000.receipt-sig');
  });

  it('above R 5 000,00 the billing address is required, with each gap listed and linked (E02-REQ-40, 41)', async () => {
    await chooseTwoDelegateTickets();
    await fillDelegatesAndDetails();
    fireEvent.click(screen.getByRole('checkbox', { name: /I agree to the/ }));
    expect(screen.getByText('Orders above R 5 000,00 need your billing address on the tax invoice.')).toBeTruthy();
    type('buyer-billingVatNumber', '12345');
    press('Continue');

    // Still on Your details; the summary links each problem to its field
    expect(currentStep()).toContain('Your details');
    const summary = screen.getByRole('alert');
    const links = within(summary).getAllByRole('link');
    expect(links.map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Enter the street address for your tax invoice.', '#buyer-billingLine1'],
      ['Enter the city or town.', '#buyer-billingCity'],
      ['Enter the postal code, like 2196.', '#buyer-billingPostalCode'],
      ['A VAT number has 10 digits and starts with 4.', '#buyer-billingVatNumber'],
    ]);
    expect(document.getElementById('buyer-billingLine1')?.getAttribute('aria-invalid')).toBe('true');
    expect(requests.some((r) => r.url.endsWith('/pay'))).toBe(false);

    type('buyer-billingLine1', ' 12 Example Road ');
    type('buyer-billingLine2', 'Rosebank');
    type('buyer-billingCity', 'Johannesburg');
    type('buyer-billingPostalCode', '2196');
    type('buyer-billingVatNumber', '4123 456 789');
    press('Continue');
    await screen.findByRole('heading', { name: 'Review and pay' });
    expect(screen.getByText('VAT number 4123 456 789')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Pay R 7 000,00 with PayFast' }));
    await waitFor(() => expect(HTMLFormElement.prototype.submit).toHaveBeenCalled());
    expect(requests.find((r) => r.url.endsWith('/api/checkout/order-1/pay'))?.body.buyer).toMatchObject({
      billingAddress: { line1: '12 Example Road', line2: 'Rosebank', city: 'Johannesburg', postalCode: '2196' },
      vatNumber: '4123456789',
    });
  });

  it('at R 5 000,00 or less the billing address is optional and sent as null when left empty (E02-REQ-40)', async () => {
    api.hold = () => [200, { orderId: 'order-1', holdExpiresAt: iso(HOUR / 2), totalCents: 500000, vatCents: 65217, event: { slug: SLUG, title: EVENT.title }, lines: [{ ticketTypeId: 13, name: 'Delegate', quantity: 2, unitPriceCents: 250000, lineTotalCents: 500000, earlyBird: true }] }];
    await chooseTwoDelegateTickets();
    await fillDelegatesAndDetails();
    fireEvent.click(screen.getByRole('checkbox', { name: /I agree to the/ }));
    expect(screen.getByText('Optional. If you add an address, fill in the street, city and postal code.')).toBeTruthy();
    // A partly typed address is checked as a whole, as the server does
    type('buyer-billingLine1', '12 Example Road');
    press('Continue');
    expect(within(screen.getByRole('alert')).getAllByRole('link').map((a) => a.textContent)).toEqual([
      'Enter the city or town.',
      'Enter the postal code, like 2196.',
    ]);
    type('buyer-billingLine1', '');
    press('Continue');
    await screen.findByRole('heading', { name: 'Review and pay' });
    fireEvent.click(screen.getByRole('button', { name: 'Pay R 5 000,00 with PayFast' }));
    await waitFor(() => expect(HTMLFormElement.prototype.submit).toHaveBeenCalled());
    expect(requests.find((r) => r.url.endsWith('/api/checkout/order-1/pay'))?.body.buyer).toMatchObject({ billingAddress: null, vatNumber: null });
  });

  it('when the server refuses the billing details, returns to Your details with its message', async () => {
    api.hold = () => [200, { orderId: 'order-1', holdExpiresAt: iso(HOUR / 2), totalCents: 500000, vatCents: 65217, event: { slug: SLUG, title: EVENT.title }, lines: [{ ticketTypeId: 13, name: 'Delegate', quantity: 2, unitPriceCents: 250000, lineTotalCents: 500000, earlyBird: true }] }];
    api.pay = () => [400, { error: { code: 'BILLING_ADDRESS_REQUIRED', message: 'Orders above R 5 000,00 need a billing address for the tax invoice. Add your billing address.' } }];
    await chooseTwoDelegateTickets();
    await fillDelegatesAndDetails();
    fireEvent.click(screen.getByRole('checkbox', { name: /I agree to the/ }));
    press('Continue');
    await screen.findByRole('heading', { name: 'Review and pay' });
    fireEvent.click(screen.getByRole('button', { name: 'Pay R 5 000,00 with PayFast' }));
    await screen.findByRole('heading', { name: 'Your details' });
    expect(screen.getByText(/need a billing address for the tax invoice/)).toBeTruthy();
    expect(HTMLFormElement.prototype.submit).not.toHaveBeenCalled();
  });

  it('lists every missing delegate field in an error summary linked to the field (INV-14)', async () => {
    await chooseTwoDelegateTickets();
    press('Continue');
    const summary = await screen.findByRole('alert');
    expect(within(summary).getByText('Check these details')).toBeTruthy();
    const link = within(summary).getByRole('link', { name: 'Delegate 1: Enter a first name.' });
    expect(link.getAttribute('href')).toBe('#delegate-0-firstName');
    expect(document.getElementById('delegate-0-firstName')?.getAttribute('aria-invalid')).toBe('true');
    expect(currentStep()).toContain('Delegates');
  });

  it('a failed Continue moves focus to the error summary on every step (review loop 1, B; INV-14)', async () => {
    renderPage();
    await screen.findByRole('heading', { name: 'Choose your tickets' });
    press('Continue'); // no ticket type chosen
    await waitFor(() => expect(document.activeElement?.getAttribute('role')).toBe('alert'));
    expect(document.activeElement?.getAttribute('tabindex')).toBe('-1');
    expect(within(/** @type {HTMLElement} */ (document.activeElement)).getByRole('link', { name: 'Choose a ticket type.' }).getAttribute('href')).toBe('#checkout-ticket-types');
    expect(requests.some((r) => r.url.endsWith('/api/checkout'))).toBe(false);

    fireEvent.click(screen.getByRole('radio', { name: /^Delegate/ }));
    press('Continue');
    await screen.findByRole('heading', { name: 'Who is attending?' });
    press('Continue'); // delegates empty
    await waitFor(() => expect(document.activeElement?.textContent).toContain('Delegate 1: Enter a first name.'));
    expect(document.activeElement?.getAttribute('role')).toBe('alert');

    type('delegate-0-firstName', 'Thandi');
    type('delegate-0-lastName', 'Mokoena');
    type('delegate-0-email', 'thandi@example.com');
    press('Continue');
    await screen.findByRole('heading', { name: 'Your details' });
    press('Continue'); // buyer empty, terms not accepted
    await waitFor(() => expect(document.activeElement?.textContent).toContain('Accept the terms and the POPIA notice to continue.'));
    expect(document.activeElement?.getAttribute('role')).toBe('alert');
  });

  it('a changed choice re-holds with replacesOrderId so the earlier seats are released (review loop 1, A)', async () => {
    await chooseTwoDelegateTickets();
    press('Back');
    await screen.findByRole('heading', { name: 'Choose your tickets' });
    api.hold = () => [200, { orderId: 'order-2', holdExpiresAt: iso(HOUR / 2), totalCents: 250000, vatCents: 32609, event: { slug: SLUG, title: EVENT.title }, lines: [{ ticketTypeId: 14, name: 'Early-bird delegate', quantity: 1, unitPriceCents: 250000, lineTotalCents: 250000, earlyBird: true }] }];
    fireEvent.click(screen.getByRole('radio', { name: /^Early-bird delegate/ }));
    press('Continue');
    await screen.findByRole('heading', { name: 'Who is attending?' });
    const holds = requests.filter((r) => r.url.endsWith('/api/checkout'));
    expect(holds).toHaveLength(2);
    expect(holds[0].body.replacesOrderId).toBeUndefined();
    expect(holds[1].body).toEqual({ lines: [{ ticketTypeId: 14, quantity: 2 }], turnstileToken: 'turnstile-token', replacesOrderId: 'order-1' });
    expect(loadCart(SLUG).orderId).toBe('order-2');
  });

  it('after SOLD_OUT on a re-hold, the next hold still replaces the order in the cart (review loop 1, A)', async () => {
    await chooseTwoDelegateTickets();
    press('Back');
    await screen.findByRole('heading', { name: 'Choose your tickets' });
    api.hold = () => [409, { error: { code: 'SOLD_OUT', message: SOLD_OUT_TEXT } }];
    fireEvent.click(screen.getByRole('radio', { name: /^Early-bird delegate/ }));
    press('Continue');
    expect(await screen.findByText(SOLD_OUT_TEXT)).toBeTruthy();
    expect(screen.queryByText(/Seats held for/)).toBeNull();
    api.hold = () => [200, { orderId: 'order-3', holdExpiresAt: iso(HOUR / 2), totalCents: 350000, vatCents: 45652, event: { slug: SLUG, title: EVENT.title }, lines: [{ ticketTypeId: 13, name: 'Delegate', quantity: 1, unitPriceCents: 350000, lineTotalCents: 350000, earlyBird: false }] }];
    fireEvent.click(screen.getByRole('radio', { name: /^Delegate/ }));
    press('Continue');
    await screen.findByRole('heading', { name: 'Who is attending?' });
    const holds = requests.filter((r) => r.url.endsWith('/api/checkout'));
    expect(holds.map((h) => h.body.replacesOrderId)).toEqual([undefined, 'order-1', 'order-1']);
  });

  it('on SOLD_OUT shows the Alert and stays on Tickets with the choice kept (E02-REQ-06)', async () => {
    api.hold = () => [409, { error: { code: 'SOLD_OUT', message: 'Those seats have just gone. Choose again.' } }];
    renderPage();
    fireEvent.click(await screen.findByRole('radio', { name: /^Delegate/ }));
    press('Continue');
    expect(await screen.findByText(SOLD_OUT_TEXT)).toBeTruthy();
    expect(currentStep()).toContain('Tickets');
    expect(/** @type {HTMLInputElement} */ (screen.getByRole('radio', { name: /^Delegate/ })).checked).toBe(true);
  });

  it('when the hold lapses at payment, returns to Tickets with the Alert and the choice kept (E02-REQ-08)', async () => {
    api.pay = () => [409, { error: { code: 'HOLD_EXPIRED', message: HOLD_RELEASED_TEXT } }];
    await chooseTwoDelegateTickets();
    await fillDelegatesAndDetails();
    fireEvent.click(screen.getByRole('checkbox', { name: /I agree to the/ }));
    fillBillingAddress();
    press('Continue');
    await screen.findByRole('heading', { name: 'Review and pay' });
    press('Pay R 7 000,00 with PayFast');
    expect(await screen.findByText(HOLD_RELEASED_TEXT)).toBeTruthy();
    expect(currentStep()).toContain('Tickets');
    expect(/** @type {HTMLInputElement} */ (screen.getByRole('radio', { name: /^Delegate/ })).checked).toBe(true);
    expect(screen.queryByText(/Seats held for/)).toBeNull();
  });

  it('when the timer reaches 0, shows the Alert and returns to Tickets (E02-REQ-08)', async () => {
    let clock = Date.now();
    const now = () => clock;
    api.hold = () => [200, { orderId: 'order-1', holdExpiresAt: new Date(clock + 3000).toISOString(), totalCents: 350000, vatCents: 45652, event: { slug: SLUG, title: EVENT.title }, lines: [{ ticketTypeId: 13, name: 'Delegate', quantity: 1, unitPriceCents: 350000, lineTotalCents: 350000, earlyBird: false }] }];
    render(<EventCheckoutPage getTurnstileToken={getToken} now={now} />);
    fireEvent.click(await screen.findByRole('radio', { name: /^Delegate/ }));
    press('Continue');
    await screen.findByRole('heading', { name: 'Who is attending?' });
    clock += 5000; // the timer's next one-second tick sees the hold has lapsed
    expect(await screen.findByText(HOLD_RELEASED_TEXT, {}, { timeout: 3000 })).toBeTruthy();
    expect(currentStep()).toContain('Tickets');
  });

  it('resumes at Review and pay when sent back from a cancelled payment while the hold lives (E02-REQ-28)', async () => {
    saveCart({
      ...emptyCart(SLUG),
      ticketTypeId: 13, quantity: 1, orderId: 'order-1', holdExpiresAt: iso(HOUR / 4), heldChoice: { ticketTypeId: 13, quantity: 1 },
      delegates: [{ firstName: 'Thandi', lastName: 'Mokoena', email: 'thandi@example.com' }],
      buyer: { firstName: 'Thandi', lastName: 'Mokoena', email: 'thandi@example.com', phone: '' }, agreed: true,
      lines: [{ ticketTypeId: 13, name: 'Delegate', quantity: 1, unitPriceCents: 350000, lineTotalCents: 350000, earlyBird: false }], totalCents: 350000, vatCents: 45652,
    });
    window.history.replaceState(null, '', `/events/checkout/?event=${SLUG}&resume=review`);
    renderPage();
    expect(await screen.findByRole('heading', { name: 'Review and pay' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Pay R 3 500,00 with PayFast' })).toBeTruthy();
  });
});

describe('EventCheckoutResultPage', () => {
  it('paid: "You\'re booked" with one ticket link per named delegate, and the cart cleared (E02-REQ-27)', async () => {
    window.sessionStorage.setItem(`${CART_PREFIX}${SLUG}`, '{}');
    window.history.replaceState(null, '', '/events/success/?order=order-1');
    api.order = [200, {
      id: 'order-1', status: 'paid', quantity: 2, amountCents: 700000, ticketType: 'Delegate', event: { title: EVENT.title, starts_at: EVENT.starts_at },
      tickets: ['t-1', 't-2'], eventSlug: SLUG, holdExpiresAt: iso(-HOUR),
      delegateTickets: [{ id: 't-1', holderName: 'Thandi Mokoena' }, { id: 't-2', holderName: 'Sipho Khumalo' }],
    }];
    const { container } = render(<EventCheckoutResultPage variant="success" pollMs={10} />);
    expect(await screen.findByRole('heading', { name: "You're booked" })).toBeTruthy();
    expect(screen.getByRole('link', { name: "Thandi Mokoena's ticket" }).getAttribute('href')).toBe('/events/ticket/?id=t-1');
    expect(screen.getByRole('link', { name: "Sipho Khumalo's ticket" }).getAttribute('href')).toBe('/events/ticket/?id=t-2');
    expect(window.sessionStorage.getItem(`${CART_PREFIX}${SLUG}`)).toBeNull();
    // This browser holds no receipt key: no invoice request, the invoice comes by email
    expect(await screen.findByText(INVOICE_EMAILED_TEXT)).toBeTruthy();
    expect(requests.some((r) => r.url.includes('/invoice'))).toBe(false);
    expect(await axeViolations(container)).toEqual([]);
  });

  const PAID_ORDER = {
    id: 'order-1', status: 'paid', quantity: 1, amountCents: 350000, ticketType: 'Delegate', event: { title: EVENT.title, starts_at: EVENT.starts_at },
    tickets: ['t-1'], eventSlug: SLUG, holdExpiresAt: iso(-HOUR), delegateTickets: [{ id: 't-1', holderName: 'Thandi Mokoena' }],
  };

  it('paid, in the browser that paid: a DocumentLink to the tax invoice PDF, opening in a new tab (E02-REQ-49)', async () => {
    window.sessionStorage.setItem(`${RECEIPT_PREFIX}order-1`, '1900000000.receipt-sig');
    window.history.replaceState(null, '', '/events/success/?order=order-1');
    api.order = [200, PAID_ORDER];
    api.invoice = [200, { status: 'ready', number: 'INV-000123', url: '/api/links/documents/doc-1?exp=1900000000&sig=abc', sizeBytes: 48211 }];
    const { container } = render(<EventCheckoutResultPage variant="success" pollMs={10} />);
    const link = await screen.findByRole('link', { name: /Tax invoice INV-000123 \(PDF, 48 kB\)/ });
    expect(link.getAttribute('href')).toBe('/api/links/documents/doc-1?exp=1900000000&sig=abc');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(link.textContent).toContain('opens in a new tab');
    expect(requests.find((r) => r.url.includes('/invoice'))?.url).toBe('/api/orders/order-1/invoice?key=1900000000.receipt-sig');
    expect(await axeViolations(container)).toEqual([]);
  });

  it('paid, invoice still rendering: says so, then shows the link when it is ready', async () => {
    window.sessionStorage.setItem(`${RECEIPT_PREFIX}order-1`, '1900000000.receipt-sig');
    window.history.replaceState(null, '', '/events/success/?order=order-1');
    api.order = [200, PAID_ORDER];
    api.invoice = [200, { status: 'pending' }];
    render(<EventCheckoutResultPage variant="success" pollMs={10} />);
    expect(await screen.findByText('Preparing your tax invoice…')).toBeTruthy();
    api.invoice = [200, { status: 'ready', number: 'INV-000124', url: '/api/links/documents/doc-2?exp=1900000000&sig=abc', sizeBytes: 1200000 }];
    expect(await screen.findByRole('link', { name: /Tax invoice INV-000124 \(PDF, 1,2 MB\)/ })).toBeTruthy();
  });

  it('paid, the PDF does not arrive within the polling window: stops asking and says it is emailed', async () => {
    window.sessionStorage.setItem(`${RECEIPT_PREFIX}order-1`, '1900000000.receipt-sig');
    window.history.replaceState(null, '', '/events/success/?order=order-1');
    api.order = [200, PAID_ORDER];
    api.invoice = [200, { status: 'pending' }];
    render(<EventCheckoutResultPage variant="success" pollMs={5} />);
    expect(await screen.findByText(INVOICE_EMAILED_TEXT)).toBeTruthy();
    const asked = requests.filter((r) => r.url.includes('/invoice')).length;
    expect(asked).toBe(8);
    await new Promise((r) => setTimeout(r, 40));
    expect(requests.filter((r) => r.url.includes('/invoice')).length).toBe(asked);
  });

  it('paid, the invoice could not be made: says so once, without polling on', async () => {
    window.sessionStorage.setItem(`${RECEIPT_PREFIX}order-1`, '1900000000.receipt-sig');
    window.history.replaceState(null, '', '/events/success/?order=order-1');
    api.order = [200, PAID_ORDER];
    api.invoice = [200, { status: 'unavailable' }];
    render(<EventCheckoutResultPage variant="success" pollMs={5} />);
    expect(await screen.findByText(INVOICE_UNAVAILABLE_TEXT)).toBeTruthy();
    expect(requests.filter((r) => r.url.includes('/invoice')).length).toBe(1);
  });

  it('a cart saved before billing details existed loads with empty billing fields', () => {
    const { billing: _b, ...old } = emptyCart(SLUG);
    window.sessionStorage.setItem(`${CART_PREFIX}${SLUG}`, JSON.stringify({ ...old, quantity: 2 }));
    expect(loadCart(SLUG)).toMatchObject({ quantity: 2, billing: { line1: '', line2: '', city: '', postalCode: '', vatNumber: '' } });
  });

  it('paid, but the key is refused or the invoice never comes: falls back to "we email it"', async () => {
    window.sessionStorage.setItem(`${RECEIPT_PREFIX}order-1`, 'stale-key');
    window.history.replaceState(null, '', '/events/success/?order=order-1');
    api.order = [200, PAID_ORDER];
    api.invoice = [403, { error: { code: 'FORBIDDEN', message: 'This link is not valid.' } }];
    render(<EventCheckoutResultPage variant="success" pollMs={10} />);
    expect(await screen.findByText(INVOICE_EMAILED_TEXT)).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Tax invoice/ })).toBeNull();
  });

  it('cancelled while the hold lives: no charge, and a way back to the saved choice (E02-REQ-28)', async () => {
    window.history.replaceState(null, '', '/events/cancelled/?order=order-1');
    api.order = [200, { id: 'order-1', status: 'pending', eventSlug: SLUG, holdExpiresAt: iso(HOUR / 4), tickets: [], delegateTickets: [] }];
    render(<EventCheckoutResultPage variant="cancelled" pollMs={10} />);
    expect(await screen.findByRole('heading', { name: CANCELLED_TEXT })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Back to your tickets choice' }).getAttribute('href')).toBe(`/events/checkout/?event=${SLUG}&resume=review`);
  });

  it('cancelled after the hold lapsed: back to events', async () => {
    window.history.replaceState(null, '', '/events/cancelled/?order=order-1');
    api.order = [200, { id: 'order-1', status: 'expired', eventSlug: SLUG, holdExpiresAt: iso(-HOUR), tickets: [], delegateTickets: [] }];
    render(<EventCheckoutResultPage variant="cancelled" pollMs={10} />);
    expect(await screen.findByRole('heading', { name: CANCELLED_TEXT })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Back to your tickets choice' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Back to events' })).toBeTruthy();
  });
});
