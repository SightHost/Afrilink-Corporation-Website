// @ts-check
// Demo fixture set (docs/DEMO.md). Sample data only: invented people and
// companies, built the same way every time (seeded), so screenshots and
// walkthroughs repeat. createDemoData() returns a fresh, mutable copy; the
// store (store.js) keeps one per isolate and resets to a new copy.
//
// Conventions follow the real schema (AD-13, AD-17): money is integer cents
// including 15% VAT, times are ISO strings in SAST (+02:00), ticket ids are
// lower-case UUIDs (the QR value is AFRILINK-TICKET:<id>), event and ticket
// type ids are integers. Records use camelCase; store.js shapes the API DTOs.
//
// Page builders: add records here (and a selector in store.js) rather than
// in route code. Keep every name obviously fictional and every email on
// demo.afrilink or example.com, never a real address.

/** The fixed "now" the relative fixture times hang off is the store's creation time. */

export const DEMO_DOMAIN = 'demo.afrilink';
export const VAT_RATE_PERCENT = 15;

/** VAT inside a VAT-inclusive amount, rounded to the cent (AD-13). */
export const vatOf = (/** @type {number} */ grossCents) => Math.round((grossCents * VAT_RATE_PERCENT) / (100 + VAT_RATE_PERCENT));

// ---------------------------------------------------------------------------
// Deterministic helpers
// ---------------------------------------------------------------------------

/** mulberry32: a small seeded PRNG. */
export function seeded(seed = 20270317) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A v4-shaped, lower-case UUID from a PRNG. */
export function uuidFrom(/** @type {() => number} */ rand) {
  const hex = () => Math.floor(rand() * 16).toString(16);
  const s = (/** @type {number} */ n) => Array.from({ length: n }, hex).join('');
  return `${s(8)}-${s(4)}-4${s(3)}-${'89ab'[Math.floor(rand() * 4)]}${s(3)}-${s(12)}`;
}

/** ISO time in SAST for a Date or ms value. */
export function sast(/** @type {number | Date} */ when) {
  const ms = typeof when === 'number' ? when : when.getTime();
  const d = new Date(ms + 2 * 60 * 60 * 1000);
  return `${d.toISOString().slice(0, 19)}+02:00`;
}

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

// ---------------------------------------------------------------------------
// Fixed ids the tests, docs and page builders can rely on
// ---------------------------------------------------------------------------

export const DEMO_EVENT_ID = 27; // Afrilink Africa Investment Summit 2027 (upcoming)
export const PAST_EVENT_ID = 26; // the 2026 edition (archive)
export const DRAFT_EVENT_ID = 28; // Botswana forum, not published

export const DEMO_USERS = {
  delegate: { id: 'd0000000-0000-4000-8000-000000000001', email: `delegate@${DEMO_DOMAIN}`, firstName: 'Thandi', lastName: 'Mokoena' },
  booker: { id: 'd0000000-0000-4000-8000-000000000002', email: `booker@${DEMO_DOMAIN}`, firstName: 'Pieter', lastName: 'van Wyk' },
  events: { id: 'd0000000-0000-4000-8000-000000000003', email: `events@${DEMO_DOMAIN}`, firstName: 'Naledi', lastName: 'Dlamini' },
  finance: { id: 'd0000000-0000-4000-8000-000000000004', email: `finance@${DEMO_DOMAIN}`, firstName: 'Ayesha', lastName: 'Patel' },
  checkin: { id: 'd0000000-0000-4000-8000-000000000005', email: `checkin@${DEMO_DOMAIN}`, firstName: 'Sipho', lastName: 'Ndlovu' },
  admin: { id: 'd0000000-0000-4000-8000-000000000006', email: `admin@${DEMO_DOMAIN}`, firstName: 'Kagiso', lastName: 'Molefe' },
};

/** What the sign-in page lists, in order. */
export const DEMO_ACCOUNTS = [
  { key: 'delegate', home: '/account/', email: DEMO_USERS.delegate.email, label: 'Delegate', description: 'Thandi Mokoena: tickets for the 2027 summit and the 2026 edition.' },
  { key: 'booker', home: '/account/', email: DEMO_USERS.booker.email, label: 'Company booker', description: 'Pieter van Wyk: 20 seats for Kalahari Platinum Mining, 6 not yet named.' },
  { key: 'events', home: '/admin/', email: DEMO_USERS.events.email, label: 'Event team', description: 'Naledi Dlamini: runs the summit in the organiser console.' },
  { key: 'finance', home: '/admin/', email: DEMO_USERS.finance.email, label: 'Finance', description: 'Ayesha Patel: payments, EFT matching, invoices and refunds.' },
  { key: 'checkin', home: '/checkin/', email: DEMO_USERS.checkin.email, label: 'Check-in staff', description: 'Sipho Ndlovu: scans tickets at the 2027 summit door.' },
  { key: 'admin', home: '/admin/', email: DEMO_USERS.admin.email, label: 'Admin', description: 'Kagiso Molefe: every console screen, users and the audit log.' },
];

const IMG = {
  hero: '/heroes/events-1920.webp',
  un: '/un-headquarters.webp',
  campus: '/gaborone-university.webp',
  mining: '/afrilink-mining-sa.webp',
  glass: '/assets/images/glass_building_hero.png',
  investments: '/heroes/investments-1920.webp',
  civils: '/afrilink-buildings-civils.webp',
  surveyors: '/botswana-surveyors.webp',
  botswana: '/afrilink-mg-botswana.webp',
};

