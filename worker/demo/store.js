// @ts-check
// Demo data access (docs/DEMO.md). One in-memory copy of the fixtures per
// isolate: reads go through the selectors below, which return the same DTO
// shapes the real /api routes return (or, for endpoints whose epic is not
// built yet, the documented demo contract). Writes (profile save, checkout,
// later console actions) change only this copy; resetDemoData() starts over.
//
// Page builders: add a selector here for each new screen, keep the DTO
// camelCase, money in integer cents (VAT included) and times as ISO strings.

import { createDemoData, DEMO_ACCOUNTS, DEMO_USERS, sast, uuidFrom, vatOf } from './fixtures.js';
import { roleAccess } from '../lib/roles.js';
import { ticketTypeState } from '../lib/ticket-state.js';
import { toTicketDto } from '../routes/me-tickets.js';

/** @type {import('./fixtures.js').DemoData | null} */
let data = null;

/** The isolate's demo data (created on first use). */
export function demoData() {
  if (!data) data = createDemoData();
  return data;
}

/** Start over from a fresh fixture copy. */
export function resetDemoData(nowMs = Date.now()) {
  data = createDemoData(nowMs);
  return data;
}

const byId = (/** @type {any[]} */ list, /** @type {unknown} */ id) => list.find((x) => String(x.id) === String(id)) ?? null;
const fullName = (/** @type {{ firstName?: string | null, lastName?: string | null } | null | undefined} */ p) =>
  (p ? [p.firstName, p.lastName].filter(Boolean).join(' ').trim() : '') || null;

// ---------------------------------------------------------------------------
// Users and roles
// ---------------------------------------------------------------------------

export const demoAccounts = () => DEMO_ACCOUNTS.map((a) => ({ ...a }));

/** @param {string} email */
export const userByEmail = (email) => demoData().users.find((u) => u.email === String(email ?? '').trim().toLowerCase()) ?? null;

/** @param {string} id */
export const userById = (id) => byId(demoData().users, id);

/** GET /api/me body for a user id (same shape as routes/me.js). */
export function meDto(/** @type {string} */ userId) {
  const u = userById(userId);
  const roles = u ? [...u.roles].sort((a, b) => a.role.localeCompare(b.role)) : [];
  const rows = roles.map((r) => ({ role: r.role, event_id: r.eventId }));
  return {
    user: { id: userId, email: u?.email ?? null },
    roles: roles.map((r) => ({ role: r.role, eventId: r.eventId ?? null })),
    access: roleAccess(rows),
  };
}

/** @param {string} userId */
export const rolesOf = (userId) => (userById(userId)?.roles ?? []).map((/** @type {any} */ r) => ({ role: r.role, event_id: r.eventId }));

// ---------------------------------------------------------------------------
// Availability (AD-19: capacity minus live tickets minus live holds)
// ---------------------------------------------------------------------------

/** Orders whose seats are held but not yet ticketed. */
function holdsSeats(/** @type {any} */ o, /** @type {number} */ now) {
  if (o.status === 'on_hold' || o.status === 'awaiting_eft') return true;
  return o.status === 'pending' && o.holdExpiresAt && Date.parse(o.holdExpiresAt) > now;
}

/** @param {number} ticketTypeId */
export function seatsTaken(ticketTypeId, now = Date.now()) {
  const d = demoData();
  const live = d.tickets.filter((t) => t.ticketTypeId === ticketTypeId && t.state !== 'void').length;
  const held = d.orders
    .filter((o) => holdsSeats(o, now))
    .reduce((s, o) => s + o.lines.filter((/** @type {any} */ l) => l.ticketTypeId === ticketTypeId).reduce((n, /** @type {any} */ l) => n + l.quantity, 0), 0);
  return { sold: live, held };
}

/** @param {any} t */
export function remainingFor(t, now = Date.now()) {
  const { sold, held } = seatsTaken(t.id, now);
  return Math.max(0, t.capacity - sold - held);
}

// ---------------------------------------------------------------------------
// Public: GET /api/events, /api/orders/:id, /api/tickets/:id
// ---------------------------------------------------------------------------

