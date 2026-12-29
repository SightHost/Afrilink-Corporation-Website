// @ts-check
// In-memory stand-in for everything the Worker reaches over fetch():
// Supabase PostgREST (tables, embeds, filters, single(), RPCs), PayFast's
// validate postback, Cloudflare DNS-over-HTTPS, Resend, the Cloudflare
// Access certs endpoint and the Supabase Auth JWKS endpoint. RPCs mirror the SQL functions in supabase/migrations
// (apply_payment issues tickets and enqueues one delegate-ticket row each;
// claim_outbox leases with the same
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
// (systemClient) see everything, as before. E02: create_checkout_order,
// submit_checkout_details, apply_payment, record_payment_notice,
// record_notice_result, raise_finance_alert and fail_order follow the E02
// migrations; ticket_availability is capacity - non-void tickets - live
// seat holds. Turnstile siteverify answers success unless the token is
// 'bad-token' (or options.turnstile says otherwise). E02 story 3:
// apply_payment issues one tax invoice (INV-NNNNNN from the `tax` counter)
// as a `documents` snapshot; pending_document_renders, record_document_stored
// and record_document_refused follow 20261217000000_e02_documents.sql;
// documents and document_renders read under can_read_document; and Supabase
// Storage (/storage/v1/object/...) is an in-memory map: uploads with
// x-upsert false refuse a second write, signed URLs follow the storage policy.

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
  TURNSTILE_SECRET_KEY: '1x0000000000000000000000000000000AA',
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
  // E02: one order line per seed order (the migration's backfill)
  LINE_PENDING: 'ffffffff-0000-4000-8000-000000000001',
  LINE_PAID: 'ffffffff-0000-4000-8000-000000000002',
  LINE_CANCEL: 'ffffffff-0000-4000-8000-000000000003',
  LINE_OFFICE: 'ffffffff-0000-4000-8000-000000000004',
};

/** A Turnstile token the fake siteverify accepts. */
export const TURNSTILE_TOKEN = 'XXXX.DUMMY.TOKEN.XXXX';

