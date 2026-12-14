// @ts-check
// In-memory stand-in for everything the Worker reaches over fetch():
// Supabase PostgREST (tables, embeds, filters, single(), RPCs), PayFast's
// validate postback, Cloudflare DNS-over-HTTPS, Resend, the Cloudflare
// Access certs endpoint and the Supabase Auth JWKS endpoint. RPCs mirror the SQL functions in supabase/migrations
// (complete_order enqueues the outbox row; claim_outbox leases with the same
// 5-minute / 8-attempt rules; mark_outbox_failed uses the same backoff). Each backend is a
// fresh copy of the seed, so the legacy router and the Hono app can be run
// against identical state. UUIDs are deterministic per backend for the same
// reason.
//
// PostgREST calls made with the publishable key (userClient) run "as the
// user" in the token's `sub`: user_roles, orders, tickets, delegates,
// portal_actions and events are filtered like the E01 RLS policies (tickets
// through can_see_ticket), has_role() / admin_ops_status() / my_tickets() /
// record_portal_action() / update_my_details() follow the SQL, and
// server-only RPCs and tables answer 42501. Calls made with the secret key
// (systemClient) see everything, as before. complete_order also creates the
// buyer's delegate, as the orders_sync_buyer_delegate trigger does.

import { decodeJwt, exportJWK, generateKeyPair, SignJWT } from 'jose';

export const SUPABASE_URL = 'https://test-project.supabase.co';
export const PAYFAST_IP = '197.97.145.144';
export const ACCESS_TEAM_DOMAIN = 'afrilink-test.cloudflareaccess.com';
export const ACCESS_AUD = 'test-access-aud-tag';

// One Access signing key per test file (the Worker caches the key set per module)
const ACCESS_KID = 'test-access-key';
const accessKeys = await generateKeyPair('RS256', { extractable: true });
const accessJwks = { keys: [{ ...(await exportJWK(accessKeys.publicKey)), kid: ACCESS_KID, alg: 'RS256', use: 'sig' }] };

/**
 * A Cloudflare Access JWT as Access would put in Cf-Access-Jwt-Assertion.
 * @param {object} [o]
 * @param {string} [o.audience]
 * @param {string} [o.issuer]
 * @param {number} [o.expiresInS] negative for an expired token
 * @param {CryptoKey} [o.key] signing key (default: the published Access key)
 */
export async function accessToken({ audience = ACCESS_AUD, issuer = `https://${ACCESS_TEAM_DOMAIN}`, expiresInS = 300, key } = {}) {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ email: 'staff@afrilinkcorp.test', type: 'app' })
    .setProtectedHeader({ alg: 'RS256', kid: ACCESS_KID })
    .setIssuer(issuer)
    .setAudience(audience)
    .setIssuedAt(now - 10)
    .setExpirationTime(now + expiresInS)
    .sign(key ?? accessKeys.privateKey);
}

// One Supabase Auth signing key per test file (ES256, as the projects use; AD-25)
const SUPABASE_KID = 'test-supabase-key';
const supabaseKeys = await generateKeyPair('ES256', { extractable: true });
const supabaseJwks = { keys: [{ ...(await exportJWK(supabaseKeys.publicKey)), kid: SUPABASE_KID, alg: 'ES256', use: 'sig' }] };

/** Signed-in test users (auth.users ids). The seed gives each the role in its name. */
export const USERS = {
  PLAIN: 'bbbbbbbb-0000-4000-8000-000000000001',
  DELEGATE: 'bbbbbbbb-0000-4000-8000-000000000002',
  CHECKIN: 'bbbbbbbb-0000-4000-8000-000000000003',
  FINANCE: 'bbbbbbbb-0000-4000-8000-000000000004',
  EVENT_TEAM: 'bbbbbbbb-0000-4000-8000-000000000005',
  ADMIN: 'bbbbbbbb-0000-4000-8000-000000000006',
};

/**
 * A Supabase Auth access token as the browser would send it.
 * @param {object} [o]
 * @param {string} [o.sub]
 * @param {string} [o.email]
 * @param {number} [o.expiresInS] negative for an expired token
 * @param {string} [o.issuer]
 * @param {string} [o.audience]
 * @param {string | null} [o.role] the `role` claim (null leaves it out)
 * @param {CryptoKey | Uint8Array} [o.key] signing key (default: the published ES256 key)
 * @param {string} [o.alg] header alg (with `HS256`, `key` defaults to a shared secret)
 * @param {boolean} [o.withSub] false leaves out `sub`
 */
export async function userToken({
  sub = USERS.PLAIN,
  email = 'person@example.com',
  expiresInS = 300,
  issuer = `${SUPABASE_URL}/auth/v1`,
  audience = 'authenticated',
  role = 'authenticated',
  key,
  alg = 'ES256',
  withSub = true,
} = {}) {
  const now = Math.floor(Date.now() / 1000);
  /** @type {Record<string, unknown>} */
  const claims = { email, aal: 'aal1', app_roles: [] };
  if (role !== null) claims.role = role;
  const jwt = new SignJWT(claims)
    .setProtectedHeader({ alg, kid: SUPABASE_KID, typ: 'JWT' })
    .setIssuer(issuer)
    .setAudience(audience)
    .setIssuedAt(now - 10)
    .setExpirationTime(now + expiresInS);
  if (withSub) jwt.setSubject(sub);
  const signingKey = key ?? (alg === 'HS256' ? new TextEncoder().encode('legacy-shared-jwt-secret-of-32-chars!!') : supabaseKeys.privateKey);
  return jwt.sign(signingKey);
}