/** Same shape as routes/public.js GET /api/events. */
export function publicEventsDto(now = Date.now()) {
  const d = demoData();
  const upcoming = [];
  const past = [];
  for (const e of [...d.events].filter((x) => x.published).sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))) {
    const ticketTypes = d.ticketTypes
      .filter((t) => t.eventId === e.id)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((t) => {
        const started = !t.salesStartAt || now >= Date.parse(t.salesStartAt);
        const salesOpen = started && now < Date.parse(t.salesEndAt || e.startsAt);
        const left = salesOpen ? remainingFor(t, now) : 0;
        const earlyBird = t.earlyBirdPriceCents != null && t.earlyBirdEndsAt && now < Date.parse(t.earlyBirdEndsAt);
        return {
          id: t.id,
          name: t.name,
          description: t.description,
          price_cents: t.priceCents,
          sales_end_at: t.salesEndAt,
          remaining: left,
          salesOpen,
          currentPriceCents: earlyBird ? t.earlyBirdPriceCents : t.priceCents,
          earlyBirdPriceCents: t.earlyBirdPriceCents,
          earlyBirdEndsAt: t.earlyBirdEndsAt,
          salesStartAt: t.salesStartAt,
          state: ticketTypeState(
            { sales_start_at: t.salesStartAt, sales_end_at: t.salesEndAt, early_bird_price_cents: t.earlyBirdPriceCents, early_bird_ends_at: t.earlyBirdEndsAt },
            e.startsAt,
            left,
            now
          ),
        };
      });
    const event = {
      slug: e.slug,
      title: e.title,
      summary: e.summary,
      description: e.description,
      venue: e.venue,
      city: e.city,
      starts_at: e.startsAt,
      ends_at: e.endsAt,
      cover_image_url: e.coverImageUrl,
      featured: e.featured,
      ticket_types: ticketTypes,
      event_media: e.media.map((/** @type {any} */ m) => ({ url: m.url, caption: m.caption })),
    };
    if (Date.parse(e.endsAt || e.startsAt) >= now) upcoming.push(event);
    else past.push(event);
  }
  past.reverse();
  return { upcoming, past, orderLimit: d.settings.individualOrderLimit };
}

/** Same shape as routes/public.js GET /api/orders/:id, or null. */
export function publicOrderDto(/** @type {string} */ id) {
  const d = demoData();
  const o = byId(d.orders, String(id).toLowerCase());
  if (!o) return null;
  const e = byId(d.events, o.eventId);
  const first = byId(d.ticketTypes, o.lines[0]?.ticketTypeId);
  const paid = o.status === 'paid' || o.status === 'partially_refunded';
  const tickets = paid ? d.tickets.filter((t) => t.orderId === o.id) : [];
  return {
    id: o.id,
    // The public page knows pending, paid, failed and expired; held and EFT orders read as pending
    status: paid ? 'paid' : ['pending', 'on_hold', 'awaiting_eft'].includes(o.status) ? 'pending' : o.status,
    quantity: o.quantity,
    amountCents: o.amountCents,
    ticketType: first?.name,
    event: e ? { title: e.title, starts_at: e.startsAt } : undefined,
    tickets: tickets.map((t) => t.id),
    holdExpiresAt: o.holdExpiresAt,
    eventSlug: e?.slug ?? null,
    lines: o.lines.map((/** @type {any} */ l) => ({ ticketType: byId(d.ticketTypes, l.ticketTypeId)?.name ?? null, quantity: l.quantity, unitPriceCents: l.unitPriceCents })),
    delegateTickets: tickets.map((t) => ({ id: t.id, holderName: fullName(byId(d.delegates, t.delegateId)) })),
  };
}

/** Same shape as routes/public.js GET /api/tickets/:id, or null. */
export function publicTicketDto(/** @type {string} */ id) {
  const d = demoData();
  const t = byId(d.tickets, String(id).toLowerCase());
  if (!t) return null;
  const o = byId(d.orders, t.orderId);
  if (!o || !['paid', 'partially_refunded'].includes(o.status)) return null;
  const tt = byId(d.ticketTypes, t.ticketTypeId);
  const e = byId(d.events, t.eventId);
  return {
    id: t.id,
    checkedInAt: t.checkedInAt,
    holder: fullName(byId(d.delegates, t.delegateId)) ?? fullName(o.buyer),
    orderId: o.id,
    ticketType: tt?.name,
    event: e ? { title: e.title, starts_at: e.startsAt, ends_at: e.endsAt, venue: e.venue, city: e.city } : undefined,
  };
}

