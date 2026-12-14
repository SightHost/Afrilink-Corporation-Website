// @ts-check
// In-memory stand-in for everything the Worker reaches over fetch():
// Supabase PostgREST (tables, embeds, filters, single(), RPCs), PayFast's
// validate postback, Cloudflare DNS-over-HTTPS and Resend. Each backend is a
// fresh copy of the seed, so the legacy router and the Hono app can be run
// against identical state. UUIDs are deterministic per backend for the same
// reason.

export const SUPABASE_URL = 'https://test-project.supabase.co';
export const PAYFAST_IP = '197.97.145.144';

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
  ASSETS: { fetch: async () => new Response('static asset', { status: 200, headers: { 'content-type': 'text/html' } }) },
};

export const IDS = {
  PENDING_ORDER: '11111111-1111-4111-8111-111111111111',
  PAID_ORDER: '22222222-2222-4222-8222-222222222222',
  PAID_TICKET: '33333333-3333-4333-8333-333333333333',
  UNPAID_ORDER_TICKET: '44444444-4444-4444-8444-444444444444',
  CANCEL_ORDER: '55555555-5555-4555-8555-555555555555',
  UNKNOWN: '99999999-9999-4999-8999-999999999999',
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
    ],
    tickets: [
      { id: IDS.PAID_TICKET, order_id: IDS.PAID_ORDER, checked_in_at: null, created_at: iso(-DAY) },
      { id: IDS.UNPAID_ORDER_TICKET, order_id: IDS.PENDING_ORDER, checked_in_at: null, created_at: iso(-DAY) },
    ],
  };
}

/** Relationships PostgREST would infer from the foreign keys. */
const RELATIONS = {
  events: { ticket_types: ['many', 'ticket_types', 'event_id'], event_media: ['many', 'event_media', 'event_id'] },
  ticket_types: { events: ['one', 'events', 'event_id'] },
  orders: { ticket_types: ['one', 'ticket_types', 'ticket_type_id'], tickets: ['many', 'tickets', 'order_id'] },
  tickets: { orders: ['one', 'orders', 'order_id'] },
};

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
 */
export function createBackend(options = {}) {
  const db = seed();
  let uuidCounter = 0;
  const uuid = () => `aaaaaaaa-0000-4000-8000-${String(++uuidCounter).padStart(12, '0')}`;
  /** @type {Array<{ method: string, url: string, headers: Record<string, string>, body: string }>} */
  const calls = [];
  /** @type {any[]} */
  const emails = [];

  /** @param {Request} req */
  async function postgrest(req, body) {
    const url = new URL(req.url);
    const path = url.pathname.replace(/^\/rest\/v1\//, '');

    if (path.startsWith('rpc/')) {
      const args = body ? JSON.parse(body) : {};
      const fn = path.slice(4);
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
        const issued = Array.from({ length: o.quantity }, () => ({ id: uuid(), order_id: o.id, checked_in_at: null, created_at: new Date().toISOString() }));
        db.tickets.push(...issued);
        return jsonRes(issued);
      }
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

    if (url.origin === SUPABASE_URL) return postgrest(req, body);
    if (url.hostname === 'cloudflare-dns.com') {
      return jsonRes({ Answer: [{ type: 1, data: url.searchParams.get('name') === 'www.payfast.co.za' ? PAYFAST_IP : '10.0.0.1' }] });
    }
    if (url.hostname.endsWith('payfast.co.za') && url.pathname === '/eng/query/validate') {
      return new Response(options.validateReply ?? 'VALID');
    }
    if (url.hostname === 'api.resend.com') {
      emails.push(JSON.parse(body));
      return jsonRes({ id: `email-${emails.length}` });
    }
    throw new Error(`fake backend: unexpected fetch ${req.method} ${req.url}`);
  }

  return { db, calls, emails, fetch: fetchImpl };
}
