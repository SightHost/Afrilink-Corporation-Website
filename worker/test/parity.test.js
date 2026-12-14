// Parity: the frozen baseline router (legacy-index.js) and the Hono app get the
// same requests against identical fake backends. Success responses must match
// byte for byte (status, content-type, cache-control, body). Error responses
// must match status, and the new envelope's error.message must equal the
// legacy error text.
//
// Since E02 (story "named tickets through PayFast") only endpoints E02 does
// not change stay here: GET /api/tickets/:id, an unknown API path and a wrong
// method. /api/events, /api/checkout, /api/orders/:id and /api/payfast/itn
// changed on purpose (seat holds, named delegates, apply_payment, stored
// notices); their contracts are tested in worker/index.test.js instead.
import { afterEach, describe, expect, it, vi } from 'vitest';
import legacy from './legacy-index.js';
import worker from '../index.js';
import { createBackend, IDS } from './fake-backend.js';
import { run } from './helpers.js';

afterEach(() => vi.restoreAllMocks());

const get = (path) => async () => ({ method: 'GET', path });

/** Each scenario is a sequence of calls run in order against one backend per implementation. */
const scenarios = [
  ['paid ticket', [get(`/api/tickets/${IDS.PAID_TICKET}`)]],
  ['ticket of unpaid order', [get(`/api/tickets/${IDS.UNPAID_ORDER_TICKET}`)]],
  ['unknown ticket', [get(`/api/tickets/${IDS.UNKNOWN}`)]],
  ['non-uuid ticket', [get('/api/tickets/abc')]],
  ['unknown API path', [get('/api/nope')]],
  ['wrong method', [get('/api/checkout')]],
];

/** The legacy error text: JSON `{ error: "<text>" }`, or a plain-text body for ITN errors. */
const legacyMessage = (r) => (r.json && typeof r.json.error === 'string' ? r.json.error : r.text);

/** @param {ReturnType<typeof createBackend>} b */
const sideEffects = (b) => ({
  orders: b.db.orders.map(({ id, status, quantity, amount_cents, pf_payment_id }) => ({ id, status, quantity, amount_cents, pf_payment_id })),
  tickets: b.db.tickets.map(({ id, order_id }) => ({ id, order_id })),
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