/** VAT inside a VAT-inclusive amount (vat_of in the E02 migration). */
export const vatOf = (/** @type {number} */ gross, bp = 1500) => Math.round((gross * bp) / (10000 + bp));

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
      { id: 11, event_id: 1, name: 'VIP', description: 'Front row', price_cents: 150000, capacity: 5, sales_end_at: null, sort_order: 2, sales_start_at: null, early_bird_price_cents: null, early_bird_ends_at: null },
      { id: 10, event_id: 1, name: 'General', description: null, price_cents: 35000, capacity: 100, sales_end_at: null, sort_order: 1, sales_start_at: null, early_bird_price_cents: null, early_bird_ends_at: null },
      { id: 12, event_id: 1, name: 'Early bird', description: null, price_cents: 25000, capacity: 50, sales_end_at: iso(-1 * DAY), sort_order: 0, sales_start_at: null, early_bird_price_cents: null, early_bird_ends_at: null },
      { id: 20, event_id: 2, name: 'General', description: null, price_cents: 10000, capacity: 10, sales_end_at: null, sort_order: 0, sales_start_at: null, early_bird_price_cents: null, early_bird_ends_at: null },
      { id: 30, event_id: 3, name: 'General', description: null, price_cents: 10000, capacity: 10, sales_end_at: null, sort_order: 0, sales_start_at: null, early_bird_price_cents: null, early_bird_ends_at: null },
      // E02: early-bird R 2 500,00 until 20 days out, then R 3 500,00
      { id: 13, event_id: 1, name: 'Delegate', description: null, price_cents: 350000, capacity: 10, sales_end_at: null, sort_order: 3, sales_start_at: null, early_bird_price_cents: 250000, early_bird_ends_at: iso(20 * DAY) },
      // E02: not on sale yet
      { id: 14, event_id: 1, name: 'Late release', description: null, price_cents: 50000, capacity: 10, sales_end_at: null, sort_order: 4, sales_start_at: iso(5 * DAY), early_bird_price_cents: null, early_bird_ends_at: null },
    ],
    event_media: [
      { id: 2, event_id: 2, url: 'https://cdn.test/b.jpg', caption: 'Second', sort_order: 2 },
      { id: 1, event_id: 2, url: 'https://cdn.test/a.jpg', caption: 'First', sort_order: 1 },
    ],
    orders: [
      { id: IDS.PENDING_ORDER, ticket_type_id: 10, quantity: 2, amount_cents: 70000, buyer_name: 'Thandi Nkosi', buyer_email: 'thandi@example.com', buyer_phone: null, status: 'pending', pf_payment_id: null, created_at: iso(-5 * 60 * 1000), paid_at: null, hold_expires_at: iso(25 * 60 * 1000), buyer_delegate_id: null, billing_address: null, buyer_vat_number: null },
      { id: IDS.PAID_ORDER, ticket_type_id: 10, quantity: 1, amount_cents: 35000, buyer_name: 'Sipho Dlamini', buyer_email: 'sipho@example.com', buyer_phone: '0820000000', status: 'paid', pf_payment_id: 'pf-1', created_at: iso(-DAY), paid_at: iso(-DAY), hold_expires_at: iso(-DAY + 30 * 60 * 1000), buyer_delegate_id: IDS.DELEGATE_RECORD, billing_address: null, buyer_vat_number: null },
      { id: IDS.CANCEL_ORDER, ticket_type_id: 11, quantity: 1, amount_cents: 150000, buyer_name: 'Lerato Molefe', buyer_email: 'lerato@example.com', buyer_phone: null, status: 'pending', pf_payment_id: null, created_at: iso(-60 * 1000), paid_at: null, hold_expires_at: iso(29 * 60 * 1000), buyer_delegate_id: null, billing_address: null, buyer_vat_number: null },
      { id: IDS.OFFICE_ORDER, ticket_type_id: 11, quantity: 3, amount_cents: 450000, buyer_name: 'Office Manager', buyer_email: 'office@example.com', buyer_phone: null, status: 'paid', pf_payment_id: 'pf-office', created_at: iso(-2 * DAY), paid_at: iso(-2 * DAY), hold_expires_at: iso(-2 * DAY + 30 * 60 * 1000), buyer_delegate_id: IDS.OFFICE_DELEGATE, billing_address: null, buyer_vat_number: null },
    ],
    /** @type {Array<{ id: string, order_id: string, checked_in_at: string | null, created_at: string, delegate_id: string | null, voided_at: string | null, order_line_id: string | null, ticket_type_id: number, gross_cents: number, vat_cents: number }>} */
    tickets: [
      { id: IDS.PAID_TICKET, order_id: IDS.PAID_ORDER, checked_in_at: null, created_at: iso(-DAY), delegate_id: null, voided_at: null, order_line_id: IDS.LINE_PAID, ticket_type_id: 10, gross_cents: 35000, vat_cents: vatOf(35000) },
      { id: IDS.UNPAID_ORDER_TICKET, order_id: IDS.PENDING_ORDER, checked_in_at: null, created_at: iso(-DAY), delegate_id: null, voided_at: null, order_line_id: IDS.LINE_PENDING, ticket_type_id: 10, gross_cents: 35000, vat_cents: vatOf(35000) },
      { id: IDS.NAMED_TICKET, order_id: IDS.OFFICE_ORDER, checked_in_at: iso(-60 * 60 * 1000), created_at: iso(-2 * DAY), delegate_id: IDS.DELEGATE_RECORD, voided_at: null, order_line_id: IDS.LINE_OFFICE, ticket_type_id: 11, gross_cents: 150000, vat_cents: vatOf(150000) },
      { id: IDS.VOID_TICKET, order_id: IDS.OFFICE_ORDER, checked_in_at: null, created_at: iso(-2 * DAY), delegate_id: IDS.DELEGATE_RECORD, voided_at: iso(-DAY), order_line_id: IDS.LINE_OFFICE, ticket_type_id: 11, gross_cents: 150000, vat_cents: vatOf(150000) },
      { id: IDS.OTHER_TICKET, order_id: IDS.OFFICE_ORDER, checked_in_at: null, created_at: iso(-2 * DAY), delegate_id: null, voided_at: null, order_line_id: IDS.LINE_OFFICE, ticket_type_id: 11, gross_cents: 150000, vat_cents: vatOf(150000) },
    ],
    // E02 backfill: one line per order; live holds for the pending orders
    order_lines: [
      { id: IDS.LINE_PENDING, order_id: IDS.PENDING_ORDER, ticket_type_id: 10, quantity: 2, unit_price_cents: 35000, line_total_cents: 70000, early_bird: false, created_at: iso(-5 * 60 * 1000) },
      { id: IDS.LINE_PAID, order_id: IDS.PAID_ORDER, ticket_type_id: 10, quantity: 1, unit_price_cents: 35000, line_total_cents: 35000, early_bird: false, created_at: iso(-DAY) },
      { id: IDS.LINE_CANCEL, order_id: IDS.CANCEL_ORDER, ticket_type_id: 11, quantity: 1, unit_price_cents: 150000, line_total_cents: 150000, early_bird: false, created_at: iso(-60 * 1000) },
      { id: IDS.LINE_OFFICE, order_id: IDS.OFFICE_ORDER, ticket_type_id: 11, quantity: 3, unit_price_cents: 150000, line_total_cents: 450000, early_bird: false, created_at: iso(-2 * DAY) },
    ],
    /** @type {Array<{ id: string, order_line_id: string, ticket_type_id: number, quantity: number, expires_at: string, released_at: string | null, created_at: string }>} */
    seat_holds: [
      { id: 'ffffffff-1111-4000-8000-000000000001', order_line_id: IDS.LINE_PENDING, ticket_type_id: 10, quantity: 2, expires_at: iso(25 * 60 * 1000), released_at: null, created_at: iso(-5 * 60 * 1000) },
      { id: 'ffffffff-1111-4000-8000-000000000003', order_line_id: IDS.LINE_CANCEL, ticket_type_id: 11, quantity: 1, expires_at: iso(29 * 60 * 1000), released_at: null, created_at: iso(-60 * 1000) },
    ],
    /** @type {Array<{ order_line_id: string, seat_no: number, delegate_id: string }>} */
    order_delegates: [],
    /** @type {any[]} */
    payments: [],
    /** @type {any[]} */
    payment_notices: [],
    /** @type {any[]} */
    consents: [],
    settings: [
      { key: 'individual_order_limit', value: 10, description: 'Most tickets one individual order may hold (OQ-11).', updated_at: iso(-DAY) },
      { key: 'card_hold_minutes', value: 30, description: 'Minutes a card checkout holds its seats.', updated_at: iso(-DAY) },
      { key: 'finance_alert_email', value: 'finance-alerts@example.invalid', description: 'PLACEHOLDER: finance mailbox.', updated_at: iso(-DAY) },
      { key: 'supplier_details', value: { legal_name: 'Afrilink Test (Pty) Ltd', vat_number: '4000000000', address: '1 Test Street\nSandton, 2196' }, description: 'Supplier details on tax invoices.', updated_at: iso(-DAY) },
    ],
    document_counters: [{ series: 'tax', last_number: 0 }],
    /** @type {Array<{ id: string, kind: string, number: string, order_id: string, payment_id: string | null, issued_at: string, vat_rate_bp: number, supplier: any, buyer: any, lines: any[], gross_cents: number, vat_cents: number }>} */
    documents: [],
    /** @type {Array<{ id: string, document_id: string, status: 'stored' | 'refused', storage_path: string | null, size_bytes: number | null, missing: string[], recorded_at: string }>} */
    document_renders: [],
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
  orders: { ticket_types: ['one', 'ticket_types', 'ticket_type_id'], tickets: ['many', 'tickets', 'order_id'], order_lines: ['many', 'order_lines', 'order_id'] },
  order_lines: { ticket_types: ['one', 'ticket_types', 'ticket_type_id'] },
  tickets: { orders: ['one', 'orders', 'order_id'], delegates: ['one', 'delegates', 'delegate_id'], ticket_types: ['one', 'ticket_types', 'ticket_type_id'] },
  document_renders: { documents: ['one', 'documents', 'document_id'] },
};

