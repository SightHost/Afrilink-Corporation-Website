// Parity: the frozen baseline router (legacy-index.js) and the Hono app get the
// same requests against identical fake backends. Success responses must match
// byte for byte (status, content-type, cache-control, body). Error responses
// must match status, and the new envelope's error.message must equal the
// legacy error text. Side effects (orders, tickets, emails) must match too.
import { afterEach, describe, expect, it, vi } from 'vitest';
import legacy from './legacy-index.js';
import worker from '../index.js';
import { createBackend, IDS } from './fake-backend.js';
import { ITN_HEADERS, itnBody, run, VALID_CHECKOUT } from './helpers.js';

afterEach(() => vi.restoreAllMocks());

const get = (path) => async () => ({ method: 'GET', path });
const post = (path, body, headers) => async () => ({ method: 'POST', path, body, headers });
const itn = (opts) => async () => ({ method: 'POST', path: '/api/payfast/itn', body: await itnBody(opts), headers: ITN_HEADERS });

/** Each scenario is a sequence of calls run in order against one backend per implementation. */
const scenarios = [
  ['events list', [get('/api/events')]],
  ['events list, trailing slash', [get('/api/events/')]],
  ['events list, DB error', [get('/api/events')], { failTables: { events: true } }],
  ['checkout ok', [post('/api/checkout', VALID_CHECKOUT)]],
  ['checkout twice, second sold out', [post('/api/checkout', { ...VALID_CHECKOUT, ticketTypeId: 11, quantity: 3 }), post('/api/checkout', { ...VALID_CHECKOUT, ticketTypeId: 11, quantity: 3 })]],
  ['checkout bad JSON', [post('/api/checkout', '{')]],
  ['checkout missing ticket type', [post('/api/checkout', { ...VALID_CHECKOUT, ticketTypeId: undefined })]],
  ['checkout quantity 0', [post('/api/checkout', { ...VALID_CHECKOUT, quantity: 0 })]],
  ['checkout quantity 11', [post('/api/checkout', { ...VALID_CHECKOUT, quantity: 11 })]],
  ['checkout short name', [post('/api/checkout', { ...VALID_CHECKOUT, name: 'A' })]],
  ['checkout bad email', [post('/api/checkout', { ...VALID_CHECKOUT, email: 'a@b' })]],
  ['checkout several bad fields', [post('/api/checkout', { ticketTypeId: 10, quantity: 0, name: '', email: '' })]],
  ['checkout unsafe-integer ticket type', [post('/api/checkout', { ...VALID_CHECKOUT, ticketTypeId: 1e16 })]],
  ['checkout unknown ticket type', [post('/api/checkout', { ...VALID_CHECKOUT, ticketTypeId: 999 })]],
  ['checkout unpublished event', [post('/api/checkout', { ...VALID_CHECKOUT, ticketTypeId: 30 })]],
  ['checkout sales closed', [post('/api/checkout', { ...VALID_CHECKOUT, ticketTypeId: 12 })]],
  ['checkout DB INVALID_QUANTITY', [post('/api/checkout', VALID_CHECKOUT)], { rpcError: { status: 400, message: 'INVALID_QUANTITY' } }],
  ['checkout unknown DB error', [post('/api/checkout', VALID_CHECKOUT)], { rpcError: { status: 500, message: 'boom' } }],
  ['paid order', [get(`/api/orders/${IDS.PAID_ORDER}`)]],
  ['pending order', [get(`/api/orders/${IDS.PENDING_ORDER}`)]],
  ['unknown order', [get(`/api/orders/${IDS.UNKNOWN}`)]],
  ['non-uuid order', [get('/api/orders/abc')]],
  ['paid ticket', [get(`/api/tickets/${IDS.PAID_TICKET}`)]],
  ['ticket of unpaid order', [get(`/api/tickets/${IDS.UNPAID_ORDER_TICKET}`)]],
  ['ITN complete, repeat, then order and ticket pages', [itn(), itn(), get(`/api/orders/${IDS.PENDING_ORDER}`), get('/api/tickets/aaaaaaaa-0000-4000-8000-000000000001')]],
  ['ITN cancelled', [itn({ orderId: IDS.CANCEL_ORDER, status: 'CANCELLED', amount: '1500.00' }), get(`/api/orders/${IDS.CANCEL_ORDER}`)]],
  ['ITN bad id', [itn({ orderId: 'x' })]],
  ['ITN unknown order', [itn({ orderId: IDS.UNKNOWN })]],
  ['ITN forged signature', [itn({ badSignature: true })]],
  ['ITN not VALID', [itn()], { validateReply: 'INVALID' }],
  ['unknown API path', [get('/api/nope')]],
  ['wrong method', [get('/api/checkout')]],
  ['crash', [post('/api/checkout', VALID_CHECKOUT)], {}, { SITE_URL: undefined }],
];

/** The legacy error text: JSON `{ error: "<text>" }`, or a plain-text body for ITN errors. */
const legacyMessage = (r) => (r.json && typeof r.json.error === 'string' ? r.json.error : r.text);

/** @param {ReturnType<typeof createBackend>} b */
const sideEffects = (b) => ({
  orders: b.db.orders.map(({ id, status, quantity, amount_cents, pf_payment_id }) => ({ id, status, quantity, amount_cents, pf_payment_id })),
  tickets: b.db.tickets.map(({ id, order_id }) => ({ id, order_id })),
  sold: b.db.ticket_types.map(({ id, sold }) => ({ id, sold })),
  emails: b.emails,
});

describe('legacy router parity', () => {
  it.each(scenarios)('%s', async (_label, steps, backendOpts = {}, envOverrides = {}) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const oldBackend = createBackend(backendOpts);
    const newBackend = createBackend(backendOpts);

    for (const step of steps) {
      const before = await run(legacy, oldBackend, await step(), envOverrides);
      const after = await run(worker, newBackend, await step(), envOverrides);

      expect(after.status).toBe(before.status);
      if (before.status < 400) {
        expect(after.contentType).toBe(before.contentType);
        expect(after.cacheControl).toBe(before.cacheControl);
        expect(after.text).toBe(before.text);
      } else {
        expect(after.contentType).toBe('application/json; charset=utf-8');
        expect(after.json.error.message).toBe(legacyMessage(before));
        expect(after.json.error.code).toMatch(/^[A-Z_]+$/);
      }
    }
    expect(sideEffects(newBackend)).toEqual(sideEffects(oldBackend));
  });
});
