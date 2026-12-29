---
title: "Afrilink Conference Portal"
template: prd
label: "Initiative PRD"
version: 1.7.1
status: draft
created: "2026-12-08"
updated: "2026-12-29"
sources:
  - docs/EVENTS_SETUP.md
  - supabase/events-schema.sql
  - worker/index.js
  - worker/payfast.js
  - worker/email.js
  - src/views/EventsPage.jsx
  - src/components/BookingModal.jsx
  - src/views/TicketPage.jsx
  - _bmad-output/conference-portal/research/competitive-scan.md
  - _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md
  - _bmad-output/conference-portal/ux-system-conference-portal/ux-system-conference-portal.md
  - _bmad-output/conference-portal/tickets/epic-foundation/tickets/story-outbox-and-audit-log-plan.md
  - _bmad-output/conference-portal/tickets/epic-foundation/tickets/story-shared-component-library-plan.md
---
# Afrilink Conference Portal

## Table of Contents

- [Problem and users](#problem-and-users): who the portal serves and why Afrilink builds it
- [OKRs](#okrs): how the delivery is graded (`OKR-1`..`OKR-8`)
- [Scope and non-goals](#scope-and-non-goals): in now, later, never; what changes in the current system
- [Invariants](#invariants): rules every epic inherits (`INV-1`..`INV-17`)
- [Shared nouns and seams](#shared-nouns-and-seams): records, roles, order lifecycle, outside systems
- [Journeys](#journeys): end-to-end flows (`UJ-1`..`UJ-6`)
- [Capabilities Matrix](#capabilities-matrix): `CAP-N` to epics and OKRs
- [Epic map](#epic-map): the slices (`F0`, `E01`..`E08`) and what is saved for each
- [Deferred decisions and risks](#deferred-decisions-and-risks): open questions (`OQ-N`) and risks

## Problem and users

**Readers:** Afrilink stakeholders, the architect, and the coding agents who build the epics.

**Inputs:**
- the existing Events & Ticketing feature in this repo ([setup guide](../../../docs/EVENTS_SETUP.md))
- a [competitive scan of conference platforms](../research/competitive-scan.md)

**What this is:** a conference management portal that Afrilink uses to run its annual Afrilink events. It does five things:
- sells tickets through PayFast to individuals and to companies that buy in bulk
- issues a QR-code ticket for each delegate
- admits delegates at the venue and tracks who attended
- keeps a delegate database for future events
- feeds the history of previous events to the Afrilink main website

It runs on Supabase and Cloudflare Workers.

**The problem:** the current feature sells tickets, but Afrilink cannot run a conference with it:
- **Admin work:** all organiser work happens by hand in the Supabase dashboard.
- **Check-in:** there is no way to admit delegates at the door.
- **Delegate names:** every ticket in an order carries the buyer's name, not the delegate's.
- **Company bookings:** there is no company booking, invoicing or VAT handling.
- **Self-service:** delegates have no place to see their tickets or ask for a refund.
- **Future events:** delegate details are not kept in a form that supports inviting them back.

Afrilink has decided to build its own portal rather than use a commercial platform. Commercial platforms charge a percentage of every ticket (Quicket takes about 4.9%) or cost far more (Cvent, Bizzabo). [ASSUMPTION: their organiser terms limit or share the data relationship with delegates; this has not been checked against their terms.] On Afrilink's portal, delegates pay only the advertised ticket price: no booking fee, no service fee and no platform percentage. Afrilink absorbs PayFast's payment fees into the ticket price and owns the delegate relationship.

**Who it serves (each person has one or more roles):**

| User | Job |
|---|---|
| Individual delegate | Buy a ticket, receive it, see it, get in at the door, ask for a refund |
| Company booker | Buy many tickets for staff or guests, pay by card or EFT against an invoice, name the delegates, manage them |
| Afrilink event team | Set up each annual event, sell tickets, see sales and attendance, handle refunds and company bookings |
| Afrilink finance | Confirm EFT payments, issue invoices and credit notes, reconcile PayFast payouts |
| Check-in staff | Admit delegates at the venue by scanning QR tickets |
| Website visitor | See past Afrilink events and what happened at them |

**Non-users:** other organisers selling their own events. This is Afrilink's portal, not a ticketing marketplace. [ASSUMPTION: speakers, sponsors and exhibitors have no portal access in this initiative; see `OQ-2`.]

## OKRs

All bands below are **John's proposals**, grounded in the competitive scan and the current system. Afrilink has not yet reacted to them. [ASSUMPTION: every band in this section is unconfirmed until Afrilink grades it.]

**Objective 1 — Delegates buy, receive and use their tickets without help.**

| ID | Measure | Today | Passable | Good | Excellent | How production measures it | Epics |
|---|---|---|---|---|---|---|---|
| **OKR-1 — Checkout completion** | Paid orders ÷ checkouts started, per event | Not measured | 60% | 75% | 85% | `orders` by status, read weekly during sales and at sales close | E02, E03 |
| **OKR-2 — Door throughput** | Median seconds from QR scan to admit decision | Manual lookup in Supabase | ≤ 10 s | ≤ 3 s | ≤ 1 s, also without connection | Check-in records with scan and decision times, read on event day | E05 |
| **OKR-3 — Self-service share** | Ticket and refund queries resolved in the delegate portal without emailing Afrilink | 0% (no portal) | 50% | 75% | 90% | Portal actions ÷ (portal actions + support emails tagged "ticket"), read after the event | E01, E04 |

**Objective 2 — Afrilink runs the event from the portal, not from the database or spreadsheets.**

| ID | Measure | Today | Passable | Good | Excellent | How production measures it | Epics |
|---|---|---|---|---|---|---|---|
| **OKR-4 — No manual database edits** | Direct edits to event, order or ticket records outside the portal, per event | All admin is manual | ≤ 10 | 0 during event season | 0, and no developer needed at any point in the event cycle | Audit log plus a count of manual SQL changes logged by the team, read after the event | E01, E03, E04, E06 |
| **OKR-5 — Company booking turnaround** | Time from confirmed company payment to all tickets issued | No company flow | 2 business days | Same business day | Automatic on payment match | Timestamps on booking paid and tickets issued, read monthly | E03 |
| **OKR-6 — Refund resolution time** | Time from refund request to refund paid or declined | Manual, not tracked | 10 business days | 5 business days | 2 business days | Refund request timestamps, read monthly | E04, E06 |

**Objective 3 — Each annual event grows from the last one.**

| ID | Measure | Today | Passable | Good | Excellent | How production measures it | Epics |
|---|---|---|---|---|---|---|---|
| **OKR-7 — Returning delegates** | Delegates at this year's event who attended a previous one ÷ all delegates | Not measured | 20% | 35% | 50% | Delegate records linked across events, read after each event | E07 |
| **OKR-8 — Cost of selling** | PayFast fees absorbed by Afrilink (before VAT) ÷ ticket revenue. Delegates pay no booking fee, so every fee is Afrilink's cost | No live sales yet | ≤ 3.3% (about the all-card rate) | ≤ 2.8% | ≤ 2.3% (more Instant EFT and company EFT) | PayFast statements against revenue, read after sales close | E02, E03 |

**Counter-metrics:**
- **Oversold seats** (keeps `OKR-1` honest): tickets issued beyond capacity without an event team decision. Target 0.
- **Wrong admissions** (keeps `OKR-2` honest): tickets admitted twice, or admitted for the wrong event. Target 0.
- **Payments with no match** (keeps `OKR-5` honest): payments received but not matched to a booking for more than 2 business days.
- **Opt-outs and complaints** (keeps `OKR-7` honest): unsubscribes and POPIA complaints per invitation sent.
- **Refund rate and chargebacks** (keeps `OKR-6` honest): refunds paid ÷ tickets sold, and chargebacks per event.

## Scope and non-goals

**In now:**
- **Accounts and roles:** user accounts with roles for delegates, company bookers, the Afrilink event team, finance and check-in staff.
- **Individual registration:** ticket types, early-bird prices, promo codes and a named delegate on every ticket, paid through PayFast.
- **Company bulk booking:** a pro-forma invoice, payment by PayFast or EFT, a VAT invoice, and delegates named after payment.
- **Delegate portal:** see tickets and their QR codes, update delegate details and request a refund.
- **Refunds:** a refund request flow with Afrilink approval, the refund itself and a credit note.
- **Check-in:** QR scanning at the venue, with attendance recorded per delegate.
- **Organiser console:**
  - set up events and ticket types
  - manage orders and company bookings
  - see sales and attendance
  - export delegate lists
  - manage users and roles
- **Delegate database:** one record per person across years, with consent for future contact, used to invite delegates to the next event.
- **Event archive:** the history of previous events on the Afrilink main website.

**Later (and what would bring it in):**
- **Investor matchmaking and meeting booking:** brought in if Afrilink positions the event as an investment forum. Licensing an outside tool is the likely route (see `OQ-2`).
- **Agenda, speakers, sponsors and exhibitors:** brought in when the event programme needs to be on the portal, not only on the website.
- **Badge printing at the venue:** brought in when attendance grows past the point where QR on phones is enough.
- **Ticket transfer between delegates:** brought in if refund requests show that people want to pass a ticket on (see `OQ-9`).
- **Native mobile app and wallet passes:** brought in if delegates ask for them. A mobile-friendly web portal comes first.
- **Accounting system export:** brought in once finance names the system (see `OQ-6`).

**Never:**
- A marketplace for other organisers' events.
- A booking fee, service fee or separate payment-fee line charged to delegates. Ticket prices include VAT and Afrilink absorbs PayFast's fees.
- Storing card details. PayFast's hosted payment page always takes card data.
- Cashless payments or RFID wristbands at the venue.
- Currencies other than ZAR. [ASSUMPTION]

**What changes in the current system:**

| | Today | Under this initiative |
|---|---|---|
| **Stays** | Static Astro pages; `/api/*` server code on Cloudflare Workers; Supabase records; PayFast checkout with full ITN checks; QR ticket page; Resend email; past-event gallery and home-page reel | Kept and extended |
| **Changes** | One buyer name on all tickets in an order | Every ticket names its own delegate |
| **Changes** | Order and ticket access by link only (UUID) | Delegates sign in to see their tickets. Links in emails keep working [ASSUMPTION] |
| **Changes** | A late payment after the 30-minute hold still issues tickets, so an event can go over capacity | Over-capacity late payments go to the event team for a decision (`INV-3`) |
| **Changes** | One ticket type per order, max 10 | Company bookings with larger quantities and several ticket types [ASSUMPTION] |
| **Changes** | Refunds and check-in done by hand in Supabase | Done in the portal |
| **Added** | — | Accounts and roles, company bookings, invoices, EFT, refunds, check-in, organiser console, delegate database, consent records |
| **Must not change** | Tickets already sold and their QR codes | Existing QR codes still scan; existing ticket links still open |

**Weighing the map against the date:** eight epics is a large first release, and the next event date is not yet known (`OQ-1`).
- **Must work on the day:** registration, company booking, check-in and the organiser console. Without them, Afrilink cannot sell tickets or admit delegates.
- **Can wait one cycle:** refund self-service (`E04`), the delegate database (`E07`) and the archive (`E08`). Refunds can stay manual for one event, as long as each request is logged.

The cut is Afrilink's call once the date is known.

## Invariants

- **INV-1 — Hosting:** The portal shall run on Cloudflare Workers with Supabase as its only system of record.
- **INV-2 — Proof of payment:** The portal shall mark an order paid only after a validated PayFast ITN or a finance user's matched EFT payment.
- **INV-3 — Capacity hold:** IF a payment arrives for a sold-out ticket type, THEN the portal shall hold the order without tickets until the event team decides. [ASSUMPTION]
- **INV-4 — Named tickets:** IF a ticket has no named delegate at check-in, THEN the check-in app shall refuse admission until check-in staff record a name.
- **INV-5 — Single admission:** IF check-in staff scan a ticket that is already checked in, THEN the check-in app shall refuse admission with the first check-in time. This is guaranteed for online check-in. If an offline mode is added (`OQ-8`), it shall report conflicting admissions when devices reconnect.
- **INV-6 — Void tickets:** IF check-in staff scan a void ticket, THEN the check-in app shall refuse admission.
- **INV-7 — Roles enforced in data:** Supabase row-level security shall enforce each role's permissions on every table that holds personal or payment data. The Worker queries as the signed-in user, and every database function checks its caller (architecture AD-2, AD-3, AD-27; confirmed by spike S1).
- **INV-8 — Secrets stay server-side:** The browser shall never receive the Supabase service-role key, the PayFast passphrase or the Resend API key.
- **INV-9 — No personal data in QR:** The ticket QR code shall hold only the ticket identifier.
- **INV-10 — Consent before contact:** The portal shall send an invitation for a future event only to a delegate with recorded opt-in consent.
- **INV-11 — Audit trail:** The portal shall record the actor, time and change for every refund, manual payment, role change and ticket reassignment.
- **INV-12 — Invoice numbering:** The portal shall number tax invoices and credit notes in one unbroken sequence. Pro-forma invoices are not tax documents and use their own series, where gaps are allowed.
- **INV-13 — Universal components:** Every page, on the portal and the existing corporate site, shall build its buttons, cards, form fields and date pickers from one shared component library. [ASSUMPTION: the corporate site is included, as the architecture assumes.]
- **INV-14 — Accessibility:** Every page, the corporate site's pages included, shall meet WCAG 2.2 AA and shall never show status by colour alone. Text and icons on Afrilink orange shall be navy, never white; this includes the site footer and icon tiles.
- **INV-15 — South African time:** The portal shall show and edit every date and time in South African time (SAST, `en-ZA` formats), and store it in UTC.
- **INV-16 — Tax documents never change:** The portal shall never alter an issued tax invoice or credit note. Corrections are made with a credit note, and anonymising a delegate shall not alter them.
- **INV-17 — Money in cents, prices include VAT:** The portal shall store money as whole ZAR cents, and every advertised price shall include 15% VAT and PayFast's fees, with no booking fee added.

## Shared nouns and seams

| Noun | What it is | Major states | Record held in |
|---|---|---|---|
| **Event** | One Afrilink event, usually the annual edition | draft → published → live → past | Supabase |
| **Ticket type** | A priced pass for an event, with capacity and sales window (early-bird is its own ticket type or price window) | on sale → sold out / sales closed | Supabase |
| **Promo code** | A discount on one or more ticket types | active → expired / used up | Supabase |
| **User account** | A person who signs in to the portal | invited → active → disabled | Supabase Auth |
| **Role** | What a user account may do: delegate, company booker, event team, finance, check-in staff, admin | assigned → revoked | Supabase |
| **Company** | An organisation that books in bulk, with billing name, VAT number and booker accounts | active | Supabase |
| **Order** | A purchase by an individual or a company, covering one or more tickets. Orders over R5,000 carry the buyer's billing address for a full tax invoice | see the order lifecycle below | Supabase |
| **Payment** | Money received for an order, by PayFast or EFT | pending → confirmed → refunded (fully or partly) | Supabase, with PayFast as the source of truth for card payments |
| **Invoice** | One of three kinds for an order: a **pro-forma** (a quote for EFT, own `PF-` series, not a tax document), a **tax invoice** or a **credit note** (both in the unbroken series, `INV-12`, `INV-16`) | pro-forma: issued → paid / lapsed; tax invoice and credit note: issued (never changed) | Supabase |
| **Payment notice** | A raw PayFast ITN, stored before it is checked or trusted | received → applied / rejected / duplicate | Supabase |
| **Seat hold** | Capacity held for an unpaid order line: 30 minutes for card checkout, a configurable period for pro-formas | live → released / converted | Supabase |
| **Ticket** | One admission for one delegate to one event | unassigned → assigned → checked in; any state → void (refunded, cancelled, or replaced when a booker changes the delegate) | Supabase |
| **Delegate** | One person across all Afrilink events, identified by email address, linked to their tickets and consent. Checkout needs no account; a delegate reaches My Tickets by signing in with that email (`OQ-12`) | active → anonymised on request | Supabase |
| **Consent** | A delegate's recorded permission for future contact, with time and wording | given → withdrawn | Supabase |
| **Refund request** | A delegate's or booker's request for money back | requested → approved / declined → refunded | Supabase |
| **Check-in** | The record of a ticket's admission at the venue | — | Supabase |
| **Event archive entry** | The public history of a past event: summary, photos, highlights | draft → published | Supabase (`event_media` today) |

```mermaid
erDiagram
    EVENT ||--o{ TICKET_TYPE : offers
    EVENT ||--o{ EVENT_ARCHIVE_ENTRY : "is remembered by"
    TICKET_TYPE ||--o{ TICKET : "is sold as"
    PROMO_CODE }o--o{ TICKET_TYPE : discounts
    COMPANY ||--o{ USER_ACCOUNT : "has bookers"
    USER_ACCOUNT ||--o{ ROLE : holds
    USER_ACCOUNT ||--o{ ORDER : places
    COMPANY ||--o{ ORDER : "pays for"
    ORDER ||--o{ TICKET : contains
    ORDER ||--o{ PAYMENT : "is paid by"
    ORDER ||--o{ INVOICE : "is billed by"
    ORDER ||--o{ REFUND_REQUEST : "may have"
    DELEGATE ||--o{ TICKET : holds
    DELEGATE ||--o| USER_ACCOUNT : "signs in as"
    DELEGATE ||--o{ CONSENT : gives
    TICKET ||--o| CHECK_IN : "is admitted by"
```

**Order lifecycle** (moved by `E02`, `E03`, `E04` and `E06`):

```mermaid
stateDiagram-v2
    [*] --> pending: checkout started (card)
    [*] --> awaiting_eft: pro-forma issued (company)
    pending --> paid: PayFast ITN validated
    pending --> expired: 30-minute hold lapses
    pending --> failed: payment cancelled or failed
    expired --> paid: late payment, capacity left
    expired --> on_hold: late payment, no capacity (INV-3)
    awaiting_eft --> paid: finance matches EFT
    awaiting_eft --> paid: booker pays by card (PayFast ITN)
    awaiting_eft --> cancelled: pro-forma lapses
    on_hold --> paid: event team accepts
    on_hold --> refunded: event team refunds
    paid --> refund_requested: delegate or booker asks
    refund_requested --> paid: declined
    refund_requested --> refunded: approved and paid
    paid --> partly_refunded: some tickets refunded
    partly_refunded --> refunded: remaining tickets refunded
    paid --> disputed: PayFast REVERSED notice or chargeback
    disputed --> paid: finance resolves in Afrilink's favour
    disputed --> refunded: finance accepts the reversal
```

**Roles:** [ASSUMPTION: the role list. Afrilink to confirm.]

| Role | Can |
|---|---|
| Delegate | See own tickets, update own details, give or withdraw consent, request a refund |
| Company booker | Buy for the company, name and change delegates on company tickets, see company invoices, request refunds for company tickets |
| Event team | Set up events, ticket types and promo codes, see orders and delegates, approve refunds, export lists |
| Finance | Confirm EFT payments, issue invoices and credit notes, process refunds, reconcile payouts |
| Check-in staff | Scan tickets and admit delegates for the event they are assigned to |
| Admin | Manage user accounts and roles, everything the event team can do |

**Seams:**

| System | What crosses | Owner of the other side |
|---|---|---|
| PayFast | Payment form out; ITN payment notices in; refunds [ASSUMPTION: by PayFast's refund API, see `OQ-4`] | PayFast; Afrilink holds the merchant account |
| Resend | Ticket, invoice, refund and invitation emails out | Resend; Afrilink holds the account and sending domain |
| Supabase Auth | Sign-in for all roles | Supabase |
| Cloudflare Workers | Hosts the API and static pages on afrilinkcorp.co.za | Cloudflare; Afrilink holds the account |
| Afrilink main website | Reads published events and archive entries | Same repo, Afrilink |
| Afrilink bank account | EFT payments that finance matches to orders | Afrilink finance (manual in this initiative) |
| Accounting system | [ASSUMPTION: none in this initiative; finance exports invoices, see `OQ-6`] | Afrilink finance |

```mermaid
flowchart LR
    D[Delegate / company booker] -->|checkout| W[Cloudflare Worker API]
    W -->|signed payment form| PF[PayFast]
    PF -->|ITN payment notice| W
    W <-->|records, auth, RLS| SB[(Supabase)]
    W -->|tickets, invoices, invitations| RS[Resend]
    RS --> D
    BK[Bank: EFT] -.->|finance matches| W
    W -->|published events, archive| WEB[Afrilink main website]
    CS[Check-in staff] -->|scan QR| W
    AT[Afrilink event team / finance] -->|console| W
```

## Journeys

- **UJ-1 — Individual delegate buys and attends:**
  1. An individual delegate finds the annual event on the Afrilink website. (`E02`)
  2. They choose a ticket type, apply a promo code, enter their details and give or refuse consent for future contact. (`E02`, `E07`)
  3. They pay through PayFast and receive a ticket and a tax invoice by email. (`E02`)
  4. They sign in to see the ticket. (`E01`)
  5. On the day, check-in staff scan the QR code and admit them. (`E05`)
- **UJ-2 — Company books in bulk:**
  1. A company booker creates a company account with a billing name and VAT number. (`E01`, `E03`)
  2. They request tickets across one or more ticket types and receive a pro-forma invoice. (`E03`)
  3. They pay by card through PayFast, or by EFT, which finance matches. (`E03`)
  4. The portal issues a tax invoice and unassigned tickets. (`E03`)
  5. The booker names a delegate on each ticket, now or later. Each delegate receives their own ticket. (`E03`)
  6. The booker can replace a delegate before the event. The old ticket becomes void and the new delegate receives a new QR ticket. [ASSUMPTION] (`E03`)
- **UJ-3 — Delegate requests a refund:**
  1. A delegate or company booker requests a refund in the portal. (`E04`)
  2. The event team approves or declines it under Afrilink's refund policy. (`E04`, `E06`)
  3. Finance pays the refund. (`E04`)
  4. The portal voids the ticket and issues a credit note. (`E04`)
- **UJ-4 — Afrilink runs the annual event:**
  1. The event team sets up the event, ticket types, early-bird prices and promo codes, and publishes the event. (`E06`)
  2. They watch sales and company bookings. (`E06`)
  3. They export delegate lists. (`E06`)
  4. They assign check-in staff. (`E06`)
  5. On the day, they see attendance as it happens. (`E05`, `E06`)
- **UJ-5 — Next year's invitation:**
  1. The event team selects past delegates who gave consent and sends invitations to the new edition. (`E07`)
  2. A returning delegate signs in and buys with their details already filled in. (`E01`, `E02`, `E07`)
- **UJ-6 — Visitor sees Afrilink's event history:**
  1. After an event, the event team publishes its archive entry: summary, photos and highlights. (`E08`)
  2. A website visitor browses past editions on the main website. (`E08`)

```mermaid
flowchart TD
    A[Company booker requests tickets] --> B[Pro-forma invoice issued]
    B --> C{Pays by}
    C -->|Card| D[PayFast ITN validated]
    C -->|EFT| E[Finance matches payment]
    D --> F[Tax invoice + unassigned tickets]
    E --> F
    F --> G[Booker names delegates]
    G --> H[Each delegate gets own QR ticket]
    H --> I[Check-in at venue]
```

## Capabilities Matrix

| ID | Capability | Owning Epics | OKRs Moved |
|---|---|---|---|
| **CAP-1 — Identity and roles** | Sign-in and role-based access for every user | E01, E06 | OKR-3, OKR-4 |
| **CAP-2 — Ticket sales** | Ticket types, early-bird, promo codes, checkout through PayFast, named tickets | E02 | OKR-1, OKR-8 |
| **CAP-3 — Company booking** | Bulk orders, pro-forma, EFT, delegate assignment | E03 | OKR-1, OKR-5 |
| **CAP-4 — Invoicing** | Pro-forma, tax invoices and credit notes in one sequence | E02, E03, E04 | OKR-4, OKR-5 |
| **CAP-5 — Delegate self-service** | Delegates see tickets and manage their details | E01, E04 | OKR-3 |
| **CAP-6 — Refunds** | Request, approval, payout, voiding | E04, E06 | OKR-3, OKR-6 |
| **CAP-7 — Check-in and attendance** | QR scanning and admission records | E05 | OKR-2 |
| **CAP-8 — Event operations** | Event setup, orders, reports, exports, user management | E06 | OKR-4 |
| **CAP-9 — Delegate database** | One delegate record across years, consent, invitations | E07 | OKR-7 |
| **CAP-10 — Event history** | Archive entries for past events on the main website | E08 | None directly [ASSUMPTION] |

## Epic map

### E01: Accounts, roles and My Tickets
- **Owns:** `CAP-1`, `CAP-5`.
- **Delivers:** sign-in for delegates and Afrilink staff, the role model and its row-level security, and a "My Tickets" page where a delegate sees their tickets and QR codes.
- **Done when:** a delegate signs in and sees only their own tickets. An event team user sees the event team screens. A delegate cannot reach them.
- **Moves:** `OKR-3`, `OKR-4`.
- **Needs:** nothing. Every other epic needs this one.

Saved for this epic:
- "users will have different roles"
- "delegates will have their platform to view tickets"

### E02: Individual registration and checkout
- **Owns:** `CAP-2`, part of `CAP-4`.
- **Delivers:** ticket types with early-bird prices and promo codes, a named delegate on every ticket, PayFast checkout at the advertised all-inclusive price (no booking or payment-fee line), billing address capture for orders over R5,000, a tax invoice, and the over-capacity hold (`INV-3`).
- **Done when:** a delegate buys two tickets for two named people with a promo code. Each person receives their own QR ticket, and the buyer receives a tax invoice.
- **Moves:** `OKR-1`, `OKR-8`.
- **Needs:** `E01` for delegate records and roles. Whether checkout needs an account is `OQ-12`.

Saved for this epic:
- "delegates will pay as individuals"
- Extends today's checkout, PayFast ITN and ticket email. It does not replace them.

### E03: Company bulk booking
- **Owns:** `CAP-3`, part of `CAP-4`.
- **Delivers:** a company account, a bulk order with a pro-forma invoice, card or EFT payment, finance matching of EFT, unassigned tickets, and the booker naming or replacing delegates.
- **Done when:** a booker buys 20 tickets by EFT. Finance confirms the payment. The booker names 20 delegates, and each delegate receives a ticket.
- **Moves:** `OKR-1`, `OKR-5`.
- **Needs:** `E01` for booker and finance roles, `E02` for ticket types and invoices.

Saved for this epic:
- "companies will buy bulk"

### E04: Refund requests
- **Owns:** `CAP-6`, part of `CAP-5` and `CAP-4`.
- **Delivers:** a refund request from the delegate portal, approval by the event team, the refund paid by finance, the ticket voided, and a credit note.
- **Done when:** a delegate requests a refund, the event team approves it, and the money is returned. The ticket no longer scans, and a credit note is on record.
- **Moves:** `OKR-3`, `OKR-6`.
- **Needs:** `E01`, `E02`, `E06` for approval screens, and Afrilink's refund policy (`OQ-3`).

Saved for this epic:
- "possibly request for refunds"

### E05: Check-in and attendance
- **Owns:** `CAP-7`.
- **Delivers:** a check-in app (in the phone's browser) for check-in staff that scans QR tickets, admits or refuses each one (`INV-4`, `INV-5`, `INV-6`), and records attendance.
- **Done when:** check-in staff admit a valid ticket in under 3 seconds. A second scan of the same ticket is refused.
- **Moves:** `OKR-2`.
- **Needs:** `E01` for the check-in staff role, `E02` for named tickets, `E06` to assign check-in staff.

Saved for this epic:
- Existing QR format `AFRILINK-TICKET:<uuid>` must keep scanning.
- The old setup guide planned a `/admin/checkin` page behind Cloudflare Access.

### E06: Organiser console
- **Owns:** `CAP-8`, part of `CAP-1` and `CAP-6`.
- **Delivers:** the Afrilink event team's console for:
  - events, ticket types and promo codes
  - orders and company bookings
  - refund approvals
  - sales and attendance figures
  - delegate list exports
  - user and role management
- **Done when:** the event team sets up, publishes and runs an event with no direct database edits.
- **Moves:** `OKR-4`.
- **Needs:** `E01`. The console grows as `E02` to `E05` land.

Saved for this epic:
- "organisors in this instance is basically afrilink"

### E07: Delegate database and invitations
- **Owns:** `CAP-9`.
- **Delivers:**
  - one delegate record per person across events, with tickets and attendance history
  - consent records
  - pre-filled details for returning delegates
  - invitations to the next edition, sent only to delegates who consented
- **Done when:** the event team sends invitations for the next edition only to consenting past delegates. A returning delegate's details are pre-filled at checkout.
- **Moves:** `OKR-7`.
- **Needs:** `E01`, `E02`, `E06` for selecting and inviting delegates. Consent capture starts in `E02`.

Saved for this epic:
- "database to be kept of delegates for future events"

### E08: Event archive
- **Owns:** `CAP-10`.
- **Delivers:** archive entries for past events (summary, photos, highlights), published by the event team and shown on the Afrilink main website.
- **Done when:** after an event, the event team publishes its archive entry from the console. Visitors see it in the past-events section of the main website.
- **Moves:** no OKR directly. [ASSUMPTION: the archive supports Afrilink's brand rather than a graded outcome.]
- **Needs:** `E06` for publishing. It builds on today's past-event gallery.

Saved for this epic:
- "the afrilink main website which will then keep history of the previous events"

### F0: Foundation
- **Owns:** the enablers every epic shares; no capability of its own.
- **Delivers:** a migrations baseline from today's SQL file, staging and production environments with new Supabase keys on the Free plan, the API refactor that keeps existing routes working, one error format, the email outbox (a failed send gets up to 8 attempts in all), the audit log, nightly encrypted backups, the shared component library with its build check, the app shells for account, console and check-in, and CI.
- **Done when:** the existing site and checkout run on the new structure in staging and production, and a backup restores cleanly.
- **Moves:** none directly; it unblocks every OKR.
- **Needs:** spikes S1 to S4 (sign-in, PayFast, PDF invoices, QR scanning) from the architecture spine.

**Delivery order:** spikes → `F0` → `E01` → `E02` → `E03` → `E05` → `E04` → `E07` → `E08`. `E06` (Organiser console) ships in slices beside `E02`, `E03`, `E05` and `E04`, not as one late epic, because `OKR-4` needs a console path as soon as each record type exists.

**First epic:** `F0`, then `E01` (Accounts, roles and My Tickets). Every other epic depends on the role model and its row-level security. Building them first stops each later epic from inventing its own access rules. `E01` is also the slice where a delegate first sees value: their tickets in one place.

**Least certain:** `E03` (Company bulk booking). The pro-forma, EFT and invoice rules depend on how Afrilink finance works today (`OQ-6`, `OQ-7`).

## Deferred decisions and risks

| ID | Decision or question | Settled by | Needed by |
|---|---|---|---|
| **OQ-1 — Next event date** | When is the next annual event, and which epics must be live for it? | Afrilink (owner to be named) | Before `E02` starts |
| **OQ-2 — Matchmaking and programme** | Are investor matchmaking, agenda, speakers, sponsors and exhibitors in a later initiative, licensed from an outside tool, or out? | Afrilink (owner to be named) | Before the next initiative is planned |
| **OQ-3 — Refund policy** | Who may get a refund, until when, and are fees kept? | Afrilink, with legal | Before `E04` starts; also needed for PayFast verification |
| **OQ-4 — Refund method** | Refund through the PayFast API, or by hand in the PayFast dashboard and EFT? **Partly settled:** Refunds API, with a manual-record fallback; spike S2 and a R5 live test confirm. | `E04` | During `E04` |
| **OQ-5 — Sign-in method** | Email magic link, password, or one-time code? **Settled:** a 6-digit email code for every role (architecture AD-5). | `E01` | During `E01` |
| **OQ-6 — Finance process** | VAT registration details, invoice format, accounting system export, EFT reference format | Afrilink finance | Before `E03` starts |
| **OQ-7 — Company terms** | Pro-forma validity, whether seats are held while awaiting EFT, credit terms, B-BBEE or supplier documents for corporate buyers | Afrilink finance | Before `E03` starts |
| **OQ-8 — Venue connectivity** | Must check-in work with no connection at the venue? | `E05`, with the event team | Before `E05` starts |
| **OQ-9 — Ticket transfer** | Can a delegate pass a ticket to someone else, or only bookers reassign? | Afrilink | Before `E04` starts |
| **OQ-10 — Existing orders** | How are orders and tickets sold under the current system brought into the new model? | `E01` / `E02` | Before `E02` ships |
| **OQ-11 — Order limits** | Maximum tickets per order for individuals and for companies | `E02`, `E03` | During `E02` |
| **OQ-12 — Delegate identity** | Which key identifies one person across events (email?); can a buyer check out without an account; how does a delegate named by someone else reach My Tickets? **Settled:** email is the key; checkout needs no account; a delegate signs in with the named email to reach My Tickets (architecture AD-16). | `E01` | Before `E02` starts |
| **OQ-13 — Existing tickets at the door** | Tickets sold today carry only the buyer's name. Does the `OQ-10` migration name each one, or do check-in staff record names at the door (`INV-4`)? | `E01` / `E05` | Before `E05` ships |
| **OQ-14 — Multi-day events** | Does a ticket admit once per day or once per event (`INV-5`)? | `E05`, with the event team | Before `E05` starts |
| **OQ-15 — Enforcing roles** | Does the Worker query Supabase with the signed-in user's token so row-level security applies (`INV-7`), or does it enforce roles itself with the service-role key? **Settled:** the user's token, with RLS and per-function caller checks (architecture AD-2, AD-3, AD-27); spike S1 confirms. | `E01`, with the architect | During `E01` |
| **OQ-16 — Email send attempts** | Does "retry up to 8 times" mean 8 or 9 attempts? **Settled 2026-12-29:** 8 attempts in all, the first send plus 7 retries, as built. The Foundation ticket's outbox requirement is reworded to match; no code change. | Afrilink, after the Foundation code review | Before `F0` closes |
| **OQ-17 — White on orange** | Do the corporate site footer and the icon tiles keep white on orange (2.92:1)? **Settled 2026-12-29:** no. Footer text and links turn navy on the same orange fill (6.74:1), under `INV-14`. Icons on orange tiles follow the same navy rule. | Afrilink, after the Foundation code review | Before `F0` closes |

**Risks to the whole initiative:**

| Risk | What is being done |
|---|---|
| **POPIA and cross-border data:** delegate data is stored in Supabase EU/UK, email goes through Resend, and Cloudflare processes request data and backups | Update the privacy notice. Put operator (s21) and cross-border transfer (s72) agreements in place with Supabase, Resend and Cloudflare. `INV-10` limits contact to consenting delegates. Owner to be named by Afrilink. |
| **PayFast live approval:** the account needs verification, a refund policy and terms before live payments | Start the paperwork now (setup guide step 1). `OQ-3` feeds it. |
| **Load when sales open:** many buyers in the first hour of early-bird | Seat holds are locked per ticket type in the database today. `E02` keeps that design. |
| **Scope against the date:** eight epics may not fit before the next event | Cut to `E01`, `E02`, `E03`, `E05`, `E06` for the first event if needed (see Scope). |
| **Data mistakes on the event day:** wrong admissions or missing names at the door | `INV-4`, `INV-5` and `INV-6`; check-in rehearsal before the event. |