/** `Authorization` header value for a test user. */
export const bearer = async (/** @type {Parameters<typeof userToken>[0]} */ o) => `Bearer ${await userToken(o)}`;

const DAY = 24 * 60 * 60 * 1000;
// One base time per test file, so two backends seeded separately hold identical rows
const BASE = Date.now();
const iso = (/** @type {number} */ offsetMs) => new Date(BASE + offsetMs).toISOString();

export const env = {
  SITE_URL: 'https://afrilinkcorp.test/',
  PAYFAST_MODE: 'sandbox',
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
  SUPABASE_SECRET_KEY: 'sb_secret_test',
  // Read only by the frozen legacy router in worker/test/legacy-index.js
  SUPABASE_SERVICE_ROLE_KEY: 'legacy-service-role-test',
  PAYFAST_MERCHANT_ID: '10000100',
  PAYFAST_MERCHANT_KEY: '46f0cd694581a',
  PAYFAST_PASSPHRASE: 'jt7NOE43FZPn',
  RESEND_API_KEY: 're_test',
  EVENTS_FROM_EMAIL: 'Afrilink Events <events@afrilinkcorp.test>',
  LINK_SIGNING_SECRET: 'test-link-signing-secret-of-at-least-32-chars',
  ACCESS_TEAM_DOMAIN,
  ACCESS_AUD,
  TURNSTILE_SITE_KEY: '1x00000000000000000000BB',
  ASSETS: { fetch: async () => new Response('static asset', { status: 200, headers: { 'content-type': 'text/html' } }) },
};

export const IDS = {
  PENDING_ORDER: '11111111-1111-4111-8111-111111111111',
  PAID_ORDER: '22222222-2222-4222-8222-222222222222',
  PAID_TICKET: '33333333-3333-4333-8333-333333333333',
  UNPAID_ORDER_TICKET: '44444444-4444-4444-8444-444444444444',
  CANCEL_ORDER: '55555555-5555-4555-8555-555555555555',
  UNKNOWN: '99999999-9999-4999-8999-999999999999',
  // E01 story 2: USERS.DELEGATE's delegate record bought PAID_ORDER (so holds
  // PAID_TICKET, a legacy ticket) and is named on two tickets of
  // OFFICE_ORDER, one of them void. OTHER_TICKET is the office buyer's own.
  DELEGATE_RECORD: 'dddddddd-0000-4000-8000-000000000002',
  OFFICE_DELEGATE: 'dddddddd-0000-4000-8000-000000000009',
  OFFICE_ORDER: '66666666-6666-4666-8666-666666666666',
  NAMED_TICKET: 'eeeeeeee-0000-4000-8000-000000000001',
  VOID_TICKET: 'eeeeeeee-0000-4000-8000-000000000002',
  OTHER_TICKET: 'eeeeeeee-0000-4000-8000-000000000003',
};

