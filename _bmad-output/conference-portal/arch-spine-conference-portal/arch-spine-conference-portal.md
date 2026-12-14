---
title: "Afrilink Conference Portal — Architecture Spine"
template: arch-spine
label: "Architecture Spine"
version: 1.1.0
category: delivery
status: draft
created: "2026-12-08"
updated: "2026-12-14"
author: "Winston (System Architect), headless run"
initiative: conference-portal
sources:
  - _bmad-output/conference-portal/prd-conference-portal/prd-conference-portal.md
  - _bmad-output/conference-portal/research-conference-portal-platforms-and-build/research-conference-portal-platforms-and-build.md
  - docs/EVENTS_SETUP.md
  - supabase/events-schema.sql
  - worker/index.js
  - worker/payfast.js
  - worker/email.js
  - wrangler.jsonc
  - package.json
  - astro.config.mjs
  - tailwind.config.js
  - src/App.jsx
  - src/pages/[...route].astro
  - src/lib/eventsApi.js
  - src/components/CTAButton.jsx
  - .github/workflows/deploy.yml
  - "reference (read-only): Afrilink-telecoms supabase/functions/_shared/payfast/sign.ts"
  - "reference (read-only): Afrilink-telecoms supabase/migrations/20260429120000_initial_schema.sql"
  - "reference (read-only): Afrilink-telecoms supabase/migrations/20260717155917_refund_recording_foundation.sql"
---

# Afrilink Conference Portal — Architecture Spine

This spine is the consistency contract and implementation plan for the eight epics of the [Conference Portal PRD](../prd-conference-portal/prd-conference-portal.md). It fixes only what two epics built independently could get incompatibly wrong. Table columns, endpoint payloads and screen detail belong to each epic's `arch-epic`.

## Table of Contents