// ---------------------------------------------------------------------------
// Signed-in caller: /api/me/tickets, /api/me/profile, /api/me/orders
// ---------------------------------------------------------------------------

/** The delegate record linked to a user, or null. */
export const delegateOfUser = (/** @type {string} */ userId) => demoData().delegates.find((x) => x.userId === userId) ?? null;

/** can_see_ticket: the caller is the named holder, or bought the order. */
function canSee(/** @type {any} */ t, /** @type {any} */ me) {
  if (!me) return false;
  const o = byId(demoData().orders, t.orderId);
  return t.delegateId === me.id || (o && o.buyer.email === me.email);
}

/** A my_tickets() row for a ticket (then shaped by routes/me-tickets.js toTicketDto). */
function myTicketRow(/** @type {any} */ t) {
  const d = demoData();
  const o = byId(d.orders, t.orderId);
  const tt = byId(d.ticketTypes, t.ticketTypeId);
  const e = byId(d.events, t.eventId);
  return {
    id: t.id,
    state: t.state,
    holder_name: fullName(byId(d.delegates, t.delegateId)) ?? fullName(o?.buyer),
    checked_in_at: t.checkedInAt,
    ticket_type: tt?.name ?? null,
    event_title: e?.title ?? null,
    event_starts_at: e?.startsAt ?? null,
    event_ends_at: e?.endsAt ?? null,
    event_venue: e?.venue ?? null,
    event_city: e?.city ?? null,
  };
}

const ticketPaid = (/** @type {any} */ t) => ['paid', 'partially_refunded', 'refunded'].includes(byId(demoData().orders, t.orderId)?.status);

/** GET /api/me/tickets body (live, paid tickets the caller may see). */
export function myTicketsDto(/** @type {string} */ userId) {
  const d = demoData();
  const me = delegateOfUser(userId);
  const rows = d.tickets
    .filter((t) => t.state !== 'void' && ticketPaid(t) && canSee(t, me))
    .sort((a, b) => Date.parse(byId(d.events, a.eventId).startsAt) - Date.parse(byId(d.events, b.eventId).startsAt) || String(a.issuedAt).localeCompare(String(b.issuedAt)) || d.tickets.indexOf(a) - d.tickets.indexOf(b));
  return { tickets: rows.map((t) => toTicketDto(/** @type {any} */ (myTicketRow(t)))) };
}

/** GET /api/me/tickets/:id: the ticket (even void) or null when not the caller's. */
export function myTicketDto(/** @type {string} */ userId, /** @type {string} */ ticketId) {
  const t = byId(demoData().tickets, String(ticketId).toLowerCase());
  if (!t || !ticketPaid(t) || !canSee(t, delegateOfUser(userId))) return null;
  return { ticket: toTicketDto(/** @type {any} */ (myTicketRow(t))) };
}

/** Same shape as routes/me-profile.js toProfileDto. */
export function profileDto(/** @type {any} */ dlg) {
  return dlg ? { email: dlg.email, firstName: dlg.firstName, lastName: dlg.lastName, phone: dlg.phone, jobTitle: dlg.jobTitle, company: dlg.company } : null;
}

/**
 * PUT /api/me/profile in demo: change the caller's own record (in memory).
 * @param {string} userId
 * @param {{ firstName: string, lastName: string, phone?: string | null, jobTitle?: string | null, company?: string | null }} p
 * @returns {{ error: string } | { profile: any }}
 */