/** Seed rows. Embedded arrays are deliberately out of sort order. */
export function seed() {
  return {
    events: [
      { id: 2, slug: 'past-summit', title: 'Past Summit', summary: 'Last year', description: 'Done', venue: 'Hall B', city: 'Durban', starts_at: iso(-60 * DAY), ends_at: iso(-59 * DAY), cover_image_url: null, published: true, featured: false, created_at: iso(-90 * DAY) },
      { id: 1, slug: 'tech-summit', title: 'Tech Summit', summary: 'Two days', description: 'Talks', venue: 'Hall A', city: 'Johannesburg', starts_at: iso(30 * DAY), ends_at: iso(31 * DAY), cover_image_url: 'https://cdn.test/cover.jpg', published: true, featured: true, created_at: iso(-10 * DAY) },
      { id: 3, slug: 'draft', title: 'Draft', summary: null, description: null, venue: null, city: null, starts_at: iso(40 * DAY), ends_at: null, cover_image_url: null, published: false, featured: false, created_at: iso(-1 * DAY) },
      { id: 4, slug: 'older-past', title: 'Older Past', summary: null, description: null, venue: null, city: 'Cape Town', starts_at: iso(-400 * DAY), ends_at: null, cover_image_url: null, published: true, featured: false, created_at: iso(-500 * DAY) },
    ],
    ticket_types: [
      { id: 11, event_id: 1, name: 'VIP', description: 'Front row', price_cents: 150000, capacity: 5, sold: 0, sales_end_at: null, sort_order: 2 },
      { id: 10, event_id: 1, name: 'General', description: null, price_cents: 35000, capacity: 100, sold: 3, sales_end_at: null, sort_order: 1 },
      { id: 12, event_id: 1, name: 'Early bird', description: null, price_cents: 25000, capacity: 50, sold: 0, sales_end_at: iso(-1 * DAY), sort_order: 0 },
      { id: 20, event_id: 2, name: 'General', description: null, price_cents: 10000, capacity: 10, sold: 10, sales_end_at: null, sort_order: 0 },
      { id: 30, event_id: 3, name: 'General', description: null, price_cents: 10000, capacity: 10, sold: 0, sales_end_at: null, sort_order: 0 },
    ],
    event_media: [
      { id: 2, event_id: 2, url: 'https://cdn.test/b.jpg', caption: 'Second', sort_order: 2 },
      { id: 1, event_id: 2, url: 'https://cdn.test/a.jpg', caption: 'First', sort_order: 1 },
    ],
    orders: [
      { id: IDS.PENDING_ORDER, ticket_type_id: 10, quantity: 2, amount_cents: 70000, buyer_name: 'Thandi Nkosi', buyer_email: 'thandi@example.com', buyer_phone: null, status: 'pending', pf_payment_id: null, created_at: iso(-5 * 60 * 1000), paid_at: null },
      { id: IDS.PAID_ORDER, ticket_type_id: 10, quantity: 1, amount_cents: 35000, buyer_name: 'Sipho Dlamini', buyer_email: 'sipho@example.com', buyer_phone: '0820000000', status: 'paid', pf_payment_id: 'pf-1', created_at: iso(-DAY), paid_at: iso(-DAY) },
      { id: IDS.CANCEL_ORDER, ticket_type_id: 11, quantity: 1, amount_cents: 150000, buyer_name: 'Lerato Molefe', buyer_email: 'lerato@example.com', buyer_phone: null, status: 'pending', pf_payment_id: null, created_at: iso(-60 * 1000), paid_at: null },
      { id: IDS.OFFICE_ORDER, ticket_type_id: 11, quantity: 3, amount_cents: 450000, buyer_name: 'Office Manager', buyer_email: 'office@example.com', buyer_phone: null, status: 'paid', pf_payment_id: 'pf-office', created_at: iso(-2 * DAY), paid_at: iso(-2 * DAY) },
    ],
    /** @type {Array<{ id: string, order_id: string, checked_in_at: string | null, created_at: string, delegate_id: string | null, voided_at: string | null }>} */
    tickets: [
      { id: IDS.PAID_TICKET, order_id: IDS.PAID_ORDER, checked_in_at: null, created_at: iso(-DAY), delegate_id: null, voided_at: null },
      { id: IDS.UNPAID_ORDER_TICKET, order_id: IDS.PENDING_ORDER, checked_in_at: null, created_at: iso(-DAY), delegate_id: null, voided_at: null },
      { id: IDS.NAMED_TICKET, order_id: IDS.OFFICE_ORDER, checked_in_at: iso(-60 * 60 * 1000), created_at: iso(-2 * DAY), delegate_id: IDS.DELEGATE_RECORD, voided_at: null },
      { id: IDS.VOID_TICKET, order_id: IDS.OFFICE_ORDER, checked_in_at: null, created_at: iso(-2 * DAY), delegate_id: IDS.DELEGATE_RECORD, voided_at: iso(-DAY) },
      { id: IDS.OTHER_TICKET, order_id: IDS.OFFICE_ORDER, checked_in_at: null, created_at: iso(-2 * DAY), delegate_id: null, voided_at: null },
    ],
    /** @type {Array<{ id: string, email: string, first_name: string | null, last_name: string | null, phone: string | null, job_title: string | null, company: string | null, user_id: string | null, linked_at: string | null, created_at: string, updated_at: string }>} */
    delegates: [
      { id: IDS.DELEGATE_RECORD, email: 'sipho@example.com', first_name: 'Sipho', last_name: 'Dlamini', phone: '0820000000', job_title: null, company: null, user_id: USERS.DELEGATE, linked_at: iso(-DAY), created_at: iso(-DAY), updated_at: iso(-DAY) },
      { id: IDS.OFFICE_DELEGATE, email: 'office@example.com', first_name: 'Office', last_name: 'Manager', phone: null, job_title: null, company: null, user_id: null, linked_at: null, created_at: iso(-2 * DAY), updated_at: iso(-2 * DAY) },
    ],
    /** @type {Array<{ id: number, occurred_at: string, user_id: string | null, delegate_id: string, action: string, ticket_id: string | null }>} */
    portal_actions: [],
    /** @type {Array<{ action: string, entity: string, entity_id: string, changed_fields: string[], actor_id: string | null, job: string }>} */
    audit_log: [],
    /** @type {any[]} */
    email_outbox: [],
    /** @type {any[]} */
    job_heartbeats: [],
    /** @type {Array<{ id: string, user_id: string, role: string, event_id: number | null, granted_at: string, granted_by: string | null }>} */
    user_roles: [
      { id: 'cccccccc-0000-4000-8000-000000000002', user_id: USERS.DELEGATE, role: 'delegate', event_id: null, granted_at: iso(-DAY), granted_by: USERS.ADMIN },
      { id: 'cccccccc-0000-4000-8000-000000000003', user_id: USERS.CHECKIN, role: 'checkin_staff', event_id: 1, granted_at: iso(-DAY), granted_by: USERS.ADMIN },
      { id: 'cccccccc-0000-4000-8000-000000000004', user_id: USERS.FINANCE, role: 'finance', event_id: null, granted_at: iso(-DAY), granted_by: USERS.ADMIN },
      { id: 'cccccccc-0000-4000-8000-000000000005', user_id: USERS.EVENT_TEAM, role: 'event_team', event_id: null, granted_at: iso(-DAY), granted_by: USERS.ADMIN },
      { id: 'cccccccc-0000-4000-8000-000000000006', user_id: USERS.ADMIN, role: 'admin', event_id: null, granted_at: iso(-DAY), granted_by: null },
      { id: 'cccccccc-0000-4000-8000-000000000007', user_id: USERS.ADMIN, role: 'delegate', event_id: null, granted_at: iso(-DAY), granted_by: USERS.ADMIN },
    ],
  };
}