- [Context and inherited invariants](#context-and-inherited-invariants): PRD, research, brownfield code facts, sizing
- [Coupling radar](#coupling-radar): cross-epic signals from the PRD's saved notes
- [Design paradigm and boundaries](#design-paradigm-and-boundaries): modular monolith, layers, data ownership, telemetry hooks
- [AI and probabilistic boundaries](#ai-and-probabilistic-boundaries): settled out, no AI component
- [Invariants and decisions](#invariants-and-decisions): `AD-1`..`AD-28` (auth, payments, invoices, email, check-in, UI library, function authorization, Supabase Free plan)
- [Consistency conventions](#consistency-conventions): naming, money, dates, errors, mutations, logging
- [Stack](#stack): pinned versions, checked against the npm registry on 2026-12-08
- [Structural seed and operations](#structural-seed-and-operations): environments, keys, costs, gates, folder scaffold, ERD
- [Contract index](#contract-index): where each cross-epic contract will live
- [Capability map](#capability-map): epic to module, and the delivery sequence with spikes first
- [Explicitly deferred decisions](#explicitly-deferred-decisions): what each `arch-epic` decides, and when to revisit
- [Open questions](#open-questions): spine questions and proposed PRD changes
- [Assumptions](#assumptions): judgment calls from this headless run

## Context and inherited invariants

**Driving documents:**
- [PRD: Afrilink Conference Portal](../prd-conference-portal/prd-conference-portal.md) (draft, v1.5.0). Epics `E01`..`E08`, capabilities `CAP-1`..`CAP-10`, open questions `OQ-1`..`OQ-15`.
- [Technical research: platforms and build](../research-conference-portal-platforms-and-build/research-conference-portal-platforms-and-build.md) (complete). Its "Decisions for the architect" list is settled or deferred here as follows.

| Research decision | Settled by |
|---|---|
| 1. Auth pattern on Workers (`OQ-15`) | `AD-2`, `AD-3`, `AD-4`, `AD-6`, `AD-27`. Proven by spike `S1` |
| 2. Sign-in method (`OQ-5`) | `AD-5`: email one-time code |
| 3. Email path | `AD-14`: transactional outbox in Postgres, drained by a Worker Cron Trigger |
| 4. PDF generation | `AD-12`: pdf-lib in the Worker, stored once in a private bucket. Proven by spike `S3` |
| 5. Offline check-in (`OQ-8`) | `AD-18`: online-only baseline. Offline mode deferred to `E05` with a fixed reconciliation rule |
| 6. Invoice numbering and VAT | `AD-11`, `AD-13` |
| 7. Payment-notice hardening | `AD-10` |
| 8. New Supabase keys | `AD-25`: publishable and secret keys with asymmetric JWT signing from day one |

**Inherited PRD invariants** (cited by handle; full text in the [PRD Invariants section](../prd-conference-portal/prd-conference-portal.md#invariants)):

| ID | Handle | Enforced by |
|---|---|---|
| INV-1 | Hosting | AD-1 |
| INV-2 | Proof of payment | AD-9, AD-10, AD-27 |
| INV-3 | Capacity hold | AD-19 |
| INV-4 | Named tickets | AD-17, AD-18 |
| INV-5 | Single admission | AD-18 |
| INV-6 | Void tickets | AD-17, AD-18 |
| INV-7 | Roles enforced in data | AD-2, AD-6, AD-27 |
| INV-8 | Secrets stay server-side | AD-3, AD-4, AD-25 |
| INV-9 | No personal data in QR | AD-17 |
| INV-10 | Consent before contact | AD-14, AD-26 |
| INV-11 | Audit trail | AD-6, AD-8, AD-20 |
| INV-12 | Invoice numbering | AD-11 |
| INV-13 | Universal components | AD-21 |

**OKR bounds the decisions must clear** (all bands are unconfirmed proposals in the PRD):

| OKR | Passable / Good | Architectural consequence |
|---|---|---|
| OKR-1 — Checkout completion | 60% / 75% | Checkout stays one page plus the PayFast redirect. Account creation is never a precondition of payment (`AD-16`) |
| OKR-2 — Door throughput | ≤ 10 s / ≤ 3 s median | One database round trip per admit decision (`AD-18`). Budget: about 0.5 s network plus camera decode time |
| OKR-3 — Self-service share | 50% / 75% | Portal actions are logged (`AD-20`) so the share can be computed |
| OKR-4 — No manual database edits | ≤ 10 / 0 during event season | Every operational change has a console path and an audit row (`AD-8`, `AD-20`) |
| OKR-5 — Company booking turnaround | 2 business days / same day | Payment confirmation issues the tickets in the same transaction (`AD-9`) |
| OKR-6 — Refund resolution time | 10 / 5 business days | Refund request states carry timestamps (`E04` detail) |
| OKR-7 — Returning delegates | 20% / 35% | One delegate record per email across events (`AD-16`) |
| OKR-8 — Cost of selling | ≤ 3.3% / ≤ 2.8% | Afrilink absorbs PayFast fees into the ticket price; delegates pay no booking fee (PRD 1.6.0). PayFast `amount_fee` is stored per payment (`AD-10`), so the measure is a query. Card fees alone are 3.2% + R2 before VAT, so `Good` depends on the payment-method mix, not on architecture |

**Brownfield facts ratified from code** (commit `d331003`):
- One Cloudflare Worker (`worker/index.js`) serves the static Astro build from `dist/` and handles `/api/*` (`wrangler.jsonc` `run_worker_first`). The router is hand-written path matching.
- Every API call uses `SUPABASE_SERVICE_ROLE_KEY`, so RLS is bypassed on every route today (`worker/index.js` `db()`).
- Seat reservation uses a row lock in the `create_order()` function. Payment and ticket issue happen in one function, `complete_order()`, which is idempotent (`supabase/events-schema.sql`). Both designs are kept.
- The ITN handler already runs five checks: signature, merchant ID, source IP through DNS-over-HTTPS, amount, and the `/eng/query/validate` postback (`worker/payfast.js`). It keeps empty fields in the ITN signature string, which matches the telecoms repo's field record.
- QR payload is `AFRILINK-TICKET:<ticket uuid>`. Ticket and order pages are public by UUID (`/events/ticket/?id=`).
- Front end: Astro 7 prerenders every route from `src/pages/[...route].astro` into one React `App.jsx` with a hand-written route table. Tailwind 3.4 brand tokens live in `tailwind.config.js`. `CTAButton.jsx` is the nearest thing to a shared button.
- Schema is one hand-run, re-runnable SQL file. Order expiry runs on pg_cron every 10 minutes.
- A GitHub Pages workflow (`.github/workflows/deploy.yml`) publishes a static copy with no `/api`.
- The Supabase project URL in `wrangler.jsonc` is still a placeholder, so no production project exists yet. (Assumption 1: no live sales have happened, so `OQ-10` migrates test data only.)

**Sizing** (Assumption 2): up to 2,000 delegates per annual event, up to 500 checkouts in the first hour of early-bird, up to 50 staff accounts, up to 20 check-in devices. This is far inside Workers Paid limits and inside the Supabase Free plan limits that apply to the first event (500 MB database, 1 GB file storage, 5 GB egress, 50,000 monthly active users; see AD-28). No queue, cache tier or read replica is warranted.

## Coupling radar

Swept from every "Saved for this epic" note in the PRD epic map.

| Signal | Source note | Cross-cutting consequence | Fixed by |
|---|---|---|---|
| Role model and session | E01 "users will have different roles"; E06 "organisers… basically afrilink" | One identity provider, one role table, one way the Worker passes identity to the database. Afrilink is the only organiser, so there is no tenancy column | AD-2, AD-5, AD-6 |
| Delegate self-service | E01 "delegates will have their platform to view tickets" | Who may see a ticket must be one shared rule, because buyers, bookers and named delegates all see tickets | AD-16 |
| Payment application | E02 "extends today's checkout, PayFast ITN and ticket email"; E03 "companies will buy bulk" | Card (ITN) and EFT must apply payments through one path, or capacity, tickets and invoices drift | AD-9, AD-19 |
| Documents and numbering | E02, E03, E04 all issue invoices or credit notes | One numbering counter and one immutable document store | AD-11, AD-12 |
| Async email | E02, E03, E04, E07 send mail | One outbox for every transactional and invitation email | AD-14 |
| Ticket identity | E05 "existing QR format must keep scanning" | QR payload and ticket UUID semantics are frozen; reassignment creates a new ticket | AD-17 |
| Staff areas at the edge | E05 "planned `/admin/checkin` behind Cloudflare Access" | Staff route prefixes and the edge gate are decided once | AD-7, AD-22 |
| Delegate database | E07 "database to be kept of delegates" | Delegate identity and consent start in E02, not E07 | AD-16, AD-26 |
| Archive on the main site | E08 "main website will keep history" | Public read path for past events stays the existing `/api/events` shape, extended | AD-23 |
| Audit | INV-11 across E03, E04, E06 | One audit table written inside the state-changing functions | AD-20 |

## Design paradigm and boundaries

**Paradigm: modular monolith on one Worker, with the database as the transaction engine.** One Worker deploys the API and serves the static site. Business rules that must hold under concurrency (capacity, payment application, numbering, admission) live in Postgres functions. The Worker owns HTTP, identity checks, outside-system calls (PayFast, Resend, Turnstile) and rendering (email HTML, PDFs). The browser owns presentation only.

Why this shape: the load is small (see sizing), the team is small, and the risky rules are concurrency rules that Postgres row locks already solve in today's code. Splitting into services adds deploys and failure modes with no load to justify them.

**Layers and dependency direction:**

```mermaid
flowchart TD
    subgraph Browser
      UI["src/ui — shared component library (INV-13)"]
      APPS["src/apps/account · console · checkin"]
      SITE["corporate site (App.jsx, views)"]
      APIC["src/lib/api — fetch client"]
      AUTHC["src/lib/auth — Supabase Auth only"]
      APPS --> UI
      SITE --> UI
      APPS --> APIC
      APPS --> AUTHC
      SITE --> APIC
    end
    subgraph Worker["Cloudflare Worker (worker/)"]
      MW["middleware — auth, access, turnstile, errors"]
      R["routes — public, checkout, me, company, refunds, admin, checkin, payfast"]
      SVC["services — payfast, email, pdf, csv"]
      JOBS["jobs — scheduled(): outbox drain, document render"]
      DBC["lib/supabase — userClient · systemClient"]
      R --> MW
      R --> SVC
      R --> DBC
      JOBS --> SVC
      JOBS --> DBC
    end
    subgraph Supabase
      FN["Postgres functions — state transitions, numbering, admit"]
      RLS["RLS policies + has_role()"]
      T[("tables")]
      AUTH["Supabase Auth (OTP, custom SMTP via Resend)"]
      ST["Storage — private documents bucket"]
      FN --> T
      RLS --> T
    end
    APIC -->|"/api/* + user JWT"| R
    AUTHC --> AUTH
    DBC --> FN
    DBC --> RLS
    SVC --> PF["PayFast"]
    SVC --> RS["Resend"]
    SVC --> ST
```

Arrows point from caller to callee. `src/ui` imports nothing from `src/apps`, `src/views` or `src/lib/api`. Worker `routes` never import from other `routes`. `jobs` never import from `routes`.

**Core entity ownership.** One epic creates each table and its state-changing functions. Later epics add columns or functions through their own migrations, and they never change another epic's transition rules without an `AD` amendment here.

| Entity (PRD noun) | Owning epic | Extended by |
|---|---|---|
| User account, Role, audit log | E01 | E06 (user management screens) |
| Delegate | E01 (identity, link to account) | E02 (created at checkout), E07 (history, anonymisation) |
| Event, Ticket type | existing schema; E06 owns admin writes | E02 (price windows), E08 (archive fields) |
| Promo code | E02 | E06 (admin screens) |
| Order, order lines, seat holds, Payment, payment notices | E02 | E03 (company orders, EFT), E04 (refund states) |
| Ticket | E02 | E03 (assignment, replacement), E05 (admission) |
| Invoice (tax invoice, credit note), document counter, Pro-forma | E02 (tax invoice, counter) | E03 (pro-forma, company billing), E04 (credit note) |
| Company | E03 | — |
| Refund request | E04 | E06 (approval screens) |
| Check-in | E05 | E06 (attendance view) |
| Consent | E02 (capture at checkout) | E07 (withdrawal, invitations) |
| Email outbox | Foundation (`F0`) | every epic adds templates |
| Event archive entry | E08 | — |

**Auth, tenancy and audit backbone.** Supabase Auth is the only identity provider (`AD-5`). There is one tenant, Afrilink, so there is no tenant column (PRD: Afrilink is the only organiser). Roles live in one table and are checked in the database (`AD-6`). Every privileged change writes an audit row in the same transaction (`AD-20`).

**Telemetry hooks for the OKRs.** Each OKR is computed from rows the system already writes; no analytics product is added.

| OKR | Rows that measure it |
|---|---|
| OKR-1 | `orders` created (checkout started) versus `orders` reaching `paid`, per event |
| OKR-2 | `check_ins.decode_to_decision_ms`, measured on the device from QR decode to the decision shown, so clock skew between phone and server does not matter |
| OKR-3 | `portal_actions` rows written by `record_portal_action()` from the `/api/me/*` routes (ticket views, detail edits, refund requests); support emails are counted by the team |
| OKR-4 | `audit_log` rows with `source = 'sql'`, written by the AD-20 trigger; plus the team's manual log |
| OKR-5 | `payments.confirmed_at` versus the first `tickets.created_at` for the order |
| OKR-6 | `refund_requests` state timestamps |
| OKR-7 | `tickets` joined to `delegates` across events |
| OKR-8 | `payments.fee_cents` (from ITN `amount_fee`) versus `payments.amount_cents` |

## AI and probabilistic boundaries
<!-- settled out: the portal has no LLM, RAG, agent loop or ML component in this initiative -->

## Invariants and decisions

### AD-1 — One Worker, Supabase as the only system of record [ADOPTED]
- **Binds:** all
- **Prevents:** a second runtime (Edge Functions, a VPS) or a second data store holding orders, tickets or delegates.
- **Rule:** The `afrilink-corporation` Worker serves the static site and every `/api/*` route. Supabase Postgres holds every business record. Worker KV, D1 and Durable Objects hold no business records.
- **Why:** INV-1, and today's deployment already works this way.

### AD-2 — The Worker queries Supabase as the signed-in user (answers OQ-15)
- **Binds:** all
- **Prevents:** one epic enforcing roles in Worker code while another relies on RLS, which leaves gaps that neither layer covers.
- **Rule:** For every request that carries a user session, the Worker verifies the Supabase access token against the project JWKS with `jose`. The Worker then builds a supabase-js client with the publishable key and the caller's `Authorization` header, so RLS applies.
- **Rule:** Worker route code may add checks, but the database is the enforcement layer of record (INV-7): RLS policies govern reads, and each function's own role check governs writes (AD-27).
- **Why:** this is Supabase's documented server pattern. Spike `S1` proves it on Workers before E01 builds on it.

### AD-3 — The secret key is confined to system contexts
- **Binds:** all
- **Prevents:** route code quietly switching to the bypass key to "make it work", which silently removes RLS.
- **Rule:** Only `worker/lib/supabase.js` `systemClient()` reads the secret key. Only these modules may import `systemClient()`: `routes/payfast.js` (ITN), `routes/public.js` (published events, ticket by UUID), `routes/checkout.js` (guest checkout, after Turnstile passes), `routes/links.js` (HMAC-signed document and unsubscribe links, AD-12, AD-14), and everything under `worker/jobs/`.
- **Rule:** Other routes may import only `kickOutbox()` from `worker/jobs/kick.js`, which starts a drain without returning data. A CI check fails the build when any other module reaches `systemClient`, directly or through imports.
- **Why:** ITN and scheduled jobs have no user; public pages need narrow reads. Guest checkout has no user, and granting the order functions to `anon` would let bots skip Turnstile through the public PostgREST endpoint. Everything else runs under RLS.

### AD-4 — The browser uses Supabase for sign-in only
- **Binds:** all
- **Prevents:** half the screens reading Supabase directly and half calling `/api`, which splits validation, rate limits and response shapes.
- **Rule:** The browser uses supabase-js with the publishable key only for Auth (send code, verify code, refresh session, sign out).
- **Rule:** The browser reads and writes all business data through `/api/*`, sending the access token as a bearer token.
- **Why:** one API surface keeps Turnstile, rate limits and error envelopes in one place. RLS still applies through AD-2.

### AD-5 — Sign-in is an email one-time code for every role (answers OQ-5)
- **Binds:** E01, and every epic with signed-in screens
- **Prevents:** a mix of passwords, magic links and codes across delegate and staff screens.
- **Rule:** Supabase Auth sends a 6-digit email code (`signInWithOtp`, then `verifyOtp`). The Supabase email templates use `{{ .Token }}` and contain no link. The portal has no passwords and no magic links.
- **Rule:** Supabase Auth sends its mail through Resend custom SMTP on the transactional subdomain. The sign-in form carries a Turnstile challenge through Supabase's built-in captcha support.
- **Why:** email security scanners can open and consume magic links before the user does. A code also works when the email is read on another device, such as a check-in phone. Passwords add reset flows and breach risk for an annual-use portal.

### AD-6 — Roles live in one table and RLS reads the table
- **Binds:** all
- **Prevents:** stale permissions after a role is revoked, and each epic inventing its own role check.
- **Rule:** `user_roles` holds `(user_id, role, event_id)`, where `event_id` is set only for `checkin_staff`. Roles are `delegate`, `company_booker`, `event_team`, `finance`, `checkin_staff` and `admin` (PRD role table).
- **Rule:** RLS policies and functions call `has_role(role, event_id default null)`, a security-definer function that reads `user_roles`. Revocation takes effect on the next request.
- **Rule:** `has_role` applies two implications and no others: `admin` passes every `event_team` check, and `event_team` passes every `checkin_staff` check for any event. `finance` is separate.
- **Rule:** Only the functions `grant_role` and `revoke_role` change `user_roles`. Each writes an audit row (INV-11).
- **Rule:** A `custom_access_token_hook` copies the role list into an `app_roles` claim. Front-end code uses that claim only to choose which screens to show.
- **Why:** reading the table costs one indexed lookup at this scale and avoids the token-refresh delay the research flagged.

### AD-7 — Cloudflare Access gates the organiser console as a second layer
- **Binds:** E06, E01
- **Prevents:** a stolen delegate-grade session, or a compromised staff inbox alone, reaching staff screens; and two epics choosing different edge gates.
- **Rule:** Cloudflare Access protects `/admin/*` and `/api/admin/*`. The Worker verifies `Cf-Access-Jwt-Assertion` (issuer, audience, expiry) on every `/api/admin/*` request before AD-2 checks run.
- **Rule:** The Access policy admits the Afrilink staff email domain plus a short named list of outside staff. The admin maintains that list in Zero Trust; the E06 runbook documents it.
- **Rule:** `/checkin/*` is not behind Access. Check-in staff use Supabase sign-in and an event-scoped role only. Temporary venue staff should not need Zero Trust seats (Assumption 3).
- **Why:** Access is free up to 50 users. Path scoping is unverified in research, so spike `S1` confirms it; if scoping fails, AD-7 falls back to Supabase roles only and this AD is amended.

### AD-8 — Postgres functions own every state transition
- **Binds:** all
- **Prevents:** two epics updating `orders.status` or `tickets` with different side effects (sold counts, invoices, audit, emails).
- **Rule:** Each state change of Order, Ticket (including delegate assignment), Payment, Invoice, Refund request, Check-in and Role happens in exactly one named Postgres function. Each function runs in one transaction.
- **Rule:** The Worker never issues `insert`, `update` or `delete` on those tables. RLS defines no write policies on them, and `anon` and `authenticated` hold no write grants. Reads may use PostgREST selects under RLS.
- **Rule:** Each function raises errors with a stable upper-case code (for example `SOLD_OUT`), which the Worker maps to the error envelope.
- **Why:** extends today's `create_order()` and `complete_order()` design.

### AD-9 — One payment-application path for card and EFT
- **Binds:** E02, E03, E04
- **Prevents:** EFT and card payments diverging on capacity checks, ticket issue, invoice issue or email.
- **Rule:** The function `apply_payment(order, method, source_ref, amount_cents, fee_cents)` is the only way an order becomes `paid` or `on_hold`. The ITN handler calls it with `method = 'payfast'`. The finance EFT-match screen calls it with `method = 'eft'`. The actor comes from AD-20, never from a parameter.
- **Rule:** In one transaction, `apply_payment` records the Payment, checks capacity (AD-19), issues tickets or sets `on_hold`, issues the tax invoice number (AD-11), and inserts outbox rows (AD-14).
- **Rule:** `apply_payment` issues the tax invoice for every applied payment, including an order set to `on_hold`, because the payment fixes the VAT time of supply. Refunding an `on_hold` order issues a credit note.
- **Rule:** `apply_payment` is idempotent on `(method, source_ref)`. A repeat call returns the earlier result and changes nothing.
- **Why:** INV-2 and OKR-5. Today's `complete_order()` is the seed and is replaced by `apply_payment`.

### AD-10 — Payment notices are stored before they are trusted
- **Binds:** E02, E03, E04
- **Prevents:** lost evidence when a notice fails validation, and double processing when PayFast retries.
- **Rule:** The ITN handler first inserts every notice it receives (raw body, source IP, receive time) into `payment_notices`. That table has no unique key, so a retry is always stored.
- **Rule:** The handler then runs the five existing checks unchanged (signature, merchant, source IP, amount, validate postback), and records the result on the notice row.
- **Rule:** De-duplication happens only in `apply_payment`, on `(method, source_ref)` with `source_ref = pf_payment_id`. A forged or failed notice therefore never blocks a later genuine one.
- **Rule:** The handler returns 200 for a processed or repeated notice and 400 for a notice that fails a check on its content (signature, merchant, amount, a validate reply other than `VALID`). It returns 500 when a check cannot run (DNS lookup or validate postback times out or errors) and for internal errors, so PayFast retries.
- **Rule:** `payment_notices` rows are kept 5 years, then the raw body is redacted (E02 owns the job).
- **Rule:** For `COMPLETE` the handler calls `apply_payment` with `amount_fee` as the fee. A `REVERSED` or chargeback status sets a finance flag on the order; it never voids tickets automatically.
- **Why:** research recommendation 7, and the telecoms raw-store pattern without its two-step write risk.

### AD-11 — One gapless counter numbers tax invoices and credit notes (INV-12)
- **Binds:** E02, E03, E04
- **Prevents:** gaps from Postgres sequences (a rolled-back `nextval` leaves a hole) and two numbering series for invoices and credit notes.
- **Rule:** One row in `document_counters` holds the next number for the tax series. The issuing function locks that row with `for update`, takes the number and increments it in the same transaction as the document insert.
- **Rule:** Tax invoices use `INV-NNNNNN` and credit notes use `CN-NNNNNN`. Both draw from the same counter, so the numbers interleave in one unbroken run.
- **Rule:** Pro-forma invoices are not tax documents. They use their own series `PF-NNNNNN` from an ordinary sequence, where gaps are acceptable.
- **Why:** the telecoms repo uses `nextval`, which is not gapless. The counter lock serialises issuing, which is harmless at this volume.

### AD-12 — Tax documents are immutable server-side records
- **Binds:** E02, E03, E04
- **Prevents:** a tax invoice that changes after issue because a buyer edited their details, or a PDF built differently by each epic.
- **Rule:** When a tax invoice or credit note is issued, its function snapshots supplier details, buyer details, lines, VAT and totals into the document row. Later edits to delegates or companies never change an issued document.
- **Rule:** A Worker job renders the PDF from the snapshot with pdf-lib, stores it once in the private `documents` bucket, and records the storage path. The job never overwrites a stored PDF.
- **Rule:** Signed-in users fetch documents through `/api/documents/:id`, which reads the document row under RLS, then creates a short-lived signed URL. A `storage.objects` policy on the `documents` bucket mirrors the document row's read policy.
- **Rule:** Emails carry an HMAC-signed link (`/api/links/documents/:id?exp=&sig=`, secret `LINK_SIGNING_SECRET`), so guest buyers get their invoice without an account. The link lasts 90 days; afterwards the buyer signs in with the same email (AD-16). Emails never attach the PDF.
- **Rule:** Every tax invoice carries the buyer name. Above R5,000 it also carries the buyer address, and the buyer VAT number when the buyer is a VAT vendor. Checkout collects a billing address when the order total exceeds R5,000.
- **Why:** SARS requires retrievable invoices for 5 years and full details above R5,000 (research, South African rules).
- **Confirmed by spike S3 (2026-12-14):** pdf-lib renders a one-page tax invoice in a median 3 ms (standard fonts) and 69 ms (Plus Jakarta Sans, subset) in workerd. SightHost's `@react-pdf/renderer` does not start in a Worker (runtime Wasm compile is blocked), and browser rendering fails this AD (no stored file, re-rendering can change an issued document). Browser Rendering is not needed. Details: `spikes/pdf/README.md`.

### AD-13 — Money is integer cents, prices include VAT
- **Binds:** all
- **Prevents:** rounding drift between checkout, invoice, refund and credit note.
- **Rule:** Every amount is an integer number of ZAR cents in a column ending `_cents`. No float or `numeric` money columns are added.
- **Rule:** Ticket prices are VAT-inclusive. Each invoice line stores `vat_rate_bp` (basis points, 1500 today) and `vat_cents = round(gross_cents × rate / (10000 + rate))`.
- **Rule:** The rate comes from an effective-dated `tax_rates` row, never from a code constant.
- **Rule:** When tickets are issued, each ticket stores its own `gross_cents` and `vat_cents`. Discounts apply per ticket, and any remainder cent goes to the first tickets of the line. Invoice line totals equal the sum of their tickets.
- **Rule:** Credit notes reverse whole tickets, using each ticket's stored `gross_cents` and `vat_cents`.
- **Why:** 15% VAT is a fixed constraint today, but a rate change was proposed in 2025 and later withdrawn, so the rate can move.

### AD-14 — Every application email goes through one transactional outbox
- **Binds:** E02, E03, E04, E07, and every later email
- **Prevents:** lost emails when Resend fails, duplicate emails on PayFast retries, and each epic calling Resend its own way.
- **Rule:** State-changing functions insert rows into `email_outbox` in the same transaction as the change. Each row holds a template key, recipient, and template data.
- **Rule:** A Worker Cron Trigger drains the outbox every minute. A request that enqueues mail also starts a drain with `ctx.waitUntil(kickOutbox())`.
- **Rule:** The drain claims rows through the function `claim_outbox(batch)`, which uses `for update skip locked`, so two drains never send the same row.
- **Rule:** The drain sends through the Resend REST API with `Idempotency-Key` set to the outbox row id and a `User-Agent` header. It retries with backoff up to 8 attempts, then marks the row `failed` for the console.
- **Rule:** Transactional mail and invitation mail use separate sending subdomains. Every invitation carries an opt-out link and a one-click `List-Unsubscribe` header. Both point to an HMAC-signed `/api/links/unsubscribe` route, which appends a `withdrawn` consent row (AD-26).
- **Rule:** Supabase Auth sign-in codes do not use the outbox; they use Supabase custom SMTP (AD-5).
- **Why:** Cloudflare Queues would add a second durability layer that the database outbox already provides.

### AD-15 — Scheduled work splits by what it touches
- **Binds:** all
- **Prevents:** the same job scheduled twice in two places, and public HTTP endpoints for cron work.
- **Rule:** pg_cron runs jobs that touch only the database (order expiry, hold expiry, pro-forma lapse).
- **Rule:** Worker Cron Triggers run jobs that call outside systems or render files (outbox drain, PDF render). They run in the Worker's `scheduled()` handler, with no public URL.

### AD-16 — A delegate is one person per email address (answers OQ-12, proposed)
- **Binds:** E01, E02, E03, E07
- **Prevents:** duplicate people across events, and tickets that their named delegate cannot see.
- **Rule:** `delegates` has a unique key on the lower-cased, trimmed email. Checkout and booker assignment find or create the delegate by that key.
- **Rule:** Checkout never requires an account. A user account links to its delegate when the account's verified email matches.
- **Rule:** A delegate cannot change their own email. An admin merges or corrects delegate emails through one audited function (E01 designs it).
- **Rule:** A signed-in user may see a ticket when the user is the ticket's delegate, the order's buyer, or a company booker of the order's company. One RLS helper, `can_see_ticket(ticket_id)`, encodes this rule for every epic.
- **Why:** OKR-1 (no forced account) and OKR-7 (one record across years). Email is an acceptable identity key; two people sharing one inbox share one delegate record (Assumption 4).

### AD-17 — Ticket identity and QR payload are frozen
- **Binds:** E02, E03, E04, E05
- **Prevents:** breaking QR codes already issued, and personal data leaking through the QR.
- **Rule:** The QR payload is `AFRILINK-TICKET:<ticket uuid>` and nothing else (INV-9).
- **Rule:** A ticket UUID never changes owner. Replacing a delegate voids the old ticket and issues a new ticket with a new UUID (PRD UJ-2).
- **Rule:** The function `assign_delegate(ticket, delegate)` (owned by E03, used by E02 at checkout) names a delegate. Naming an unassigned ticket is not a replacement and keeps the UUID. Company bookers, `event_team` and `checkin_staff` (at the door, INV-4) may call it for unassigned tickets.
- **Rule:** `GET /api/tickets/:id` keeps working without sign-in for existing email links. It returns only event, ticket type, delegate display name and status.

### AD-18 — Admission is one atomic database call; online is the baseline (OQ-8)
- **Binds:** E05, E06
- **Prevents:** double admission across devices, and admission rules duplicated in browser code.
- **Rule:** The function `admit_ticket(ticket_id, event_id, device_id, decode_to_decision_ms)` locks the ticket row and returns `admitted`, or a refusal code and the first check-in time.
- **Rule:** `admit_ticket` refuses a void ticket (INV-6), a ticket already checked in (INV-5), a ticket for another event, and a ticket with no named delegate (INV-4).
- **Rule:** `admit_ticket` checks that the caller has `checkin_staff` for that event, or a role that implies it (AD-6).
- **Rule:** The check-in app runs online only in this initiative's baseline. Any offline mode that E05 adds must later replay scans through `admit_ticket`. That mode must show each conflict to the event team rather than overwrite it.
- **Why:** one round trip from a Johannesburg edge to an EU database fits the 3-second `Good` band for OKR-2. INV-5 cannot be guaranteed across offline devices, so offline is a deliberate, event-team-visible trade-off.

### AD-19 — Availability is capacity minus live tickets minus live holds
- **Binds:** E02, E03, E06
- **Prevents:** card and company orders computing availability differently, and deadlocks on multi-type orders.
- **Rule:** Availability per ticket type is `capacity − count(non-void tickets) − sum(live seat holds)`. The E02 migration drops the stored `sold` counter, so no function maintains a separate count. Voiding a ticket (refund, cancellation) releases its seat; a replacement voids one ticket and issues one, so the count does not change. A seat hold belongs to an order line and expires at a time set by the order kind: 30 minutes for card checkout, and a configurable period for pro-formas.
- **Rule:** Functions that touch several ticket types lock them in ascending `id` order.
- **Rule:** IF `apply_payment` finds no capacity for a paid order whose hold expired, THEN it sets the order to `on_hold` and issues no tickets (INV-3).
- **Why:** keeps today's row-lock design and extends it to multi-line orders. Whether pro-formas hold seats is a finance policy (`OQ-7`), so the period is a setting, with 0 meaning no hold.

### AD-20 — One append-only audit log, written inside the transaction
- **Binds:** all
- **Prevents:** audit rows that exist for some changes and not others, or that commit without the change.
- **Rule:** Each state-changing function inserts into `audit_log` (actor, source, action, entity, entity id, changed field names, time) in the same transaction. Audit rows hold ids and field names only, never personal values, so anonymisation needs no audit edits.
- **Rule:** `audit_log` has `actor_id uuid null` and `actor_kind` (`user`, `system`, `sql`). For user calls the function takes `actor_id` from `auth.uid()`. System-only functions (granted to `service_role` only) record `actor_kind = 'system'` and a job name.
- **Rule:** No role holds `update` or `delete` on `audit_log`.
- **Rule:** Every state-changing function first runs `set_config('app.via_fn', 'on', true)`. A trigger on orders, tickets, payments, documents and `user_roles` records `source = 'sql'` when that setting is unset. This counts manual edits for OKR-4.

### AD-21 — `src/ui` is the one shared component library (INV-13)
- **Binds:** all front-end work
- **Prevents:** each app styling its own buttons, cards, inputs and date pickers.
- **Rule:** `src/ui/` holds the shared components: Button, Card, Field (with Input, Select, Textarea, Checkbox, Radio), DatePicker, DateTimePicker, Dialog, Table, Badge, Alert, Spinner and EmptyState. Apps import them from `src/ui/index.js`.
- **Rule:** Components style themselves only from the tokens in `tailwind.config.js`. Pages pass variants and sizes, never raw colour classes to restyle them.
- **Rule:** Outside `src/ui/`, JSX must not contain the raw elements `<button>`, `<input>`, `<select>` or `<textarea>`. A CI guard script fails the build when it finds one.
- **Rule:** Every interactive primitive in `src/ui` (date and time fields, pickers, selects, dialogs, menus) is built on React Aria Components with `@internationalized/date`, styled with the Tailwind brand tokens (UX system, Headless base decision). Dates show in `Africa/Johannesburg` and `en-ZA` format. Public event pages hydrate only the islands that need these components; F0 records the public-page bundle size.
- **Rule:** `CTAButton` becomes a thin wrapper over `src/ui` Button in F0. Existing corporate pages migrate to `src/ui` in F0 so the guard passes. INV-13 is read as covering the corporate site as well as the portal (Assumption 5).

### AD-22 — Three portal apps, each one prerendered shell
- **Binds:** E01, E03, E04, E05, E06, E07
- **Prevents:** portal screens growing inside the corporate `App.jsx` route table, and each epic inventing its own router.
- **Rule:** The portal has three React apps under `src/apps/`: `account` (delegates and company bookers, served at `/account/*`), `console` (event team, finance, admin, at `/admin/*`) and `checkin` (at `/checkin/*`).
- **Rule:** Each app has one Astro page that prerenders its shell (`src/pages/account/index.astro`, and the same for `admin` and `checkin`). `run_worker_first` adds `/account/*`, `/admin/*` and `/checkin/*`. For a sub-path that is not a static asset, the Worker returns the app's shell `index.html`, so deep links work.
- **Rule:** All three apps use wouter for client routing and `src/lib/api` for data calls.
- **Rule:** The GitHub Pages copy shows a "portal not available here" message for these paths.

### AD-23 — Worker API conventions
- **Binds:** all
- **Prevents:** inconsistent route shapes, validation and errors across epics.
- **Rule:** The Worker uses Hono 4 for routing. New route groups mount under `/api/me`, `/api/company`, `/api/refund-requests`, `/api/documents`, `/api/checkin` and `/api/admin`. Existing paths (`/api/events`, `/api/checkout`, `/api/payfast/itn`, `/api/orders/:id`, `/api/tickets/:id`) keep working unchanged.
- **Rule:** Every request body is validated with a zod schema at the route edge.
- **Rule:** Errors return `{ "error": { "code": "SOLD_OUT", "message": "<user-facing text>" } }` with a matching HTTP status. Internal errors log details and return code `INTERNAL`.
- **Rule:** Worker code stays JavaScript ES modules with `// @ts-check` and JSDoc types. [ADOPTED: brownfield]
- **Rule:** Checkout, refund requests and company sign-up verify a Turnstile token server-side.

### AD-24 — Schema changes are forward-only CLI migrations
- **Binds:** all
- **Prevents:** schema drift between staging and production, and epics editing the hand-run SQL file in place.
- **Rule:** F0 converts `supabase/events-schema.sql` into the baseline migration under `supabase/migrations/`. Each epic adds timestamped forward-only migrations with the Supabase CLI.
- **Rule:** Migrations apply to staging before production. Nobody edits production schema in the dashboard.
- **Rule:** Every new table that holds personal or payment data enables RLS in the migration that creates it.

### AD-25 — Two environments, new keys from day one
- **Binds:** all
- **Prevents:** a production cut-over that changes keys, and test payments hitting production data.
- **Rule:** Staging and production each have their own Worker environment (`env.staging`, `env.production` in `wrangler.jsonc`), Supabase project and PayFast mode (sandbox, live).
- **Rule:** Both Supabase projects use publishable and secret API keys with asymmetric (ES256) JWT signing. No code reads the legacy `anon` or `service_role` keys.
- **Rule:** A deploy fails when a required secret is missing: `wrangler.jsonc` `secrets.required` where the installed wrangler supports it, else a CI check against `wrangler secret list`. `secrets.required` is unverified against wrangler 4.171 (Assumption 11).
- **Why:** Supabase deprecates the legacy keys in early 2027 (research).

### AD-26 — Personal data handling follows POPIA rules in the data layer
- **Binds:** E01, E02, E06, E07
- **Prevents:** consent stored as a mutable flag, exports leaking formulas or data, and anonymisation breaking tax records.
- **Rule:** `consents` is append-only. Each row holds delegate, purpose, given or withdrawn, the consent wording version and the time. The current state is the latest row.
- **Rule:** The invitation sender selects only delegates whose latest consent row for `event_invitations` is `given` (INV-10).
- **Rule:** The function `anonymise_delegate` replaces personal fields on the delegate and unissued records. It never changes issued tax documents, which keep their snapshot for the 5-year VAT retention period.
- **Rule:** CSV exports run in the Worker, escape formula-leading characters, and write an audit row per export.

### AD-27 — Every function checks its own caller
- **Binds:** all
- **Prevents:** a self-registered user calling a mutating function directly through `/rest/v1/rpc/*`, bypassing the Worker. Email sign-up is open, so every visitor can hold `authenticated`.
- **Rule:** Every `security definer` function granted to `authenticated` checks the caller with `has_role()` or a `can_*` helper before it changes anything. It raises `FORBIDDEN` when the check fails.
- **Rule:** Functions meant only for the server (`apply_payment` for PayFast, outbox claiming, document rendering, guest checkout) revoke `execute` from `public`, `anon` and `authenticated`, and grant it to `service_role` only.
- **Rule:** The EFT path calls a separate wrapper, `record_eft_payment`, granted to `authenticated` and checking `has_role('finance')`. That wrapper then calls `apply_payment`.
- **Rule:** No function accepts the actor as a parameter from `authenticated` callers (AD-20).
- **Why:** inside a security-definer function RLS does not apply, so the function is the only gate. A pgTAP gate calls every granted function as a plain signed-in user.

### AD-28 — Supabase Free plan for the first event, with our own backups and keep-alive
- **Binds:** F0, E02, E08, operations
- **Prevents:** losing paid orders and tax invoices on a plan with no managed backups, and a project paused for inactivity during the sales window.
- **Rule:** Staging and production each run on a Supabase Free project. These are the organisation's two active Free projects, so pgTAP and other database tests run on the Supabase CLI's local stack (Docker) in GitHub Actions and on any machine with Docker, never on a third hosted project.
- **Rule:** Nothing in the code depends on a Pro-only feature. Moving production to Pro is a billing change on the same project, with no data move and no code change.
- **Rule:** A GitHub Actions workflow (`.github/workflows/backup.yml`) runs every night, and on demand before each production migration. It runs `supabase db dump` for roles, schema and data over the IPv4 session pooler connection string. It copies the private documents bucket (tax invoices and credit notes), encrypts the output with `age` to an Afrilink-held public key, and writes it to a private Cloudflare R2 bucket (`afrilink-portal-backups`). Nightly copies are kept 30 days, and the copy taken after each event closes is kept 5 years (SARS record retention).
- **Rule:** The minute-by-minute outbox drain (AD-14) queries production on every run, so the project never sits idle for 7 days. The drain job also writes a heartbeat row, and the console warns when the last heartbeat is older than 1 hour.
- **Rule:** Event cover and gallery images stay in the public `event-media` bucket but are compressed to 300 KB or less on upload, and the Worker serves them with long `Cache-Control` headers so Cloudflare's cache absorbs repeat egress.
- **Rule:** Upgrade production to Pro when any of these holds: the database passes 400 MB or storage passes 800 MB; monthly egress passes 4 GB; ticket revenue for an event passes a threshold Afrilink names (Open questions); or a backup restore drill fails.
- **Why:** the first event is the test of the portal, and the Free plan covers its load. Free has no daily backups and no point-in-time recovery, and it pauses after 7 idle days. Our own encrypted dump plus a busy drain job closes the gaps that matter: losing money records and an unexpected pause. [ASSUMPTION: custom SMTP for Auth and `pg_cron` both work on the Free plan; spike S1 confirms both.]

## Consistency conventions

| Concern | Convention |
|---|---|
| Table and column names | `snake_case`, plural tables (`orders`, `ticket_types`). Foreign keys `<singular>_id`. Timestamps end `_at` |
| Status values | Lower-case `snake_case` text with a `check` constraint, matching the PRD order lifecycle (`pending`, `awaiting_eft`, `on_hold`, `refund_requested`, `partly_refunded`) |
| IDs | New business tables use `uuid` (`gen_random_uuid()`). Existing `bigint` ids on `events`, `ticket_types`, `event_media` stay |
| Money | Integer ZAR cents in `*_cents` columns (AD-13). Display `R 1 234.50` with `en-ZA` formatting in `src/lib/format.js` |
| Dates | Store `timestamptz` in UTC. Display in `Africa/Johannesburg`. API JSON uses ISO 8601 strings |
| Postgres functions | Verb-first `snake_case` (`apply_payment`, `admit_ticket`). Security definer with `set search_path = ''` and schema-qualified names. `execute` revoked from `public` and granted only to the roles that call it (AD-27). Policies call helpers as `(select has_role(...))` so Postgres caches the result per statement |
| Function errors | `raise exception '<CODE>'` with a stable upper-case code; the Worker maps codes to HTTP status and message |
| API paths | Lower-case, plural nouns, kebab-case: `/api/me/tickets`, `/api/admin/refund-requests/:id/approve` |
| API JSON | `camelCase` keys in request and response bodies; the Worker maps to `snake_case` columns |
| Error envelope | `{ "error": { "code", "message" } }` (AD-23) |
| Mutations | Through Postgres functions only (AD-8); one audit row each (AD-20) |
| Auth on requests | `Authorization: Bearer <supabase access token>`; staff areas also carry the Access JWT (AD-7) |
| Email templates | `worker/email/templates/<key>.js` exporting `{ subject, html, text }` from data; template key equals the outbox `template` value |
| Logging | `console.log` / `console.error` one-line JSON with `route`, `orderId` or `ticketId`, `code`; never log email addresses, names, tokens or notice bodies (notice bodies live in `payment_notices`) |
| Config | Non-secret settings in `wrangler.jsonc` `vars` per environment; secrets via `wrangler secret put`; business settings (VAT rate, hold periods, supplier details) in database tables |
| Front-end files | Components `PascalCase.jsx`; hooks `useThing.js`; one component per file; apps never import from another app |
| Tests | Worker unit tests beside code as `*.test.js` (vitest); SQL function tests as `supabase/tests/*.sql` (pgTAP) |

## Stack

Versions read from the npm registry on 2026-12-08, or confirmed from `package.json`. Pin to the major shown.

| Name | Version | Note |
|---|---|---|
| Cloudflare Workers (Paid plan) | compatibility date `2026-10-01`, `nodejs_compat` | ADOPTED from `wrangler.jsonc` |
| wrangler | 4.171.x | repo has ^4.151.0 |
| Astro | 7.4.x | repo has ^7.3.8 |
| @astrojs/react | 7.1.x | |
| React / React DOM | 19.3.x | repo has ^19.2.8 |
| Tailwind CSS | 3.4.x | stays on v3; v4.3.5 exists, migration deferred |
| @supabase/supabase-js | 2.120.x | Worker and browser (browser for Auth only, AD-4) |
| Supabase CLI (`supabase`) | 3.5.x | migrations and type checks (AD-24) |
| Supabase (Free plan, staging and production) | Postgres per project default | Free plan for the first event (AD-28); Pro is an in-place upgrade; region set at creation |
| hono | 4.13.x | 5.0.0 was published on 2026-12-08; do not adopt a day-old major |
| zod | 4.6.x | request validation (AD-23) |
| jose | 6.3.x | JWKS verification for Supabase and Access tokens |
| pdf-lib, @pdf-lib/fontkit | 1.17.1, 1.1.1 | confirmed by spike S3; last release 2022, so watch for a maintained fork. Fonts: static Plus Jakarta Sans 400/700 in `worker/pdf/fonts/` (OFL) |
| qrcode | 1.5.4 | ADOPTED; renders ticket QR |
| barcode-detector | 3.2.x | zxing-wasm polyfill for iPhone scanning; serve the `.wasm` from our own origin |
| react-aria-components, @internationalized/date | 1.x, 3.x | headless base for every interactive `src/ui` primitive (AD-21); versions not yet read from the registry, so pin at F0 |
| wouter | 3.13.x | portal app routing (AD-22) |
| lucide-react | 1.x | ADOPTED icons |
| vitest | 4.x | `@cloudflare/vitest-pool-workers` 0.23 needs vitest ^4.1; do not take vitest 5 |
| @cloudflare/vitest-pool-workers | 0.23.x | Worker tests in the Workers runtime |
| oxlint | 1.x | ADOPTED lint |
| PayFast | hosted payment page (redirect), Refunds API | Onsite form not used |
| Resend | REST API, Pro plan | plus custom SMTP for Supabase Auth |
| Cloudflare Access, Turnstile | Zero Trust Free; Turnstile | |

## Structural seed and operations

**Environments:**

| | Staging | Production |
|---|---|---|
| Worker | `env.staging`, on a `staging.` subdomain or workers.dev (Assumption 6) | `env.production`, `afrilinkcorp.co.za` and `www` |
| Supabase | own Free project | own Free project (AD-28); region `eu-west-2` (Assumption 7; London or Frankfurt, chosen once because it cannot change). Pro is the in-place upgrade path |
| PayFast | sandbox | live, after merchant verification |
| Resend | same account, test recipients only | verified transactional and invitations subdomains |
| Access, Turnstile | test keys | production keys |

**Deploy and CI.** A GitHub Actions workflow runs on every pull request: `oxlint`, vitest (Worker), pgTAP (against a local Supabase), the `src/ui` raw-element guard (AD-21) and the `systemClient` import guard (AD-3). Merging to `main` deploys staging with `wrangler deploy --env staging` and applies migrations to staging. Production deploys and production migrations run by a manual approval step. The existing GitHub Pages workflow stays as a static preview.

**Operational envelope:**
- **Backups:** the Free plan has no managed backups or point-in-time recovery. A nightly encrypted dump of the database and the documents bucket goes to Cloudflare R2 (AD-28). Recovery point is up to 24 hours, so a manual backup also runs before each production migration and at the close of each sales day during the first sales week (Assumption 8).
- **Scaling:** none planned; sizing is far below plan limits.
- **SLO rails:** checkout and ITN error rate under 1% per day; outbox rows older than 15 minutes in `pending` trigger a console warning; admit decision under 3 s at the median on event day.
- **Cost envelope (fixed):** Workers Paid $5 (includes R2's free 10 GB for backups), Supabase Free $0, Resend Pro $20, Access and Turnstile $0. About $25 a month. Moving production to Supabase Pro adds $25 a month (AD-28 triggers). Browser Rendering is not used unless spike `S3` fails.
- **Metered costs:** PayFast fees per payment (OKR-8), R2 per refund. Resend overage $0.90 per 1,000 emails. No platform percentage on tickets.
- **Pre-ship gates:**
  1. Payment path: a sandbox purchase end to end on staging, plus a R5 live purchase and live refund in production before sales open.
  2. Numbering: a pgTAP test that issues documents in concurrent transactions and asserts no gaps (AD-11).
  3. Admission: a pgTAP test that two concurrent `admit_ticket` calls admit once (AD-18).
  4. RLS: a pgTAP suite per role asserting what each role can and cannot read (INV-7).
  5. Function grants: a pgTAP test calls every function granted to `authenticated` as a plain signed-in user and expects `FORBIDDEN` (AD-27).
  6. ITN negative paths: forged signature, repeated notice, and a transient validate failure followed by a retry that applies the payment (AD-10).
  7. Check-in rehearsal on the venue's network with staff phones (PRD risk table).
  8. Backup restore drill: a manually triggered GitHub Actions job restores the latest R2 backup into the Supabase CLI's local stack, decrypts it, and run the pgTAP suite and an invoice-count check against it (AD-28).

**Directory scaffold** (new or changed paths only):

```text
worker/
  index.js                 # Hono app: mounts routes, exports fetch() and scheduled()
  middleware/              # auth.js (Supabase JWT), access.js (Cf-Access JWT), turnstile.js, errors.js
  lib/                     # supabase.js (userClient, systemClient), money.js, csv.js, http.js
  payfast/                 # sign.js, itn.js (from payfast.js), refunds.js
  email/                   # drain.js, templates/<key>.js
  pdf/                     # documents.js (tax invoice, credit note, pro-forma)
  routes/                  # public.js, checkout.js, payfast.js, me.js, company.js,
                           # refunds.js, documents.js, links.js, checkin.js, admin/*.js
  jobs/                    # outbox.js, render-documents.js, kick.js (the only jobs export routes may import)
src/
  ui/                      # shared component library (AD-21), index.js barrel
  apps/
    account/               # delegate + company booker app (/account/*)
    console/               # organiser console (/admin/*)
    checkin/               # check-in app (/checkin/*)
  lib/
    api/                   # fetch client for /api (replaces eventsApi.js over time)
    auth/                  # Supabase Auth browser client and session hook
    format.js              # money and date formatting
  pages/
    account/index.astro    # app shells (AD-22); Worker serves them for deep links
    admin/index.astro
    checkin/index.astro
  components/, views/      # corporate site; migrates to src/ui in F0
.github/
  workflows/backup.yml     # nightly encrypted dump to R2 (AD-28)
supabase/
  migrations/              # baseline from events-schema.sql, then per-epic migrations
  tests/                   # pgTAP
scripts/
  check-ui-guard.mjs       # AD-21 raw-element guard
  check-system-client.mjs  # AD-3 import guard
```

**Core entities** (names and relationships only; columns belong to each `arch-epic`):

```mermaid
erDiagram
    EVENTS ||--o{ TICKET_TYPES : offers
    EVENTS ||--o{ EVENT_MEDIA : shows
    EVENTS ||--o| EVENT_ARCHIVE_ENTRIES : "is remembered by"
    PROMO_CODES }o--o{ TICKET_TYPES : discounts
    COMPANIES ||--o{ ORDERS : "pays for"
    USER_ACCOUNTS ||--o{ USER_ROLES : holds
    USER_ACCOUNTS ||--o{ ORDERS : places
    DELEGATES |o--o| USER_ACCOUNTS : "signs in as"
    ORDERS ||--|{ ORDER_LINES : contains
    ORDER_LINES ||--o{ SEAT_HOLDS : reserves
    ORDER_LINES ||--o{ TICKETS : "issues"
    TICKET_TYPES ||--o{ ORDER_LINES : "is bought as"
    DELEGATES ||--o{ TICKETS : holds
    TICKETS ||--o| CHECK_INS : "is admitted by"
    ORDERS ||--o{ PAYMENTS : "is paid by"
    PAYMENT_NOTICES }o--o| PAYMENTS : "evidences"
    ORDERS ||--o{ DOCUMENTS : "is billed by"
    DOCUMENTS ||--o{ DOCUMENTS : "credit note references"
    ORDERS ||--o{ REFUND_REQUESTS : "may have"
    DELEGATES ||--o{ CONSENTS : gives
    EMAIL_OUTBOX }o--|| ORDERS : "notifies about"
    AUDIT_LOG }o--o| USER_ACCOUNTS : "records actor"
```

`DOCUMENTS` holds tax invoices, credit notes and pro-formas, told apart by a `kind` column. `DOCUMENT_COUNTERS`, `TAX_RATES` and `SETTINGS` are single-purpose configuration tables and are left out of the diagram.

## Contract index

Each contract is designed in the owning epic's `arch-epic` and lives in code at the canonical path. No ticket tree exists yet, so the `arch-epic` folders are planned, not linked.

| Contract | Status | Owning epic | Canonical path |
|---|---|---|---|
| Role model, `has_role()` with its implications, `grant_role`/`revoke_role`, `can_see_ticket()`, access-token hook | planned | E01 | `supabase/migrations/*_e01_roles.sql` |
| Worker auth middleware and client factories | planned | E01 (F0 seeds) | `worker/middleware/auth.js`, `worker/lib/supabase.js` |
| Error envelope and error-code map | planned | F0 | `worker/middleware/errors.js` |
| Order lifecycle states and transition functions | planned | E02 | `supabase/migrations/*_e02_orders.sql` |
| `apply_payment` signature and outcomes; `record_eft_payment` wrapper | planned | E02 (E03 owns the wrapper) | `supabase/migrations/*_e02_payments.sql` |
| `payment_notices` store and ITN handling | planned | E02 | `worker/routes/payfast.js`, `worker/payfast/itn.js` |
| Document numbering and `documents` snapshot | planned | E02 (E03, E04 extend) | `supabase/migrations/*_e02_documents.sql`, `worker/pdf/documents.js` |
| Seat holds and availability view | planned | E02 (E03 extends) | `supabase/migrations/*_e02_holds.sql` |
| Email outbox row shape and template keys | planned | F0 | `supabase/migrations/*_f0_outbox.sql`, `worker/email/templates/` |
| Audit log shape | planned | F0 | `supabase/migrations/*_f0_audit.sql` |
| Company functions and `assign_delegate` | planned | E03 (E02 and E05 call it) | `supabase/migrations/*_e03_companies.sql` |
| Refund request states, `record_refund`, credit note issue | planned | E04 | `supabase/migrations/*_e04_refunds.sql`, `worker/payfast/refunds.js` |
| `admit_ticket` and refusal codes | planned | E05 | `supabase/migrations/*_e05_checkin.sql` |
| Admin API surface (`/api/admin/*`) | planned | E06 | `worker/routes/admin/` |
| Consent rows and invitation selection | planned | E02 (capture), E07 (use) | `supabase/migrations/*_e02_consent.sql` |
| Public events API (`/api/events`), archive fields | existing, extended | E08 | `worker/routes/public.js` |
| Shared component API (`src/ui`) | planned | F0 | `src/ui/index.js` |
| HMAC-signed link format (documents, unsubscribe) | planned | F0 | `worker/routes/links.js` |

## Capability map

| Epic | Capabilities | Worker modules | Front end | Governing ADs and conventions |
|---|---|---|---|---|
| F0 Foundation (new, see below) | enablers for all | `index.js`, `middleware/`, `lib/`, `jobs/outbox.js`, `jobs/kick.js`, `routes/links.js` | `src/ui`, app shells, `src/lib/api`, `src/lib/auth` | AD-1, AD-3, AD-14, AD-15, AD-20, AD-21, AD-22, AD-23, AD-24, AD-25, AD-27 |
| E01 Accounts, roles and My Tickets | CAP-1, CAP-5 | `middleware/auth.js`, `middleware/access.js`, `routes/me.js` | `apps/account` (sign-in, My Tickets) | AD-2, AD-4, AD-5, AD-6, AD-7, AD-16, AD-17, AD-27 |
| E02 Individual registration and checkout | CAP-2, part CAP-4 | `routes/checkout.js`, `routes/payfast.js`, `payfast/`, `pdf/`, `routes/documents.js` | Events page checkout (BookingModal rebuilt on `src/ui`) | AD-8, AD-9, AD-10, AD-11, AD-12, AD-13, AD-16, AD-19, AD-26 |
| E03 Company bulk booking | CAP-3, part CAP-4 | `routes/company.js`, `routes/admin/payments.js` (EFT match) | `apps/account` (company), `apps/console` (finance) | AD-9, AD-11, AD-12, AD-13, AD-17, AD-19 |
| E04 Refund requests | CAP-6, part CAP-4, CAP-5 | `routes/refunds.js`, `routes/admin/refunds.js`, `payfast/refunds.js` | `apps/account`, `apps/console` | AD-8, AD-11, AD-12, AD-13, AD-20 |
| E05 Check-in and attendance | CAP-7 | `routes/checkin.js` | `apps/checkin` | AD-6, AD-17, AD-18 |
| E06 Organiser console | CAP-8, part CAP-1, CAP-6 | `routes/admin/*` | `apps/console` | AD-7, AD-8, AD-20, AD-26 |
| E07 Delegate database and invitations | CAP-9 | `routes/admin/delegates.js`, email templates | `apps/console`, `apps/account` (consent) | AD-14, AD-16, AD-26 |
| E08 Event archive | CAP-10 | `routes/public.js`, `routes/admin/archive.js` | corporate events views, `apps/console` | AD-23 |

### Delivery sequence

Spikes run first and in parallel. Each spike is time-boxed to 2 days and ends with a written yes/no and the code kept as the seed.

| Step | Work | Proves or delivers | Blocks |
|---|---|---|---|
| S1 | Auth spike | Worker verifies an ES256 Supabase token via JWKS with jose; forwarded token runs a select under RLS with the publishable key; `has_role()` reads `user_roles`; email OTP arrives through Resend SMTP on a Free project; `pg_cron` runs on a Free project; Access scoped to `/admin/*` only | F0, E01 |
| S2 | PayFast spike | Sandbox ITN reaches the staging Worker and lands in `payment_notices`; `amount_fee` present; Refunds API behaviour in sandbox (expected: live only, so plan the R5 live test) | E02, E04 |
| S3 | PDF spike | pdf-lib renders a one-page tax invoice in a Worker under the Paid CPU limit, with standard fonts and with Plus Jakarta Sans; stores to a private bucket and serves a signed URL | E02 |
| S4 | Scan spike | BarcodeDetector plus polyfill reads the existing QR on iPhone Safari and Android Chrome; scan-to-decision time against staging; venue connectivity question put to the event team (OQ-8) | E05 |
| F0 | Foundation | Migrations baseline, staging and production environments with new keys, Hono refactor keeping existing routes, error envelope, outbox and drain (ticket email moves onto it), audit log, `src/ui` library and guard, app shells, CI | all epics |
| 1 | E01 | Sign-in, roles, RLS on all personal and payment tables, My Tickets | E02..E08 |
| 2 | E02, with E06 slice A (events, ticket types, promo codes, orders list) | Individual sales on the new model; console replaces dashboard edits for setup | E03, E04, E05, E07 |
| 3 | E03, with E06 slice B (EFT matching, company bookings) | Company sales | — |
| 4 | E05, with E06 slice C (check-in staff assignment, live attendance) | Door admission | event day |
| 5 | E04, with E06 slice D (refund approvals) | Refunds | — |
| 6 | E07 | Delegate database and invitations | next edition |
| 7 | E08 | Archive publishing | — |

```mermaid
flowchart LR
    S1[S1 auth] --> F0
    S2[S2 PayFast] --> E02
    S3[S3 PDF] --> E02
    S4[S4 scan] --> E05
    F0[F0 foundation] --> E01
    E01 --> E02
    E02 --> E03
    E02 --> E05
    E02 --> E04
    E02 --> E07
    E01 --> E06A[E06 slices]
    E06A --> E08
    E03 -.event-day minimum.-> DAY((first event))
    E05 -.-> DAY
    E06A -.-> DAY
```

Steps 1 to 4 are the PRD's "must work on the day" set (E01, E02, E03, E05, E06). E04, E07 and E08 can follow the first event, as the PRD allows. E06 is delivered in slices beside the epic whose data it manages, not as one late epic, because OKR-4 needs console paths as soon as each record type exists.

## Explicitly deferred decisions

| Deferred decision | Owning epic | Revisit trigger |
|---|---|---|
| Column lists, function signatures beyond the names fixed here, and API payloads | each `arch-epic` | When the epic is planned |
| Promo code rules (stacking, per-type limits, use counts) and early-bird as price window versus ticket type | E02 | E02 `arch-epic` |
| Order quantity limits for individuals and companies (`OQ-11`) | E02, E03 | E02 `arch-epic`; default stays 10 for individuals |
| Whether pro-formas hold seats, and for how long (`OQ-7`) | E03 | Afrilink finance answers `OQ-7`; mechanism is fixed by AD-19 |
| EFT reference format and the matching screen's search rules (`OQ-6`) | E03 | Afrilink finance answers `OQ-6` |
| Refund policy rules, partial refunds per ticket, fee retention (`OQ-3`) | E04 | Policy approved by Afrilink and legal |
| Refunds API versus manual record as the default path (`OQ-4`) | E04 | Spike `S2` result and the R5 live test |
| Offline check-in mode (`OQ-8`) and its device data handling | E05 | Event team confirms venue connectivity; reconciliation rule fixed by AD-18 |
| Once-per-day versus once-per-event admission (`OQ-14`) | E05 | Event team decision; `admit_ticket` takes an optional day key if needed |
| Naming legacy tickets at the door versus in migration (`OQ-13`, `OQ-10`) | E01, E05 | Before E05 ships |
| Invitations through the outbox versus Resend Marketing | E07 | Invitation list size exceeds Resend Pro allowance or needs campaign features |
| Rate limiting beyond Turnstile (Workers Rate Limiting binding) | E02 | Abuse seen on staging or in the first sales hour |
| Tailwind v4 migration | none in this initiative | After E08, or when a needed library requires v4 |
| Accounting system export (`OQ-6`) | later initiative | Finance names the system |
| Ticket transfer by delegates (`OQ-9`) | later | Refund requests show demand |
| Badge printing, wallet passes, native app | later | PRD "Later" triggers |
| Move production to Supabase Pro (daily backups, point-in-time recovery, no pause) | operations | Any AD-28 upgrade trigger, or before the second event |

## Open questions

**For the spine** (answer before the step named):

| Question | Who answers | Needed by |
|---|---|---|
| Does Cloudflare Access scope cleanly to `/admin/*` and `/api/admin/*` on a custom-domain Worker with static assets? If not, AD-7 drops to Supabase roles only | Spike S1 | F0 |
| Supabase production region: London (`eu-west-2`) or Frankfurt (`eu-central-1`)? Measure latency from a Johannesburg Worker before creating the project | Architect with spike S1 | F0 |
| Is Afrilink VAT-registered, and what supplier name, address and VAT number go on invoices (`OQ-6`)? AD-12 and AD-13 assume registration | Afrilink finance | E02 |
| Does INV-13 cover the existing corporate pages, or only portal pages? AD-21 assumes both | Afrilink, via John | F0 |
| Next event date (`OQ-1`), which sets whether steps 1 to 4 fit | Afrilink | Before E02 |
| Above what ticket revenue per event should production move to Supabase Pro for managed backups (AD-28)? Until answered, the first event runs on Free with our own nightly backups | Afrilink | Before sales open |
| Who holds the `age` private key that decrypts backups, and where is it kept offline (AD-28)? | Afrilink | F0 |

**PRD changes** (approved by Afrilink on 2026-12-14 and applied in PRD 1.7.0; the PRD numbers the new invariants INV-14 accessibility, INV-15 SAST, INV-16 tax documents never change, INV-17 money in cents):

| What | Where in the PRD | Why |
|---|---|---|
| Add a foundation epic `F0` (or fold its items into E01 explicitly): migrations baseline, environments, new keys, Hono refactor, outbox, audit log, `src/ui` library, CI guards | Epic map, before E01 | Every epic depends on these; leaving them implicit pushes them into E01 and hides their size |
| Mark `OQ-15` settled by AD-2, AD-3 and AD-27, and drop the `[ASSUMPTION]` on INV-7 once spike S1 passes | Invariants INV-7; Deferred decisions OQ-15 | The research and this spine answer it |
| Mark `OQ-5` settled: email one-time code (AD-5) | Deferred decisions OQ-5 | Decided here |
| Mark `OQ-12` proposed-settled: delegate keyed by email, guest checkout, link on verified email, `can_see_ticket` rule (AD-16) | Shared nouns (Delegate); OQ-12 | Removes the E02 blocker |
| Mark `OQ-4` partly settled: Refunds API with manual-record fallback, confirmed by spike S2 | OQ-4 | Research answer |
| Clarify INV-12: one unbroken sequence for tax invoices and credit notes; pro-formas excluded | Invariants INV-12; Shared nouns (Invoice) | A pro-forma is not a tax document; including it would force gapless numbering on lapsed quotes |
| Add an invariant: issued tax invoices and credit notes are never changed after issue (AD-12) | Invariants (INV-16) | SARS retention, and POPIA anonymisation must not alter them |
| Add an invariant: money is stored in ZAR cents and prices include 15% VAT (AD-13) | Invariants (INV-17) | Every epic prices and invoices; one rule prevents drift |
| State that INV-5 holds only for online check-in; offline mode, if added, reports conflicts (AD-18) | Invariants INV-5; OQ-8 | INV-5 cannot be guaranteed across disconnected devices |
| Clarify INV-13 scope (portal only, or corporate site too) | Invariants INV-13 | AD-21 assumes the whole site; the guard script needs a clear scope |
| Add billing address capture for orders over R5,000 | E02 Delivers; Shared nouns (Order) | SARS full tax invoice requirement above R5,000 |
| Add "Payment notice" and "Seat hold" as shared nouns, and split Invoice into tax invoice, credit note and pro-forma kinds | Shared nouns table | They cross E02, E03 and E04 |
| Add a `disputed` order state (`paid → disputed`) for a PayFast `REVERSED` notice or chargeback, resolved by finance | Order lifecycle diagram | AD-10 records chargebacks; the PRD lifecycle has no state for them |
| Reorder delivery: E06 ships in slices beside E02, E03, E05 and E04, not as one epic | Epic map, "First epic" paragraph | OKR-4 needs console paths as each record type lands |
| Add POPIA operator agreement for Cloudflare alongside Supabase and Resend | Risks table, POPIA row | Cloudflare processes request data, including the Access identity |

## Assumptions

Judgment calls made without a person present. Each names the decisions or sections it affects.

1. No live sales have happened on the current system, so `OQ-10` migrates test data only (Context; AD-24).
2. Sizing: up to 2,000 delegates per event, 500 checkouts in the first sales hour, 50 staff accounts, 20 check-in devices (Context; Structural seed).
3. Check-in staff are not behind Cloudflare Access; they use Supabase sign-in and an event-scoped role (AD-7).
4. Email is an acceptable identity key for one delegate across events; people sharing an inbox share a record (AD-16).
5. INV-13 covers the existing corporate pages as well as portal pages (AD-21).
6. Staging Worker runs on a `staging.` subdomain or workers.dev (Structural seed).
7. Production Supabase region is `eu-west-2` until spike S1 measures latency (Structural seed).
8. A recovery point of up to 24 hours is acceptable for the first event, given extra manual backups in the first sales week (AD-28; Structural seed).
15. Custom SMTP for Supabase Auth and `pg_cron` are available on the Free plan; spike S1 confirms (AD-28).
16. React Aria Components replaces react-day-picker as the `src/ui` base, following the UX system's recommendation; F0 checks the public-page bundle size (AD-21).
9. Afrilink is VAT-registered, so every paid order gets a tax invoice (AD-12, AD-13).
10. A foundation epic `F0` holds the cross-cutting enablers (Capability map; approved and added to PRD 1.7.0).
11. `secrets.required` in `wrangler.jsonc` works in wrangler 4.171; a CI check is the fallback (AD-25).
12. HMAC-signed document links last 90 days (AD-12).
13. Outbox retries stop after 8 attempts and pending rows older than 15 minutes raise a console warning (AD-14; Structural seed).
14. The PRD's OKR bands are unconfirmed; decisions were checked against them as written (Context).
