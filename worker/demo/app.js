// @ts-check
// The demo Worker app (docs/DEMO.md). worker/index.js hands a request here
// only when gate.js isDemoRequest() is true; otherwise none of this runs.
//
// Design: a separate router, not a data-access switch inside the real
// handlers. The real routes are thin wrappers over Supabase RPCs and RLS
// (AD-2, AD-8); threading a fixture branch through each would put demo code
// on every live code path. Here the demo answers the same URLs with the same
// response shapes (it reuses the real DTO mappers and contracts:
// me-tickets toTicketDto, me-profile ProfileBody, lib/checkout-contract,
// admin/ops-status buildOpsStatus, lib/roles roleAccess) from the in-memory
// store (store.js). Real mode stays byte-for-byte what it was.
//
// Every response carries X-Afrilink-Demo: sample-data and HTML pages get the
// "Demo — sample data" badge (html.js). The portal shells and static pages are
// served the same way as in real mode.

import { Hono } from 'hono';
import { z } from 'zod';
import { json, UUID_RE, EMAIL_RE } from '../lib/http.js';
import { ApiError, errorResponse, onError, wrapNonErrors } from '../middleware/errors.js';
import { roleAccess } from '../lib/roles.js';
import { CHECKOUT_ERRORS, HoldBody, PayBody } from '../lib/checkout-contract.js';
import { ProfileBody, INVALID_REQUEST_MESSAGE } from '../routes/me-profile.js';
import { NOT_ON_ACCOUNT_MESSAGE } from '../routes/me-tickets.js';
import { buildOpsStatus } from '../routes/admin/ops-status.js';
import { STAFF_ONLY_MESSAGE } from '../middleware/auth.js';
import shellRoutes from '../routes/shells.js';
import { DEMO_HEADER, DEMO_HEADER_VALUE } from './gate.js';
import { DEMO_CODE, issueDemoSession, requireDemoUser } from './auth.js';
import { payfastStandInPage, withRibbon } from './html.js';
import { DEMO_EVENT_ID } from './fixtures.js';
import * as store from './store.js';

/** @typedef {{ Bindings: any, Variables: { user: { id: string, email: string | null } } }} DemoEnv */

const NO_STORE = { 'cache-control': 'no-store' };
const ok = (/** @type {unknown} */ body, status = 200) => json(body, status, NO_STORE);

/** @param {string} code a CHECKOUT_ERRORS key */
function checkoutError(code) {
  const entry = /** @type {Record<string, [number, string]>} */ (/** @type {unknown} */ (CHECKOUT_ERRORS))[code];
  return entry ? new ApiError(entry[0], code, entry[1]) : new ApiError(400, code, 'Check the details and try again.');
}

/** @param {import('hono').Context} c */
async function readJson(c) {
  try {
    return await c.req.json();
  } catch {
    throw new ApiError(400, 'INVALID_REQUEST', 'Invalid request.');
  }
}

// ---------------------------------------------------------------------------
// Role checks (the demo stands in for RLS and has_role, AD-6)
// ---------------------------------------------------------------------------

/** @param {import('hono').Context<DemoEnv>} c */
const accessOf = (c) => roleAccess(store.rolesOf(c.var.user.id));

/** event_team, finance or admin (requireStaff). */
async function requireDemoStaff(/** @type {import('hono').Context<DemoEnv>} */ c, /** @type {import('hono').Next} */ next) {
  if (!accessOf(c).console) throw new ApiError(403, 'FORBIDDEN', STAFF_ONLY_MESSAGE);
  await next();
}

/** admin only (users, audit log, ops status, reset). */
function requireAdmin(/** @type {import('hono').Context<DemoEnv>} */ c) {
  if (!accessOf(c).admin) throw new ApiError(403, 'FORBIDDEN', 'Only an Afrilink admin can see this.');
}

/** checkin_staff for this event, or event_team / admin (has_role implications). */
function canCheckIn(/** @type {string} */ userId, /** @type {number} */ eventId) {
  return store.rolesOf(userId).some((r) => r.role === 'admin' || r.role === 'event_team' || (r.role === 'checkin_staff' && r.event_id === eventId));
}

