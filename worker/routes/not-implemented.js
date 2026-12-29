// @ts-check
// Console read endpoints whose epic is not built yet (docs/DEMO.md "API
// surface"). The demo app (worker/demo/app.js) answers these with sample data
// so page builders can write the screens first; in real mode they answer
// 501 NOT_IMPLEMENTED (behind Access, requireUser and requireStaff, like
// every /api/admin/* path) until the owning epic replaces them (E03 company
// and EFT, E04 refunds, E05 attendance, E06 console, E07 delegates).
// When an epic ships one, register the real route in routes/admin/index.js
// (which is mounted first, so it wins) and delete the path here.
//
// The demo's portal endpoints outside /api/admin (/api/me/orders,
// /api/company/bookings, /api/checkin/events) are not registered in real
// mode at all: they stay 404 until their epic adds them.

import { Hono } from 'hono';
import { errorResponse } from '../middleware/errors.js';

/** Paths under /api/admin. */
export const ADMIN_PENDING = [
  '/overview',
  '/events',
  '/events/:id',
  '/orders',
  '/orders/:id',
  '/bookings',
  '/bookings/:id',
  '/payments',
  '/invoices',
  '/refunds',
  '/delegates',
  '/delegates/:id',
  '/attendance',
  '/users',
  '/audit',
  '/promo-codes',
  '/invitations',
];

/** Console writes the demo answers in memory (docs/DEMO.md): [method, path]. */
export const ADMIN_PENDING_WRITES = /** @type {const} */ ([
  ['post', '/events/:id/publish'],
  ['patch', '/ticket-types/:id'],
  ['post', '/orders/:id/accept'],
  ['post', '/payments/:id/match'],
  ['post', '/refunds/:id/decision'],
  ['post', '/users/:id/roles'],
  ['post', '/invitations'],
]);

const notImplemented = () => errorResponse(501, 'NOT_IMPLEMENTED', 'This part of the console is not available yet.');

/** @type {Hono<import('../lib/env.js').AppEnv>} */
export const adminPending = new Hono();
for (const p of ADMIN_PENDING) adminPending.get(p, notImplemented);
for (const [method, p] of ADMIN_PENDING_WRITES) adminPending.on(method.toUpperCase(), p, notImplemented);
