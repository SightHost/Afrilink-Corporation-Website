# Client demo: the Conference Portal with sample data

The demo runs the real site and the real portal screens (sign-in, My Tickets,
checkout, console, check-in) on top of invented sample data. It needs no
Supabase project, PayFast account, email provider or Cloudflare login. Every
page shows a small **"Demo — sample data"** badge (bottom right), and every
response carries `X-Afrilink-Demo: sample-data`.

## Run it on this machine

```sh
npm install        # once
npm run demo       # builds the site, then wrangler dev --env demo on port 8790
```

Wait for `Ready on http://127.0.0.1:8790`, then open:

| Page | URL |
|---|---|
| Website and events | http://localhost:8790/events/ |
| Sign in | http://localhost:8790/account/sign-in |
| My Tickets | http://localhost:8790/account/ |
| Organiser console | http://localhost:8790/admin/ |
| Check-in | http://localhost:8790/checkin/ |

Another port: `node scripts/demo.mjs --port 8800`. Stop with Ctrl+C (the script
also stops Wrangler's `workerd` child, which on Windows otherwise keeps the
port and locks `node_modules`).

## Test logins

The sign-in page is the real one (email, then a 6-digit code). In the demo it
lists these accounts with a **Use this account** button; no email is sent and
the code is always **123456** (filled in for you). There is no Turnstile.

| Email | Role | Who |
|---|---|---|
| `delegate@demo.afrilink` | delegate | Thandi Mokoena: VIP tickets for herself and a colleague at the 2027 summit, a checked-in ticket from 2026 |
| `booker@demo.afrilink` | company_booker (+ delegate) | Pieter van Wyk: 20 Standard seats for Kalahari Platinum Mining, 14 named, 6 unassigned |
| `events@demo.afrilink` | event_team | Naledi Dlamini: the organiser console |
| `finance@demo.afrilink` | finance | Ayesha Patel: payments, EFT matching, invoices, refunds |
| `checkin@demo.afrilink` | checkin_staff (2027 summit only) | Sipho Ndlovu: the check-in app |
| `admin@demo.afrilink` | admin | Kagiso Molefe: everything, users, audit log, **Reset demo data** |

Without `?next=`, staff accounts land on their own app (`/admin/`, `/checkin/`).

## Buying a ticket in the demo

Events → *Afrilink Africa Investment Summit 2027* → choose tickets → name the
delegates → your details → **Pay with PayFast**. Instead of PayFast, a demo
payment page shows the order and total; **Approve payment** issues the tickets
and lands on the real success page with each delegate's ticket and QR code.
**Cancel** goes to the real "payment not completed" page (the hold stays, as
with PayFast). Buy with `delegate@demo.afrilink` as a delegate email and the
ticket also appears in that account's My Tickets.

## What is real and what is sample

| Real (the same code as production) | Sample / stand-in |
|---|---|
| All pages, the portal apps, the `src/ui` components, routing and app shells | All data: events, ticket types, orders, tickets, companies, delegates, payments, invoices, refunds, check-ins, users, audit log |
| The `/api` URLs and response shapes the apps call | Sign-in: demo accounts and a fixed code instead of Supabase Auth email codes |
| Error envelope, role gates in the apps | Sessions: an HS256 token signed by the Worker, valid only in demo mode |
| Checkout steps, hold timer, validation | PayFast: a demo approval page; no money moves, no ITN |
| | No Turnstile, no emails (no outbox, no cron), no PDFs, no Cloudflare Access on `/admin` |

Changes made during a demo (profile edits, purchases) live only in the memory
of the Worker instance that served them. A restart, a new isolate or **Reset
demo data** (console, admin only, or `POST /api/admin/demo/reset`) brings back
the starting set. The sample set is built the same way every time (seeded), so
order numbers and names repeat between runs. Money is integer cents including
15% VAT; times are SAST.

The 2027 summit's dates are fixed (17–18 March 2027); after that date it shows
as a past event. Update `worker/demo/fixtures.js` for later demos.

## Sharing it on workers.dev

Once Wrangler is logged in to the Cloudflare account (`npx wrangler login`):

```sh
npx wrangler deploy --env demo
```