// ---------------------------------------------------------------------------
// List helper: ?q= &limit= &offset= plus exact-match filters
// ---------------------------------------------------------------------------

/**
 * @param {import('hono').Context} c
 * @param {any[]} items already shaped DTOs, in display order
 * @param {{ filters?: Record<string, (item: any, value: string) => boolean>, search?: (item: any) => string }} [o]
 */
function listResponse(c, items, { filters = {}, search } = {}) {
  let out = items;
  for (const [param, test] of Object.entries(filters)) {
    const v = c.req.query(param);
    if (v !== undefined && v !== '') out = out.filter((it) => test(it, v));
  }
  const q = (c.req.query('q') ?? '').trim().toLowerCase();
  if (q && search) out = out.filter((it) => search(it).toLowerCase().includes(q));
  const limit = Math.min(200, Math.max(1, Number.parseInt(c.req.query('limit') ?? '50', 10) || 50));
  const offset = Math.max(0, Number.parseInt(c.req.query('offset') ?? '0', 10) || 0);
  return ok({ items: out.slice(offset, offset + limit), total: out.length, limit, offset });
}

const eq = (/** @type {(it: any) => unknown} */ get) => (/** @type {any} */ it, /** @type {string} */ v) => String(get(it)) === v;
const notFound = () => new ApiError(404, 'NOT_FOUND', 'Not found');

// ---------------------------------------------------------------------------
// The app
// ---------------------------------------------------------------------------

/** @type {Hono<DemoEnv>} */
export const demoApp = new Hono({ strict: false });
demoApp.use(wrapNonErrors);

// Demo marker on every response; the badge on every HTML page.
demoApp.use(async (c, next) => {
  await next();
  const res = withRibbon(c.res);
  const headers = new Headers(res.headers);
  headers.set(DEMO_HEADER, DEMO_HEADER_VALUE);
  headers.set('X-Robots-Tag', 'noindex, nofollow');
  c.res = new Response(res.body, { status: res.status, statusText: res.statusText, headers });
});

// ---- Config and sign-in --------------------------------------------------

demoApp.get('/api/config', () =>
  ok({
    supabaseUrl: '',
    supabasePublishableKey: '',
    turnstileSiteKey: '',
    demo: { code: DEMO_CODE, accounts: store.demoAccounts() },
  })
);

const OtpBody = z.object({ email: z.string().max(320) }).strict();
const VerifyBody = z.object({ email: z.string().max(320), token: z.string().max(12) }).strict();
const NOT_DEMO_ACCOUNT = 'This is the demo. Use one of the test accounts listed on the sign-in page.';

demoApp.post('/api/demo/auth/otp', async (c) => {
  const parsed = OtpBody.safeParse(await readJson(c));
  if (!parsed.success || !EMAIL_RE.test(parsed.data.email.trim())) throw new ApiError(400, 'INVALID_REQUEST', 'Enter your email address, like name@example.com.');
  if (!store.userByEmail(parsed.data.email)) throw new ApiError(400, 'NOT_A_DEMO_ACCOUNT', NOT_DEMO_ACCOUNT);
  return ok({ sent: true });
});

demoApp.post('/api/demo/auth/verify', async (c) => {
  const parsed = VerifyBody.safeParse(await readJson(c));
  if (!parsed.success) throw new ApiError(400, 'INVALID_REQUEST', 'Enter the 6 digits from the email.');
  const user = store.userByEmail(parsed.data.email);
  if (!user) throw new ApiError(400, 'NOT_A_DEMO_ACCOUNT', NOT_DEMO_ACCOUNT);
  if (parsed.data.token.trim() !== DEMO_CODE) throw new ApiError(400, 'INVALID_CODE', 'That code is wrong or has expired.');
  store.audit(user.id, 'signed_in', 'user', user.id, 'Signed in (demo code).');
  return ok({ session: await issueDemoSession(c.env, user) });
});

// ---- Public reads (same shapes as routes/public.js) ----------------------

demoApp.get('/api/events', () => json(store.publicEventsDto(), 200, NO_STORE));

