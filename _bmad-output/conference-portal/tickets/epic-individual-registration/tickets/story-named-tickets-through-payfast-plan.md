---
title: 'A delegate buys tickets for named people through PayFast, and each person receives their own ticket'
type: feature
ticket: '1'
created: '2026-12-14'
status: built
baseline_revision: 'bc7f33dbb0bde60849edef3c76817be4daf43734'
route: full
route_source: auto
risk: high
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 1
followup_review_recommended: true
context: ['_bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md', '_bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md', '_bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md', '_bmad-output/conference-portal/tickets/epic-individual-registration/tickets/story-named-tickets-through-payfast.md']
warnings: [oversized]
deferred: []
---

<intent-contract>

## Intent

**Traces:** E02-REQ-01, E02-REQ-02, E02-REQ-03, E02-REQ-04, E02-REQ-05, E02-REQ-06, E02-REQ-07, E02-REQ-08, E02-REQ-09, E02-REQ-10, E02-REQ-11, E02-REQ-12, E02-REQ-13, E02-REQ-14, E02-REQ-15, E02-REQ-16, E02-REQ-17, E02-REQ-18, E02-REQ-19, E02-REQ-20, E02-REQ-21, E02-REQ-22, E02-REQ-23, E02-REQ-24, E02-REQ-25, E02-REQ-26, E02-REQ-27, E02-REQ-28, E02-REQ-29, INV-2, INV-7, INV-8, INV-9, INV-13, INV-14, INV-15, INV-17, OKR-1, OKR-8

**Problem:** Checkout is a modal that sells one type at one price to one unnamed buyer: no early-bird window, no per-ticket delegate, no Turnstile, no consent, no stored PayFast notice or fee, and `complete_order()` plus a stored `sold` counter instead of AD-9's `apply_payment` and AD-19's availability.

**Approach:** Forward migrations add settings, tax rates, early-bird and sales-start columns, order lines, seat holds, payments, payment notices and consents; `create_checkout_order` holds seats, `submit_checkout_details` names delegates (find-or-create by email) and records consent, `apply_payment` issues one ticket per named delegate with gross/VAT cents and one email each. The ITN handler (ported from SightHost) stores the raw notice first, runs AD-10's five hard checks and records each result. A four-step checkout page on `src/ui` replaces `BookingModal`.

## Boundaries & Constraints

**Always:** INV-2 (an order becomes paid only through `apply_payment` after a notice that passed all five checks). INV-7 (RLS on every new table, no write grants for `anon`/`authenticated`, new functions `service_role` only, gate 4/5 tests updated). INV-8 (`TURNSTILE_SECRET_KEY`, PayFast passphrase, Supabase secret key stay in the Worker; none in `dist/`). INV-9 (QR stays `AFRILINK-TICKET:<uuid>`). INV-13 (checkout UI only from `src/ui`; new shared components live there; `npm run guards` passes). INV-14 (WCAG 2.2 AA: visible labels, errors in text and in a summary, stepper `aria-current="step"`, hold timer announces at 5 min and expiry only, status never by colour alone). INV-15 (dates SAST with "SAST", stored UTC). INV-17 (integer ZAR cents, VAT-inclusive, `vat = round(gross × bp / (10000 + bp))` per ticket, rate from `tax_rates`, no fee line). Spine conventions: functions `security definer`, `set search_path = ''`, `set app.via_fn = 'on'` when writing, `write_audit` per changed row, upper-case error codes, camelCase JSON, zod at the route edge, `// @ts-check`, one-line JSON logs with no names, emails or notice bodies. Paths `/api/checkout`, `/api/payfast/itn`, `/api/orders/:id`, `/api/tickets/:id`, `/events/ticket/?id=` keep working; `/api/tickets/:id` keeps its response keys.

**Never:** promo codes (story 2), tax invoices, billing address, invoice links (story 3), on-hold capacity decision, failed-payment email, reversal/`disputed`, second-payment alert, notice redaction job, 500 on unrunnable checks beyond what Design Notes state (story 4); company orders or `assign_delegate` (E03); consent withdrawal (E07); console screens (E06). No numeric money, no `nextval` numbering, no SightHost subscription/saga code, no edits to existing migration files, no `_bmad/` changes, no `git add -A`, no push.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| E02-REQ-02, E02-REQ-03 | Price and window | type with early-bird R 2 500 until T, full R 3 500; one type `sales_start_at` in the future, one past `sales_end_at` | before T: unit 250000; after T: 350000; `/api/events` marks the two closed types `not_yet` / `sales_closed`; checkout does not offer them | holding a closed type → 409 `SALES_CLOSED` / `SALES_NOT_OPEN` |
| E02-REQ-04, E02-REQ-05 | Hold | `POST /api/checkout` 2 of a capacity-10 type, valid Turnstile | `{ orderId, holdExpiresAt (now+30 min), lines, totalCents, vatCents }`; pending order + seat hold; availability 8 | — |
| E02-REQ-06 | Last seat | 1 left; two holds of 1 in turn | first holds; second 409 `SOLD_OUT`; UI Alert, back to step 1, choice kept | — |
| E02-REQ-07 | Order limit | 11 tickets, setting 10 | 400 `ORDER_LIMIT` envelope, no order | — |
| E02-REQ-09 | Expiry | hold older than 30 min; `expire_unpaid_orders()` | order `expired`, hold `released_at` set, seats available | — |
| E02-REQ-10, E02-REQ-11 | Delegates | `POST /api/checkout/:id/pay`, delegates `A@x.co ` and `a@x.co` | one `delegates` row `a@x.co`; two `order_delegates` rows | missing name/email → 400 `INVALID_CHECKOUT_DETAILS`; count ≠ quantity → 400 `DELEGATE_COUNT` |
| E02-REQ-12 | Guest | no Authorization header | checkout works | — |
| E02-REQ-13 | Bot check | token missing or siteverify `success:false` | 403 `TURNSTILE_FAILED`; no order row | — |
| E02-REQ-14, E02-REQ-15 | Consent | submit untouched, then ticked | consent box starts unticked; rows `not_given` then `given`, each with wording version and time | — |
| E02-REQ-16, E02-REQ-17 | Summary | 2 × R 3 500,00 | lines, "VAT included R 913,04", total R 7 000,00; no fee line; button "Pay R 7 000,00 with PayFast" | — |
| E02-REQ-18 | Hand-off | pay call | signed PayFast form, `amount` = order total, `m_payment_id` = order id | hold lapsed → 409 `HOLD_EXPIRED`; not pending → 409 `ORDER_NOT_PENDING` |
| E02-REQ-19, E02-REQ-20 | Notice | any POST to ITN | `payment_notices` row (raw body, source IP, time) before any check; `checks` holds signature, merchant, sourceIp, amount, validate results; `outcome` set | capture fails → 500 |
| E02-REQ-20 | Bad notice | forged signature / wrong merchant / amount / validate ≠ VALID | outcome `rejected`, 400 `INVALID_NOTIFICATION`, order unchanged | DNS or validate fetch error → outcome `check_error`, 500 |
| E02-REQ-20 | IP only | all checks pass but source IP not accepted | outcome `ip_rejected`, order unpaid, one `finance-alert` outbox row per `pf_payment_id`, 400 | — |
| E02-REQ-21..24 | Paid | valid COMPLETE for 2-delegate order, `amount_fee=-16.10` | order `paid`; 2 tickets each with `delegate_id`, `gross_cents`, `vat_cents`; payment `fee_cents` 1610 | — |
| E02-REQ-25 | Replay | same notice 5 times | 1 payment, 2 tickets, 2 emails; 5 notice rows; every response 200 | — |
| E02-REQ-26 | Emails | order paid | 2 `delegate-ticket` outbox rows, one per delegate email, each with that ticket's link | — |
| E02-REQ-27, E02-REQ-28 | Result page | `/events/success/?order=` paid; `/events/cancelled/?order=` | "You're booked" + one ticket link per delegate (name + link); cancelled: "Payment not completed. You weren't charged." + "Back to your tickets choice" while hold lives | hold lapsed → "Back to events" |
| E02-REQ-29 | Legacy data | pre-migration order + ticket | same UUIDs; `/api/tickets/:id` same response; `/events/ticket/?id=` QR still `AFRILINK-TICKET:<uuid>` | — |
| OKR-1, OKR-8 | Measures | `checkout_completion_by_event`, `payfast_fee_share` | one row per event (started, paid, ratio); one row fee ÷ amount | — |