export function saveProfile(userId, p) {
  const dlg = delegateOfUser(userId);
  if (!dlg) return { error: 'FORBIDDEN' };
  const clean = (/** @type {string | null | undefined} */ v) => (v == null ? null : String(v).trim() || null);
  const first = clean(p.firstName);
  const last = clean(p.lastName);
  const phone = clean(p.phone);
  if (!first || !last || first.length > 100 || last.length > 100 || (phone && !/^[0-9 +()-]{6,30}$/.test(phone))) return { error: 'INVALID_DETAILS' };
  const changed = [];
  for (const [key, value] of /** @type {Array<[string, string | null]>} */ ([['firstName', first], ['lastName', last], ['phone', phone], ['jobTitle', clean(p.jobTitle)], ['company', clean(p.company)]])) {
    if (dlg[key] !== value) {
      dlg[key] = value;
      changed.push(key);
    }
  }
  if (changed.length) audit(userId, 'details_saved', 'delegate', dlg.id, `Delegate updated their own details (${changed.join(', ')}).`);
  return { profile: profileDto(dlg) };
}

/** Order summary DTO shared by /api/me/orders and /api/admin/orders. */
export function orderSummary(/** @type {any} */ o) {
  const d = demoData();
  const e = byId(d.events, o.eventId);
  const company = o.companyId ? byId(d.companies, o.companyId) : null;
  return {
    id: o.id,
    number: o.number,
    status: o.status,
    kind: o.kind,
    channel: o.channel,
    event: e ? { id: e.id, slug: e.slug, title: e.title, startsAt: e.startsAt } : null,
    company: company ? { id: company.id, name: company.name } : null,
    bookingId: o.bookingId,
    buyer: { name: fullName(o.buyer), email: o.buyer.email, phone: o.buyer.phone ?? null },
    quantity: o.quantity,
    lines: o.lines.map((/** @type {any} */ l) => ({ ticketTypeId: l.ticketTypeId, ticketType: byId(d.ticketTypes, l.ticketTypeId)?.name ?? null, quantity: l.quantity, unitPriceCents: l.unitPriceCents, lineTotalCents: l.quantity * l.unitPriceCents })),
    amountCents: o.amountCents,
    vatCents: o.vatCents,
    refundedCents: o.refundedCents,
    createdAt: o.createdAt,
    paidAt: o.paidAt,
    holdExpiresAt: o.holdExpiresAt,
    holdReason: o.holdReason,
  };
}

/** Full order DTO: summary plus tickets, documents, payments and refunds. */
export function orderDetail(/** @type {any} */ o) {
  const d = demoData();
  return {
    ...orderSummary(o),
    tickets: d.tickets.filter((t) => t.orderId === o.id).map(ticketSummary),
    documents: d.documents.filter((x) => x.orderId === o.id).map(documentDto),
    payments: d.payments.filter((p) => p.orderId === o.id).map(paymentDto),
    refunds: d.refunds.filter((r) => r.orderId === o.id).map(refundDto),
  };
}

/** GET /api/me/orders: orders the caller bought. */
export function myOrdersDto(/** @type {string} */ userId) {
  const u = userById(userId);
  const items = demoData()
    .orders.filter((o) => u && o.buyer.email === u.email)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .map(orderDetail);
  return { items, total: items.length };
}

// ---------------------------------------------------------------------------
// Console shapes (/api/admin/*): documented in docs/DEMO.md
// ---------------------------------------------------------------------------

export function ticketSummary(/** @type {any} */ t) {
  const d = demoData();
  const dlg = t.delegateId ? byId(d.delegates, t.delegateId) : null;
  return {
    id: t.id,
    qrValue: `AFRILINK-TICKET:${t.id}`,
    state: t.state,
    orderId: t.orderId,
    eventId: t.eventId,
    ticketTypeId: t.ticketTypeId,
    ticketType: byId(d.ticketTypes, t.ticketTypeId)?.name ?? null,
    delegate: dlg ? { id: dlg.id, name: fullName(dlg), email: dlg.email, company: dlg.company } : null,
    assigned: Boolean(dlg),
    issuedAt: t.issuedAt,
    checkedInAt: t.checkedInAt,
    voidedAt: t.voidedAt ?? null,
  };
}

export function documentDto(/** @type {any} */ x) {
  return { id: x.id, number: x.number, kind: x.kind, orderId: x.orderId, recipient: x.recipient, amountCents: x.amountCents, vatCents: x.vatCents, issuedAt: x.issuedAt, pdfUrl: null };
}