demoApp.get('/api/orders/:id', (c) => {
  const id = c.req.param('id');
  const dto = UUID_RE.test(id) ? store.publicOrderDto(id) : null;
  if (!dto) throw notFound();
  return ok(dto);
});

demoApp.get('/api/tickets/:id', (c) => {
  const id = c.req.param('id');
  const dto = UUID_RE.test(id) ? store.publicTicketDto(id) : null;
  if (!dto) throw notFound();
  return ok(dto);
});

// ---- Checkout: hold, details, then the PayFast stand-in -----------------

demoApp.post('/api/checkout', async (c) => {
  const body = await readJson(c);
  // No Turnstile in the demo: any token (or none) is accepted
  const withToken = body && typeof body === 'object' ? { turnstileToken: 'demo', ...body } : body;
  const parsed = HoldBody.safeParse(withToken);
  if (!parsed.success) throw new ApiError(400, 'INVALID_REQUEST', 'Choose a ticket type and how many tickets you want.');
  const r = store.demoHold(parsed.data.lines, parsed.data.replacesOrderId);
  if ('error' in r) throw checkoutError(r.error);
  const o = r.order;
  return ok({
    orderId: o.id,
    holdExpiresAt: o.holdExpiresAt,
    totalCents: o.amountCents,
    vatCents: o.vatCents,
    event: { slug: r.eventSlug, title: r.eventTitle },
    lines: o.lines.map((/** @type {any} */ l) => {
      const t = store.demoData().ticketTypes.find((x) => x.id === l.ticketTypeId);
      return { ticketTypeId: l.ticketTypeId, name: t?.name, quantity: l.quantity, unitPriceCents: l.unitPriceCents, lineTotalCents: l.quantity * l.unitPriceCents, earlyBird: false };
    }),
  });
});

demoApp.post('/api/checkout/:orderId/pay', async (c) => {
  const orderId = c.req.param('orderId');
  if (!UUID_RE.test(orderId)) throw checkoutError('ORDER_NOT_FOUND');
  const parsed = PayBody.safeParse(await readJson(c));
  if (!parsed.success) throw new ApiError(400, 'INVALID_REQUEST', 'Check the buyer, delegate and consent details.');
  const r = store.demoSubmitDetails(orderId, parsed.data);
  if ('error' in r) throw checkoutError(r.error);
  const o = r.order;
  const what = o.lines.map((/** @type {any} */ l) => `${l.quantity} x ${store.demoData().ticketTypes.find((t) => t.id === l.ticketTypeId)?.name}`).join(', ');
  // As the real route, without a receiptKey (the demo makes no PDFs, so its result page
  // shows no invoice link); the form posts to the stand-in page, not PayFast
  return ok({
    action: `${new URL(c.req.url).origin}/api/demo/payfast`,
    fields: [
      ['m_payment_id', o.id],
      ['amount', (o.amountCents / 100).toFixed(2)],
      ['item_name', `${r.eventTitle} — ${what}`.slice(0, 100)],
      ['email_address', o.buyer.email],
    ],
    orderId: o.id,
  });
});

/** @param {import('hono').Context} c */
async function formOrderId(c) {
  const form = await c.req.parseBody().catch(() => ({}));
  const id = String(/** @type {Record<string, unknown>} */ (form).m_payment_id ?? '');
  return UUID_RE.test(id) ? id.toLowerCase() : null;
}

demoApp.post('/api/demo/payfast', async (c) => {
  const id = await formOrderId(c);
  const o = id ? store.demoData().orders.find((x) => x.id === id) : null;
  if (!o) throw checkoutError('ORDER_NOT_FOUND');
  if (o.status === 'paid') return c.redirect(`/events/success/?order=${o.id}`, 303);
  const e = store.demoData().events.find((x) => x.id === o.eventId);
  return c.html(payfastStandInPage({ orderId: o.id, orderNumber: o.number, itemName: e?.title ?? 'Tickets', amountCents: o.amountCents, buyerEmail: o.buyer.email }), 200, NO_STORE);
});

demoApp.post('/api/demo/payfast/approve', async (c) => {
  const id = await formOrderId(c);
  if (!id) throw checkoutError('ORDER_NOT_FOUND');
  const r = store.demoApprovePayment(id);
  if ('error' in r) return c.redirect(`/events/cancelled/?order=${id}`, 303);
  return c.redirect(`/events/success/?order=${id}`, 303);
});