const FIRST = ['Lerato', 'Johan', 'Nomvula', 'Kabelo', 'Anika', 'Themba', 'Zanele', 'Rajesh', 'Mpho', 'Chantelle', 'Bongani', 'Fatima', 'Tebogo', 'Marius', 'Precious', 'Lindiwe', 'Hendrik', 'Ntombi', 'Kgomotso', 'Yusuf', 'Refilwe', 'Andile', 'Carla', 'Musa', 'Palesa', 'Dineo', 'Gert', 'Sibusiso', 'Keabetswe', 'Priya', 'Tumelo', 'Amahle'];
const LAST = ['Nkosi', 'Botha', 'Mahlangu', 'Sithole', 'Pretorius', 'Mthembu', 'Naidoo', 'Khumalo', 'Venter', 'Molefe', 'Zulu', 'Govender', 'Maseko', 'du Plessis', 'Radebe', 'Mokoena', 'Coetzee', 'Ngcobo', 'Modise', 'Pillay', 'Tshabalala', 'Smit', 'Baloyi', 'Mabaso'];
const COMPANIES = ['Sandton Capital Advisors', 'Mpumalanga Energy Co-op', 'Karoo Solar Holdings', 'Gauteng Infrastructure Fund', 'Ubuntu Legal Inc.', 'Durban Port Logistics', 'Highveld Agritech', 'Cape Fintech Ventures', 'Limpopo Water Partners', 'Botho Advisory (Botswana)', 'Namib Minerals', 'Zambezi Trade Finance'];
const TITLES = ['Chief Executive Officer', 'Investment Analyst', 'Head of Strategy', 'Portfolio Manager', 'Chief Financial Officer', 'Business Development Manager', 'Director', 'Partner', 'Project Engineer', 'Head of Procurement', 'Economist'];

// ---------------------------------------------------------------------------
// The builder
// ---------------------------------------------------------------------------

/**
 * A fresh demo data set.
 * @param {number} [nowMs] the moment relative times (live holds, recent EFT lines) hang off
 */