This deploys a separate Worker, `afrilink-corporation-demo`, at
`https://afrilink-corporation-demo.<account-subdomain>.workers.dev`. It never
touches the staging or production Workers, has no routes or custom domains,
needs no secrets and runs no cron. Pages are sent with `noindex`.

On workers.dev requests can reach several Worker isolates. Each keeps its own
sample data, and by default its own session signing key, so a client may be
asked to sign in again now and then. To keep sessions valid across isolates,
set an optional secret of 32+ characters:

```sh
npx wrangler secret put DEMO_SIGNING_KEY --env demo
```

To take it down: `npx wrangler delete --env demo`.

## Safety

- Demo code runs only when `DEMO_MODE` is exactly `"1"` **and** the request
  host is not `afrilinkcorp.co.za` or any subdomain of it
  (`worker/demo/gate.js`). Otherwise `worker/index.js` behaves exactly as
  before.
- Only `env.demo` in `wrangler.jsonc` sets `DEMO_MODE`.
  `scripts/check-demo-mode.mjs` (part of `npm run guards`, tested by
  `npm run test:guards`) fails if the top level, staging or production set it,
  or if `env.demo` gains routes, custom domains, a production name, secrets or
  crons.
- The real `requireUser` accepts only ES256 tokens from the Supabase JWKS, so a
  demo session token is refused outside demo mode (tested).

## How it is built

- `worker/demo/gate.js`: the switch (`isDemoRequest`).
- `worker/demo/app.js`: a separate Hono app that `worker/index.js` hands every
  request to in demo mode. It answers the same `/api` URLs with the same
  response shapes, reusing the real contracts (`toTicketDto`, `ProfileBody`,
  `lib/checkout-contract.js`, `buildOpsStatus`, `roleAccess`), and serves the
  portal shells and static pages as in real mode, adding the badge.
- `worker/demo/store.js`: the in-memory data per isolate, the selectors that
  shape DTOs, and the demo writes.
- `worker/demo/fixtures.js`: the seeded sample set.
- `worker/demo/auth.js`: demo sign-in and sessions; `worker/demo/html.js`:
  the badge and the PayFast stand-in page.
- Browser: `/api/config` returns `demo: { code, accounts }`;
  `src/lib/auth/client.js` then uses `src/lib/auth/demoClient.js`, which has
  the same auth calls as supabase-js (`getSession`, `onAuthStateChange`,
  `signInWithOtp`, `verifyOtp`, `signOut`).

Why a separate router rather than a switch in each real handler: the real
routes are thin wrappers over Supabase functions and RLS. A fixture branch in
each would put demo code on every live path. The demo app keeps live code
unchanged and holds all demo logic in one folder.

## API surface for page builders

Build screens against these with `apiFetch` from `src/lib/api/client.js`. All
need a session (`Authorization: Bearer`); errors use the usual envelope
`{ error: { code, message } }`. List endpoints take `?q=` (text search),
`?limit=` (1–200, default 50), `?offset=` and the filters shown, and return
`{ items, total, limit, offset }`. Money is integer cents including VAT; times
are ISO strings in SAST.

In real mode the `/api/admin/*` reads below answer **501 NOT_IMPLEMENTED**
(`worker/routes/not-implemented.js`) until their epic adds the real route; the
others outside `/api/admin` are not registered in real mode (404).

### Console: `/api/admin/*` (event_team, finance, admin; else 403)