// ---- The signed-in caller --------------------------------------------------

demoApp.get('/api/me', requireDemoUser, (c) => ok(store.meDto(c.var.user.id)));

demoApp.get('/api/me/tickets', requireDemoUser, (c) => ok(store.myTicketsDto(c.var.user.id)));

demoApp.get('/api/me/tickets/:id', requireDemoUser, (c) => {
  const id = c.req.param('id');
  if (!UUID_RE.test(id)) throw notFound();
  const dto = store.myTicketDto(c.var.user.id, id);
  if (!dto) throw new ApiError(403, 'FORBIDDEN', NOT_ON_ACCOUNT_MESSAGE);
  return ok(dto);
});

demoApp.get('/api/me/profile', requireDemoUser, (c) => ok({ profile: store.profileDto(store.delegateOfUser(c.var.user.id)) }));

demoApp.put('/api/me/profile', requireDemoUser, async (c) => {
  let body;
  try {
    body = await c.req.json();
  } catch {
    throw new ApiError(400, 'INVALID_REQUEST', INVALID_REQUEST_MESSAGE);
  }
  const parsed = ProfileBody.safeParse(body);
  if (!parsed.success) throw new ApiError(400, 'INVALID_REQUEST', INVALID_REQUEST_MESSAGE);
  const r = store.saveProfile(c.var.user.id, parsed.data);
  if ('error' in r) {
    if (r.error === 'FORBIDDEN') throw new ApiError(403, 'FORBIDDEN', 'There are no delegate details on this account yet.');
    throw new ApiError(400, 'INVALID_DETAILS', 'Check your details: a first and last name are needed, and a phone number may hold only digits, spaces and + ( ) -.');
  }
  return ok(r);
});

demoApp.get('/api/me/orders', requireDemoUser, (c) => ok(store.myOrdersDto(c.var.user.id)));

// ---- Company booker (E03 contract, demo first) ------------------------------

demoApp.get('/api/company/bookings', requireDemoUser, (c) => {
  if (!store.rolesOf(c.var.user.id).some((r) => r.role === 'company_booker')) throw new ApiError(403, 'FORBIDDEN', 'This page is for company bookers.');
  const items = store.demoData().bookings.filter((b) => b.bookerUserId === c.var.user.id).map((b) => store.bookingDto(b));
  return ok({ items, total: items.length });
});

demoApp.get('/api/company/bookings/:id', requireDemoUser, (c) => {
  const b = store.demoData().bookings.find((x) => x.id === c.req.param('id'));
  if (!b || b.bookerUserId !== c.var.user.id) throw new ApiError(403, 'FORBIDDEN', 'This booking is not on your account.');
  return ok({ booking: store.bookingDto(b, { withTickets: true }) });
});

// ---- Check-in (E05 contract, read side) -------------------------------------

demoApp.get('/api/checkin/events', requireDemoUser, (c) => {
  const items = store
    .demoData()
    .events.filter((e) => e.published && canCheckIn(c.var.user.id, e.id))
    .sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt))
    .map((e) => ({ id: e.id, title: e.title, venue: e.venue, city: e.city, startsAt: e.startsAt, endsAt: e.endsAt, ...pickCounts(store.attendanceDto(e.id)) }));
  if (!items.length) throw new ApiError(403, 'FORBIDDEN', 'This page is for Afrilink check-in staff.');
  return ok({ items, total: items.length });
});

demoApp.get('/api/checkin/events/:eventId/attendance', requireDemoUser, (c) => {
  const eventId = Number(c.req.param('eventId'));
  if (!canCheckIn(c.var.user.id, eventId)) throw new ApiError(403, 'FORBIDDEN', 'This page is for Afrilink check-in staff.');
  const dto = store.attendanceDto(eventId);
  if (!dto) throw notFound();
  return ok(dto);
});

const pickCounts = (/** @type {any} */ a) => ({ tickets: a?.tickets ?? 0, checkedIn: a?.checkedIn ?? 0 });

