// @ts-check
// Public reads: the events list, order status for the "thank you" page and a
// single ticket for the ticket/QR page. System context (AD-3): no user session.

import { Hono } from 'hono';
import { systemClient } from '../lib/supabase.js';
import { json, UUID_RE } from '../lib/http.js';
import { ApiError } from '../middleware/errors.js';

const notFound = () => new ApiError(404, 'NOT_FOUND', 'Not found');

/** @type {Hono<import('../lib/env.js').AppEnv>} */
const routes = new Hono();


/** "Few left" at or below this many seats (EXPERIENCE.md TicketTypeOption). */
export const FEW_LEFT = 20;

/**
 * Sale state of a ticket type at `now` (E02-REQ-02, E02-REQ-03).
 * @param {{ sales_start_at: string | null, sales_end_at: string | null, early_bird_price_cents: number | null, early_bird_ends_at: string | null }} t
 * @param {string} eventStartsAt
 * @param {number} remaining seats available now
 * @param {number} now ms
 * @returns {'not_yet' | 'sales_closed' | 'sold_out' | 'early_bird' | 'few_left' | 'on_sale'}
 */
export function ticketTypeState(t, eventStartsAt, remaining, now) {
  if (t.sales_start_at && now < Date.parse(t.sales_start_at)) return 'not_yet';
  if (now >= Date.parse(t.sales_end_at || eventStartsAt)) return 'sales_closed';
  if (remaining <= 0) return 'sold_out';
  if (t.early_bird_price_cents != null && t.early_bird_ends_at && now < Date.parse(t.early_bird_ends_at)) return 'early_bird';
  if (remaining <= FEW_LEFT) return 'few_left';
  return 'on_sale';
}

// ---------------------------------------------------------------------------
// GET /api/events — published events split into upcoming and past
// ---------------------------------------------------------------------------
routes.get('/events', async (c) => {
  const supabase = systemClient(c.env);
  const { data: events, error } = await supabase
    .from('events')
    .select(
      'id, slug, title, summary, description, venue, city, starts_at, ends_at, cover_image_url, featured, ' +
        'ticket_types(id, name, description, price_cents, sales_end_at, sort_order, sales_start_at, early_bird_price_cents, early_bird_ends_at), ' +
        'event_media(id, url, caption, sort_order)'
    )
    .eq('published', true)
    .order('starts_at', { ascending: true });
  if (error) throw error;

  const { data: limitRow, error: limitError } = await supabase
    .from('settings')
    .select('value')
    .eq('key', 'individual_order_limit')
    .maybeSingle();
  if (limitError) throw limitError;
  const orderLimit = Number(limitRow?.value ?? 10);

  const typeIds = events.flatMap((e) => e.ticket_types.map((t) => t.id));
  const remaining = new Map();
  if (typeIds.length) {
    const { data: avail, error: availError } = await supabase
      .from('ticket_availability')
      .select('ticket_type_id, remaining')
      .in('ticket_type_id', typeIds);
    if (availError) throw availError;
    for (const a of avail) remaining.set(a.ticket_type_id, a.remaining);
  }

  const now = Date.now();
  const upcoming = [];
  const past = [];
  for (const e of events) {
    const { id: _id, ...rest } = e;
    const ticketTypes = e.ticket_types
      .sort((a, b) => a.sort_order - b.sort_order)
      .map(({ sort_order: _sortOrder, sales_start_at, early_bird_price_cents, early_bird_ends_at, ...t }) => {
        const started = !sales_start_at || now >= Date.parse(sales_start_at);
        const salesOpen = started && now < Date.parse(t.sales_end_at || e.starts_at);
        const left = salesOpen ? remaining.get(t.id) ?? 0 : 0;
        const earlyBird = early_bird_price_cents != null && early_bird_ends_at && now < Date.parse(early_bird_ends_at);
        return {
          ...t,
          remaining: left,
          salesOpen,
          currentPriceCents: earlyBird ? early_bird_price_cents : t.price_cents,
          earlyBirdPriceCents: early_bird_price_cents,
          earlyBirdEndsAt: early_bird_ends_at,
          salesStartAt: sales_start_at,
          state: ticketTypeState({ sales_start_at, sales_end_at: t.sales_end_at, early_bird_price_cents, early_bird_ends_at }, e.starts_at, left, now),
        };
      });
    const media = e.event_media
      .sort((a, b) => a.sort_order - b.sort_order)
      .map(({ url, caption }) => ({ url, caption }));
    const event = { ...rest, ticket_types: ticketTypes, event_media: media };
    if (Date.parse(e.ends_at || e.starts_at) >= now) upcoming.push(event);
    else past.push(event);
  }
  past.reverse(); // most recent first

  return json({ upcoming, past, orderLimit }, 200, { 'cache-control': 'public, max-age=60' });
});