export function paymentDto(/** @type {any} */ p) {
  const o = p.orderId ? byId(demoData().orders, p.orderId) : null;
  return { id: p.id, orderId: p.orderId, orderNumber: o?.number ?? null, method: p.method, status: p.status, amountCents: p.amountCents, feeCents: p.feeCents, reference: p.reference, receivedAt: p.receivedAt, matchedBy: p.matchedBy, notes: p.notes };
}

export function refundDto(/** @type {any} */ r) {
  const o = byId(demoData().orders, r.orderId);
  const cn = r.creditNoteId ? byId(demoData().documents, r.creditNoteId) : null;
  return {
    id: r.id,
    orderId: r.orderId,
    orderNumber: o?.number ?? null,
    ticketIds: r.ticketIds,
    requestedByEmail: r.requestedByEmail,
    reason: r.reason,
    amountCents: r.amountCents,
    status: r.status,
    requestedAt: r.requestedAt,
    decidedAt: r.decidedAt,
    decidedBy: r.decidedBy,
    decisionNote: r.decisionNote ?? null,
    creditNote: cn ? { id: cn.id, number: cn.number } : null,
  };
}

/** Per-event sales and attendance counts. */
export function eventStats(/** @type {number} */ eventId, now = Date.now()) {
  const d = demoData();
  const types = d.ticketTypes.filter((t) => t.eventId === eventId);
  const tickets = d.tickets.filter((t) => t.eventId === eventId && t.state !== 'void');
  const paidOrders = d.orders.filter((o) => o.eventId === eventId && ['paid', 'partially_refunded'].includes(o.status));
  return {
    capacity: types.reduce((s, t) => s + t.capacity, 0),
    sold: tickets.length,
    held: types.reduce((s, t) => s + seatsTaken(t.id, now).held, 0),
    unassigned: tickets.filter((t) => !t.delegateId).length,
    checkedIn: tickets.filter((t) => t.checkedInAt).length,
    revenueCents: paidOrders.reduce((s, o) => s + o.amountCents - o.refundedCents, 0),
    orders: d.orders.filter((o) => o.eventId === eventId).length,
  };
}

export function adminEventDto(/** @type {any} */ e, now = Date.now()) {
  const d = demoData();
  const status = !e.published ? 'draft' : Date.parse(e.endsAt) < now ? 'past' : 'on_sale';
  return {
    id: e.id,
    slug: e.slug,
    title: e.title,
    summary: e.summary,
    description: e.description,
    venue: e.venue,
    city: e.city,
    startsAt: e.startsAt,
    endsAt: e.endsAt,
    coverImageUrl: e.coverImageUrl,
    featured: e.featured,
    published: e.published,
    status,
    media: e.media,
    ticketTypes: d.ticketTypes
      .filter((t) => t.eventId === e.id)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((t) => {
        const { sold, held } = seatsTaken(t.id, now);
        return { id: t.id, name: t.name, description: t.description, priceCents: t.priceCents, capacity: t.capacity, sold, held, remaining: Math.max(0, t.capacity - sold - held), salesStartAt: t.salesStartAt, salesEndAt: t.salesEndAt, earlyBirdPriceCents: t.earlyBirdPriceCents, earlyBirdEndsAt: t.earlyBirdEndsAt, sortOrder: t.sortOrder };
      }),
    checkinStaff: d.users.filter((u) => u.roles.some((/** @type {any} */ r) => r.role === 'checkin_staff' && r.eventId === e.id)).map((u) => ({ userId: u.id, email: u.email, name: fullName(u) })),
    stats: eventStats(e.id, now),
    createdAt: e.createdAt,
  };
}