// ---- Organiser console: /api/admin/* (read side, E03/E04/E06/E07/E08) ------
// No Cloudflare Access in the demo (workers.dev has no Access app); the
// Supabase-session and staff-role layers are kept.

demoApp.use('/api/admin/*', requireDemoUser, requireDemoStaff);

demoApp.get('/api/admin/ops-status', (c) => {
  requireAdmin(c);
  return ok(buildOpsStatus(store.opsRow()));
});

demoApp.get('/api/admin/overview', (c) => {
  const d = store.demoData();
  const events = d.events.filter((e) => e.published && Date.parse(e.endsAt) >= Date.now()).map((e) => store.adminEventDto(e));
  return ok({
    events: events.map((e) => ({ id: e.id, title: e.title, startsAt: e.startsAt, status: e.status, stats: e.stats })),
    todo: {
      eftToMatch: d.payments.filter((p) => p.status === 'unmatched').length,
      heldPayments: d.orders.filter((o) => o.status === 'on_hold').length,
      refundRequests: d.refunds.filter((r) => r.status === 'requested').length,
      unassignedSeats: d.tickets.filter((t) => t.eventId === DEMO_EVENT_ID && t.state !== 'void' && !t.delegateId).length,
      awaitingEft: d.orders.filter((o) => o.status === 'awaiting_eft').length,
    },
    recentOrders: [...d.orders].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(0, 8).map(store.orderSummary),
    access: accessOf(c),
  });
});

demoApp.get('/api/admin/events', (c) =>
  listResponse(
    c,
    [...store.demoData().events].sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt)).map((e) => store.adminEventDto(e)),
    { filters: { status: eq((e) => e.status) }, search: (e) => `${e.title} ${e.city} ${e.venue}` }
  )
);

demoApp.get('/api/admin/events/:id', (c) => {
  const e = store.demoData().events.find((x) => String(x.id) === c.req.param('id'));
  if (!e) throw notFound();
  return ok({ event: store.adminEventDto(e) });
});

demoApp.get('/api/admin/orders', (c) =>
  listResponse(
    c,
    [...store.demoData().orders].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).map(store.orderSummary),
    {
      filters: { eventId: eq((o) => o.event?.id), status: eq((o) => o.status), kind: eq((o) => o.kind), channel: eq((o) => o.channel) },
      search: (o) => `${o.number} ${o.buyer.name} ${o.buyer.email} ${o.company?.name ?? ''}`,
    }
  )
);

demoApp.get('/api/admin/orders/:id', (c) => {
  const id = c.req.param('id').toLowerCase();
  const o = store.demoData().orders.find((x) => x.id === id || x.number.toLowerCase() === id);
  if (!o) throw notFound();
  const d = store.demoData();
  const refundIds = d.refunds.filter((r) => r.orderId === o.id).map((r) => r.id);
  const booking = o.bookingId ? d.bookings.find((b) => b.id === o.bookingId) : null;
  // Console only: the order's audit trail and delegates named but not yet ticketed (on hold)
  const pendingDelegates = (o.pendingDelegates ?? []).map((/** @type {any} */ p) => {
    const dlg = d.delegates.find((x) => x.id === p.delegateId || x.email === p.email);
    return { name: dlg ? `${dlg.firstName} ${dlg.lastName}` : `${p.firstName ?? ''} ${p.lastName ?? ''}`.trim(), email: dlg?.email ?? p.email ?? null, ticketType: d.ticketTypes.find((t) => t.id === p.ticketTypeId)?.name ?? null };
  });
  return ok({ order: { ...store.orderDetail(o), pendingDelegates, audit: store.auditFor([o.number, o.id, booking?.reference ?? '', ...refundIds]) } });
});

demoApp.get('/api/admin/bookings', (c) =>
  listResponse(
    c,
    [...store.demoData().bookings].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).map((b) => store.bookingDto(b)),
    { filters: { eventId: eq((b) => b.event?.id), status: eq((b) => b.status) }, search: (b) => `${b.reference} ${b.company?.name ?? ''} ${b.booker.email ?? ''}` }
  )
);