/** "First Last" of an embedded delegate, or null. */
const delegateName = (/** @type {{ first_name?: string | null, last_name?: string | null } | null | undefined} */ d) =>
  (d ? [d.first_name, d.last_name].filter(Boolean).join(' ').trim() : '') || null;

// ---------------------------------------------------------------------------
// GET /api/orders/:id — status for the result page (no buyer details).
// Paid orders list one ticket per named delegate (E02-REQ-27).
// ---------------------------------------------------------------------------
routes.get('/orders/:id', async (c) => {
  const id = c.req.param('id');
  if (!UUID_RE.test(id)) throw notFound();
  const supabase = systemClient(c.env);
  const { data: order } = await supabase
    .from('orders')
    .select(
      'id, status, quantity, amount_cents, hold_expires_at, ' +
        'order_lines(quantity, unit_price_cents, created_at, ticket_types!order_lines_ticket_type_id_fkey(name, events(slug, title, starts_at))), ' +
        'tickets!tickets_order_id_fkey(id, delegates!tickets_delegate_id_fkey(first_name, last_name))'
    )
    .eq('id', id.toLowerCase())
    .maybeSingle();
  if (!order) throw notFound();
  const lines = [...(order.order_lines ?? [])].sort((a, b) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0));
  const first = lines[0]?.ticket_types;
  const paid = order.status === 'paid';
  const tickets = paid ? order.tickets ?? [] : [];
  return json(
    {
      id: order.id,
      status: order.status,
      quantity: order.quantity,
      amountCents: order.amount_cents,
      ticketType: first?.name,
      event: first?.events ? { title: first.events.title, starts_at: first.events.starts_at } : undefined,
      tickets: tickets.map((t) => t.id),
      holdExpiresAt: order.hold_expires_at,
      eventSlug: first?.events?.slug ?? null,
      lines: lines.map((l) => ({ ticketType: l.ticket_types?.name ?? null, quantity: l.quantity, unitPriceCents: l.unit_price_cents })),
      delegateTickets: tickets.map((t) => ({ id: t.id, holderName: delegateName(t.delegates) })),
    },
    200,
    { 'cache-control': 'no-store' }
  );
});

// ---------------------------------------------------------------------------
// GET /api/tickets/:id — a single ticket for the ticket/QR page. Holder is the
// named delegate, else the buyer (legacy tickets). Response keys unchanged.
// ---------------------------------------------------------------------------
routes.get('/tickets/:id', async (c) => {
  const id = c.req.param('id');
  if (!UUID_RE.test(id)) throw notFound();
  const supabase = systemClient(c.env);
  const { data: t } = await supabase
    .from('tickets')
    .select(
      'id, checked_in_at, delegates!tickets_delegate_id_fkey(first_name, last_name), ' +
        'ticket_types!tickets_ticket_type_id_fkey(name, events(title, starts_at, ends_at, venue, city)), ' +
        'orders!tickets_order_id_fkey(id, status, buyer_name)'
    )
    .eq('id', id.toLowerCase())
    .maybeSingle();
  if (!t || t.orders?.status !== 'paid') throw notFound();
  return json(
    {
      id: t.id,
      checkedInAt: t.checked_in_at,
      holder: delegateName(t.delegates) ?? t.orders.buyer_name,
      orderId: t.orders.id,
      ticketType: t.ticket_types?.name,
      event: t.ticket_types?.events,
    },
    200,
    { 'cache-control': 'no-store' }
  );
});

export default routes;