export function bookingDto(/** @type {any} */ b, { withTickets = false } = {}) {
  const d = demoData();
  const company = byId(d.companies, b.companyId);
  const o = byId(d.orders, b.orderId);
  const e = byId(d.events, b.eventId);
  const tickets = d.tickets.filter((t) => t.orderId === b.orderId && t.state !== 'void');
  const booker = b.bookerUserId ? userById(b.bookerUserId) : null;
  return {
    id: b.id,
    reference: b.reference,
    status: b.status,
    company: company ? { id: company.id, name: company.name, registrationNumber: company.registrationNumber, vatNumber: company.vatNumber, billingEmail: company.billingEmail, address: company.address } : null,
    event: e ? { id: e.id, slug: e.slug, title: e.title, startsAt: e.startsAt } : null,
    booker: booker ? { userId: booker.id, name: fullName(booker), email: booker.email } : { userId: null, name: fullName(o?.buyer), email: o?.buyer.email ?? null },
    seats: b.seats,
    named: tickets.filter((t) => t.delegateId).length,
    unassigned: b.status === 'paid' ? tickets.filter((t) => !t.delegateId).length : b.seats,
    order: o ? orderSummary(o) : null,
    documents: d.documents.filter((x) => x.orderId === b.orderId).map(documentDto),
    namingDeadline: b.namingDeadline,
    createdAt: b.createdAt,
    ...(withTickets ? { tickets: tickets.map(ticketSummary) } : {}),
  };
}

export function delegateDto(/** @type {any} */ dlg, { withHistory = false } = {}) {
  const d = demoData();
  const tickets = d.tickets.filter((t) => t.delegateId === dlg.id && t.state !== 'void');
  const eventIds = [...new Set(tickets.map((t) => t.eventId))];
  const base = {
    id: dlg.id,
    name: fullName(dlg),
    firstName: dlg.firstName,
    lastName: dlg.lastName,
    email: dlg.email,
    phone: dlg.phone,
    jobTitle: dlg.jobTitle,
    company: dlg.company,
    hasAccount: Boolean(dlg.userId),
    consent: dlg.consent,
    anonymised: dlg.anonymised,
    eventsCount: eventIds.length,
    returning: eventIds.length > 1,
    createdAt: dlg.createdAt,
  };
  if (!withHistory) return base;
  return {
    ...base,
    history: eventIds
      .map((id) => byId(d.events, id))
      .sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt))
      .map((e) => {
        const t = tickets.find((x) => x.eventId === e.id);
        return { eventId: e.id, eventTitle: e.title, startsAt: e.startsAt, ticketId: t.id, ticketType: byId(d.ticketTypes, t.ticketTypeId)?.name ?? null, attended: Boolean(t.checkedInAt), checkedInAt: t.checkedInAt };
      }),
  };
}

export function userDto(/** @type {any} */ u) {
  return { id: u.id, email: u.email, name: fullName(u), roles: u.roles.map((/** @type {any} */ r) => ({ role: r.role, eventId: r.eventId })), createdAt: u.createdAt, lastSignInAt: u.lastSignInAt };
}

export function auditDto(/** @type {any} */ a) {
  const actor = a.actorUserId ? userById(a.actorUserId) : null;
  return { id: a.id, at: a.at, actor: actor ? { userId: actor.id, email: actor.email, name: fullName(actor) } : { userId: null, email: null, name: 'System' }, action: a.action, entity: a.entity, entityId: a.entityId, summary: a.summary };
}

export function checkinDto(/** @type {any} */ c) {
  const d = demoData();
  const t = byId(d.tickets, c.ticketId);
  const dlg = t?.delegateId ? byId(d.delegates, t.delegateId) : null;
  const by = userById(c.byUserId);
  return { id: c.id, at: c.at, result: c.result, gate: c.gate, ticketId: c.ticketId, eventId: c.eventId, ticketType: t ? byId(d.ticketTypes, t.ticketTypeId)?.name ?? null : null, delegate: dlg ? { id: dlg.id, name: fullName(dlg), company: dlg.company } : null, scannedBy: by ? { userId: by.id, name: fullName(by) } : null };
}

/** Attendance for one event (console and check-in stats). */
export function attendanceDto(/** @type {number} */ eventId) {
  const d = demoData();
  const e = byId(d.events, eventId);
  if (!e) return null;
  const tickets = d.tickets.filter((t) => t.eventId === eventId && t.state !== 'void');
  const records = d.checkins.filter((c) => c.eventId === eventId).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const byType = d.ticketTypes
    .filter((t) => t.eventId === eventId)
    .map((tt) => {
      const of = tickets.filter((t) => t.ticketTypeId === tt.id);
      return { ticketTypeId: tt.id, ticketType: tt.name, tickets: of.length, checkedIn: of.filter((t) => t.checkedInAt).length };
    });
  return {
    event: { id: e.id, title: e.title, startsAt: e.startsAt, endsAt: e.endsAt },
    tickets: tickets.length,
    checkedIn: tickets.filter((t) => t.checkedInAt).length,
    unassigned: tickets.filter((t) => !t.delegateId).length,
    byTicketType: byType,
    records: records.map(checkinDto),
  };
}