demoApp.get('/api/admin/bookings/:id', (c) => {
  const b = store.demoData().bookings.find((x) => x.id === c.req.param('id') || x.reference === c.req.param('id'));
  if (!b) throw notFound();
  const o = store.demoData().orders.find((x) => x.id === b.orderId);
  return ok({ booking: { ...store.bookingDto(b, { withTickets: true }), audit: store.auditFor([b.reference, o?.number ?? '']) } });
});

demoApp.get('/api/admin/payments', (c) =>
  listResponse(
    c,
    [...store.demoData().payments].sort((a, b) => Date.parse(b.receivedAt) - Date.parse(a.receivedAt)).map(store.paymentDto),
    { filters: { status: eq((p) => p.status), method: eq((p) => p.method) }, search: (p) => `${p.reference} ${p.orderNumber ?? ''}` }
  )
);

demoApp.get('/api/admin/invoices', (c) =>
  listResponse(
    c,
    [...store.demoData().documents].sort((a, b) => Date.parse(b.issuedAt) - Date.parse(a.issuedAt)).map(store.documentDto),
    { filters: { kind: eq((x) => x.kind), orderId: eq((x) => x.orderId) }, search: (x) => `${x.number} ${x.recipient}` }
  )
);

demoApp.get('/api/admin/refunds', (c) =>
  listResponse(
    c,
    [...store.demoData().refunds].sort((a, b) => Date.parse(b.requestedAt) - Date.parse(a.requestedAt)).map(store.refundDto),
    { filters: { status: eq((r) => r.status) }, search: (r) => `${r.orderNumber ?? ''} ${r.requestedByEmail} ${r.reason}` }
  )
);

demoApp.get('/api/admin/delegates', (c) => {
  const eventId = c.req.query('eventId');
  const d = store.demoData();
  const attending = eventId ? new Set(d.tickets.filter((t) => String(t.eventId) === eventId && t.state !== 'void').map((t) => t.delegateId)) : null;
  return listResponse(
    c,
    [...d.delegates]
      .filter((x) => !attending || attending.has(x.id))
      .sort((a, b) => `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`))
      .map((x) => store.delegateDto(x)),
    { filters: { consent: eq((x) => x.consent), returning: eq((x) => x.returning) }, search: (x) => `${x.name} ${x.email} ${x.company ?? ''}` }
  );
});

demoApp.get('/api/admin/delegates/:id', (c) => {
  const x = store.demoData().delegates.find((dlg) => dlg.id === c.req.param('id'));
  if (!x) throw notFound();
  return ok({ delegate: store.delegateDto(x, { withHistory: true }) });
});

demoApp.get('/api/admin/attendance', (c) => {
  const dto = store.attendanceDto(Number(c.req.query('eventId') ?? DEMO_EVENT_ID));
  if (!dto) throw notFound();
  return ok(dto);
});

demoApp.get('/api/admin/users', (c) => {
  requireAdmin(c);
  return listResponse(c, store.demoData().users.map(store.userDto), {
    filters: { role: (u, v) => u.roles.some((/** @type {any} */ r) => r.role === v) },
    search: (u) => `${u.name} ${u.email}`,
  });
});

demoApp.get('/api/admin/audit', (c) => {
  requireAdmin(c);
  return listResponse(c, [...store.demoData().audit].sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || b.id - a.id).map(store.auditDto), {
    filters: { entity: eq((a) => a.entity), action: eq((a) => a.action) },
    search: (a) => `${a.summary} ${a.entityId} ${a.actor.email ?? ''}`,
  });
});

demoApp.get('/api/admin/promo-codes', (c) =>
  listResponse(
    c,
    store.demoData().promoCodes.map((p) => store.promoCodeDto(p)),
    { filters: { eventId: eq((p) => p.eventId), status: eq((p) => p.status) }, search: (p) => `${p.code} ${p.description}` }
  )
);

demoApp.get('/api/admin/invitations', (c) =>
  listResponse(
    c,
    [...store.demoData().invitations].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).map(store.invitationDto),
    { filters: { eventId: eq((x) => x.event?.id), status: eq((x) => x.status) }, search: (x) => `${x.subject} ${x.message}` }
  )
);