export function createDemoData(nowMs = Date.now()) {
  const rand = seeded();
  const pick = (/** @type {any[]} */ list) => list[Math.floor(rand() * list.length)];
  const uuid = () => uuidFrom(rand);

  // ---- Events and ticket types -----------------------------------------
  const events = [
    {
      id: PAST_EVENT_ID,
      slug: 'africa-investment-summit-2026',
      title: 'Afrilink Africa Investment Summit 2026',
      summary: 'Two days on mining, infrastructure and capital across Southern Africa.',
      description:
        'The 2026 summit brought 180 investors, project owners and public-sector leaders to Sandton for panels on critical minerals, regional power and blended finance, with site briefings from Afrilink portfolio companies.',
      venue: 'Sandton Convention Centre',
      city: 'Sandton, Johannesburg',
      startsAt: '2026-03-18T08:00:00+02:00',
      endsAt: '2026-03-19T17:00:00+02:00',
      coverImageUrl: IMG.hero,
      featured: false,
      published: true,
      createdAt: '2025-09-01T09:00:00+02:00',
      media: [
        { url: IMG.hero, caption: 'Opening plenary, day one' },
        { url: IMG.un, caption: 'Keynote: Africa in the global capital markets' },
        { url: IMG.mining, caption: 'Critical minerals panel' },
        { url: IMG.investments, caption: 'Investor roundtables' },
        { url: IMG.civils, caption: 'Infrastructure project showcase' },
        { url: IMG.campus, caption: 'Skills and human capital session' },
      ],
    },
    {
      id: DEMO_EVENT_ID,
      slug: 'africa-investment-summit-2027',
      title: 'Afrilink Africa Investment Summit 2027',
      summary: 'Capital, minerals and infrastructure: two days with the people building Southern Africa.',
      description:
        'The annual Afrilink summit returns to Sandton. Panels on critical minerals, energy transition and cross-border infrastructure; investor roundtables; and a networking dinner for VIP and investor pass holders. All prices include 15% VAT.',
      venue: 'Sandton Convention Centre',
      city: 'Sandton, Johannesburg',
      startsAt: '2027-03-17T08:00:00+02:00',
      endsAt: '2027-03-18T17:30:00+02:00',
      coverImageUrl: IMG.glass,
      featured: true,
      published: true,
      createdAt: '2026-08-15T10:30:00+02:00',
      media: [],
    },
    {
      id: DRAFT_EVENT_ID,
      slug: 'botswana-investment-forum-2027',
      title: 'Afrilink Botswana Investment Forum 2027',
      summary: 'A one-day forum in Gaborone on mining services and diversification.',
      description: 'Draft: dates, venue and ticket types still being confirmed with partners.',
      venue: 'Gaborone International Convention Centre',
      city: 'Gaborone, Botswana',
      startsAt: '2027-08-12T08:30:00+02:00',
      endsAt: '2027-08-12T17:00:00+02:00',
      coverImageUrl: IMG.botswana,
      featured: false,
      published: false,
      createdAt: '2026-11-20T14:00:00+02:00',
      media: [],
    },
  ];

  const ticketTypes = [
    // 2026 edition
    { id: 261, eventId: PAST_EVENT_ID, name: 'Standard delegate', description: 'Both days, lunches and the exhibition.', priceCents: 845000, capacity: 200, salesStartAt: '2025-10-01T09:00:00+02:00', salesEndAt: '2026-03-17T23:59:00+02:00', earlyBirdPriceCents: null, earlyBirdEndsAt: null, sortOrder: 1 },
    { id: 262, eventId: PAST_EVENT_ID, name: 'VIP delegate', description: 'Standard, plus the speakers’ dinner and reserved seating.', priceCents: 1350000, capacity: 40, salesStartAt: '2025-10-01T09:00:00+02:00', salesEndAt: '2026-03-17T23:59:00+02:00', earlyBirdPriceCents: null, earlyBirdEndsAt: null, sortOrder: 2 },
    // 2027 summit
    { id: 271, eventId: DEMO_EVENT_ID, name: 'Early bird', description: 'Both days at the early-bird price, until 31 January 2027 or sold out.', priceCents: 690000, capacity: 45, salesStartAt: '2026-09-01T09:00:00+02:00', salesEndAt: '2027-01-31T23:59:00+02:00', earlyBirdPriceCents: null, earlyBirdEndsAt: null, sortOrder: 1 },
    { id: 272, eventId: DEMO_EVENT_ID, name: 'Standard delegate', description: 'Both days, lunches, refreshments and the exhibition.', priceCents: 895000, capacity: 220, salesStartAt: '2026-09-01T09:00:00+02:00', salesEndAt: '2027-03-16T23:59:00+02:00', earlyBirdPriceCents: null, earlyBirdEndsAt: null, sortOrder: 2 },
    { id: 273, eventId: DEMO_EVENT_ID, name: 'VIP delegate', description: 'Standard, plus the networking dinner, reserved plenary seating and the VIP lounge.', priceCents: 1450000, capacity: 40, salesStartAt: '2026-09-01T09:00:00+02:00', salesEndAt: '2027-03-16T23:59:00+02:00', earlyBirdPriceCents: null, earlyBirdEndsAt: null, sortOrder: 3 },
    { id: 274, eventId: DEMO_EVENT_ID, name: 'Investor pass', description: 'VIP, plus pre-booked one-to-one meetings with project owners.', priceCents: 1995000, capacity: 25, salesStartAt: '2026-10-01T09:00:00+02:00', salesEndAt: '2027-03-10T23:59:00+02:00', earlyBirdPriceCents: null, earlyBirdEndsAt: null, sortOrder: 4 },
    // Botswana forum (draft): ready to publish in the demo
    { id: 281, eventId: DRAFT_EVENT_ID, name: 'Forum delegate', description: 'The full forum day, lunch and the exhibition.', priceCents: 395000, capacity: 150, salesStartAt: '2027-01-15T09:00:00+02:00', salesEndAt: '2027-08-11T23:59:00+02:00', earlyBirdPriceCents: 325000, earlyBirdEndsAt: '2027-04-30T23:59:00+02:00', sortOrder: 1 },
    { id: 282, eventId: DRAFT_EVENT_ID, name: 'Partner pass', description: 'Forum delegate, plus the partners’ breakfast and reserved seating.', priceCents: 650000, capacity: 30, salesStartAt: '2027-01-15T09:00:00+02:00', salesEndAt: '2027-08-11T23:59:00+02:00', earlyBirdPriceCents: null, earlyBirdEndsAt: null, sortOrder: 2 },
  ];
  const typeById = new Map(ticketTypes.map((t) => [t.id, t]));

  // ---- Users ------------------------------------------------------------
  const U = DEMO_USERS;
  const users = [
    { ...U.delegate, roles: [{ role: 'delegate', eventId: null }], createdAt: '2025-11-03T10:12:00+02:00', lastSignInAt: sast(nowMs - 3 * DAY) },
    { ...U.booker, roles: [{ role: 'company_booker', eventId: null }, { role: 'delegate', eventId: null }], createdAt: '2026-10-14T08:40:00+02:00', lastSignInAt: sast(nowMs - 1 * DAY) },
    { ...U.events, roles: [{ role: 'event_team', eventId: null }], createdAt: '2025-08-01T09:00:00+02:00', lastSignInAt: sast(nowMs - 2 * HOUR) },
    { ...U.finance, roles: [{ role: 'finance', eventId: null }], createdAt: '2025-08-01T09:05:00+02:00', lastSignInAt: sast(nowMs - 5 * HOUR) },
    { ...U.checkin, roles: [{ role: 'checkin_staff', eventId: DEMO_EVENT_ID }], createdAt: '2026-12-01T11:00:00+02:00', lastSignInAt: sast(nowMs - 6 * DAY) },
    { ...U.admin, roles: [{ role: 'admin', eventId: null }], createdAt: '2025-07-15T08:00:00+02:00', lastSignInAt: sast(nowMs - 30 * MIN) },
  ];

  // ---- Companies --------------------------------------------------------
  const companies = [
    { id: 'c0000000-0000-4000-8000-000000000001', name: 'Kalahari Platinum Mining (Pty) Ltd', registrationNumber: '2011/004512/07', vatNumber: '4810234567', billingEmail: `accounts@kalahari-platinum.${DEMO_DOMAIN}`, address: '14 Rivonia Road, Sandhurst, Sandton, 2196', bookerUserId: U.booker.id, createdAt: '2026-10-14T08:45:00+02:00' },
    { id: 'c0000000-0000-4000-8000-000000000002', name: 'Ubuntu Infrastructure Partners', registrationNumber: '2018/221904/07', vatNumber: '4290876543', billingEmail: `finance@ubuntu-infra.${DEMO_DOMAIN}`, address: '3 Dock Road, V&A Waterfront, Cape Town, 8001', bookerUserId: null, createdAt: '2026-11-02T13:20:00+02:00' },
    { id: 'c0000000-0000-4000-8000-000000000003', name: 'Limpopo Agri Holdings', registrationNumber: '2015/118340/07', vatNumber: '4470011223', billingEmail: `ap@limpopo-agri.${DEMO_DOMAIN}`, address: '22 Grobler Street, Polokwane, 0699', bookerUserId: null, createdAt: '2026-11-18T09:10:00+02:00' },
  ];

  // ---- Delegates ----------------------------------------------------------
  /** @type {any[]} */
  const delegates = [];
  const delegateByEmail = new Map();
  /**
   * @param {{ firstName: string, lastName: string, email?: string, company?: string | null, jobTitle?: string | null, userId?: string | null, consent?: string, phone?: string | null }} p
   */
  const addDelegate = (p) => {
    const email = (p.email ?? `${p.firstName}.${p.lastName}`.toLowerCase().replace(/[^a-z.]/g, '') + '@example.com').toLowerCase();
    const found = delegateByEmail.get(email);
    if (found) return found;
    const d = {
      id: uuid(),
      firstName: p.firstName,
      lastName: p.lastName,
      email,
      phone: p.phone === undefined ? `08${Math.floor(rand() * 4) + 2} ${String(Math.floor(rand() * 900) + 100)} ${String(Math.floor(rand() * 9000) + 1000)}` : p.phone,
      jobTitle: p.jobTitle === undefined ? pick(TITLES) : p.jobTitle,
      company: p.company === undefined ? pick(COMPANIES) : p.company,
      userId: p.userId ?? null,
      consent: p.consent ?? (rand() < 0.7 ? 'given' : 'not_given'),
      anonymised: false,
      createdAt: '2025-10-01T09:00:00+02:00',
    };
    delegates.push(d);
    delegateByEmail.set(email, d);
    return d;
  };

  const thandi = addDelegate({ firstName: 'Thandi', lastName: 'Mokoena', email: U.delegate.email, company: 'Sandton Capital Advisors', jobTitle: 'Investment Analyst', userId: U.delegate.id, consent: 'given', phone: '082 555 0142' });
  const pieter = addDelegate({ firstName: 'Pieter', lastName: 'van Wyk', email: U.booker.email, company: 'Kalahari Platinum Mining (Pty) Ltd', jobTitle: 'Head of Procurement', userId: U.booker.id, consent: 'given', phone: '083 410 2277' });
  const lebo = addDelegate({ firstName: 'Lebo', lastName: 'Mahlangu', email: 'lebo.mahlangu@example.com', company: 'Sandton Capital Advisors', jobTitle: 'Associate' });

  // ---- Orders, tickets, documents, payments ------------------------------
  /** @type {any[]} */ const orders = [];
  /** @type {any[]} */ const tickets = [];
  /** @type {any[]} */ const documents = [];
  /** @type {any[]} */ const payments = [];
  const orderSeq = { [PAST_EVENT_ID]: 0, [DEMO_EVENT_ID]: 0 };
  let invoiceSeq = 101;
  let creditSeq = 7;
  let proformaSeq = 27;
  const year = (/** @type {number} */ eventId) => (eventId === PAST_EVENT_ID ? 2026 : 2027);

  /**
   * @param {object} o
   * @param {number} o.eventId
   * @param {Array<{ ticketTypeId: number, delegates: Array<any | null> }>} o.lines null = unassigned seat
   * @param {{ firstName: string, lastName: string, email: string, phone?: string | null }} o.buyer
   * @param {string} o.status paid | pending | on_hold | refunded | partially_refunded | awaiting_eft | expired | failed
   * @param {string} o.createdAt
   * @param {'card' | 'eft'} [o.channel]
   * @param {string | null} [o.companyId]
   * @param {object} [o.extra]
   */
  const addOrder = ({ eventId, lines, buyer, status, createdAt, channel = 'card', companyId = null, extra = {} }) => {
    orderSeq[eventId] += 1;
    const id = uuid();
    const orderLines = lines.map((l) => ({ ticketTypeId: l.ticketTypeId, quantity: l.delegates.length, unitPriceCents: /** @type {any} */ (typeById.get(l.ticketTypeId)).priceCents }));
    const amountCents = orderLines.reduce((s, l) => s + l.quantity * l.unitPriceCents, 0);
    const paidLike = ['paid', 'refunded', 'partially_refunded', 'on_hold'].includes(status);
    const paidAt = paidLike && status !== 'on_hold' ? sast(Date.parse(createdAt) + (channel === 'eft' ? 3 * DAY : 4 * MIN)) : null;
    const order = {
      id,
      number: `AFR-${year(eventId)}-${String(orderSeq[eventId]).padStart(4, '0')}`,
      eventId,
      kind: companyId ? 'company' : 'individual',
      companyId,
      bookingId: null,
      buyer: { phone: null, ...buyer },
      status,
      channel,
      lines: orderLines,
      quantity: orderLines.reduce((s, l) => s + l.quantity, 0),
      amountCents,
      vatCents: vatOf(amountCents),
      refundedCents: 0,
      createdAt,
      paidAt,
      holdExpiresAt: null,
      holdReason: null,
      ...extra,
    };
    orders.push(order);

    const ticketsIssued = ['paid', 'refunded', 'partially_refunded'].includes(status);
    if (ticketsIssued) {
      for (const l of lines) {
        for (const d of l.delegates) {
          tickets.push({
            id: uuid(),
            orderId: id,
            eventId,
            ticketTypeId: l.ticketTypeId,
            delegateId: d ? d.id : null,
            state: status === 'refunded' ? 'void' : 'active',
            checkedInAt: null,
            issuedAt: paidAt,
            voidedAt: status === 'refunded' ? sast(Date.parse(/** @type {string} */ (paidAt)) + 12 * DAY) : null,
          });
        }
      }
      documents.push({ id: uuid(), number: `AFR-INV-${String(invoiceSeq++).padStart(6, '0')}`, kind: 'tax_invoice', orderId: id, amountCents, vatCents: vatOf(amountCents), issuedAt: paidAt, recipient: companyId ? companies.find((c) => c.id === companyId)?.name : `${buyer.firstName} ${buyer.lastName}` });
      payments.push({
        id: uuid(),
        orderId: id,
        method: channel === 'eft' ? 'eft' : 'payfast',
        amountCents,
        feeCents: channel === 'eft' ? 0 : Math.round(amountCents * 0.035) + 200,
        reference: channel === 'eft' ? `AFR ${order.number}` : `PF-${1840000 + Math.floor(rand() * 90000)}`,
        status: 'applied',
        receivedAt: paidAt,
        matchedBy: channel === 'eft' ? U.finance.id : null,
        notes: null,
      });
    }
    if (channel === 'eft') {
      documents.push({ id: uuid(), number: `AFR-PF-${String(proformaSeq++).padStart(6, '0')}`, kind: 'pro_forma', orderId: id, amountCents, vatCents: vatOf(amountCents), issuedAt: createdAt, recipient: companies.find((c) => c.id === companyId)?.name ?? `${buyer.firstName} ${buyer.lastName}` });
    }
    return order;
  };

  const person = () => {
    const firstName = pick(FIRST);
    const lastName = pick(LAST);
    return addDelegate({ firstName, lastName });
  };
  const buyerOf = (/** @type {any} */ d) => ({ firstName: d.firstName, lastName: d.lastName, email: d.email, phone: d.phone });

  // -- 2026 edition: paid orders, all attended but two
  const pastAttendees = [];
  {
    const o = addOrder({ eventId: PAST_EVENT_ID, lines: [{ ticketTypeId: 261, delegates: [thandi] }], buyer: buyerOf(thandi), status: 'paid', createdAt: '2026-01-22T10:15:00+02:00' });
    pastAttendees.push(o);
  }
  for (let i = 0; i < 14; i++) {
    const a = person();
    const extra = rand() < 0.35 ? [person()] : [];
    const tt = rand() < 0.2 ? 262 : 261;
    const month = String(1 + Math.floor(rand() * 2)).padStart(2, '0');
    const day = String(5 + Math.floor(rand() * 20)).padStart(2, '0');
    pastAttendees.push(addOrder({ eventId: PAST_EVENT_ID, lines: [{ ticketTypeId: tt, delegates: [a, ...extra] }], buyer: buyerOf(a), status: 'paid', createdAt: `2026-${month}-${day}T${String(8 + Math.floor(rand() * 9)).padStart(2, '0')}:${String(Math.floor(rand() * 60)).padStart(2, '0')}:00+02:00` }));
  }

  // -- 2027 summit: Thandi buys VIP for herself and a colleague
  const thandiOrder = addOrder({ eventId: DEMO_EVENT_ID, lines: [{ ticketTypeId: 273, delegates: [thandi, lebo] }], buyer: buyerOf(thandi), status: 'paid', createdAt: '2026-11-04T09:12:00+02:00' });

  // -- Individual orders (mostly paid)
  const individual = [];
  for (let i = 0; i < 30; i++) {
    const a = person();
    const n = rand() < 0.7 ? 1 : rand() < 0.7 ? 2 : 3;
    const others = Array.from({ length: n - 1 }, person);
    const r = rand();
    const tt = r < 0.45 ? 271 : r < 0.8 ? 272 : r < 0.93 ? 273 : 274;
    const created = Date.parse('2026-09-03T09:00:00+02:00') + Math.floor(rand() * 95) * DAY + Math.floor(rand() * 10 * HOUR);
    individual.push(addOrder({ eventId: DEMO_EVENT_ID, lines: [{ ticketTypeId: tt, delegates: [a, ...others] }], buyer: buyerOf(a), status: 'paid', createdAt: sast(Math.min(created, nowMs - 2 * DAY)) }));
  }

  // -- Pending card payments: seats held for 30 minutes
  const pendA = person();
  addOrder({ eventId: DEMO_EVENT_ID, lines: [{ ticketTypeId: 272, delegates: [pendA, person()] }], buyer: buyerOf(pendA), status: 'pending', createdAt: sast(nowMs - 8 * MIN), extra: { holdExpiresAt: sast(nowMs + 22 * MIN) } });
  const pendB = person();
  addOrder({ eventId: DEMO_EVENT_ID, lines: [{ ticketTypeId: 274, delegates: [pendB] }], buyer: buyerOf(pendB), status: 'pending', createdAt: sast(nowMs - 3 * MIN), extra: { holdExpiresAt: sast(nowMs + 27 * MIN) } });

  // -- On hold: paid amount does not match (doubtful payment, E02 story 4)
  const holdA = person();
  const onHold = addOrder({
    eventId: DEMO_EVENT_ID,
    lines: [{ ticketTypeId: 271, delegates: [holdA] }],
    buyer: buyerOf(holdA),
    status: 'on_hold',
    createdAt: sast(nowMs - 2 * DAY),
    extra: { holdReason: 'PayFast reported R 6 500,00; the order total is R 6 900,00.', pendingDelegates: [{ ticketTypeId: 271, delegateId: holdA.id }] },
  });
  payments.push({ id: uuid(), orderId: onHold.id, method: 'payfast', amountCents: 650000, feeCents: 22950, reference: 'PF-1918822', status: 'held', receivedAt: sast(nowMs - 2 * DAY + 5 * MIN), matchedBy: null, notes: 'Amount differs from the order total; held for finance.' });

  // -- Refunded (full) and partially refunded
  const refA = person();
  const refundedOrder = addOrder({ eventId: DEMO_EVENT_ID, lines: [{ ticketTypeId: 272, delegates: [refA] }], buyer: buyerOf(refA), status: 'refunded', createdAt: '2026-10-02T11:30:00+02:00', extra: { refundedCents: 895000 } });
  const refB = person();
  const partialOrder = addOrder({ eventId: DEMO_EVENT_ID, lines: [{ ticketTypeId: 271, delegates: [refB, person()] }], buyer: buyerOf(refB), status: 'partially_refunded', createdAt: '2026-10-19T15:05:00+02:00', extra: { refundedCents: 690000 } });
  // void the second ticket of the partial refund
  const partialTickets = tickets.filter((t) => t.orderId === partialOrder.id);
  partialTickets[1].state = 'void';
  partialTickets[1].voidedAt = '2026-11-09T10:00:00+02:00';

  // -- Expired and failed card attempts
  const expA = person();
  addOrder({ eventId: DEMO_EVENT_ID, lines: [{ ticketTypeId: 273, delegates: [expA] }], buyer: buyerOf(expA), status: 'expired', createdAt: sast(nowMs - 4 * DAY), extra: { holdExpiresAt: sast(nowMs - 4 * DAY + 30 * MIN) } });
  const failA = person();
  addOrder({ eventId: DEMO_EVENT_ID, lines: [{ ticketTypeId: 272, delegates: [failA] }], buyer: buyerOf(failA), status: 'failed', createdAt: sast(nowMs - 6 * DAY) });

  // ---- Company bookings ---------------------------------------------------
  /** @type {any[]} */ const bookings = [];
  // Kalahari Platinum: 20 Standard seats, paid by EFT; 14 named (Pieter is one), 6 unassigned
  const kalahariNamed = [pieter, ...Array.from({ length: 13 }, () => {
    const d = person();
    d.company = 'Kalahari Platinum Mining (Pty) Ltd';
    return d;
  })];
  const kalahariOrder = addOrder({
    eventId: DEMO_EVENT_ID,
    lines: [{ ticketTypeId: 272, delegates: [...kalahariNamed, null, null, null, null, null, null] }],
    buyer: { firstName: 'Pieter', lastName: 'van Wyk', email: U.booker.email, phone: '083 410 2277' },
    status: 'paid',
    channel: 'eft',
    companyId: companies[0].id,
    createdAt: '2026-10-14T09:30:00+02:00',
  });
  bookings.push({ id: 'b0000000-0000-4000-8000-000000000001', reference: 'CB-2027-0001', companyId: companies[0].id, eventId: DEMO_EVENT_ID, orderId: kalahariOrder.id, bookerUserId: U.booker.id, seats: 20, status: 'paid', createdAt: kalahariOrder.createdAt, namingDeadline: '2027-03-10T23:59:00+02:00' });
  kalahariOrder.bookingId = bookings[0].id;

  // Ubuntu Infrastructure: 8 VIP seats on a pro-forma, EFT not yet received
  const ubuntuBuyer = { firstName: 'Zodwa', lastName: 'Mthethwa', email: `zodwa.mthethwa@ubuntu-infra.${DEMO_DOMAIN}`, phone: '021 555 0198' };
  const ubuntuOrder = addOrder({
    eventId: DEMO_EVENT_ID,
    lines: [{ ticketTypeId: 273, delegates: Array.from({ length: 8 }, () => null) }],
    buyer: ubuntuBuyer,
    status: 'awaiting_eft',
    channel: 'eft',
    companyId: companies[1].id,
    createdAt: sast(nowMs - 5 * DAY),
    extra: { holdExpiresAt: sast(nowMs + 9 * DAY), holdReason: 'Seats held for 14 days while the EFT clears.' },
  });
  bookings.push({ id: 'b0000000-0000-4000-8000-000000000002', reference: 'CB-2027-0002', companyId: companies[1].id, eventId: DEMO_EVENT_ID, orderId: ubuntuOrder.id, bookerUserId: null, seats: 8, status: 'awaiting_eft', createdAt: ubuntuOrder.createdAt, namingDeadline: '2027-03-10T23:59:00+02:00' });
  ubuntuOrder.bookingId = bookings[1].id;

  // Limpopo Agri: 5 Early bird seats paid by card, all named
  const limpopoNamed = Array.from({ length: 5 }, () => {
    const d = person();
    d.company = 'Limpopo Agri Holdings';
    return d;
  });
  const limpopoOrder = addOrder({
    eventId: DEMO_EVENT_ID,
    lines: [{ ticketTypeId: 271, delegates: limpopoNamed }],
    buyer: buyerOf(limpopoNamed[0]),
    status: 'paid',
    companyId: companies[2].id,
    createdAt: '2026-11-18T09:40:00+02:00',
  });
  bookings.push({ id: 'b0000000-0000-4000-8000-000000000003', reference: 'CB-2027-0003', companyId: companies[2].id, eventId: DEMO_EVENT_ID, orderId: limpopoOrder.id, bookerUserId: null, seats: 5, status: 'paid', createdAt: limpopoOrder.createdAt, namingDeadline: '2027-03-10T23:59:00+02:00' });
  limpopoOrder.bookingId = bookings[2].id;

  // ---- EFT lines waiting to be matched ------------------------------------
  payments.push(
    { id: uuid(), orderId: null, method: 'eft', amountCents: ubuntuOrder.amountCents, feeCents: 0, reference: 'UBUNTU INFRA AFR-PF-000028', status: 'unmatched', receivedAt: sast(nowMs - 1 * DAY - 3 * HOUR), matchedBy: null, notes: 'Bank statement line, FNB business account.' },
    { id: uuid(), orderId: null, method: 'eft', amountCents: 1790000, feeCents: 0, reference: 'MAGWAZA CONSULTING SUMMIT', status: 'unmatched', receivedAt: sast(nowMs - 2 * DAY - 7 * HOUR), matchedBy: null, notes: 'No order reference on the payment.' },
    { id: uuid(), orderId: null, method: 'eft', amountCents: 345000, feeCents: 0, reference: 'AFR-2027-0019 PART', status: 'unmatched', receivedAt: sast(nowMs - 9 * HOUR), matchedBy: null, notes: 'Part payment; the order total is higher.' }
  );

  // ---- Refunds and credit notes --------------------------------------------
  const refundedTicket = tickets.find((t) => t.orderId === refundedOrder.id);
  const cnFull = { id: uuid(), number: `AFR-CN-${String(creditSeq++).padStart(6, '0')}`, kind: 'credit_note', orderId: refundedOrder.id, amountCents: 895000, vatCents: vatOf(895000), issuedAt: '2026-10-14T10:00:00+02:00', recipient: `${refA.firstName} ${refA.lastName}` };
  const cnPart = { id: uuid(), number: `AFR-CN-${String(creditSeq++).padStart(6, '0')}`, kind: 'credit_note', orderId: partialOrder.id, amountCents: 690000, vatCents: vatOf(690000), issuedAt: '2026-11-09T10:00:00+02:00', recipient: `${refB.firstName} ${refB.lastName}` };
  documents.push(cnFull, cnPart);
  const someoneElse = individual[4];
  const anotherOne = individual[9];
  const refunds = [
    { id: uuid(), orderId: refundedOrder.id, ticketIds: refundedTicket ? [refundedTicket.id] : [], requestedByEmail: refA.email, reason: 'Travel budget withdrawn by my employer.', amountCents: 895000, status: 'refunded', requestedAt: '2026-10-10T16:20:00+02:00', decidedAt: '2026-10-13T09:00:00+02:00', decidedBy: U.finance.id, creditNoteId: cnFull.id },
    { id: uuid(), orderId: partialOrder.id, ticketIds: [partialTickets[1].id], requestedByEmail: refB.email, reason: 'My colleague can no longer attend.', amountCents: 690000, status: 'refunded', requestedAt: '2026-11-05T12:00:00+02:00', decidedAt: '2026-11-08T15:30:00+02:00', decidedBy: U.finance.id, creditNoteId: cnPart.id },
    { id: uuid(), orderId: someoneElse.id, ticketIds: tickets.filter((t) => t.orderId === someoneElse.id).map((t) => t.id), requestedByEmail: someoneElse.buyer.email, reason: 'Clash with a board meeting on 17 March.', amountCents: someoneElse.amountCents, status: 'requested', requestedAt: sast(nowMs - 20 * HOUR), decidedAt: null, decidedBy: null, creditNoteId: null },
    { id: uuid(), orderId: anotherOne.id, ticketIds: tickets.filter((t) => t.orderId === anotherOne.id).map((t) => t.id).slice(0, 1), requestedByEmail: anotherOne.buyer.email, reason: 'Bought the wrong ticket type.', amountCents: anotherOne.lines[0].unitPriceCents, status: 'declined', requestedAt: '2026-11-25T08:45:00+02:00', decidedAt: '2026-11-26T11:10:00+02:00', decidedBy: U.finance.id, creditNoteId: null, decisionNote: 'Offered a ticket-type change instead (no refund under the policy after 20 November).' },
  ];

  // ---- Check-ins: the 2026 edition ----------------------------------------
  /** @type {any[]} */ const checkins = [];
  const pastTickets = tickets.filter((t) => t.eventId === PAST_EVENT_ID);
  pastTickets.forEach((t, i) => {
    if (i % 9 === 8) return; // a few no-shows
    const day1 = Date.parse('2026-03-18T07:20:00+02:00');
    const at = sast(day1 + Math.floor(rand() * 110) * MIN);
    t.state = 'checked_in';
    t.checkedInAt = at;
    checkins.push({ id: uuid(), ticketId: t.id, eventId: PAST_EVENT_ID, at, byUserId: U.events.id, result: 'admitted', gate: i % 2 ? 'North entrance' : 'Main entrance' });
  });
  // One refused second scan, as the door would log it
  const twice = pastTickets[0];
  checkins.push({ id: uuid(), ticketId: twice.id, eventId: PAST_EVENT_ID, at: sast(Date.parse(twice.checkedInAt) + 47 * MIN), byUserId: U.events.id, result: 'refused_already_in', gate: 'Main entrance' });

  // ---- Audit log --------------------------------------------------------------
  const audit = [
    { at: '2026-08-15T10:30:00+02:00', actorUserId: U.events.id, action: 'event_created', entity: 'event', entityId: String(DEMO_EVENT_ID), summary: 'Created "Afrilink Africa Investment Summit 2027".' },
    { at: '2026-08-15T11:05:00+02:00', actorUserId: U.events.id, action: 'ticket_types_saved', entity: 'event', entityId: String(DEMO_EVENT_ID), summary: 'Saved 4 ticket types (Early bird, Standard delegate, VIP delegate, Investor pass).' },
    { at: '2026-09-01T09:00:00+02:00', actorUserId: U.events.id, action: 'event_published', entity: 'event', entityId: String(DEMO_EVENT_ID), summary: 'Published the 2027 summit; sales opened.' },
    { at: '2026-10-14T09:30:00+02:00', actorUserId: U.booker.id, action: 'company_booking_created', entity: 'booking', entityId: 'CB-2027-0001', summary: 'Kalahari Platinum Mining booked 20 Standard seats (pro-forma AFR-PF-000027).' },
    { at: '2026-10-17T10:12:00+02:00', actorUserId: U.finance.id, action: 'eft_matched', entity: 'order', entityId: kalahariOrder.number, summary: 'Matched an EFT of R 179 000,00 to the Kalahari Platinum booking; 20 tickets issued.' },
    { at: '2026-10-13T09:00:00+02:00', actorUserId: U.finance.id, action: 'refund_approved', entity: 'refund', entityId: refunds[0].id, summary: `Refunded R 8 950,00 on ${refundedOrder.number}; credit note ${cnFull.number}.` },
    { at: '2026-11-08T15:30:00+02:00', actorUserId: U.finance.id, action: 'refund_approved', entity: 'refund', entityId: refunds[1].id, summary: `Refunded one Early bird ticket (R 6 900,00) on ${partialOrder.number}; credit note ${cnPart.number}.` },
    { at: '2026-11-20T14:00:00+02:00', actorUserId: U.events.id, action: 'event_created', entity: 'event', entityId: String(DRAFT_EVENT_ID), summary: 'Created the draft "Afrilink Botswana Investment Forum 2027".' },
    { at: '2026-11-26T11:10:00+02:00', actorUserId: U.finance.id, action: 'refund_declined', entity: 'refund', entityId: refunds[3].id, summary: `Declined a refund on ${anotherOne.number}; offered a ticket-type change.` },
    { at: '2026-12-01T11:00:00+02:00', actorUserId: U.admin.id, action: 'role_granted', entity: 'user', entityId: U.checkin.id, summary: 'Granted checkin_staff for the 2027 summit to checkin@demo.afrilink.' },
    { at: '2026-12-02T08:30:00+02:00', actorUserId: U.booker.id, action: 'delegate_assigned', entity: 'booking', entityId: 'CB-2027-0001', summary: 'Named 3 more delegates on the Kalahari Platinum booking (14 of 20 named).' },
    { at: sast(nowMs - 2 * DAY), actorUserId: null, action: 'payment_held', entity: 'order', entityId: onHold.number, summary: 'PayFast amount R 6 500,00 differs from the order total R 6 900,00; order held for finance.' },
    { at: sast(nowMs - 5 * DAY), actorUserId: null, action: 'proforma_issued', entity: 'order', entityId: ubuntuOrder.number, summary: 'Pro-forma AFR-PF-000028 issued to Ubuntu Infrastructure Partners for 8 VIP seats.' },
    { at: sast(nowMs - 20 * HOUR), actorUserId: null, action: 'refund_requested', entity: 'refund', entityId: refunds[2].id, summary: `Refund requested on ${someoneElse.number}.` },
    { at: sast(nowMs - 3 * DAY), actorUserId: U.delegate.id, action: 'details_saved', entity: 'delegate', entityId: thandi.id, summary: 'Delegate updated their own details (phone, job title).' },
    { at: sast(nowMs - 30 * MIN), actorUserId: U.admin.id, action: 'signed_in', entity: 'user', entityId: U.admin.id, summary: 'Signed in to the organiser console.' },
  ]
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
    .map((e, i) => ({ id: i + 1, ...e }));

  // ---- Promo codes (E06 promo codes tab) ------------------------------------
  const promoCodes = [
    { id: 'p0000000-0000-4000-8000-000000000001', eventId: DEMO_EVENT_ID, code: 'SPEAKER100', description: 'Complimentary pass for confirmed speakers.', discountType: 'percent', discountValue: 100, ticketTypeIds: [272, 273], maxUses: 30, used: 12, validFrom: '2026-09-01T00:00:00+02:00', validTo: '2027-03-10T23:59:00+02:00', active: true, createdAt: '2026-08-20T10:00:00+02:00' },
    { id: 'p0000000-0000-4000-8000-000000000002', eventId: DEMO_EVENT_ID, code: 'ALUMNI2026', description: 'Returning delegates from the 2026 summit.', discountType: 'percent', discountValue: 15, ticketTypeIds: [272], maxUses: 120, used: 37, validFrom: '2026-09-01T00:00:00+02:00', validTo: '2027-01-31T23:59:00+02:00', active: true, createdAt: '2026-08-28T15:30:00+02:00' },
    { id: 'p0000000-0000-4000-8000-000000000003', eventId: DEMO_EVENT_ID, code: 'MEDIA', description: 'Accredited media.', discountType: 'amount', discountValue: 895000, ticketTypeIds: [272], maxUses: 15, used: 15, validFrom: '2026-10-01T00:00:00+02:00', validTo: '2027-03-16T23:59:00+02:00', active: true, createdAt: '2026-09-30T09:00:00+02:00' },
    { id: 'p0000000-0000-4000-8000-000000000004', eventId: DEMO_EVENT_ID, code: 'LAUNCHWEEK', description: 'Launch-week offer, first seven days of sales.', discountType: 'percent', discountValue: 10, ticketTypeIds: [272, 273, 274], maxUses: null, used: 22, validFrom: '2026-09-01T00:00:00+02:00', validTo: '2026-09-07T23:59:00+02:00', active: false, createdAt: '2026-08-25T11:00:00+02:00' },
  ];

  // ---- Invitations (E07: emails to past delegates who gave consent) -------
  const invitations = [
    { id: 'i0000000-0000-4000-8000-000000000001', eventId: DEMO_EVENT_ID, subject: 'Save the date: Afrilink Africa Investment Summit 2027', audience: 'past_delegates', recipients: 0, status: 'sent', sentAt: '2026-09-02T10:00:00+02:00', createdBy: U.events.id, createdAt: '2026-09-01T16:00:00+02:00', message: 'The summit returns to Sandton on 17–18 March 2027. Early-bird tickets are on sale until 31 January.' },
    { id: 'i0000000-0000-4000-8000-000000000002', eventId: DEMO_EVENT_ID, subject: 'Early-bird prices end on 31 January', audience: 'all_consented', recipients: 0, status: 'sent', sentAt: '2026-12-01T09:00:00+02:00', createdBy: U.events.id, createdAt: '2026-11-30T14:20:00+02:00', message: 'A reminder that early-bird tickets for the 2027 summit close on 31 January 2027 at 23:59 SAST.' },
    { id: 'i0000000-0000-4000-8000-000000000003', eventId: DEMO_EVENT_ID, subject: 'Programme announced: critical minerals and energy transition', audience: 'all_consented', recipients: 0, status: 'draft', sentAt: null, createdBy: U.events.id, createdAt: sast(nowMs - 1 * DAY), message: 'The first speakers and panels for the 2027 summit are confirmed. See the programme and book your seat.' },
  ];

  // ---- Ops status (outbox + heartbeat) ----------------------------------------
  const ops = { pending: 2, stalePending: 0, oldestPendingAt: sast(nowMs - 40 * 1000), failed: 0, lastBeatAt: sast(nowMs - 40 * 1000) };

  // ---- Settings ------------------------------------------------------------------
  const settings = { individualOrderLimit: 10, holdMinutes: 30 };

  // Tie Thandi's 2027 order to her delegate history for the console
  void thandiOrder;

  return {
    createdAt: sast(nowMs),
    settings,
    events,
    ticketTypes,
    users,
    companies,
    delegates,
    orders,
    tickets,
    documents,
    payments,
    refunds,
    bookings,
    checkins,
    audit,
    promoCodes,
    invitations,
    ops,
    /** Seats held by pending demo checkouts: { orderId, ticketTypeId, quantity, expiresAt } */
    holds: [],
  };
}

/** @typedef {ReturnType<typeof createDemoData>} DemoData */