const ROLE_NAMES = ['delegate', 'company_booker', 'event_team', 'finance', 'checkin_staff', 'admin'];

/**
 * has_role() as the SQL defines it (E01 roles migration).
 * @param {ReturnType<typeof seed>} db
 * @param {string | null} uid
 * @param {string} role
 * @param {number | null} [eventId]
 */
export function fakeHasRole(db, uid, role, eventId = null) {
  if (!ROLE_NAMES.includes(role)) throw new Error('INVALID_ROLE');
  if (!uid) return false;
  return db.user_roles.some((r) => {
    if (r.user_id !== uid) return false;
    if (role === 'event_team') return r.role === 'event_team' || r.role === 'admin';
    if (role === 'checkin_staff') {
      return r.role === 'event_team' || r.role === 'admin' || (r.role === 'checkin_staff' && (eventId == null || r.event_id === eventId));
    }
    return r.role === role;
  });
}

/** Relationships PostgREST would infer from the foreign keys. */
const RELATIONS = {
  events: { ticket_types: ['many', 'ticket_types', 'event_id'], event_media: ['many', 'event_media', 'event_id'] },
  ticket_types: { events: ['one', 'events', 'event_id'] },
  orders: { ticket_types: ['one', 'ticket_types', 'ticket_type_id'], tickets: ['many', 'tickets', 'order_id'] },
  tickets: { orders: ['one', 'orders', 'order_id'], delegates: ['one', 'delegates', 'delegate_id'] },
};

/**
 * can_see_ticket() as the SQL defines it (E01 delegates migration): the
 * caller's linked delegate is named on the ticket or bought its order.
 * @param {ReturnType<typeof seed>} db
 * @param {string | null} uid
 * @param {string} ticketId
 */
export function fakeCanSeeTicket(db, uid, ticketId) {
  if (!uid) return false;
  const d = db.delegates.find((r) => r.user_id === uid);
  const t = db.tickets.find((r) => r.id === ticketId);
  if (!d || !t) return false;
  const o = db.orders.find((r) => r.id === t.order_id);
  return t.delegate_id === d.id || o?.buyer_email === d.email;
}

/**
 * my_tickets() rows, as the SQL computes them.
 * @param {ReturnType<typeof seed>} db
 * @param {string | null} uid
 * @param {string | null} ticketId
 */
export function fakeMyTickets(db, uid, ticketId) {
  const rows = [];
  for (const t of db.tickets) {
    const o = db.orders.find((r) => r.id === t.order_id);
    if (!o || o.status !== 'paid') continue;
    if (ticketId == null ? t.voided_at != null : t.id !== ticketId) continue;
    if (!fakeCanSeeTicket(db, uid, t.id)) continue;
    const tt = db.ticket_types.find((r) => r.id === o.ticket_type_id);
    const e = db.events.find((r) => r.id === tt?.event_id);
    const hd = db.delegates.find((r) => r.id === t.delegate_id);
    const named = hd ? [hd.first_name, hd.last_name].filter(Boolean).join(' ').trim() : '';
    rows.push({
      id: t.id,
      state: t.voided_at ? 'void' : t.checked_in_at ? 'checked_in' : 'active',
      holder_name: named || o.buyer_name,
      checked_in_at: t.checked_in_at,
      ticket_type: tt?.name ?? null,
      event_title: e?.title ?? null,
      event_starts_at: e?.starts_at ?? null,
      event_ends_at: e?.ends_at ?? null,
      event_venue: e?.venue ?? null,
      event_city: e?.city ?? null,
      _created: t.created_at,
    });
  }
  const key = (/** @type {any} */ r) => [r.event_starts_at ?? '', r._created, r.id];
  rows.sort((a, b) => {
    const [x, y] = [key(a), key(b)];
    for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
    return 0;
  });
  return rows.map(({ _created, ...r }) => r);
}

const PHONE_RE = /^[0-9 +()-]{6,30}$/;
/** nullif(btrim(v), '') */
const blankToNull = (/** @type {unknown} */ v) => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null);

/**
 * Parse a PostgREST select list: "a, b, rel(c, rel2(d))".
 * @param {string} s
 * @returns {Array<{ name: string, children?: any[] }>}
 */
function parseSelect(s) {
  const out = [];
  let i = 0;
  /** @returns {any[]} */
  const list = () => {
    const items = [];
    while (i < s.length) {
      while (s[i] === ' ' || s[i] === ',') i++;
      if (s[i] === ')' || i >= s.length) break;
      let name = '';
      while (i < s.length && !'(),'.includes(s[i])) name += s[i++];
      name = name.trim();
      if (s[i] === '(') {
        i++;
        const children = list();
        i++; // ')'
        items.push({ name, children });
      } else items.push({ name });
    }
    return items;
  };
  out.push(...list());
  return out;
}