</intent-contract>

## Code Map

- `supabase/migrations/20261214000000_baseline_events_schema.sql`, `20261214010000_f0_audit.sql`, `20261214020000_f0_outbox.sql`, `20261215000000_e01_roles.sql`, `20261215010000_e01_delegates.sql` -- read-only. Reuse `write_audit(action, entity, entity_id, fields[], job)`, `audit_manual_edit()` trigger fn, `has_role`, `email_outbox`, `split_buyer_name`. Replaced here by `create or replace` / `drop`: `create_order`, `complete_order`, `expire_unpaid_orders`, `fail_order`, `ticket_availability`, `my_tickets`, trigger `orders_sync_buyer_delegate` + `sync_buyer_delegate()`. Keep `can_see_ticket` (buyer-email clause keeps buyers seeing tickets).
- `supabase/tests/*.sql` -- pgTAP, not runnable here (no Docker). `baseline_schema_test.sql` (37 refs), `f0_audit_test.sql` (28), `f0_outbox_test.sql` (13), `e01_delegates_test.sql` (11), `e01_function_grants_test.sql`, `e01_rls_per_role_test.sql` call `create_order`/`complete_order`/`sold`/the trigger: rewrite those parts onto the new functions; tests may change, migrations never.
- `worker/payfast.js` -- keep and extend (`pfEncode`, `signCheckoutFields`, `itnParamString` keeps empty fields, `resolveA` DoH, `validateItn`). Remove the `PAYFAST_IP_CHECK=off` switch (hard check; ranges become configuration).
- `worker/routes/payfast.js`, `worker/routes/checkout.js`, `worker/routes/public.js` -- rewrite per Design Notes; AD-3 allowlist already covers them. `worker/jobs/kick.js` `kickOutbox`. `worker/middleware/errors.js` `ApiError`; `worker/lib/http.js` `json`, `UUID_RE`, `EMAIL_RE`; `worker/lib/env.js` (add `TURNSTILE_SECRET_KEY`, `PAYFAST_ITN_SOURCE_RANGES`; drop `PAYFAST_IP_CHECK`).
- `worker/email/templates/index.js`, `ticket-confirmation.js` (pattern: `key`, `esc`, SAST dates, `{ subject, html, text }`) -- add `delegate-ticket.js`, `finance-alert.js`. Keep `ticket-confirmation` registered (old outbox rows).
- `worker/test/fake-backend.js` -- PostgREST + RPC emulator; mirror every new function and the new availability; add Turnstile siteverify host. `worker/test/helpers.js` `itnBody`, `ITN_HEADERS`, `VALID_CHECKOUT`. `worker/test/parity.test.js` + `legacy-index.js`: keep only scenarios for endpoints E02 does not change (`/api/tickets/:id`, unknown path, wrong method) and say so in its header; move the rest to contract tests in `worker/index.test.js`.
- `wrangler.jsonc` (vars per env; `secrets.required` read by `scripts/write-secrets-file.mjs`), `.github/workflows/ci.yml` (secret pass-through lines 123/164, `dist` grep line 66), `.dev.vars.example`, `docs/EVENTS_SETUP.md` (Step 3 PayFast, "Behaviour worth knowing" line ~436 mentions `PAYFAST_IP_CHECK`).
- `src/ui/index.js` + `primitives/{Field,Button,Badge,Alert,Card,StatusPill}.jsx`, `lib/{dates,forms,cn}.js` -- build new components on these (RAC). `src/lib/auth/turnstile.js` `createTurnstile({ siteKey, action })` + `/api/config` `turnstileSiteKey` -- reuse for checkout. `src/lib/eventsApi.js` -- `startCheckout` replaced; formatters kept.
- `src/views/EventsPage.jsx` (opens `BookingModal`, `?event=` deep link), `src/components/BookingModal.jsx` (delete), `src/views/EventCheckoutResultPage.jsx` (polls `/api/orders/:id`), `src/views/TicketPage.jsx` (leave), `src/App.jsx` `parseRoute`, `src/pages/[...route].astro` route table, `vitest.ui.config.js` globs (`src/views` may need adding).

## Tasks & Acceptance

