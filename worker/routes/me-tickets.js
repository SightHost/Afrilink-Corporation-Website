// @ts-check
// My Tickets (E01-REQ-15, E01-REQ-16, E01-REQ-20; OKR-3).
//
//   GET /api/me/tickets      the caller's live paid tickets → { tickets }
//   GET /api/me/tickets/:id  one of them (even when void) → { ticket }
//
// Both read through my_tickets() under the caller's session (userClient via
// requireUser), so can_see_ticket decides what comes back (INV-7). An id that
// is not on the caller's account (someone else's or unknown) answers 403
// FORBIDDEN either way, so nothing about other tickets leaks. A non-empty
// list writes `tickets_listed`, a detail view `ticket_viewed`
// (record_portal_action); a recording failure is logged and never fails the
// read. Never systemClient (AD-3).

import { Hono } from 'hono';
import { json, UUID_RE } from '../lib/http.js';
import { requireUser } from '../middleware/auth.js';
import { ApiError } from '../middleware/errors.js';
import { throwDbError } from '../lib/db-errors.js';

export const NOT_ON_ACCOUNT_MESSAGE = "This ticket isn't on your account.";

/**
 * @typedef {object} MyTicketRow a my_tickets() row
 * @property {string} id
 * @property {'active' | 'checked_in' | 'void'} state
 * @property {string | null} holder_name
 * @property {string | null} checked_in_at
 * @property {string | null} ticket_type
 * @property {string | null} event_title
 * @property {string | null} event_starts_at
 * @property {string | null} event_ends_at
 * @property {string | null} event_venue
 * @property {string | null} event_city
 */

/** @param {MyTicketRow} r */
export const toTicketDto = (r) => ({
  id: r.id,
  state: r.state,
  holderName: r.holder_name,
  checkedInAt: r.checked_in_at,
  ticketType: r.ticket_type,
  event: {
    title: r.event_title,
    startsAt: r.event_starts_at,
    endsAt: r.event_ends_at,
    venue: r.event_venue,
    city: r.event_city,
  },
});

/**
 * Record a portal action; a failure is logged (ids only) and swallowed.
 * @param {import('hono').Context<import('../lib/env.js').AppEnv>} c
 * @param {string} route
 * @param {{ p_action: string, p_ticket_id?: string }} args
 */
async function recordAction(c, route, args) {
  try {
    const { error } = await c.var.db.rpc('record_portal_action', args);
    if (error) throw error;
  } catch {
    console.error(JSON.stringify({ route, ...(args.p_ticket_id ? { ticketId: args.p_ticket_id } : {}), code: 'PORTAL_ACTION_FAILED' }));
  }
}

/** @type {Hono<import('../lib/env.js').AppEnv>} */
const routes = new Hono();

routes.get('/me/tickets', requireUser, async (c) => {
  const { data, error } = await c.var.db.rpc('my_tickets');
  if (error) throwDbError(error);
  const tickets = /** @type {MyTicketRow[]} */ (data ?? []).map(toTicketDto);
  if (tickets.length > 0) await recordAction(c, 'GET /api/me/tickets', { p_action: 'tickets_listed' });
  return json({ tickets }, 200, { 'cache-control': 'no-store' });
});

routes.get('/me/tickets/:id', requireUser, async (c) => {
  const id = c.req.param('id');
  if (!UUID_RE.test(id)) throw new ApiError(404, 'NOT_FOUND', 'Not found');
  const { data, error } = await c.var.db.rpc('my_tickets', { p_ticket_id: id.toLowerCase() });
  if (error) throwDbError(error);
  const row = /** @type {MyTicketRow[]} */ (data ?? [])[0];
  if (!row) throw new ApiError(403, 'FORBIDDEN', NOT_ON_ACCOUNT_MESSAGE);
  await recordAction(c, 'GET /api/me/tickets/:id', { p_action: 'ticket_viewed', p_ticket_id: row.id });
  return json({ ticket: toTicketDto(row) }, 200, { 'cache-control': 'no-store' });
});

export default routes;