// ---- Organiser console: demo writes (each writes an audit row) -------------
// Real mode answers these 501 NOT_IMPLEMENTED (routes/not-implemented.js)
// until E03/E04/E06 build them on audited database functions (AD-8, INV-11).

/** The caller holds one of these roles (admin always passes). */
function requireRole(/** @type {import('hono').Context<DemoEnv>} */ c, /** @type {string[]} */ roles, message = 'Your role cannot make this change.') {
  if (!store.rolesOf(c.var.user.id).some((r) => r.role === 'admin' || roles.includes(r.role))) throw new ApiError(403, 'FORBIDDEN', message);
}

const WRITE_ERRORS = /** @type {Record<string, [number, string]>} */ ({
  NOT_FOUND: [404, 'Not found'],
  REASON_REQUIRED: [400, 'Give a reason; it is kept in the audit log.'],
  ALREADY_PUBLISHED: [409, 'This event is already published.'],
  PUBLISH_BLOCKED: [409, 'Fix these problems before publishing.'],
  INVALID_TICKET_TYPE: [400, 'Check the ticket type details.'],
  NOT_ON_HOLD: [409, 'This order is no longer on hold.'],
  ALREADY_MATCHED: [409, 'This bank line has already been matched.'],
  NOT_AWAITING_EFT: [409, 'This order is not awaiting an EFT payment.'],
  AMOUNT_MISMATCH: [409, 'The amounts differ.'],
  ALREADY_DECIDED: [409, 'This refund request has already been decided.'],
  INVALID_ROLE: [400, 'Choose a valid role.'],
  ALREADY_HAS_ROLE: [409, 'This person already has that role.'],
  NO_SUCH_ROLE: [409, 'This person does not have that role.'],
  CANNOT_REVOKE_OWN_ADMIN: [409, 'You cannot remove your own admin role. Ask another admin.'],
});

/** Turn a store write result into a response, or throw the error envelope. */
function writeResult(/** @type {any} */ r) {
  if (r && 'error' in r) {
    const [status, message] = WRITE_ERRORS[r.error] ?? [400, 'Check the details and try again.'];
    const err = new ApiError(status, r.error, r.message ?? message);
    if (r.problems) /** @type {any} */ (err).details = r.problems;
    throw err;
  }
}

const ReasonBody = z.object({ reason: z.string().max(500) }).strict();

demoApp.post('/api/admin/events/:id/publish', async (c) => {
  requireRole(c, ['event_team']);
  const r = store.publishEvent(c.var.user.id, Number(c.req.param('id')));
  if ('error' in r && r.error === 'PUBLISH_BLOCKED') return ok({ error: { code: 'PUBLISH_BLOCKED', message: WRITE_ERRORS.PUBLISH_BLOCKED[1], problems: r.problems } }, 409);
  writeResult(r);
  return ok({ event: store.adminEventDto(/** @type {any} */ (r).event) });
});

const Iso = z.string().max(40).refine((v) => !Number.isNaN(Date.parse(v)), 'date');
const TicketTypePatch = z
  .object({
    name: z.string().max(120),
    description: z.string().max(500).nullable(),
    priceCents: z.number().int().min(0).max(100_000_000),
    capacity: z.number().int().min(0).max(100_000),
    salesStartAt: Iso,
    salesEndAt: Iso,
    earlyBirdPriceCents: z.number().int().min(0).max(100_000_000).nullable(),
    earlyBirdEndsAt: Iso.nullable(),
  })
  .partial()
  .strict();

demoApp.patch('/api/admin/ticket-types/:id', async (c) => {
  requireRole(c, ['event_team']);
  const parsed = TicketTypePatch.safeParse(await readJson(c));
  if (!parsed.success) throw new ApiError(400, 'INVALID_REQUEST', 'Check the ticket type details.');
  const r = store.updateTicketType(c.var.user.id, Number(c.req.param('id')), parsed.data);
  writeResult(r);
  const t = /** @type {any} */ (r).ticketType;
  const e = store.adminEventDto(store.demoData().events.find((x) => x.id === t.eventId));
  return ok({ ticketType: e.ticketTypes.find((/** @type {any} */ x) => x.id === t.id), event: e });
});

