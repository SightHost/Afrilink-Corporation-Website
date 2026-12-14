// @ts-check
// Test helpers: run a Worker handler against a fake backend and capture the response.

import { vi } from 'vitest';
import { signCheckoutFields } from '../payfast.js';
import { env, IDS, PAYFAST_IP } from './fake-backend.js';

/**
 * @typedef {object} Call
 * @property {string} method
 * @property {string} path
 * @property {unknown} [body] JSON-encoded unless it is already a string
 * @property {Record<string, string>} [headers]
 */

/**
 * @typedef {object} Captured
 * @property {number} status
 * @property {string | null} contentType
 * @property {string | null} cacheControl
 * @property {string} text
 * @property {any} json parsed body, or undefined when not JSON
 */

/** @param {Call} call */
export function makeRequest({ method, path, body, headers = {} }) {
  /** @type {RequestInit} */
  const init = { method, headers };
  if (body !== undefined) init.body = typeof body === 'string' ? body : JSON.stringify(body);
  return new Request(`https://afrilinkcorp.test${path}`, init);
}

/**
 * A stand-in ExecutionContext that records waitUntil promises, so a test can
 * await the work a handler started after its response (e.g. kickOutbox).
 */
export function makeCtx() {
  /** @type {Promise<unknown>[]} */
  const pending = [];
  return {
    pending,
    /** @param {Promise<unknown>} p */
    waitUntil(p) {
      pending.push(p);
    },
    passThroughOnException() {},
    props: {},
    /** Await every waitUntil promise, including ones added while waiting. */
    async settle() {
      for (let i = 0; i < pending.length; i++) await pending[i];
    },
  };
}

/**
 * Run `handler.fetch` with global fetch pointed at `backend`. The ctx's
 * waitUntil promises are awaited before returning (fetch stays stubbed).
 * @param {{ fetch: (req: Request, env: any, ctx?: any) => Response | Promise<Response> }} handler
 * @param {ReturnType<typeof import('./fake-backend.js').createBackend>} backend
 * @param {Call} call
 * @param {Record<string, unknown>} [envOverrides]
 * @returns {Promise<Captured>}
 */
export async function run(handler, backend, call, envOverrides = {}) {
  vi.stubGlobal('fetch', backend.fetch);
  const ctx = makeCtx();
  try {
    const res = await handler.fetch(makeRequest(call), { ...env, ...envOverrides }, ctx);
    const text = await res.text();
    await ctx.settle();
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      json = undefined;
    }
    return {
      status: res.status,
      contentType: res.headers.get('content-type'),
      cacheControl: res.headers.get('cache-control'),
      text,
      json,
    };
  } finally {
    vi.unstubAllGlobals();
  }
}

/**
 * Run `handler.scheduled` (the Cron Trigger) against `backend` and await its work.
 * @param {{ scheduled?: (controller: any, env: any, ctx: any) => unknown }} handler
 * @param {ReturnType<typeof import('./fake-backend.js').createBackend>} backend
 * @param {Record<string, unknown>} [envOverrides]
 */
export async function runScheduled(handler, backend, envOverrides = {}) {
  vi.stubGlobal('fetch', backend.fetch);
  const ctx = makeCtx();
  try {
    await handler.scheduled?.({ cron: '* * * * *', scheduledTime: Date.now(), noRetry() {} }, { ...env, ...envOverrides }, ctx);
    await ctx.settle();
    return ctx;
  } finally {
    vi.unstubAllGlobals();
  }
}

/**
 * A correctly signed PayFast ITN body for an order in the seed.
 * @param {object} [o]
 * @param {string} [o.orderId]
 * @param {string} [o.status] payment_status
 * @param {string} [o.amount] amount_gross in rand
 * @param {string} [o.pfPaymentId]
 * @param {boolean} [o.badSignature]
 * @param {string} [o.merchantId] merchant_id in the (correctly signed) notice
 */
export async function itnBody({ orderId = IDS.PENDING_ORDER, status = 'COMPLETE', amount = '700.00', pfPaymentId = 'pf-900', badSignature = false, merchantId = env.PAYFAST_MERCHANT_ID } = {}) {
  /** @type {Array<[string, string]>} */
  const fields = [
    ['m_payment_id', orderId],
    ['pf_payment_id', pfPaymentId],
    ['payment_status', status],
    ['item_name', 'Tech Summit 2 x General'],
    ['amount_gross', amount],
    ['amount_fee', '-16.10'],
    ['amount_net', String((Number(amount) - 16.1).toFixed(2))],
    ['merchant_id', merchantId],
  ];
  const signature = badSignature ? '0'.repeat(32) : await signCheckoutFields(fields, env.PAYFAST_PASSPHRASE);
  return new URLSearchParams([...fields, ['signature', signature]]).toString();
}

/** Headers PayFast's servers send with an ITN. */
export const ITN_HEADERS = { 'content-type': 'application/x-www-form-urlencoded', 'CF-Connecting-IP': PAYFAST_IP };

export const VALID_CHECKOUT = { ticketTypeId: 10, quantity: 2, name: '  Naledi  van der Merwe ', email: ' Naledi@Example.com ', phone: ' 082 555 0000 ' };