/** The ops-status row (outbox_status() shape) for routes/admin/ops-status.js buildOpsStatus. */
export function opsRow() {
  const o = demoData().ops;
  return { pending: o.pending, stale_pending: o.stalePending, oldest_pending_at: o.oldestPendingAt, failed: o.failed, last_beat_at: o.lastBeatAt };
}

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------

/** Append an audit row (AD-20 shape). */
export function audit(/** @type {string | null} */ actorUserId, /** @type {string} */ action, /** @type {string} */ entity, /** @type {string} */ entityId, /** @type {string} */ summary) {
  const d = demoData();
  d.audit.push({ id: d.audit.length + 1, at: sast(Date.now()), actorUserId, action, entity, entityId, summary });
}

const rand = () => {
  const b = crypto.getRandomValues(new Uint32Array(1));
  return b[0] / 4294967296;
};
const newId = () => uuidFrom(rand);

/**
 * POST /api/checkout in demo: hold seats on a new pending order.
 * @param {Array<{ ticketTypeId: number, quantity: number }>} lines
 * @param {string | null | undefined} replacesOrderId
 * @returns {{ error: string } | { order: any, eventSlug: string, eventTitle: string }}
 */
export function demoHold(lines, replacesOrderId, now = Date.now()) {
  const d = demoData();
  if (replacesOrderId) {
    const prev = byId(d.orders, replacesOrderId.toLowerCase());
    if (prev && prev.status === 'pending') prev.status = 'expired';
  }
  const types = lines.map((l) => byId(d.ticketTypes, l.ticketTypeId));
  if (types.some((t) => !t)) return { error: 'TICKET_TYPE_NOT_FOUND' };
  const eventIds = new Set(types.map((t) => t.eventId));
  if (eventIds.size !== 1) return { error: 'MIXED_EVENTS' };
  const e = byId(d.events, types[0].eventId);
  if (!e || !e.published) return { error: 'EVENT_NOT_AVAILABLE' };
  const qty = lines.reduce((s, l) => s + l.quantity, 0);
  if (qty > d.settings.individualOrderLimit) return { error: 'ORDER_LIMIT' };
  for (const l of lines) {
    const t = byId(d.ticketTypes, l.ticketTypeId);
    if (t.salesStartAt && now < Date.parse(t.salesStartAt)) return { error: 'SALES_NOT_OPEN' };
    if (now >= Date.parse(t.salesEndAt || e.startsAt)) return { error: 'SALES_CLOSED' };
    if (remainingFor(t, now) < l.quantity) return { error: 'SOLD_OUT' };
  }
  const orderLines = lines.map((l) => ({ ticketTypeId: l.ticketTypeId, quantity: l.quantity, unitPriceCents: byId(d.ticketTypes, l.ticketTypeId).priceCents }));
  const amountCents = orderLines.reduce((s, l) => s + l.quantity * l.unitPriceCents, 0);
  const seq = d.orders.filter((o) => o.eventId === e.id).length + 1;
  const order = {
    id: newId(),
    number: `AFR-${e.startsAt.slice(0, 4)}-${String(seq).padStart(4, '0')}`,
    eventId: e.id,
    kind: 'individual',
    companyId: null,
    bookingId: null,
    buyer: { firstName: '', lastName: '', email: '', phone: null },
    status: 'pending',
    channel: 'card',
    lines: orderLines,
    quantity: qty,
    amountCents,
    vatCents: vatOf(amountCents),
    refundedCents: 0,
    createdAt: sast(now),
    paidAt: null,
    holdExpiresAt: sast(now + d.settings.holdMinutes * 60 * 1000),
    holdReason: null,
    pendingDelegates: [],
  };
  d.orders.push(order);
  return { order, eventSlug: e.slug, eventTitle: e.title };
}