demoApp.post('/api/admin/orders/:id/accept', async (c) => {
  requireRole(c, ['event_team', 'finance']);
  const parsed = ReasonBody.safeParse(await readJson(c));
  if (!parsed.success) throw new ApiError(400, 'REASON_REQUIRED', WRITE_ERRORS.REASON_REQUIRED[1]);
  const r = store.acceptOnHold(c.var.user.id, c.req.param('id').toLowerCase(), parsed.data.reason);
  writeResult(r);
  return ok({ order: store.orderDetail(/** @type {any} */ (r).order) });
});

const MatchBody = z.object({ orderId: z.string().max(64), reason: z.string().max(500), bankDate: z.string().max(10).nullable().optional() }).strict();

demoApp.post('/api/admin/payments/:id/match', async (c) => {
  requireRole(c, ['finance'], 'Only finance can match payments.');
  const parsed = MatchBody.safeParse(await readJson(c));
  if (!parsed.success) throw new ApiError(400, 'INVALID_REQUEST', 'Choose the order and give a reason.');
  const r = store.matchEft(c.var.user.id, c.req.param('id'), parsed.data);
  writeResult(r);
  return ok({ payment: store.paymentDto(/** @type {any} */ (r).payment), order: store.orderSummary(/** @type {any} */ (r).order) });
});

const RefundDecisionBody = z.object({ decision: z.enum(['approve', 'decline']), reason: z.string().max(500) }).strict();

demoApp.post('/api/admin/refunds/:id/decision', async (c) => {
  requireRole(c, ['finance'], 'Only finance can decide refunds.');
  const parsed = RefundDecisionBody.safeParse(await readJson(c));
  if (!parsed.success) throw new ApiError(400, 'INVALID_REQUEST', 'Choose approve or decline and give a reason.');
  const r = store.decideRefund(c.var.user.id, c.req.param('id'), parsed.data.decision, parsed.data.reason);
  writeResult(r);
  return ok({ refund: store.refundDto(/** @type {any} */ (r).refund) });
});

const RoleBody = z.object({ action: z.enum(['grant', 'revoke']), role: z.string().max(40), eventId: z.number().int().nullable().optional(), reason: z.string().max(500) }).strict();

demoApp.post('/api/admin/users/:id/roles', async (c) => {
  const parsed = RoleBody.safeParse(await readJson(c));
  if (!parsed.success) throw new ApiError(400, 'INVALID_REQUEST', 'Choose a role and give a reason.');
  // Admins manage every role; the event team assigns check-in staff only
  if (parsed.data.role === 'checkin_staff') requireRole(c, ['event_team']);
  else requireAdmin(c);
  const r = store.changeRole(c.var.user.id, c.req.param('id'), parsed.data);
  writeResult(r);
  return ok({ user: store.userDto(/** @type {any} */ (r).user) });
});

const InvitationBody = z.object({ eventId: z.number().int(), subject: z.string().min(1).max(160), message: z.string().min(1).max(4000), audience: z.enum(['past_delegates', 'all_consented', 'not_yet_booked']), send: z.boolean() }).strict();

demoApp.post('/api/admin/invitations', async (c) => {
  requireRole(c, ['event_team']);
  const parsed = InvitationBody.safeParse(await readJson(c));
  if (!parsed.success) throw new ApiError(400, 'INVALID_REQUEST', 'Add a subject, a message and an audience.');
  const r = store.saveInvitation(c.var.user.id, parsed.data);
  writeResult(r);
  return ok({ invitation: store.invitationDto(/** @type {any} */ (r).invitation) });
});

demoApp.post('/api/admin/demo/reset', (c) => {
  requireAdmin(c);
  store.resetDemoData();
  store.audit(c.var.user.id, 'demo_reset', 'system', 'demo', 'Reset the demo data to the starting sample set.');
  return ok({ reset: true });
});

// ---- Everything else ----------------------------------------------------------

demoApp.route('/', /** @type {any} */ (shellRoutes));

demoApp.onError(onError);
demoApp.notFound((c) => {
  if (c.req.path.startsWith('/api')) return errorResponse(404, 'NOT_FOUND', 'Not found');
  return c.env.ASSETS.fetch(c.req.raw);
});

export default demoApp;