/**
 * can_read_document() as the SQL defines it (E02 documents migration):
 * finance, the event team, or the caller's linked delegate bought the order.
 * @param {ReturnType<typeof seed>} db
 * @param {string | null} uid
 * @param {string} documentId
 */
export function fakeCanReadDocument(db, uid, documentId) {
  if (!uid) return false;
  if (fakeHasRole(db, uid, 'finance') || fakeHasRole(db, uid, 'event_team')) return true;
  const doc = db.documents.find((r) => r.id === documentId);
  const o = doc ? db.orders.find((r) => r.id === doc.order_id) : null;
  const d = db.delegates.find((r) => r.user_id === uid);
  return Boolean(o && d && (o.buyer_delegate_id === d.id || o.buyer_email === d.email));
}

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
    const tt = db.ticket_types.find((r) => r.id === t.ticket_type_id);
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
      name = name.trim().replace(/!.*$/, ''); // FK hint: rel!constraint_name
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
 * @param {{ status: number, message: string }} [options.rpcError] force create_checkout_order to fail
 * @param {'fail' | 'down'} [options.turnstile] siteverify says no / is unavailable
 * @param {boolean} [options.dnsDown] DNS-over-HTTPS answers 502
 * @param {boolean} [options.validateDown] the validate postback fails at the network
 * @param {boolean} [options.failNoticeCapture] record_payment_notice fails
 * @param {{ count: number, status: number, name?: string } | { network: true, count: number }} [options.resendFailures]
 *   the first `count` Resend sends fail with `status` (or a network error)
 * @param {string} [options.failRpcOnce] the next call of this RPC fails once with a 500
 * @param {number} [options.storageUploadFailures] the first N Storage uploads fail with a 500
 */