/**
 * POST /api/checkout/:id/pay in demo: buyer and delegates on the pending order.
 * @param {string} orderId
 * @param {{ buyer: any, delegates: any[], consent: { given: boolean } }} body
 * @returns {{ error: string } | { order: any, eventTitle: string }}
 */
export function demoSubmitDetails(orderId, body, now = Date.now()) {
  const d = demoData();
  const o = byId(d.orders, orderId.toLowerCase());
  if (!o) return { error: 'ORDER_NOT_FOUND' };
  if (o.status !== 'pending') return { error: 'ORDER_NOT_PENDING' };
  if (!o.holdExpiresAt || Date.parse(o.holdExpiresAt) <= now) {
    o.status = 'expired';
    return { error: 'HOLD_EXPIRED' };
  }
  if (body.delegates.length !== o.quantity) return { error: 'DELEGATE_COUNT' };
  const emailOk = (/** @type {string} */ v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v ?? '').trim());
  const people = [body.buyer, ...body.delegates];
  if (people.some((p) => !String(p.firstName ?? '').trim() || !String(p.lastName ?? '').trim() || !emailOk(p.email))) return { error: 'INVALID_CHECKOUT_DETAILS' };
  o.buyer = { firstName: body.buyer.firstName.trim(), lastName: body.buyer.lastName.trim(), email: body.buyer.email.trim().toLowerCase(), phone: body.buyer.phone ?? null };
  o.pendingDelegates = body.delegates.map((x) => ({ ticketTypeId: x.ticketTypeId, firstName: x.firstName.trim(), lastName: x.lastName.trim(), email: x.email.trim().toLowerCase(), consent: body.consent.given }));
  return { order: o, eventTitle: byId(d.events, o.eventId)?.title ?? 'Event' };
}

/**
 * The demo stand-in for PayFast's ITN: mark the order paid, issue named
 * tickets, a tax invoice and a payment row. Idempotent.
 * @param {string} orderId
 * @returns {{ error: string } | { order: any }}
 */
export function demoApprovePayment(orderId, now = Date.now()) {
  const d = demoData();
  const o = byId(d.orders, String(orderId).toLowerCase());
  if (!o) return { error: 'ORDER_NOT_FOUND' };
  if (o.status === 'paid') return { order: o };
  if (o.status !== 'pending' || !o.pendingDelegates?.length) return { error: 'ORDER_NOT_PENDING' };
  o.status = 'paid';
  o.paidAt = sast(now);
  o.holdExpiresAt = null;
  for (const p of o.pendingDelegates) {
    let dlg = d.delegates.find((x) => x.email === p.email);
    if (!dlg) {
      dlg = { id: newId(), firstName: p.firstName, lastName: p.lastName, email: p.email, phone: null, jobTitle: null, company: null, userId: d.users.find((u) => u.email === p.email)?.id ?? null, consent: p.consent ? 'given' : 'not_given', anonymised: false, createdAt: sast(now) };
      d.delegates.push(dlg);
    }
    d.tickets.push({ id: newId(), orderId: o.id, eventId: o.eventId, ticketTypeId: p.ticketTypeId, delegateId: dlg.id, state: 'active', checkedInAt: null, issuedAt: sast(now), voidedAt: null });
  }
  delete o.pendingDelegates;
  const invoiceNo = Math.max(100, ...d.documents.filter((x) => x.kind === 'tax_invoice').map((x) => Number(x.number.slice(-6)))) + 1;
  d.documents.push({ id: newId(), number: `AFR-INV-${String(invoiceNo).padStart(6, '0')}`, kind: 'tax_invoice', orderId: o.id, amountCents: o.amountCents, vatCents: o.vatCents, issuedAt: sast(now), recipient: fullName(o.buyer) });
  d.payments.push({ id: newId(), orderId: o.id, method: 'payfast', amountCents: o.amountCents, feeCents: Math.round(o.amountCents * 0.035) + 200, reference: `PF-DEMO-${o.number}`, status: 'applied', receivedAt: sast(now), matchedBy: null, notes: 'Demo payment (no money moved).' });
  audit(null, 'payment_applied', 'order', o.number, `Demo PayFast payment applied; ${o.quantity} ticket${o.quantity === 1 ? '' : 's'} issued.`);
  return { order: o };
}

export { DEMO_USERS };