| Endpoint | Returns | Filters |
|---|---|---|
| `GET /api/admin/overview` | `{ events: [{ id, title, startsAt, status, stats }], todo: { eftToMatch, heldPayments, refundRequests, unassignedSeats, awaitingEft }, recentOrders, access }` | |
| `GET /api/admin/events` · `/events/:id` → `{ event }` | event: `id, slug, title, summary, description, venue, city, startsAt, endsAt, coverImageUrl, featured, published, status (draft/on_sale/past), media[{url, caption}], ticketTypes[{ id, name, description, priceCents, capacity, sold, held, remaining, salesStartAt, salesEndAt, sortOrder, … }], checkinStaff[{ userId, email, name }], stats{ capacity, sold, held, unassigned, checkedIn, revenueCents, orders }` | `status` |
| `GET /api/admin/orders` · `/orders/:id` (id or number) → `{ order }` | order: `id, number, status, kind (individual/company), channel (card/eft), event, company, bookingId, buyer{ name, email, phone }, quantity, lines[{ ticketTypeId, ticketType, quantity, unitPriceCents, lineTotalCents }], amountCents, vatCents, refundedCents, createdAt, paidAt, holdExpiresAt, holdReason`; detail adds `tickets, documents, payments, refunds` | `eventId, status, kind, channel` |
| `GET /api/admin/bookings` · `/bookings/:id` (id or reference) → `{ booking }` | `id, reference, status (paid/awaiting_eft), company{…}, event, booker, seats, named, unassigned, order, documents, namingDeadline, createdAt`; detail adds `tickets` | `eventId, status` |
| `GET /api/admin/payments` | `id, orderId, orderNumber, method (payfast/eft), status (applied/unmatched/held), amountCents, feeCents, reference, receivedAt, matchedBy, notes` | `status, method` |
| `GET /api/admin/invoices` | documents: `id, number, kind (tax_invoice/credit_note/pro_forma), orderId, recipient, amountCents, vatCents, issuedAt, pdfUrl (null in demo)` | `kind, orderId` |
| `GET /api/admin/refunds` | `id, orderId, orderNumber, ticketIds, requestedByEmail, reason, amountCents, status (requested/refunded/declined), requestedAt, decidedAt, decidedBy, decisionNote, creditNote` | `status` |
| `GET /api/admin/delegates` · `/delegates/:id` → `{ delegate }` | `id, name, firstName, lastName, email, phone, jobTitle, company, hasAccount, consent (given/not_given), anonymised, eventsCount, returning, createdAt`; detail adds `history[{ eventId, eventTitle, startsAt, ticketId, ticketType, attended, checkedInAt }]` | `eventId, consent, returning` |
| `GET /api/admin/attendance?eventId=27` | `{ event, tickets, checkedIn, unassigned, byTicketType[], records[{ id, at, result (admitted/refused_already_in), gate, ticketId, ticketType, delegate, scannedBy }] }` | `eventId` (default 27) |
| `GET /api/admin/users` (admin only) | `id, email, name, roles[{ role, eventId }], createdAt, lastSignInAt` | `role` |
| `GET /api/admin/audit` (admin only) | newest first: `id, at, actor{ userId, email, name }, action, entity, entityId, summary` | `entity, action` |
| `GET /api/admin/ops-status` (admin only) | as in real mode | |
| `POST /api/admin/demo/reset` (admin, demo only) | `{ reset: true }` | |

### Signed-in people

| Endpoint | Who | Returns |
|---|---|---|
| `GET /api/me`, `/api/me/tickets`, `/api/me/tickets/:id`, `GET/PUT /api/me/profile` | anyone | as in real mode |
| `GET /api/me/orders` | anyone | `{ items: [order detail], total }`, orders the caller bought |
| `GET /api/company/bookings` · `/company/bookings/:id` → `{ booking }` | company_booker | the caller's bookings (detail with tickets) |
| `GET /api/checkin/events` | checkin_staff (their event), event_team, admin | `{ items: [{ id, title, venue, city, startsAt, endsAt, tickets, checkedIn }] }` |
| `GET /api/checkin/events/:eventId/attendance` | same, for that event | as `/api/admin/attendance` |

### Fixed ids

Events: `27` the 2027 summit (on sale), `26` the 2026 edition (past, 6 archive
photos, check-ins), `28` the Botswana forum (draft). Ticket types: `271` Early
bird (few left), `272` Standard, `273` VIP, `274` Investor pass. User ids are in
`DEMO_USERS` in `worker/demo/fixtures.js`.

### Extending the demo for a new screen

1. Add sample records in `worker/demo/fixtures.js` (fictional names, emails on
   `demo.afrilink` or `example.com`; a test enforces this).
2. Add a selector or write in `worker/demo/store.js` that returns the DTO.
3. Add the route in `worker/demo/app.js`; for a new `/api/admin` read, add the
   path to `worker/routes/not-implemented.js` too, so real mode says 501.
4. Add a case to `worker/demo/demo.test.js`.
5. When the epic builds the real route, give it the same DTO and remove the
   501 stub.