export function createBackend(options = {}) {
  const db = seed();
  let resendFailuresLeft = options.resendFailures?.count ?? 0;
  let failRpcOnce = options.failRpcOnce ?? null;
  let storageUploadFailuresLeft = options.storageUploadFailures ?? 0;
  /** Supabase Storage: "<bucket>/<path>" -> bytes */
  const storage = new Map();
  /** every upload attempt Storage accepted or refused: { key, upsert, status } */
  /** @type {Array<{ key: string, upsert: string | null, status: number }>} */
  const storageUploads = [];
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
  /** @type {Array<Record<string, string>>} */
  const turnstileRequests = [];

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

  // ---- E02 helpers (mirror supabase/migrations/20261216*_e02_*.sql) ----
  const setting = (/** @type {string} */ key) => db.settings.find((r) => r.key === key)?.value;

  /** available_seats(): capacity - non-void tickets - live holds, floor 0 */
  function availableSeats(/** @type {number} */ ttId) {
    const tt = db.ticket_types.find((t) => t.id === ttId);
    if (!tt) return 0;
    const issued = db.tickets.filter((t) => t.ticket_type_id === ttId && !t.voided_at).length;
    const held = db.seat_holds
      .filter((h) => h.ticket_type_id === ttId && !h.released_at && Date.parse(h.expires_at) > Date.now())
      .reduce((n, h) => n + h.quantity, 0);
    return Math.max(tt.capacity - issued - held, 0);
  }

  /** release_order_holds() */
  function releaseHolds(/** @type {string} */ orderId) {
    const lineIds = db.order_lines.filter((l) => l.order_id === orderId).map((l) => l.id);
    for (const h of db.seat_holds) if (lineIds.includes(h.order_line_id) && !h.released_at) h.released_at = nowIso();
  }

  /** find_or_create_delegate() */
  function findOrCreateDelegate(/** @type {string} */ email, /** @type {string} */ first, /** @type {string} */ last, /** @type {string | null} */ phone) {
    const key = email.trim().toLowerCase();
    const hit = db.delegates.find((d) => d.email === key);
    if (hit) return hit.id;
    const row = {
      id: uuid(), email: key, first_name: blankToNull(first), last_name: blankToNull(last), phone: blankToNull(phone),
      job_title: null, company: null, user_id: null, linked_at: null, created_at: nowIso(), updated_at: nowIso(),
    };
    db.delegates.push(row);
    return row.id;
  }

  const CHECKOUT_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const nameOk = (/** @type {unknown} */ v) => typeof v === 'string' && v.trim().length >= 1 && v.trim().length <= 100;
  const emailOk = (/** @type {unknown} */ v) => typeof v === 'string' && v.trim().length <= 200 && CHECKOUT_EMAIL_RE.test(v.trim().toLowerCase());
  const isIntText = (/** @type {unknown} */ v, digits = 18) => typeof v === 'number' && Number.isInteger(v) && v >= 0 && String(v).length <= digits;

  /** create_checkout_order(p_lines, p_replaces_order_id) */
  function createCheckoutOrder(/** @type {any} */ lines, /** @type {string | null | undefined} */ replacesOrderId) {
    if (!Array.isArray(lines) || lines.length === 0) throw new Error('INVALID_LINES');
    const seen = new Set();
    let total = 0;
    for (const l of lines) {
      if (!l || typeof l !== 'object' || !isIntText(l.ticket_type_id) || !isIntText(l.quantity, 6) || l.quantity < 1 || seen.has(l.ticket_type_id)) {
        throw new Error('INVALID_LINES');
      }
      seen.add(l.ticket_type_id);
      total += l.quantity;
    }
    if (total > Number(setting('individual_order_limit'))) throw new Error('ORDER_LIMIT');
    // Review loop 1 (A): the buyer's replaced pending order is expired and its seats released first
    const replaced = replacesOrderId ? db.orders.find((r) => r.id === replacesOrderId && r.status === 'pending') : undefined;
    if (replaced) {
      replaced.status = 'expired';
      releaseHolds(replaced.id);
    }
    const types = [...seen].sort((a, b) => a - b).map((id) => db.ticket_types.find((t) => t.id === id));
    if (types.some((t) => !t)) throw new Error('TICKET_TYPE_NOT_FOUND');
    let eventId = null;
    for (const tt of types) {
      const ev = db.events.find((e) => e.id === tt.event_id);
      if (!ev?.published) throw new Error('EVENT_NOT_AVAILABLE');
      if (eventId === null) eventId = ev.id;
      else if (eventId !== ev.id) throw new Error('MIXED_EVENTS');
    }
    const now = Date.now();
    for (const tt of types) {
      const ev = db.events.find((e) => e.id === tt.event_id);
      if (tt.sales_start_at && now < Date.parse(tt.sales_start_at)) throw new Error('SALES_NOT_OPEN');
      if (now >= Date.parse(tt.sales_end_at || ev.starts_at)) throw new Error('SALES_CLOSED');
    }
    for (const tt of types) {
      if (availableSeats(tt.id) < lines.find((/** @type {any} */ l) => l.ticket_type_id === tt.id).quantity) throw new Error('SOLD_OUT');
    }
    const holdExpiresAt = new Date(now + Number(setting('card_hold_minutes')) * MIN).toISOString();
    const order = {
      id: uuid(), ticket_type_id: lines.length === 1 ? lines[0].ticket_type_id : null, quantity: total, amount_cents: 0,
      buyer_name: null, buyer_email: null, buyer_phone: null, status: 'pending', pf_payment_id: null,
      created_at: nowIso(), paid_at: null, hold_expires_at: holdExpiresAt, buyer_delegate_id: null,
    };
    db.orders.push(order);
    let vat = 0;
    const outLines = [];
    for (const l of lines) {
      const tt = db.ticket_types.find((t) => t.id === l.ticket_type_id);
      const earlyBird = tt.early_bird_price_cents != null && now < Date.parse(tt.early_bird_ends_at);
      const unit = earlyBird ? tt.early_bird_price_cents : tt.price_cents;
      const line = { id: uuid(), order_id: order.id, ticket_type_id: tt.id, quantity: l.quantity, unit_price_cents: unit, line_total_cents: unit * l.quantity, early_bird: earlyBird, created_at: nowIso() };
      db.order_lines.push(line);
      db.seat_holds.push({ id: uuid(), order_line_id: line.id, ticket_type_id: tt.id, quantity: l.quantity, expires_at: holdExpiresAt, released_at: null, created_at: nowIso() });
      order.amount_cents += line.line_total_cents;
      vat += l.quantity * vatOf(unit);
      outLines.push({ ticket_type_id: tt.id, name: tt.name, quantity: l.quantity, unit_price_cents: unit, line_total_cents: line.line_total_cents, early_bird: earlyBird });
    }
    const ev = db.events.find((e) => e.id === eventId);
    return { order_id: order.id, hold_expires_at: holdExpiresAt, amount_cents: order.amount_cents, vat_cents: vat, event: { slug: ev.slug, title: ev.title }, lines: outLines };
  }

  /** submit_checkout_details(order, buyer, delegates, consent) */
  function submitCheckoutDetails(/** @type {any} */ a) {
    const o = db.orders.find((r) => r.id === a.p_order_id);
    if (!o) throw new Error('ORDER_NOT_FOUND');
    if (o.status !== 'pending') throw new Error('ORDER_NOT_PENDING');
    if (!o.hold_expires_at || Date.parse(o.hold_expires_at) <= Date.now()) throw new Error('HOLD_EXPIRED');
    const b = a.p_buyer;
    const phone = blankToNull(b?.phone);
    if (!b || typeof b !== 'object' || !nameOk(b.first_name) || !nameOk(b.last_name) || !emailOk(b.email) || (phone !== null && !PHONE_RE.test(phone))) {
      throw new Error('INVALID_CHECKOUT_DETAILS');
    }
    // Billing details for the tax invoice (E02-REQ-40, 41)
    let billing = null;
    const ba = b.billing_address;
    if (ba !== null && ba !== undefined) {
      const line1 = typeof ba?.line1 === 'string' ? ba.line1.trim() : '';
      const line2 = blankToNull(ba?.line2);
      const city = typeof ba?.city === 'string' ? ba.city.trim() : '';
      const postal = typeof ba?.postal_code === 'string' ? ba.postal_code.trim() : '';
      if (typeof ba !== 'object' || line1.length < 1 || line1.length > 120 || (line2 ?? '').length > 120 || city.length < 1 || city.length > 80 || !/^[A-Za-z0-9 -]{3,12}$/.test(postal)) {
        throw new Error('INVALID_BILLING_DETAILS');
      }
      billing = { line1, ...(line2 ? { line2 } : {}), city, postal_code: postal };
    }
    const vatNo = typeof b.vat_number === 'string' ? b.vat_number.replace(/\s/g, '') || null : null;
    if (vatNo !== null && !/^4[0-9]{9}$/.test(vatNo)) throw new Error('INVALID_BILLING_DETAILS');
    if (o.amount_cents > 500000 && !billing) throw new Error('BILLING_ADDRESS_REQUIRED');
    const c = a.p_consent;
    if (!c || typeof c.given !== 'boolean' || !/^[a-z0-9._-]{1,60}$/.test(c.wording_version ?? '')) throw new Error('INVALID_CHECKOUT_DETAILS');
    const ds = a.p_delegates;
    if (!Array.isArray(ds) || ds.length === 0) throw new Error('INVALID_CHECKOUT_DETAILS');
    for (const d of ds) {
      if (!d || !isIntText(d.ticket_type_id) || !nameOk(d.first_name) || !nameOk(d.last_name) || !emailOk(d.email)) throw new Error('INVALID_CHECKOUT_DETAILS');
    }
    const lines = db.order_lines.filter((l) => l.order_id === o.id);
    const types = new Set([...lines.map((l) => l.ticket_type_id), ...ds.map((/** @type {any} */ d) => d.ticket_type_id)]);
    for (const t of types) {
      const want = lines.find((l) => l.ticket_type_id === t)?.quantity;
      if (want !== ds.filter((/** @type {any} */ d) => d.ticket_type_id === t).length) throw new Error('DELEGATE_COUNT');
    }
    const buyerId = findOrCreateDelegate(b.email, b.first_name, b.last_name, phone);
    Object.assign(o, { buyer_name: `${b.first_name.trim()} ${b.last_name.trim()}`, buyer_email: b.email.trim().toLowerCase(), buyer_phone: phone, buyer_delegate_id: buyerId, billing_address: billing, buyer_vat_number: vatNo });
    const lineIds = lines.map((l) => l.id);
    db.order_delegates = db.order_delegates.filter((od) => !lineIds.includes(od.order_line_id));
    for (const l of lines) {
      ds.filter((/** @type {any} */ d) => d.ticket_type_id === l.ticket_type_id).forEach((/** @type {any} */ d, i) => {
        db.order_delegates.push({ order_line_id: l.id, seat_no: i + 1, delegate_id: findOrCreateDelegate(d.email, d.first_name, d.last_name, null) });
      });
    }
    db.consents.push({ id: uuid(), delegate_id: buyerId, purpose: 'event_invitations', status: c.given ? 'given' : 'not_given', wording_version: c.wording_version, order_id: o.id, source: 'checkout', recorded_at: nowIso() });
    const first = db.ticket_types.find((t) => t.id === lines[0]?.ticket_type_id);
    return {
      order_id: o.id, amount_cents: o.amount_cents,
      buyer: { first_name: b.first_name.trim(), last_name: b.last_name.trim(), email: b.email.trim().toLowerCase() },
      event_title: db.events.find((e) => e.id === first?.event_id)?.title ?? null,
      lines: lines.map((l) => ({ name: db.ticket_types.find((t) => t.id === l.ticket_type_id)?.name, quantity: l.quantity })),
    };
  }

  /** apply_payment(order, method, source_ref, amount, fee, notice) */
  function applyPayment(/** @type {any} */ a) {
    const ref = String(a.p_source_ref ?? '').trim();
    if (!['payfast', 'eft'].includes(a.p_method) || !ref || !Number.isInteger(a.p_amount_cents) || a.p_amount_cents < 0 || (a.p_fee_cents ?? 0) < 0) {
      throw new Error('INVALID_PAYMENT');
    }
    const existing = db.payments.find((p) => p.method === a.p_method && p.source_ref === ref);
    if (existing) return existing.result;
    const o = db.orders.find((r) => r.id === a.p_order_id);
    if (!o) throw new Error('ORDER_NOT_FOUND');
    if (!['pending', 'expired'].includes(o.status)) throw new Error('ORDER_NOT_PAYABLE');
    if (a.p_amount_cents !== o.amount_cents) throw new Error('AMOUNT_MISMATCH');
    if (!o.buyer_email) throw new Error('ORDER_NOT_PAYABLE');
    const payment = { id: uuid(), order_id: o.id, method: a.p_method, source_ref: ref, amount_cents: a.p_amount_cents, fee_cents: a.p_fee_cents ?? 0, notice_id: a.p_notice_id ?? null, result: {}, confirmed_at: nowIso() };
    db.payments.push(payment);
    Object.assign(o, { status: 'paid', paid_at: nowIso(), pf_payment_id: a.p_method === 'payfast' ? ref : o.pf_payment_id });
    releaseHolds(o.id);
    const ticketIds = [];
    for (const l of db.order_lines.filter((x) => x.order_id === o.id)) {
      const tt = db.ticket_types.find((t) => t.id === l.ticket_type_id);
      const ev = db.events.find((e) => e.id === tt?.event_id);
      for (let seat = 1; seat <= l.quantity; seat++) {
        const od = db.order_delegates.find((x) => x.order_line_id === l.id && x.seat_no === seat);
        const d = od ? db.delegates.find((x) => x.id === od.delegate_id) : null;
        const t = { id: uuid(), order_id: o.id, checked_in_at: null, created_at: nowIso(), delegate_id: d?.id ?? null, voided_at: null, order_line_id: l.id, ticket_type_id: l.ticket_type_id, gross_cents: l.unit_price_cents, vat_cents: vatOf(l.unit_price_cents) };
        db.tickets.push(t);
        ticketIds.push(t.id);
        // A seat nobody was named for (pre-E02 order) emails the buyer
        const recipient = d?.email ?? o.buyer_email;
        if (recipient) {
          db.email_outbox.push({
            id: uuid(), template: 'delegate-ticket', recipient,
            data: {
              delegate: { first_name: d?.first_name ?? null, last_name: d?.last_name ?? null },
              event: { title: ev?.title, starts_at: ev?.starts_at, venue: ev?.venue, city: ev?.city },
              ticket_type: { name: tt?.name }, ticket: { id: t.id }, order: { id: o.id },
            },
            order_id: o.id, status: 'pending', attempts: 0, next_attempt_at: nowIso(), claimed_at: null,
            sent_at: null, provider_id: null, last_error: null, created_at: nowIso(), dedupe_key: null,
          });
        }
      }
    }
    payment.result = { order_id: o.id, payment_id: payment.id, status: 'paid', ticket_ids: ticketIds, invoice_id: issueTaxInvoice(o, payment.id) };
    return payment.result;
  }

  /** issue_tax_invoice(): the next `tax` number and the snapshot (one line per order line, summed from its tickets) */
  function issueTaxInvoice(/** @type {any} */ o, /** @type {string} */ paymentId) {
    const counter = db.document_counters.find((r) => r.series === 'tax');
    const n = ++/** @type {{ last_number: number }} */ (counter).last_number;
    const sup = /** @type {any} */ (setting('supplier_details')) ?? {};
    const addressLines = Array.isArray(sup.address_lines) ? sup.address_lines : blankToNull(sup.address) ? String(sup.address).trim().split(/\s*\n\s*/) : [];
    const lines = db.order_lines
      .filter((l) => l.order_id === o.id)
      .map((l) => {
        const tt = db.ticket_types.find((t) => t.id === l.ticket_type_id);
        const ev = db.events.find((e) => e.id === tt?.event_id);
        const ts = db.tickets.filter((t) => t.order_line_id === l.id && !t.voided_at);
        return {
          description: `${tt?.name} — ${ev?.title}`, quantity: ts.length, unit_gross_cents: l.unit_price_cents,
          gross_cents: ts.reduce((sum, t) => sum + t.gross_cents, 0), vat_cents: ts.reduce((sum, t) => sum + t.vat_cents, 0), vat_rate_bp: 1500,
        };
      })
      .filter((l) => l.quantity > 0);
    const ba = o.billing_address;
    const doc = {
      id: uuid(), kind: 'tax_invoice', number: `INV-${String(n).padStart(6, '0')}`, order_id: o.id, payment_id: paymentId, issued_at: nowIso(), vat_rate_bp: 1500,
      supplier: { legal_name: blankToNull(sup.legal_name), vat_number: blankToNull(sup.vat_number), address_lines: addressLines },
      buyer: {
        name: o.buyer_name, email: o.buyer_email,
        address_lines: ba ? [ba.line1, ba.line2, [ba.city, ba.postal_code].filter(Boolean).join(' ')].filter((v) => blankToNull(v)) : null,
        vat_number: o.buyer_vat_number ?? null, is_vat_vendor: o.buyer_vat_number != null,
      },
      lines, gross_cents: lines.reduce((sum, l) => sum + l.gross_cents, 0), vat_cents: lines.reduce((sum, l) => sum + l.vat_cents, 0),
    };
    db.documents.push(doc);
    return doc.id;
  }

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
    if (['order_lines', 'seat_holds', 'order_delegates', 'payments'].includes(table)) return uid && staff ? rows : [];
    if (table === 'consents') return fakeHasRole(db, uid, 'event_team') ? rows : [];
    if (table === 'documents') return rows.filter((r) => fakeCanReadDocument(db, uid, r.id));
    if (table === 'document_renders') return rows.filter((r) => fakeCanReadDocument(db, uid, r.document_id));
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
            const refused = db.document_renders.filter((r) => r.status === 'refused').map((r) => db.documents.find((d) => d.id === r.document_id)?.number).sort();
            return jsonRes({ ...outboxStatus(), refused_invoices: refused });
          }
          if (fn === 'can_read_document') return jsonRes(fakeCanReadDocument(db, who.uid, args.p_document_id));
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
      try {
        if (fn === 'create_checkout_order') {
          if (options.rpcError) return pgError(options.rpcError.status, options.rpcError.message, 'XX000');
          return jsonRes(createCheckoutOrder(args.p_lines, args.p_replaces_order_id));
        }
        if (fn === 'submit_checkout_details') return jsonRes(submitCheckoutDetails(args));
        if (fn === 'apply_payment') return jsonRes(applyPayment(args));
      } catch (err) {
        return pgError(400, /** @type {Error} */ (err).message);
      }
      if (fn === 'record_payment_notice') {
        if (options.failNoticeCapture) return pgError(500, 'could not write notice', 'XX000');
        const id = uuid();
        db.payment_notices.push({ id, provider: 'payfast', received_at: nowIso(), source_ip: blankToNull(args.p_source_ip), raw_body: args.p_raw_body ?? '', order_id: null, pf_payment_id: null, payment_status: null, checks: null, outcome: null, processed_at: null, payment_id: null });
        return jsonRes(id);
      }
      if (fn === 'record_notice_result') {
        const n = db.payment_notices.find((r) => r.id === args.p_notice_id);
        if (!n) return pgError(400, 'NOTICE_NOT_FOUND');
        Object.assign(n, {
          order_id: args.p_order_id ?? null, pf_payment_id: blankToNull(args.p_pf_payment_id), payment_status: blankToNull(args.p_payment_status),
          checks: args.p_checks ?? null, outcome: args.p_outcome, processed_at: nowIso(), payment_id: args.p_payment_id ?? null,
        });
        return new Response(null, { status: 204 });
      }
      if (fn === 'raise_finance_alert') {
        const key = `${args.p_kind}:${args.p_ref ?? ''}`;
        if (db.email_outbox.some((r) => r.dedupe_key === key)) return jsonRes(false);
        db.email_outbox.push({
          id: uuid(), template: 'finance-alert', recipient: setting('finance_alert_email'),
          data: { kind: args.p_kind, order_id: args.p_order_id ?? null, ...(args.p_data ?? {}) },
          order_id: args.p_order_id ?? null, status: 'pending', attempts: 0, next_attempt_at: nowIso(), claimed_at: null,
          sent_at: null, provider_id: null, last_error: null, created_at: nowIso(), dedupe_key: key,
        });
        return jsonRes(true);
      }
      if (fn === 'fail_order') {
        const o = db.orders.find((r) => r.id === args.p_order_id && r.status === 'pending');
        if (!o) return jsonRes(false);
        o.status = 'failed';
        releaseHolds(o.id);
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
      if (fn === 'pending_document_renders') {
        const limit = Math.min(Math.max(args.p_limit ?? 20, 1), 100);
        const pending = db.documents
          .filter((d) => d.kind === 'tax_invoice' && !db.document_renders.some((r) => r.document_id === d.id))
          .sort((a, b) => (a.issued_at < b.issued_at ? -1 : a.issued_at > b.issued_at ? 1 : a.number < b.number ? -1 : 1))
          .slice(0, limit);
        return jsonRes(pending.map((d) => ({ ...d })));
      }
      if (fn === 'record_document_stored') {
        const doc = db.documents.find((d) => d.id === args.p_document_id);
        if (!doc) return pgError(400, 'DOCUMENT_NOT_FOUND');
        const linkRe = new RegExp(`^/api/links/documents/${doc.id}\\?exp=[0-9]{1,12}&sig=[A-Za-z0-9_-]{20,100}$`);
        if (!/^[a-z_]+\/[A-Za-z0-9-]+\.pdf$/.test(args.p_storage_path ?? '') || !(args.p_size_bytes > 0) || !linkRe.test(args.p_link_path ?? '')) {
          return pgError(400, 'INVALID_DOCUMENT_RENDER');
        }
        if (db.document_renders.some((r) => r.document_id === doc.id)) return jsonRes(false);
        db.document_renders.push({ id: uuid(), document_id: doc.id, status: 'stored', storage_path: args.p_storage_path, size_bytes: args.p_size_bytes, missing: [], recorded_at: nowIso() });
        const key = `tax-invoice:${doc.id}`;
        if (doc.buyer?.email && !db.email_outbox.some((r) => r.dedupe_key === key)) {
          db.email_outbox.push({
            id: uuid(), template: 'tax-invoice', recipient: doc.buyer.email,
            data: {
              buyer: { name: doc.buyer.name },
              invoice: { id: doc.id, number: doc.number, gross_cents: doc.gross_cents, issued_at: doc.issued_at, size_bytes: args.p_size_bytes },
              order: { id: doc.order_id }, link_path: args.p_link_path,
            },
            order_id: doc.order_id, status: 'pending', attempts: 0, next_attempt_at: nowIso(), claimed_at: null,
            sent_at: null, provider_id: null, last_error: null, created_at: nowIso(), dedupe_key: key,
          });
        }
        return jsonRes(true);
      }
      if (fn === 'record_document_refused') {
        if (!db.documents.some((d) => d.id === args.p_document_id)) return pgError(400, 'DOCUMENT_NOT_FOUND');
        if (!Array.isArray(args.p_missing) || args.p_missing.length === 0) return pgError(400, 'INVALID_DOCUMENT_RENDER');
        if (db.document_renders.some((r) => r.document_id === args.p_document_id)) return jsonRes(false);
        db.document_renders.push({ id: uuid(), document_id: args.p_document_id, status: 'refused', storage_path: null, size_bytes: null, missing: args.p_missing, recorded_at: nowIso() });
        return jsonRes(true);
      }
      return pgError(404, `function ${fn} not found`, 'PGRST202');
    }

    if (options.failTables?.[path]) return pgError(500, `relation ${path} is broken`, 'XX000');

    let rows;
    if (path === 'ticket_availability') {
      if (who.kind !== 'system') return denied('table ticket_availability');
      rows = db.ticket_types.map((tt) => ({ ticket_type_id: tt.id, remaining: availableSeats(tt.id) }));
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

  const storageError = (/** @type {number} */ status, /** @type {string} */ statusCode, /** @type {string} */ error, /** @type {string} */ message) =>
    jsonRes({ statusCode, error, message }, status);

  /**
   * Supabase Storage object API: upload (POST, x-upsert), download (GET) and
   * signed URLs (POST object/sign). The secret key sees every object; a user
   * sees an object of the `documents` bucket only through the storage policy
   * (a stored render of a document they may read). No other role may write.
   * @param {Request} req
   */
  async function storageApi(req) {
    const url = new URL(req.url);
    const rest = decodeURIComponent(url.pathname.replace(/^\/storage\/v1\/object\//, ''));
    const who = caller(req);
    if (who.kind === 'none') return storageError(400, '401', 'Unauthorized', 'Invalid API key');
    const sign = rest.startsWith('sign/');
    const key = sign ? rest.slice(5) : rest;
    const [bucket, ...parts] = key.split('/');
    const path = parts.join('/');
    const mayRead =
      who.kind === 'system' ||
      (bucket === 'documents' && db.document_renders.some((r) => r.storage_path === path && fakeCanReadDocument(db, who.uid, r.document_id)));

    if (sign && req.method === 'POST') {
      if (!mayRead || !storage.has(key)) return storageError(400, '404', 'not_found', 'Object not found');
      const { expiresIn } = await req.json();
      return jsonRes({ signedURL: `/object/sign/${key}?token=fake-signed-${expiresIn}s` });
    }
    if (req.method === 'POST') {
      const upsert = req.headers.get('x-upsert');
      const done = (/** @type {number} */ status, /** @type {Response} */ res) => {
        storageUploads.push({ key, upsert, status });
        return res;
      };
      if (who.kind !== 'system') return done(403, storageError(400, '403', 'Unauthorized', 'new row violates row-level security policy'));
      if (storageUploadFailuresLeft > 0) {
        storageUploadFailuresLeft--;
        return done(500, storageError(500, '500', 'Internal', 'storage is unavailable (injected)'));
      }
      if (storage.has(key) && upsert !== 'true') return done(409, storageError(400, '409', 'Duplicate', 'The resource already exists'));
      storage.set(key, new Uint8Array(await req.arrayBuffer()));
      return done(200, jsonRes({ Key: key, Id: uuid() }));
    }
    if (req.method === 'GET') {
      if (!mayRead || !storage.has(key)) return storageError(400, '404', 'not_found', 'Object not found');
      return new Response(storage.get(key), { status: 200, headers: { 'content-type': 'application/pdf' } });
    }
    return storageError(400, '405', 'Method', 'unsupported in the fake');
  }

  /**
   * @param {RequestInfo | URL} input
   * @param {RequestInit} [init]
   */
  async function fetchImpl(input, init) {
    const req = new Request(input, init);
    const url = new URL(req.url);
    const isStorage = url.origin === SUPABASE_URL && url.pathname.startsWith('/storage/v1/');
    // Storage uploads are binary: their bodies are kept in `storage`, not in `calls`
    const body = req.method === 'GET' || req.method === 'HEAD' || isStorage ? '' : await req.clone().text();
    calls.push({ method: req.method, url: req.url, headers: Object.fromEntries(req.headers), body });
    if (isStorage) return storageApi(req);

    if (url.origin === SUPABASE_URL && url.pathname === '/auth/v1/.well-known/jwks.json') return jsonRes(supabaseJwks);
    if (url.origin === SUPABASE_URL) return postgrest(req, body);
    if (url.hostname === 'challenges.cloudflare.com' && url.pathname === '/turnstile/v0/siteverify') {
      const form = new URLSearchParams(body);
      turnstileRequests.push(Object.fromEntries(form));
      if (options.turnstile === 'down') return new Response('unavailable', { status: 503 });
      const ok = options.turnstile !== 'fail' && form.get('secret') === env.TURNSTILE_SECRET_KEY && form.get('response') !== 'bad-token';
      return jsonRes({ success: ok, 'error-codes': ok ? [] : ['invalid-input-response'] });
    }
    if (url.hostname === 'cloudflare-dns.com') {
      if (options.dnsDown) return new Response('down', { status: 502 });
      return jsonRes({ Answer: [{ type: 1, data: url.searchParams.get('name') === 'www.payfast.co.za' ? PAYFAST_IP : '10.0.0.1' }] });
    }
    if (url.hostname.endsWith('payfast.co.za') && url.pathname === '/eng/query/validate') {
      if (options.validateDown) throw new TypeError('fetch failed (injected)');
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

  return { db, calls, emails, resendRequests, turnstileRequests, storage, storageUploads, fetch: fetchImpl };
}