**Execution:**
- [x] `supabase/migrations/20261216000000_e02_orders.sql` -- settings, tax_rates, ticket_types columns, order_lines, seat_holds, order_delegates, orders columns, availability, `find_or_create_delegate`, `create_checkout_order`, `submit_checkout_details`, expiry/fail rewrites, backfill, drop `sold`/`create_order`/trigger, `my_tickets` redefinition, RLS, grants -- per Design Notes.
- [x] `supabase/migrations/20261216010000_e02_payments.sql` -- payments, payment_notices, outbox `dedupe_key`, `record_payment_notice`, `record_notice_result`, `raise_finance_alert`, `apply_payment`, drop `complete_order`, audit trigger on payments, OKR views, grants.
- [x] `supabase/migrations/20261216020000_e02_consent.sql` -- `consents` (append-only) + RLS; `submit_checkout_details` writes it (put the table before that function: order the files or move the table into the orders migration, whichever keeps every file applying cleanly in timestamp order).
- [x] `supabase/tests/e02_checkout_test.sql`, `supabase/tests/e02_payments_test.sql` -- every DB row of the matrix (pgTAP check method), incl. sequential last-seat `SOLD_OUT`, expiry, find-or-create, consent rows, apply_payment outcome, idempotent repeat (no new rows), 2 outbox rows, audit rows, legacy UUIDs kept, OKR views, server-only grants. Update the six existing test files named in the Code Map.
- [x] `worker/payfast.js` -- `checkItn` returning per-check results; CIDR ranges + DoH hosts; `sourceIpOf(request)`; fee/amount cents parsers.
- [x] `worker/middleware/turnstile.js` -- `verifyTurnstile(env, token, ip)`.
- [x] `worker/routes/checkout.js`, `worker/routes/payfast.js`, `worker/routes/public.js`, `worker/lib/env.js` -- per Design Notes.
- [x] `worker/email/templates/delegate-ticket.js`, `finance-alert.js`, `index.js` (+ tests).
- [x] `worker/test/fake-backend.js`, `worker/test/helpers.js`, `worker/index.test.js`, `worker/test/parity.test.js`, `worker/routes/me-tickets.test.js` (if seeds move) -- every Worker matrix row incl. 5× replay, IP-only alert, check_error 500, Turnstile failure leaves no order, order limit envelope, legacy ticket response unchanged.
- [x] `src/ui/domain/{Stepper,HoldTimer,OrderSummary,TicketTypeOption,DelegateFields,ConsentField,PayFastButton}.jsx`, `src/ui/primitives/{NumberField,Money}.jsx`, `src/ui/lib/money.js`, `src/ui/index.js` (+ tests with axe) -- contracts per EXPERIENCE.md "Domain components" and DESIGN.md visuals.
- [x] `src/views/EventCheckoutPage.jsx` (+ `src/views/checkout/*` helpers as needed), `src/lib/eventsApi.js`, `src/App.jsx`, `src/pages/[...route].astro`, `src/views/EventsPage.jsx`, `src/views/EventCheckoutResultPage.jsx`, delete `src/components/BookingModal.jsx` (+ UI tests: steps, SOLD_OUT return, hold expiry return, consent unticked, summary, result links, cancelled copy, axe).
- [x] `wrangler.jsonc`, `.github/workflows/ci.yml`, `.dev.vars.example`, `docs/EVENTS_SETUP.md` -- `TURNSTILE_SECRET_KEY` required secret everywhere; `PAYFAST_ITN_SOURCE_RANGES` var per env; docs section "Checkout and PayFast (E02)": settings placeholders to replace, sandbox run, 5× ITN replay check, OKR queries, IP-range upkeep.
- [x] `supabase/migrations/20261216000000_e02_orders.sql`, `worker/routes/checkout.js`, `worker/routes/payfast.js`, `src/views/EventCheckoutPage.jsx`, `src/lib/eventsApi.js`, `docs/EVENTS_SETUP.md` and their tests -- Design Notes "Review loop 1 amendments" A–F (migrations are not yet applied anywhere, so editing this run's own new migration files is allowed).

**Acceptance Criteria:**
- E02-REQ-01: WHEN a buyer presses "Book tickets" on a published event, the site shall open `/events/checkout/?event=<slug>` showing a four-step stepper (Tickets, Delegates, Your details, Review and pay).
- E02-REQ-08: WHILE a hold is live, the checkout shall show "Seats held for mm:ss", turn to the warning tone at 5 minutes, and on expiry show an Alert and return to step 1 with the choice kept.
- INV-7: WHEN `npx supabase test db` runs in CI, gates 4 and 5 shall pass with the new tables and functions.
- INV-8, INV-13: WHEN `npm run guards` and `npm run build` run, both shall pass and `dist/` shall contain no secret names, including `TURNSTILE_SECRET_KEY`.
- OKR-1, OKR-8: WHEN the team runs `select * from checkout_completion_by_event` or `select * from payfast_fee_share`, each shall return its measure in one query.

## Implementation Notes

- `submit_checkout_details` is defined in `20261216020000_e02_consent.sql`, after the `consents` table it writes, so each migration applies in timestamp order with no forward reference.
- `ticket_availability` is now readable by `service_role` only (it calls the server-only `available_seats`); the Worker reads it with the secret key as before.
- `apply_payment` emails the buyer for a seat with no named delegate (orders created before E02), so a legacy pending order paid late still gets its ticket email.
- `apply_payment` matches repeats on `(method, source_ref)` only, as AD-9 states; a reused reference on a different order returns the first result (relevant for E03 EFT; not changed here).
- `/api/orders/:id` keeps its old keys; `delegateTickets[].holderName` is null for unnamed (legacy) tickets and the result page then says "Ticket N".
- The checkout page reads `?event=` and the cart in an effect (Astro prerenders the route without a query).
- pgTAP files were written and checked by reading only (no Docker); CI's pgtap job is their first run.

## Plan Change Log

### 2026-12-14 — Review loop 1 (bad_plan: replaced seat holds)
- Trigger: review finding — when the buyer goes back to step 1 and changes type or quantity (or a re-hold returns `SOLD_OUT`), `POST /api/checkout` creates a second pending order and the first order's seat hold stays live for up to 30 minutes; nothing releases it (E02-REQ-04, E02-REQ-05, AD-19).
- Amended: Design Notes "`create_checkout_order`", "Checkout API", "Checkout UI", "ITN", "`find_or_create_delegate`"; added Design Notes "Review loop 1 amendments".
- Known-bad state avoided: one buyer blocking several times their quantity, so other buyers see `SOLD_OUT` or "few left" early during the first sales hour.
- KEEP: the whole working-tree implementation from the first pass (migrations, Worker, `src/ui` components, checkout page, tests, docs) stays as it is; it passed every Verification command. Re-derivation means implementing only "Review loop 1 amendments" on top of it, not rewriting. Do not touch `src/components/Navbar.jsx` (commit `7992ab8` is outside this story).

## Review Triage Log

### 2026-12-14 — Review pass
- verdicts: 7 findings — high 0, medium 2, low 4, false 1, maybe-false 0
- findings:
  - `[medium]` `[bad_plan]` Changing the ticket choice (or a `SOLD_OUT` re-hold) after a hold leaves the earlier pending order's seat hold live for up to 30 minutes — verified in `EventCheckoutPage.jsx` `continueTickets` (`same === false` → `holdSeats`) and `create_checkout_order` (never releases an earlier order); the fix needs a new optional request field, so the plan was amended ("Review loop 1 amendments" A).
  - `[medium]` `[bad_plan]` A failed Continue only sets `showErrors`; focus stays on the button instead of moving to the error summary (INV-14, EXPERIENCE.md forms rule) — verified; folded into the amendment (B) because code is re-derived this loop.
  - `[low]` `[bad_plan]` `INVALID_PAYMENT` (e.g. a COMPLETE notice without `pf_payment_id`) is answered 200 `not_applicable`, outside the plan's list, so PayFast stops retrying — verified in `routes/payfast.js` `NOT_APPLICABLE`; amendment (C): treat it as an internal error (500).
  - `[low]` `[bad_plan]` CANCELLED/FAILED records `failed_order` even when `fail_order` returned false (order not pending) — verified; amendment (D): record `ignored` when false.
  - `[low]` `[bad_plan]` `docs/EVENTS_SETUP.md` replay procedure says to resend from a non-PayFast machine yet expects 200; under the hard IP check that yields `ip_rejected` 400 and an alert — verified; amendment (E): replay through the sandbox "Resend ITN" only.
  - `[false]` `[reject]` `src/components/Navbar.jsx` "Sign in / My account" change is outside scope — it is commit `7992ab8`, made on the branch after this run's baseline by someone else; this build never edited that file and will not commit it.
  - `[low]` `[bad_plan]` `find_or_create_delegate` lost E01's best-effort guard, so an account-link failure (e.g. a concurrent link winning the `delegates.user_id` unique key) aborts the pay step with a 500 — verified; amendment (F): wrap the link step in `begin … exception when others then raise warning 'DELEGATE_LINK_FAILED: %', sqlstate; end`.

## Design Notes

**Settings and rates.** `settings(key text pk, value jsonb not null, description text not null, updated_at timestamptz default now())`, seeded: `individual_order_limit` 10 (OQ-11), `card_hold_minutes` 30, `finance_alert_email` `"finance-alerts@example.invalid"`, `supplier_details` `{ "legal_name": "PLACEHOLDER (OQ-6) Afrilink legal name", "vat_number": "PLACEHOLDER-OQ-6", "address": "PLACEHOLDER (OQ-6) registered address" }`; every placeholder's `description` starts "PLACEHOLDER:". Internal helper `setting(key) returns jsonb`. `tax_rates(id bigint identity, rate_bp int check 0..10000, effective_from timestamptz unique)`, seed 1500 from `2018-04-01 00:00+02`; helper `vat_rate_bp(at timestamptz)` = latest `effective_from <= at`. Both tables: RLS on, no policies, `select` to `service_role` only.

**Ticket types.** Add `sales_start_at timestamptz null`, `early_bird_price_cents int null check (>= 500 and <= price_cents)`, `early_bird_ends_at timestamptz null`, `check ((early_bird_price_cents is null) = (early_bird_ends_at is null))`. `price_now(tt, at)` = early-bird price when set and `at < early_bird_ends_at`, else `price_cents`. Sales open when `(sales_start_at is null or at >= sales_start_at) and at < coalesce(sales_end_at, event.starts_at)`. Drop `sold` after the backfill (AD-19).

**Orders.** Orders: `buyer_name`, `buyer_email` become nullable (filled at the pay step), drop the `quantity between 1 and 10` check (replace with `quantity >= 1`), `ticket_type_id` nullable (filled when the order has one line, always so in this UI), add `hold_expires_at timestamptz`, `buyer_delegate_id uuid references delegates`. `order_lines(id uuid, order_id, ticket_type_id, quantity >= 1, unit_price_cents >= 0, line_total_cents, early_bird boolean, created_at, unique(order_id, ticket_type_id))`. `seat_holds(id uuid, order_line_id unique references order_lines, ticket_type_id, quantity, expires_at, released_at null, created_at)`. `order_delegates(order_line_id, seat_no int >= 1, delegate_id, primary key (order_line_id, seat_no))`. Tickets add `order_line_id`, `ticket_type_id not null`, `gross_cents not null`, `vat_cents not null` (backfilled). `available_seats(tt_id)` = `capacity − count(non-void tickets of the type) − sum(quantity of seat_holds with released_at null and expires_at > now())`, floored at 0; `ticket_availability` view returns it per type (same columns).

**`create_checkout_order(p_lines jsonb) returns jsonb`** (`[{ "ticket_type_id", "quantity" }]`). Order of checks: lines non-empty, integer quantity ≥ 1, distinct types → `INVALID_LINES`; total > `individual_order_limit` → `ORDER_LIMIT`; lock types `for update` in ascending id (AD-19); unknown → `TICKET_TYPE_NOT_FOUND`; unpublished → `EVENT_NOT_AVAILABLE`; types of different events → `MIXED_EVENTS`; before start → `SALES_NOT_OPEN`; at/after end → `SALES_CLOSED`; `available_seats < quantity` → `SOLD_OUT`. Inserts order (`pending`, `amount_cents` = sum, `hold_expires_at = now() + card_hold_minutes`), lines (price at now), holds; audit rows (job `guest-checkout`). Returns `{ order_id, hold_expires_at, amount_cents, vat_cents, event: { slug, title }, lines: [{ ticket_type_id, name, quantity, unit_price_cents, line_total_cents, early_bird }] }`; `vat_cents` = Σ per-ticket VAT at `vat_rate_bp(now())`.

**`submit_checkout_details(p_order_id uuid, p_buyer jsonb, p_delegates jsonb, p_consent jsonb) returns jsonb`.** Lock order; missing → `ORDER_NOT_FOUND`; not pending → `ORDER_NOT_PENDING`; `hold_expires_at <= now()` → `HOLD_EXPIRED`. Buyer `{ first_name, last_name, email, phone? }`, delegates `[{ ticket_type_id, first_name, last_name, email }]`, names trimmed 1..100, email lower-trimmed `^[^\s@]+@[^\s@]+\.[^\s@]{2,}$` ≤ 200, phone null or `^[0-9 +()-]{6,30}$`, consent `{ given boolean, wording_version ^[a-z0-9._-]{1,60}$ }` → else `INVALID_CHECKOUT_DETAILS`; per-type delegate count ≠ line quantity → `DELEGATE_COUNT`. Then: buyer delegate = `find_or_create_delegate(...)`; order buyer fields + `buyer_delegate_id`; replace the order's `order_delegates` (seat_no in array order per line) with found-or-created delegates; append one consent row. A repeat call (after a PayFast cancel, while the hold lives) replaces buyer and delegates and appends another consent row. Returns `{ order_id, amount_cents, buyer: { first_name, last_name, email }, event_title, lines: [{ name, quantity }] }`.

**`find_or_create_delegate(p_email, p_first, p_last, p_phone, p_job) returns uuid`** (internal, no grants; E03's `assign_delegate` should reuse it). Insert `on conflict (email) do nothing` (audit `create_delegate`); an existing row is not changed. Then link it to a confirmed `auth.users` row with that email when unlinked (logic moved from `sync_buyer_delegate`, audit `link_delegate`). Drop `orders_sync_buyer_delegate` and `sync_buyer_delegate()`: the buyer's delegate now exists from the pay step, so `can_see_ticket`'s buyer clause still works.

**Consents.** `consents(id uuid, delegate_id not null, purpose text check in ('event_invitations'), status text check in ('given','not_given','withdrawn'), wording_version text not null, order_id uuid null, source text check in ('checkout'), recorded_at timestamptz default now())`; append-only trigger raising `CONSENTS_APPEND_ONLY` on update/delete; RLS on, policy event_team select.

**Payments.** `payments(id uuid, order_id, method text check in ('payfast','eft'), source_ref text not null, amount_cents, fee_cents >= 0, notice_id uuid null, result jsonb not null, confirmed_at default now(), unique (method, source_ref))`; `audit_manual_edit` trigger. `payment_notices(id uuid, provider default 'payfast', received_at default now(), source_ip text, raw_body text not null, order_id uuid null, pf_payment_id text, payment_status text, checks jsonb, outcome text null check in ('applied','rejected','ip_rejected','check_error','bad_request','unknown_order','not_applicable','failed_order','ignored'), processed_at, payment_id uuid null)`; no unique key (AD-10). `record_payment_notice(p_raw_body, p_source_ip) returns uuid`; `record_notice_result(p_notice_id, p_order_id, p_pf_payment_id, p_payment_status, p_checks, p_outcome, p_payment_id default null)`; notices write no audit rows (the row is its own record). `email_outbox` gains `dedupe_key text unique null`. `raise_finance_alert(p_kind text, p_ref text, p_order_id uuid, p_data jsonb) returns boolean` inserts template `finance-alert` to `setting('finance_alert_email')` with `dedupe_key = kind || ':' || ref`, `on conflict do nothing` (SightHost's deterministic key: retries never re-email). OKR views `checkout_completion_by_event(event_id, started, paid, completion)` (orders joined through `order_lines` → `ticket_types`, an order counted once per event) and `payfast_fee_share(fee_cents, amount_cents, share)` over `method = 'payfast'`; `service_role` select only.

**`apply_payment(p_order_id, p_method, p_source_ref, p_amount_cents, p_fee_cents, p_notice_id default null) returns jsonb`.** Lock order. Existing payment for `(method, source_ref)` → return its stored `result` unchanged, write nothing. Order missing → `ORDER_NOT_FOUND`; status not `pending`/`expired` → `ORDER_NOT_PAYABLE` (story 4 adds on_hold and second-payment alerts); `p_amount_cents <> amount_cents` → `AMOUNT_MISMATCH`; no buyer details → `ORDER_NOT_PAYABLE`. Insert payment; order `paid`, `paid_at`, `pf_payment_id` (payfast); release holds; for each line and seat issue a ticket with the seat's `delegate_id`, `ticket_type_id`, `gross_cents = unit_price_cents`, `vat_cents` at `vat_rate_bp(now())`; one `delegate-ticket` outbox row per ticket to its delegate's email; then a marked comment `-- Story 3 (E02-REQ-35): issue the tax invoice here, same transaction (AD-9, AD-11).` Result `{ order_id, payment_id, status: 'paid', ticket_ids, invoice_id: null }` saved on the payment. Audit rows job `payfast-itn` (method payfast) else `eft`. A payment on an `expired` order issues tickets as `complete_order` did (story 4 adds the capacity hold).

**Expiry, failure.** `expire_unpaid_orders()`: pending orders with `hold_expires_at < now()` → `expired`, holds released, audited. `fail_order` also releases holds. Drop `create_order(...)` and `complete_order(...)`. `my_tickets` redefined to read the ticket type from `tickets.ticket_type_id`.

**Backfill (session `set app.via_fn = 'on'` … `reset`, no audit rows, as E01 did).** One `order_lines` row per order (unit = amount ÷ quantity); `hold_expires_at = created_at + 30 min`; live holds for pending orders still inside it; tickets get `order_line_id`, `ticket_type_id`, gross, VAT at 1500; `buyer_delegate_id` from a delegate with the buyer's email. UUIDs never change.

**ITN (`routes/payfast.js`).** 1 raw text + `CF-Connecting-IP` → `record_payment_notice` (fail → 500). 2 `m_payment_id` not a UUID → `bad_request`, 400 `BAD_REQUEST`. 3 order unknown → `unknown_order`, 400 `UNKNOWN_ORDER`. 4 `checkItn` returns `{ signature, merchant, sourceIp, amount, validate }`, each `pass|fail|error|skipped`; validate runs only when signature, merchant and amount pass. 5 Record checks. Any `error` → `check_error`, 500. A failure other than sourceIp → `rejected`, 400 `INVALID_NOTIFICATION`. Only sourceIp failed → `raise_finance_alert('itn_source_ip', pf_payment_id, order, { noticeId, sourceIp })`, kick outbox, `ip_rejected`, 400 (PayFast retries; adding the range lets a retry pass). 6 `COMPLETE` → `apply_payment(order, 'payfast', pf_payment_id, cents(amount_gross), abs(cents(amount_fee)))`; `ORDER_NOT_PAYABLE`/`AMOUNT_MISMATCH` → `not_applicable`, 200, logged; success → `applied` with payment id, kick outbox. `CANCELLED`/`FAILED` → `fail_order`, `failed_order`. Other statuses → `ignored`, 200. Reply text `OK`. Source ranges: `PAYFAST_ITN_SOURCE_RANGES` (comma-separated CIDRs) when set, else the default list `197.97.145.144/28, 198.27.127.184/29, 41.74.179.192/27, 102.216.36.0/28, 102.216.36.128/28, 144.126.193.139/32, 13.245.74.0/24`; an IP inside a range passes without DNS, otherwise the DoH host lookup decides (DoH error → `error`).

**Checkout API.** `POST /api/checkout` `{ lines: [{ ticketTypeId, quantity }] (1..10 items), turnstileToken }` → Turnstile first (missing/failed → 403 `TURNSTILE_FAILED` "We couldn't confirm you're a person. Please try again.") → `create_checkout_order` → 200 camelCase of its result. `POST /api/checkout/:orderId/pay` `{ buyer: { firstName, lastName, email, phone? }, delegates: [{ ticketTypeId, firstName, lastName, email }], consent: { given, wordingVersion } }` (zod `.strict()`, generous caps; value rules in SQL) → `submit_checkout_details` → signed fields as today (`name_first`/`name_last` = buyer, `email_address`, `m_payment_id`, `amount`, `item_name` `"<event> — <qty> x <type>"` ≤ 100, return `…/events/success/?order=`, cancel `…/events/cancelled/?order=`) → `{ action, fields, orderId }`. Error codes map exactly (no `includes`): 404 `TICKET_TYPE_NOT_FOUND`, `ORDER_NOT_FOUND`; 409 `EVENT_NOT_AVAILABLE`, `SALES_CLOSED`, `SALES_NOT_OPEN`, `SOLD_OUT`, `HOLD_EXPIRED`, `ORDER_NOT_PENDING`; 400 `ORDER_LIMIT`, `INVALID_LINES`, `MIXED_EVENTS`, `INVALID_CHECKOUT_DETAILS`, `DELEGATE_COUNT`, `INVALID_REQUEST`. `verifyTurnstile` posts `secret`, `response`, `remoteip` to `https://challenges.cloudflare.com/turnstile/v0/siteverify`; missing secret → failure, logged.

**Public API (additive).** `/api/events`: top-level `orderLimit`; each ticket type adds `currentPriceCents`, `earlyBirdPriceCents`, `earlyBirdEndsAt`, `salesStartAt`, `state` (`not_yet`, `sales_closed`, `sold_out`, `early_bird`, `few_left` ≤ 20, `on_sale`); `salesOpen` includes the start. `/api/orders/:id` adds `holdExpiresAt`, `eventSlug`, `lines: [{ ticketType, quantity, unitPriceCents }]`, `delegateTickets: [{ id, holderName }]` (paid only, holder = delegate first + last). `/api/tickets/:id`: `holder` = named delegate's name when set, else `buyer_name`; ticket type from `tickets.ticket_type_id`.

**Emails.** `delegate-ticket` data `{ delegate: { first_name, last_name }, event: { title, starts_at, venue, city }, ticket_type: { name }, ticket: { id }, order: { id } }`; subject "Your ticket for <event>"; link `<SITE_URL>/events/ticket/?id=<uuid>`, SAST date. `finance-alert` data `{ kind, order_id, notice_id, source_ip }`, no personal data; subject "PayFast notice needs a look (<kind>)".

**Checkout UI.** Route `events/checkout` (`?event=<slug>`), title "Checkout", inside the site Navbar/Footer (SiteShell). EventsPage "Book tickets" and the `?event=` deep link navigate there; `BookingModal` is removed. Steps: 1 Tickets — `TicketTypeOption` radio cards (only types `on_sale`/`early_bird`/`few_left` selectable; closed and sold-out shown with their `StatusPill ticketType` and not selectable), early-bird line "Early-bird ends 31 Jan 2027, 23:59 SAST", `NumberField` 1..min(orderLimit, remaining); "Continue" gets a Turnstile token (`createTurnstile({ siteKey, action: 'checkout' })`) and calls `POST /api/checkout`; `HoldTimer` starts. 2 Delegates — one `DelegateFields` (first name, last name, email, `autocomplete` off for others) per ticket; block 1 has "This is me". 3 Your details — buyer first/last/email/phone (optional), prefilled from block 1 when "This is me"; `ConsentField` unticked ("Email me about future Afrilink events. You can unsubscribe at any time.", version `event-invitations-2026-12`); required terms/POPIA checkbox as in the old modal (`onOpenLegal`). 4 Review and pay — `OrderSummary` (line rows, "VAT included", total, no fee row), delegates listed, `PayFastButton` "Pay R 7 000,00 with PayFast" → pay call → `postHiddenForm`. Errors: `SOLD_OUT` → Alert "Those seats have just gone. Choose again." and step 1; `HOLD_EXPIRED` or timer reaching 0 → Alert "Your seats were released after 30 minutes. Choose your tickets again." and step 1 with choices kept; others → danger Alert with the envelope message; errors after blur/submit with a summary. Cart (event slug, type, quantity, delegates, buyer, consent, orderId, holdExpiresAt) kept in `sessionStorage` key `afrilink-checkout:v1:<slug>`; cleared when the result page sees `paid`. ≥ lg two columns with sticky `OrderSummary`; mobile sticky pay bar. Result page: paid → "You're booked" + per delegate "<name>'s ticket" link to `/events/ticket/?id=`; cancelled → "Payment not completed. You weren't charged." + "Back to your tickets choice" (to checkout, resuming at step 4) while `holdExpiresAt` is in the future and the order is pending, else "Back to events".

**UI library (src/ui).** Contracts from EXPERIENCE.md: `Stepper { steps, currentId, completedIds, onStepPress?, variant }` (`<ol>`, `aria-current="step"`, compact "Step 2 of 4 · Delegates" below md); `NumberField { value, onChange, min, max, label }` on RAC NumberField, 44px buttons; `Money { cents, size }` via `formatCents` in `src/ui/lib/money.js` (en-ZA ZAR); `OrderSummary { lines, vatCents, totalCents, mode }`; `TicketTypeOption { ticketType, state, remaining?, earlyBirdEndsAt? }` on `Radio`; `DelegateFields { index, value, onChange, isBuyer?, onIsBuyerChange?, errors? }`; `ConsentField { wordingVersion, checked, onChange }`; `HoldTimer { expiresAt, onExpire }` (badge neutral → warning at 5 min, one polite announcement at 5 min and at expiry); `PayFastButton { amountCents, isRedirecting, onPress }` (lock icon). No raw `<button>/<input>/<select>/<textarea>` outside `src/ui`.

**Review loop 1 amendments.** (A) `create_checkout_order(p_lines jsonb, p_replaces_order_id uuid default null)`: when given and that order is `pending`, mark it `expired` and release its holds (audited, job `guest-checkout`) in the same transaction before the new holds are taken, so the buyer's own earlier hold counts as available; an unknown or non-pending id is ignored. `POST /api/checkout` accepts optional `replacesOrderId` (UUID); the checkout page sends the cart's current `orderId` whenever it re-holds (changed choice, or after `SOLD_OUT`/expiry with an order still in the cart). Drop the old one-argument signature (grants and gate tests follow). (B) On a failed Continue in steps 1–3, move focus to the error-summary Alert (tabIndex -1, `role="alert"`), whose items link to their fields. (C) ITN: `INVALID_PAYMENT` is not in the `not_applicable` set; it rethrows (500, PayFast retries). (D) ITN CANCELLED/FAILED: outcome `failed_order` only when `fail_order` returns true, else `ignored`. (E) Docs: the 5× replay check uses the PayFast sandbox "Resend ITN" (from PayFast's own servers) and expects 200 each time with one payment, two tickets, two emails. (F) `find_or_create_delegate`: the auth-account link step is best-effort, wrapped as in E01's triggers. Tests: Worker (replace hold, ITN C and D), UI (re-hold sends `replacesOrderId`, focus on failed Continue), pgTAP (replaced order expired and its seats available).

**Repetition.** Error-code maps stay local to each route file (two small maps), as today.

## Verification

**Commands:**
- `npm test` -- expected: Worker and UI suites pass (baseline Worker 257, UI 194, plus new)
- `npm run guards` && `npm run test:guards` -- expected: ok; ≥ 74 pass
- `npx oxlint` -- expected: exit 0
- `npm run build` -- expected: success; `grep -rlE 'SUPABASE_SECRET_KEY|PAYFAST_PASSPHRASE|RESEND_API_KEY|LINK_SIGNING_SECRET|TURNSTILE_SECRET_KEY' dist` prints nothing

**Manual checks (if no CLI):**
- pgTAP (no Docker): read every new and changed `supabase/tests/*.sql` against the migrations for names, signatures, grants and policy names; CI's pgtap job is the first run.

## Auto Run Result

Status: built

**Summary:** E02 story 1. Three forward migrations add the following:
- Settings, with placeholders marked for OQ-6 and the finance alert address, and an individual order limit of 10.
- `tax_rates`, early-bird and sales-start windows on ticket types, order lines, seat holds and per-seat delegates.
- Payments, payment notices and append-only consents.
- `create_checkout_order`, which can replace the buyer's earlier hold, and `submit_checkout_details`, which finds or creates delegates by email and records consent.
- `apply_payment`, which issues one ticket per named delegate with gross and VAT cents and queues one email each. It has a marked hook for story 3's tax invoice.
- `raise_finance_alert`, using a deterministic dedupe key.
- The two OKR views.
- The `sold` column, `create_order`, `complete_order` and the paid-order buyer-delegate trigger are removed. Legacy orders and tickets are backfilled with their UUIDs kept.

The ITN handler, ported from SightHost, stores the raw notice and source IP first. It runs AD-10's five hard checks and records each result. Accepted IP ranges are configuration (`PAYFAST_ITN_SOURCE_RANGES`, which includes `13.245.74.0/24`). A notice that fails only the IP check is stored, leaves the order unpaid, raises one finance alert per payment and gets a 400.

Checkout verifies Turnstile on the server. A four-step checkout page (Tickets, Delegates, Your details, Review and pay) built on new `src/ui` components replaces `BookingModal`. The success page shows one ticket link per delegate; the cancelled page keeps the cart while the hold lasts.

**Files:**
- `supabase/migrations/20261216{000000_e02_orders,010000_e02_payments,020000_e02_consent}.sql`: the new migrations.
- `supabase/tests/e02_{checkout,payments}_test.sql`: new pgTAP tests. Six existing pgTAP files were updated.
- Worker:
  - `worker/payfast.js`: the five checks, IP ranges and parsers.
  - `worker/middleware/turnstile.js`: new.
  - `worker/routes/{checkout,payfast,public}.js`.
  - `worker/email/templates/{delegate-ticket,finance-alert}.js`.
  - The test backend, contract tests and parity tests.
- UI:
  - `src/ui/{domain,patterns,primitives,lib}`: Stepper, NumberField, Money, HoldTimer, OrderSummary, TicketTypeOption, DelegateFields, ConsentField and PayFastButton.
  - `src/views/EventCheckoutPage.jsx` and `src/views/checkout/cart.js`.
  - `src/views/EventCheckoutResultPage.jsx`, `src/views/EventsPage.jsx`, `src/App.jsx`, `src/pages/[...route].astro` and `src/lib/eventsApi.js`.
  - `src/components/BookingModal.jsx` was deleted.
- Configuration and docs: `wrangler.jsonc`, `.github/workflows/ci.yml`, `.dev.vars.example` and `docs/EVENTS_SETUP.md`.

**Review:** one quick-lens pass found 7 findings: 2 medium, 4 low and 1 false.
- Six were routed `bad_plan`. They were fixed by the "Review loop 1 amendments" A–F, implemented on top of the kept first pass.
- One was rejected: the `Navbar.jsx` change is commit `7992ab8`, which is not part of this build.
- No second review pass ran on the amendments, because the coordinator asked for a quick wrap-up.

**Follow-up review recommended:** true. The amendments were never reviewed: the re-hold replacement (A), and the best-effort delegate link (F).

**Verification:**
- `npm test`: Worker 281/281, UI 258/258.
- `npm run guards`: ok.
- `npm run test:guards`: 74/74.
- `npx oxlint`: exit 0, warnings only.
- `npm run build`: ok. No secret names in `dist`, including `TURNSTILE_SECRET_KEY`.
- pgTAP was not run, because there is no Docker. It was checked by reading only.

**Residual risks / not done:**
- The pgTAP suites, including gates 4 and 5, first run in CI.
- The PostgREST embed hints (`*_fkey` names) are inferred, not checked against a live database.
- Not done on staging: the sandbox purchase and the 5× ITN replay.
- Left for story 4: an expired order paid late gets tickets with no capacity check; REVERSED is recorded as `ignored`; there is no failed-payment email.
- `apply_payment` matches repeats on `(method, source_ref)` only. This matters for E03 EFT references.


## Code Review

### 2026-12-29

> **Code review complete.** 4 `decision-needed`, 16 `patch`, 4 `defer`, 1 rejected.

Level: medium (two-pass reviewers, 9 slices), mode change / sharded, cleanroom checkout of the story commit; every finding re-checked against the live tree at 04cce33. No CI run exists for this branch, so the pgTAP suites have still never been executed.

- [ ] [Review][Patch] (partly applied 2026-12-30, uncommitted: the order id is no longer in delegate emails; still open: return ticket details only with the buyer's receipt key) (decided 2026-12-30: drop the order id from delegate emails and return `tickets` and `delegateTickets` only with the buyer's receipt key) Any delegate can fetch every ticket on the order — The delegate ticket email prints the order id [worker/email/templates/delegate-ticket.js:60], and `GET /api/orders/:id` needs only that id and returns every delegate's name and ticket id [worker/routes/public.js:128-132]. A ticket id is the QR credential. Options: (1) drop the order id from delegate emails and return `tickets` and `delegateTickets` only with the buyer's receipt key; (2) drop the order id from the email only; (3) accept. Recommended: 1 — the id alone then exposes nothing, even if it leaks another way.
- [ ] [Review][Patch] (decided 2026-12-30: append `given` only when the box is ticked, write it when the payment applies, never write `not_given` over earlier consent) [Spec conflict] Checkout consent for an unverified email becomes that person's current consent — `submit_checkout_details` appends `given` or `not_given` for the delegate found by the typed buyer email, at the unpaid pay step and on every repeat [supabase/migrations/20261217000000_e02_documents.sql:590]. A third party can set someone's consent to `given`; a returning buyer's default unticked box silently revokes earlier consent (AD-26). Options: (1) append `given` only when the box is ticked, write it when the payment applies, and never write `not_given` over earlier consent; (2) keep, and make the E07 sender require a confirmed account; (3) accept. Recommended: 1 — consent then follows a paid order and an explicit tick.
- [ ] [Review][Patch] (decided 2026-12-30: keep the typed holder name on the order seat and create or attach delegates only when the payment applies) The unpaid pay step creates delegate records with caller-chosen names that are never corrected — `find_or_create_delegate` inserts `on conflict (email) do nothing` [supabase/migrations/20261216000000_e02_orders.sql:335]; `/pay` has no Turnstile or rate limit, so one hold can create delegates for arbitrary emails. Tickets later take the stored name, not the name the paying buyer typed (E02-REQ-10/22); two seats with one email collapse to one person, and the browser does not warn. Options: (1) keep the typed holder name on the order seat and create or attach delegates only when the payment applies; (2) rate-limit `/pay` and update names of unlinked delegates; (3) accept. Recommended: 1 — unpaid requests then create no personal records.
- [x] [Review][Decision] (resolved 2026-12-30: moved to story 4 (doubtful payments): its hold rule must key on the hold, not on `status = 'expired'`; Sofia to widen that ticket) A late payment issues tickets with no capacity check, also for a `pending` order whose hold has lapsed — `apply_payment` accepts `pending` and `expired` and inserts tickets without `available_seats` [supabase/migrations/20261217000000_e02_documents.sql:324]. The plan defers `expired` to story 4, but a `pending` order past its hold reaches the same code before the cron expires it, so the type can be oversold. Options: (1) widen story 4 (doubtful payments) so its hold rule keys on the hold, not on `status = 'expired'`; (2) fix in this story now. Recommended: 1 — one rule for every late payment, in the story that owns it.
- [ ] [Review][Patch] The stepper lets a buyer change the ticket choice, jump forward on a completed step and pay for the old hold; `completed` is never trimmed and delegates are not re-validated [src/views/EventCheckoutPage.jsx:384]
- [ ] [Review][Patch] A reload mid-checkout shrinks the buyer's own order: `remaining` subtracts the buyer's own hold, so `maxQty` drops below the held quantity and typed delegates are sliced off [src/views/EventCheckoutPage.jsx:186]
- [ ] [Review][Patch] The result page says "You weren't charged" and stops polling when the order reads `expired` or `failed`, although a late payment can still apply [src/views/EventCheckoutResultPage.jsx:44]
- [x] [Review][Patch] (applied 2026-12-30, uncommitted) `ipInCidr` fails open on an empty prefix (`197.97.145.144/` → mask 0 → every address passes the source-IP check); no malformed-range test [worker/payfast.js:121]
- [x] [Review][Patch] (applied 2026-12-30, uncommitted) Check results are not recorded when `apply_payment` or `fail_order` throws: the notice row keeps `order_id`, `checks` and `outcome` null (E02-REQ-20, AD-10) [worker/routes/payfast.js:138]
- [ ] [Review][Patch] (partly applied 2026-12-30, uncommitted: bodies over 64 KB are refused unstored with 413; still open: a rate limit) `/api/payfast/itn` stores a request body of any size, unauthenticated and unthrottled, in a table kept 5 years [worker/routes/payfast.js:42]
- [x] [Review][Patch] (applied 2026-12-30, uncommitted) The events list advertises the full price during an early-bird window: `lowestPrice` reads `price_cents`, not `currentPriceCents` [src/lib/eventsApi.js:132]
- [ ] [Review][Patch] After `SOLD_OUT` the ticket list is not refetched (cached promise, `max-age=60`) [src/lib/eventsApi.js:8]
- [ ] [Review][Patch] A paid order can leave a stale cart that later reports "Your seats were released" [src/views/EventCheckoutPage.jsx:219]
- [ ] [Review][Patch] Hold state compares the server's `holdExpiresAt` with the device clock in three places; return remaining seconds from the server [src/ui/domain/HoldTimer.jsx:26]
- [ ] [Review][Patch] Below `md` the stepper's list is `sr-only` but keeps focusable buttons (WCAG 2.4.7) [src/ui/patterns/Stepper.jsx:80]
- [x] [Review][Patch] (applied 2026-12-30, uncommitted) Setup guide: the Step 7 secrets table omits `TURNSTILE_SECRET_KEY`, and the delegates paragraph still describes the dropped buyer-delegate trigger [docs/EVENTS_SETUP.md:194]
- [ ] [Review][Patch] Order lines sort by `created_at`, which ties inside one transaction, so line order is arbitrary [worker/routes/public.js:116]
- [ ] [Review][Patch] Two money formatters in one flow (`formatZAR` and `src/ui/lib/money.js`); `vatFromGross` has no production caller [src/ui/lib/money.js:15]
- [ ] [Review][Patch] A pre-E02 order paid after the migration leaves its buyer without a delegate, so My Tickets shows nothing [supabase/migrations/20261216000000_e02_orders.sql:374]
- [ ] [Review][Patch] Test gaps: no ITN signed with an empty field; consent ticked is not asserted; the `for update` oversell lock is never exercised; no multi-line order succeeds in any test [worker/test/helpers.js:118]
- [x] [Review][Defer] Two listed PayFast source ranges could not be confirmed (`198.27.127.184/29`, `13.245.74.0/24` in AWS af-south-1) [worker/payfast.js:22] — deferred: PLAUSIBLE; settle against PayFast's current published list
- [x] [Review][Defer] If PayFast sends `CANCELLED` when a buyer cancels, `fail_order` releases the hold and the cart cannot be kept (E02-REQ-28) [worker/routes/payfast.js:151] — deferred: PLAUSIBLE; settle with a sandbox cancel
- [x] [Review][Defer] After browser Back from PayFast the pay button may stay on "Redirecting to PayFast…" (bfcache) [src/views/EventCheckoutPage.jsx:322] — deferred: PLAUSIBLE; settle in Chrome and Safari
- [x] [Review][Defer] The pgTAP files for this story have never been executed [supabase/tests/e02_checkout_test.sql] — deferred: settle with the CI `pgtap` job; no CI run exists for this branch

Rejected:
- `ORDER_NOT_PAYABLE` after a failed order is recorded with no finance alert — settled: the plan defers it to story 4 (E02-REQ-66).
