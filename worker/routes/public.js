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

// ---------------------------------------------------------------------------
// GET /api/events — published events split into upcoming and past
// ---------------------------------------------------------------------------
routes.get('/events', async (c) => {
  const supabase = systemClient(c.env);
  const { data: events, error } = await supabase
    .from('events')
    .select(
      'id, slug, title, summary, description, venue, city, starts_at, ends_at, cover_image_url, featured, ' +
        'ticket_types(id, name, description, price_cents, sales_end_at, sort_order), ' +
        'event_media(id, url, caption, sort_order)'
    )
    .eq('published', true)
    .order('starts_at', { ascending: true });
  if (error) throw error;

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
      .map(({ sort_order: _sortOrder, ...t }) => {
        const salesOpen = now < Date.parse(t.sales_end_at || e.starts_at);
        return { ...t, remaining: salesOpen ? remaining.get(t.id) ?? 0 : 0, salesOpen };
      });
    const media = e.event_media
      .sort((a, b) => a.sort_order - b.sort_order)
      .map(({ url, caption }) => ({ url, caption }));
    const event = { ...rest, ticket_types: ticketTypes, event_media: media };
    if (Date.parse(e.ends_at || e.starts_at) >= now) upcoming.push(event);
    else past.push(event);
  }
  past.reverse(); // most recent first

  return json({ upcoming, past }, 200, { 'cache-control': 'public, max-age=60' });
});

// ---------------------------------------------------------------------------
// GET /api/orders/:id — status for the "thank you" page (no personal data)
// ---------------------------------------------------------------------------
routes.get('/orders/:id', async (c) => {
  const id = c.req.param('id');
  if (!UUID_RE.test(id)) throw notFound();
  const supabase = systemClient(c.env);
  const { data: order } = await supabase
    .from('orders')
    .select('id, status, quantity, amount_cents, ticket_types(name, events(title, starts_at)), tickets(id)')
    .eq('id', id)
    .single();
  if (!order) throw notFound();
  return json(
    {
      id: order.id,
      status: order.status,
      quantity: order.quantity,
      amountCents: order.amount_cents,
      ticketType: order.ticket_types?.name,
      event: order.ticket_types?.events,
      tickets: order.status === 'paid' ? order.tickets.map((t) => t.id) : [],
    },
    200,
    { 'cache-control': 'no-store' }
  );
});

// ---------------------------------------------------------------------------
// GET /api/tickets/:id — a single ticket for the ticket/QR page
// ---------------------------------------------------------------------------
routes.get('/tickets/:id', async (c) => {
  const id = c.req.param('id');
  if (!UUID_RE.test(id)) throw notFound();
  const supabase = systemClient(c.env);
  const { data: t } = await supabase
    .from('tickets')
    .select('id, checked_in_at, orders(id, status, buyer_name, ticket_types(name, events(title, starts_at, ends_at, venue, city)))')
    .eq('id', id)
    .single();
  if (!t || t.orders?.status !== 'paid') throw notFound();
  return json(
    {
      id: t.id,
      checkedInAt: t.checked_in_at,
      holder: t.orders.buyer_name,
      orderId: t.orders.id,
      ticketType: t.orders.ticket_types?.name,
      event: t.orders.ticket_types?.events,
    },
    200,
    { 'cache-control': 'no-store' }
  );
});

export default routes;