/**
 * @param {ReturnType<typeof seed>} db
 * @param {string} table
 * @param {any} row
 * @param {any[]} fields
 */
function project(db, table, row, fields) {
  /** @type {Record<string, unknown>} */
  const out = {};
  for (const f of fields) {
    if (f.name === '*') Object.assign(out, row);
    else if (f.children) {
      const [kind, target, fk] = RELATIONS[table][f.name];
      if (kind === 'one') {
        const hit = db[target].find((r) => r.id === row[fk]);
        out[f.name] = hit ? project(db, target, hit, f.children) : null;
      } else {
        out[f.name] = db[target].filter((r) => r[fk] === row.id).map((r) => project(db, target, r, f.children));
      }
    } else out[f.name] = row[f.name];
  }
  return out;
}

const pgError = (/** @type {number} */ status, /** @type {string} */ message, code = 'P0001') =>
  new Response(JSON.stringify({ code, message, details: null, hint: null }), {
    status,
    headers: { 'content-type': 'application/json' },
  });

const jsonRes = (/** @type {unknown} */ body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/**
 * @param {object} [options]
 * @param {string} [options.validateReply] PayFast validate postback answer
 * @param {Record<string, true>} [options.failTables] tables whose reads fail with a 500
 * @param {{ status: number, message: string }} [options.rpcError] force create_order to fail
 * @param {{ count: number, status: number, name?: string } | { network: true, count: number }} [options.resendFailures]
 *   the first `count` Resend sends fail with `status` (or a network error)
 * @param {string} [options.failRpcOnce] the next call of this RPC fails once with a 500
 */
export function createBackend(options = {}) {
  const db = seed();
  let resendFailuresLeft = options.resendFailures?.count ?? 0;
  let failRpcOnce = options.failRpcOnce ?? null;
  /** Resend idempotency: key -> first email id */
  const idempotency = new Map();
  /** @type {Array<{ headers: Record<string, string>, body: any }>} */
  const resendRequests = [];
  const nowIso = () => new Date().toISOString();
  const MIN = 60 * 1000;
  const LEASE_MS = 5 * MIN;
  const MAX_ATTEMPTS = 8;
  let uuidCounter = 0;
  const uuid = () => `aaaaaaaa-0000-4000-8000-${String(++uuidCounter).padStart(12, '0')}`;
  /** @type {Array<{ method: string, url: string, headers: Record<string, string>, body: string }>} */
  const calls = [];
  /** @type {any[]} */
  const emails = [];

  /** outbox_status() as the SQL computes it (default 15-minute staleness). */
  function outboxStatus() {
    const staleMs = 15 * MIN;
    const open = db.email_outbox.filter((r) => r.status === 'pending' || r.status === 'sending');
    const oldest = open.map((r) => r.created_at).sort()[0] ?? null;
    return {
      pending: open.length,
      stale_pending: open.filter((r) => Date.parse(r.created_at) < Date.now() - staleMs).length,
      oldest_pending_at: oldest,
      failed: db.email_outbox.filter((r) => r.status === 'failed').length,
      last_beat_at: db.job_heartbeats.find((h) => h.job === 'outbox-drain')?.last_beat_at ?? null,
    };
  }

  const denied = (/** @type {string} */ what) => pgError(403, `permission denied for ${what}`, '42501');

  /**
   * Who the request runs as: the secret key is the system (no RLS); the
   * publishable key runs as the bearer token's `sub` (null for anon).
   * @param {Request} req
   * @returns {{ kind: 'system' } | { kind: 'user', uid: string | null } | { kind: 'none' }}
   */
  function caller(req) {
    const apikey = req.headers.get('apikey');
    if (apikey === env.SUPABASE_SECRET_KEY || apikey === env.SUPABASE_SERVICE_ROLE_KEY) return { kind: 'system' };
    if (apikey !== env.SUPABASE_PUBLISHABLE_KEY) return { kind: 'none' };
    const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
    try {
      const claims = decodeJwt(token);
      return { kind: 'user', uid: claims.role === 'authenticated' && typeof claims.sub === 'string' ? claims.sub : null };
    } catch {
      return { kind: 'user', uid: null };
    }
  }

  /**
   * Rows of `table` the user may select, per the E01 RLS policies.
   * @param {string} table
   * @param {any[]} rows
   * @param {string | null} uid
   */
  function rlsRows(table, rows, uid) {
    const staff = fakeHasRole(db, uid, 'finance') || fakeHasRole(db, uid, 'event_team');
    if (table === 'user_roles') return fakeHasRole(db, uid, 'admin') ? rows : rows.filter((r) => uid && r.user_id === uid);
    if (table === 'orders') return uid && staff ? rows : [];
    if (table === 'tickets') return uid && staff ? rows : rows.filter((r) => fakeCanSeeTicket(db, uid, r.id));
    if (table === 'delegates') return fakeHasRole(db, uid, 'event_team') ? rows : rows.filter((r) => uid && r.user_id === uid);
    if (table === 'portal_actions') return fakeHasRole(db, uid, 'event_team') ? rows : [];
    if (table === 'audit_log') return fakeHasRole(db, uid, 'admin') ? rows : [];
    if (table === 'events') return rows.filter((r) => r.published);
    if (table === 'ticket_types' || table === 'event_media') {
      return rows.filter((r) => db.events.find((e) => e.id === r.event_id)?.published);
    }
    return null; // no select grant
  }

  /** @param {Request} req */
  async function postgrest(req, body) {
    const url = new URL(req.url);
    const path = url.pathname.replace(/^\/rest\/v1\//, '');
    const who = caller(req);
    if (who.kind === 'none') return jsonRes({ message: 'Invalid API key' }, 401);

    if (path.startsWith('rpc/')) {
      const args = body ? JSON.parse(body) : {};
      const fn = path.slice(4);
      if (failRpcOnce === fn) {
        failRpcOnce = null;
        return pgError(500, `${fn} failed (injected)`, 'XX000');
      }
      if (who.kind === 'user') {
        // Functions granted to authenticated (E01); everything else is server-only (AD-27)
        if (!who.uid) return denied(`function ${fn}`);
        try {
          if (fn === 'has_role') return jsonRes(fakeHasRole(db, who.uid, args.p_role, args.p_event_id ?? null));
          if (fn === 'admin_ops_status') {
            if (!fakeHasRole(db, who.uid, 'admin')) return pgError(400, 'FORBIDDEN');
            return jsonRes(outboxStatus());
          }
          if (fn === 'can_see_ticket') return jsonRes(fakeCanSeeTicket(db, who.uid, args.p_ticket_id));
          if (fn === 'my_tickets') return jsonRes(fakeMyTickets(db, who.uid, args.p_ticket_id ?? null));
          const mine = db.delegates.find((r) => r.user_id === who.uid);
          if (fn === 'record_portal_action') {
            if (!mine) return pgError(400, 'FORBIDDEN');
            if (!['tickets_listed', 'ticket_viewed'].includes(args.p_action)) return pgError(400, 'INVALID_ACTION');
            if (args.p_action === 'ticket_viewed' && !(args.p_ticket_id && fakeCanSeeTicket(db, who.uid, args.p_ticket_id))) {
              return pgError(400, 'FORBIDDEN');
            }
            db.portal_actions.push({
              id: db.portal_actions.length + 1, occurred_at: nowIso(), user_id: who.uid, delegate_id: mine.id,
              action: args.p_action, ticket_id: args.p_action === 'ticket_viewed' ? args.p_ticket_id : null,
            });
            return new Response(null, { status: 204 });
          }
          if (fn === 'update_my_details') {
            if (!mine) return pgError(400, 'FORBIDDEN');
            const next = {
              first_name: blankToNull(args.p_first_name),
              last_name: blankToNull(args.p_last_name),
              phone: blankToNull(args.p_phone),
              job_title: blankToNull(args.p_job_title),
              company: blankToNull(args.p_company),
            };
            if (
              !next.first_name || !next.last_name || next.first_name.length > 100 || next.last_name.length > 100 ||
              (next.phone !== null && !PHONE_RE.test(next.phone)) ||
              (next.job_title ?? '').length > 120 || (next.company ?? '').length > 120
            ) {
              return pgError(400, 'INVALID_DETAILS');
            }
            const changed = /** @type {Array<keyof typeof next>} */ (Object.keys(next)).filter((k) => mine[k] !== next[k]);
            if (changed.length) {
              Object.assign(mine, next, { updated_at: nowIso() });
              db.audit_log.push({ action: 'update_my_details', entity: 'delegates', entity_id: mine.id, changed_fields: changed, actor_id: who.uid, job: 'portal' });
            }
            db.portal_actions.push({ id: db.portal_actions.length + 1, occurred_at: nowIso(), user_id: who.uid, delegate_id: mine.id, action: 'details_saved', ticket_id: null });
            return jsonRes({ ...mine });
          }
        } catch (err) {
          return pgError(400, /** @type {Error} */ (err).message);
        }
        return denied(`function ${fn}`);
      }
      if (fn === 'create_order') {
        if (options.rpcError) return pgError(options.rpcError.status, options.rpcError.message, 'XX000');
        const tt = db.ticket_types.find((t) => t.id === args.p_ticket_type_id);
        if (!tt) return pgError(400, 'TICKET_TYPE_NOT_FOUND');
        const ev = db.events.find((e) => e.id === tt.event_id);
        if (!ev?.published) return pgError(400, 'EVENT_NOT_AVAILABLE');
        if (Date.now() >= Date.parse(tt.sales_end_at || ev.starts_at)) return pgError(400, 'SALES_CLOSED');
        if (args.p_quantity < 1 || args.p_quantity > 10) return pgError(400, 'INVALID_QUANTITY');
        const reserved = db.orders
          .filter((o) => o.ticket_type_id === tt.id && o.status === 'pending' && Date.parse(o.created_at) > Date.now() - 30 * 60 * 1000)
          .reduce((n, o) => n + o.quantity, 0);
        if (tt.sold + reserved + args.p_quantity > tt.capacity) return pgError(400, 'SOLD_OUT');
        const order = {
          id: uuid(), ticket_type_id: tt.id, quantity: args.p_quantity, amount_cents: tt.price_cents * args.p_quantity,
          buyer_name: args.p_name.trim(), buyer_email: args.p_email.trim().toLowerCase(), buyer_phone: args.p_phone?.trim() || null,
          status: 'pending', pf_payment_id: null, created_at: new Date().toISOString(), paid_at: null,
        };
        db.orders.push(order);
        return jsonRes(order);
      }
      if (fn === 'complete_order') {
        const o = db.orders.find((r) => r.id === args.p_order_id && ['pending', 'expired'].includes(r.status));
        if (!o) return jsonRes([]);
        Object.assign(o, { status: 'paid', pf_payment_id: args.p_pf_payment_id, paid_at: new Date().toISOString() });
        const tt = db.ticket_types.find((t) => t.id === o.ticket_type_id);
        if (tt) tt.sold += o.quantity;
        const issued = Array.from({ length: o.quantity }, () => ({ id: uuid(), order_id: o.id, checked_in_at: null, created_at: new Date().toISOString(), delegate_id: null, voided_at: null }));
        db.tickets.push(...issued);
        // Same transaction: enqueue the ticket email with its data snapshot (AD-14)
        const ev = db.events.find((e) => e.id === tt?.event_id);
        db.email_outbox.push({
          id: uuid(), template: 'ticket-confirmation', recipient: o.buyer_email,
          data: {
            order: { id: o.id, buyer_name: o.buyer_name, quantity: o.quantity, amount_cents: o.amount_cents },
            event: { title: ev?.title, starts_at: ev?.starts_at, venue: ev?.venue, city: ev?.city },
            ticket_type: { name: tt?.name },
            tickets: issued.map((t) => ({ id: t.id })),
          },
          order_id: o.id, status: 'pending', attempts: 0, next_attempt_at: nowIso(), claimed_at: null,
          sent_at: null, provider_id: null, last_error: null, created_at: nowIso(),
        });
        // orders_sync_buyer_delegate: the buyer's delegate exists once paid (after the
        // outbox row, so the seeded uuid sequence of earlier tests is unchanged)
        if (!db.delegates.some((d) => d.email === o.buyer_email)) {
          const [first, ...rest] = o.buyer_name.trim().split(/\s+/);
          db.delegates.push({
            id: uuid(), email: o.buyer_email, first_name: first || null, last_name: rest.join(' ') || null,
            phone: o.buyer_phone, job_title: null, company: null, user_id: null, linked_at: null, created_at: nowIso(), updated_at: nowIso(),
          });
        }
        return jsonRes(issued);
      }
      if (fn === 'fail_order') {
        const o = db.orders.find((r) => r.id === args.p_order_id && r.status === 'pending');
        if (!o) return jsonRes(false);
        o.status = 'failed';
        return jsonRes(true);
      }
      if (fn === 'claim_outbox') {
        if (!Number.isInteger(args.p_batch) || args.p_batch < 1 || args.p_batch > 100) return pgError(400, 'INVALID_BATCH');
        const now = Date.now();
        const leaseExpired = (/** @type {any} */ r) => r.status === 'sending' && Date.parse(r.claimed_at) < now - LEASE_MS;
        for (const r of db.email_outbox) {
          if (leaseExpired(r) && r.attempts >= MAX_ATTEMPTS) Object.assign(r, { status: 'failed', last_error: 'LEASE_EXPIRED' });
        }
        const due = db.email_outbox
          .filter((r) => (r.status === 'pending' && Date.parse(r.next_attempt_at) <= now) || (leaseExpired(r) && r.attempts < MAX_ATTEMPTS))
          .sort((a, b) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : a.id < b.id ? -1 : 1))
          .slice(0, args.p_batch);
        for (const r of due) Object.assign(r, { status: 'sending', claimed_at: new Date(now).toISOString(), attempts: r.attempts + 1 });
        return jsonRes(due.map((r) => ({ ...r })));
      }
      if (fn === 'mark_outbox_sent') {
        const r = db.email_outbox.find((x) => x.id === args.p_id && x.status === 'sending');
        if (!r) return jsonRes(false);
        Object.assign(r, { status: 'sent', sent_at: nowIso(), provider_id: args.p_provider_id, last_error: null });
        return jsonRes(true);
      }
      if (fn === 'mark_outbox_failed') {
        const r = db.email_outbox.find((x) => x.id === args.p_id && x.status === 'sending');
        if (!r) return jsonRes(null);
        const final = args.p_permanent || r.attempts >= MAX_ATTEMPTS;
        Object.assign(r, {
          status: final ? 'failed' : 'pending',
          next_attempt_at: final ? r.next_attempt_at : new Date(Date.now() + Math.min(2 ** (Math.max(r.attempts, 1) - 1), 60) * MIN).toISOString(),
          last_error: String(args.p_error ?? 'UNKNOWN').slice(0, 200),
        });
        return jsonRes(r.status);
      }
      if (fn === 'record_heartbeat') {
        const row = { job: args.p_job, last_beat_at: nowIso(), details: args.p_details ?? {} };
        const i = db.job_heartbeats.findIndex((h) => h.job === args.p_job);
        if (i >= 0) db.job_heartbeats[i] = row;
        else db.job_heartbeats.push(row);
        return new Response(null, { status: 204 });
      }
      if (fn === 'outbox_status') return jsonRes(outboxStatus());
      return pgError(404, `function ${fn} not found`, 'PGRST202');
    }

    if (options.failTables?.[path]) return pgError(500, `relation ${path} is broken`, 'XX000');

    let rows;
    if (path === 'ticket_availability') {
      rows = db.ticket_types.map((tt) => {
        const held = db.orders
          .filter((o) => o.ticket_type_id === tt.id && o.status === 'pending' && Date.parse(o.created_at) > Date.now() - 30 * 60 * 1000)
          .reduce((n, o) => n + o.quantity, 0);
        return { ticket_type_id: tt.id, remaining: Math.max(tt.capacity - tt.sold - held, 0) };
      });
    } else if (db[path]) rows = db[path];
    else return pgError(404, `relation ${path} does not exist`, '42P01');

    if (who.kind === 'user') {
      // No write grants for anon or authenticated (AD-8)
      if (req.method !== 'GET' && req.method !== 'HEAD') return denied(`table ${path}`);
      const visible = who.uid ? rlsRows(path, rows, who.uid) : path === 'events' || path === 'ticket_types' || path === 'event_media' ? rlsRows(path, rows, null) : null;
      if (!visible) return denied(`table ${path}`);
      rows = visible;
    }

    // Filters: col=eq.v and col=in.(a,b)
    for (const [key, value] of url.searchParams) {
      if (['select', 'order', 'limit', 'offset'].includes(key)) continue;
      if (value.startsWith('eq.')) {
        const v = value.slice(3);
        rows = rows.filter((r) => String(r[key]) === v);
      } else if (value.startsWith('in.(')) {
        const set = value.slice(4, -1).split(',');
        rows = rows.filter((r) => set.includes(String(r[key])));
      } else throw new Error(`fake PostgREST: unsupported filter ${key}=${value}`);
    }
    const order = url.searchParams.get('order');
    if (order) {
      const [col, dir] = order.split('.');
      rows = [...rows].sort((a, b) => (a[col] < b[col] ? -1 : a[col] > b[col] ? 1 : 0) * (dir === 'desc' ? -1 : 1));
    }

    if (req.method === 'PATCH') {
      const patch = JSON.parse(body);
      for (const r of rows) Object.assign(r, patch);
      return new Response(null, { status: 204 });
    }

    const fields = parseSelect(url.searchParams.get('select') || '*');
    const result = rows.map((r) => project(db, path, r, fields));
    const single = (req.headers.get('accept') || '').includes('application/vnd.pgrst.object+json');
    if (single) {
      if (result.length !== 1) {
        return jsonRes(
          { code: 'PGRST116', details: `The result contains ${result.length} rows`, hint: null, message: 'JSON object requested, multiple (or no) rows returned' },
          406
        );
      }
      return jsonRes(result[0]);
    }
    return jsonRes(result);
  }

  /**
   * @param {RequestInfo | URL} input
   * @param {RequestInit} [init]
   */
  async function fetchImpl(input, init) {
    const req = new Request(input, init);
    const body = req.method === 'GET' || req.method === 'HEAD' ? '' : await req.clone().text();
    const url = new URL(req.url);
    calls.push({ method: req.method, url: req.url, headers: Object.fromEntries(req.headers), body });

    if (url.origin === SUPABASE_URL && url.pathname === '/auth/v1/.well-known/jwks.json') return jsonRes(supabaseJwks);
    if (url.origin === SUPABASE_URL) return postgrest(req, body);
    if (url.hostname === 'cloudflare-dns.com') {
      return jsonRes({ Answer: [{ type: 1, data: url.searchParams.get('name') === 'www.payfast.co.za' ? PAYFAST_IP : '10.0.0.1' }] });
    }
    if (url.hostname.endsWith('payfast.co.za') && url.pathname === '/eng/query/validate') {
      return new Response(options.validateReply ?? 'VALID');
    }
    if (url.hostname === 'api.resend.com') {
      const headers = Object.fromEntries(req.headers);
      resendRequests.push({ headers, body: JSON.parse(body) });
      const failure = options.resendFailures;
      if (failure && resendFailuresLeft > 0) {
        resendFailuresLeft--;
        if ('network' in failure) throw new TypeError('fetch failed (injected)');
        return jsonRes({ statusCode: failure.status, name: failure.name ?? 'internal_server_error', message: 'Injected failure for someone@example.com' }, failure.status);
      }
      const key = headers['idempotency-key'];
      if (key && idempotency.has(key)) return jsonRes({ id: idempotency.get(key) });
      emails.push(JSON.parse(body));
      const id = `email-${emails.length}`;
      if (key) idempotency.set(key, id);
      return jsonRes({ id });
    }
    if (url.hostname === ACCESS_TEAM_DOMAIN && url.pathname === '/cdn-cgi/access/certs') {
      return jsonRes(accessJwks);
    }
    throw new Error(`fake backend: unexpected fetch ${req.method} ${req.url}`);
  }

  return { db, calls, emails, resendRequests, fetch: fetchImpl };
}
