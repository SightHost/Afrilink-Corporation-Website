---
title: 'Technical research: conference portal platforms and build'
type: 'technical'
topic: 'Platforms, dependencies and code gaps for the Afrilink Conference Portal'
decision: 'What Afrilink must build, configure and pay for to deliver the conference portal on Supabase, Cloudflare Workers, PayFast and Resend'
source: 'native run'
status: complete
claims_verified: 12
claims_unverified: 3
preset: 'standard'
validation: 'normal'
created: '2026-12-08'
updated: '2026-12-08'
---

# Technical research: conference portal platforms and build

**Decision this research serves:** What Afrilink must build, configure and pay for to deliver the conference portal on Supabase, Cloudflare Workers, PayFast and Resend. Input to the architect's implementation plan for the [Conference Portal PRD](../prd-conference-portal/prd-conference-portal.md).

## Executive summary

**What the evidence says to do:** build the portal on the existing stack:
- Cloudflare Workers Paid
- Supabase Pro
- PayFast's hosted payment page
- Resend Pro

Expect about **$600 a year in fixed platform costs** plus PayFast's per-payment fees. The existing code is a sound base for payments, but it needs a new security layer, invoicing, and an outbox for email.

**The findings that drive this:**
1. **Security model:**
   - Today every API call uses Supabase's service-role key, which bypasses row-level security (`worker/index.js:18-22`).
   - Supabase's new publishable key, used with the signed-in user's token, runs requests under RLS [4][5].
   - Roles belong in an access-token claim that RLS reads [7].
   - This is the foundation epic `E01` and answers PRD `OQ-15`. No first-party Workers example exists, so prove it in a short spike first.
2. **Payments and refunds:**
   - PayFast has a **Refunds API** [31] (answers `OQ-4`), but refunds and the embedded "Onsite" form may not be testable in the sandbox [31].
   - This repo's payment-notice checks are already more complete than the telecoms repo's (they include the validate postback).
   - What to copy from the telecoms repo: storing every raw payment notice, de-duplicating them, and its invoice and credit-note tables (telecoms digest).
3. **Compliance shapes the data model:**
   - Every paid order needs a SARS tax invoice within 21 days [73].
   - Every refund needs a s21 credit note [75].
   - Past delegates can be invited only with recorded consent or under the POPIA "customer" exception, and every email needs an opt-out [80].

**Biggest caveat:** several load-bearing points rest on single or secondary sources. These are:
- PayFast's sandbox limits, notice retry rules and fees (one primary page)
- the Workers pattern for running queries under RLS
- the ECTA website-disclosure list and the Consumer Protection Act cancellation rules (not retrieved)

Test the PayFast and RLS points in the sandbox before committing. Take the refund policy and the legal points to a lawyer.

**Open questions answered:**

| PRD question | Answer |
|---|---|
| `OQ-4`, refund method | Use the PayFast Refunds API, with a manual fallback for Mobicred and Capitec Pay |
| `OQ-5`, sign-in | Custom SMTP through Resend is required either way. Magic link or one-time code is still open |
| `OQ-8`, offline check-in | Partly answered: native scanning plus a polyfill works on iPhones. The offline design was not researched |
| `OQ-15`, enforcing roles | Forward the user's JWT with the publishable key, and keep the secret key for system jobs |

## PayFast: payments, payment notices and refunds

**Bottom line:**
- Keep the **hosted payment page (redirect)**. The embedded "Onsite" form cannot be tested in the sandbox and offers fewer payment methods.
- Keep the existing four-check handling of PayFast's payment notices (ITN).
- Add **refunds through PayFast's Refunds API**, with the manual dashboard as a fallback.
- Cost is **3.2% + R2 per card payment** and **2% (minimum R2) per Instant EFT**, before VAT, plus R2 per refund. There are no monthly fees.

**Payment page options:**
- The **Onsite** form embeds PayFast's payment engine in our own page. It supports only cards, Instant EFT and Masterpass [30] (medium confidence: the page may be outdated).
- PayFast's official SDK refuses Onsite in sandbox mode ("Sorry but Onsite is not available in Sandbox mode") [31].
- The **redirect** flow the repo uses today ([worker/payfast.js](../../../worker/payfast.js)) can use every method PayFast offers: SnapScan, Zapper, Capitec Pay, Mobicred and more [30][32].

**Payment notices (ITN):**
- The usual source check resolves PayFast's hostnames (`www`, `sandbox`, `w1w`, `w2w` `.payfast.co.za`) and compares them with the sender's IP address. PayFast's own WooCommerce extension does this [33][34].
- A fixed list of IP ranges appears only in one unconfirmed third-party source [35].
- The final check posts the notice back to `/eng/query/validate` and accepts only the reply `VALID` [34] (medium confidence).
- The notice address must return HTTP 200, and a proxy in front of it can cause "bad source IP" errors [36] (support article, read from a search snippet only).
- **Evidence from code:**
  - This repo already does all four checks (signature, merchant ID, source IP through DNS-over-HTTPS from the Worker, amount) plus the validate postback (`worker/payfast.js:73-104`).
  - The telecoms repo does not call validate, and it only logs a bad source IP without rejecting the notice (telecoms `payfast-webhook/index.ts:45-108,637-644`).
  - The telecoms repo stores every raw notice before validating it, and ignores repeats by PayFast's payment ID (`payfast-webhook/index.ts:626-660,891-900`). This repo does not, and should copy that pattern.
- **Signature detail:** PayFast's documentation says to leave empty fields out. The telecoms repo records that real live notices only matched when empty `custom_*` fields were included (telecoms `_shared/payfast/sign.ts:50-62`). This repo's notice handler already includes every field (`worker/payfast.js:44-52`) and leaves empty fields out only for the outgoing checkout form, which agrees with that record.
- **Not found:** PayFast's retry schedule and timeout. Only one third-party source mentions "10 seconds" [34].

**Refunds (answers PRD `OQ-4`):**
- A **Refunds API exists**. PayFast's official SDK has `refunds->fetch(id)` and `refunds->create(id, {amount, reason, acc_type})` [31], on `api.payfast.co.za` with a `merchant-id` header [37] (from an aggregator).
- The SDK defaults refunds to live mode, which suggests they may not work in the sandbox [31] (low confidence).
- The `acc_type` field suggests some refunds need the buyer's bank account details (an inference).
- In the dashboard, refunds can be full or partial, with a reason. They work for card, Instant EFT, store cards, SnapScan and Zapper, but **not Mobicred or Capitec Pay** [38].
- Refunds are paid out of Afrilink's PayFast balance [39], and each costs R2.00 before VAT [32][38].
- Neither Afrilink repo calls the Refunds API. The telecoms repo records refunds after the money has been moved by hand (telecoms `refund-record/index.ts:1-35`).

**Fees (before VAT; single primary source [32]):**

| Method | Fee |
|---|---|
| Card | 3.2% + R2.00 |
| Instant EFT | 2.0% (minimum R2.00) |
| Capitec Pay | 2.0% (minimum R2.00) |
| SnapScan | 3.5% + R2.00 |
| Apple, Google and Samsung Pay | 3.2% + R2.00 |
| Refund | R2.00 |
| Standard payout | R8.70 |
| Immediate payout | 0.8% (minimum R14) |

- The fees page lists no monthly or setup fee. Merchants processing over R50k a month can ask for custom pricing [32].
- **Absorbed or passed on:** these fees come out of Afrilink's takings unless the ticket price covers them. That choice is Afrilink's and belongs in the refund and pricing policy.

**Merchant verification:**
- A company account needs its CIPC registration, proof of address no older than 3 months, and bank confirmation [40].
- PayFast says verification takes about 2 business days. Some reviews report weeks [41].
- No rules specific to event or ticketing merchants were found. Ask PayFast directly.
- Payout timing was not found.

## Supabase: auth, data security, region and plan

**Bottom line:**
- Use the **Pro plan** with **custom SMTP through Resend**.
- Use the **new publishable and secret API keys** with **asymmetric JWT signing**.
- Make role checks a **custom access-token claim read by row-level security (RLS)**.
- Have the Worker **forward the signed-in user's token**, so RLS applies to every delegate and staff request.
- Keep the secret key for system jobs only: the PayFast ITN, scheduled expiry and invoice numbering.

**Sign-in email (answers PRD `OQ-5` in part):**
- Supabase's built-in email service sends only to the project team's own addresses, at about 2 emails an hour. It is not for production [1][2].
- With custom SMTP, emails go to any address. Sending starts at 30 an hour and the limit can be raised [1].
- Resend is named as a supported SMTP provider, and custom SMTP is available on every plan [1][3].
- Auth endpoints are rate-limited per IP:
  - 30 requests per 5 minutes on `/otp` and `/magiclink`, with a 60-second wait between codes for the same user
  - 150 per 5 minutes on `/token` [2]
- Supabase advises a CAPTCHA on sign-in, plus SPF, DKIM and DMARC on a dedicated sending domain [1].
- Not settled this run: magic link versus one-time code. Email security scanners that open links are a known lead (see [Open questions](#open-questions)).

**Row-level security from a Cloudflare Worker (answers PRD `OQ-15`):**
- The new **publishable key** (`sb_publishable_…`) is safe for clients. Requests made with it plus a signed-in user's JWT run as the `authenticated` role, so RLS applies [4].
- The **secret key** (`sb_secret_…`) maps to `service_role`, which bypasses RLS. Supabase rejects it with HTTP 401 if it is sent from a browser [4].
- The legacy `anon` and `service_role` keys are being deprecated in "early 2027" [4]. **The current Worker uses the service-role key for every request**, so every route bypasses RLS today (see [What the code needs](#what-the-existing-code-needs-epic-by-epic)).
- Supabase's guidance for server functions is to forward the caller's `Authorization` header so queries run under the caller's RLS policies [5] (medium confidence: this comes from a search summary).
- Supabase recommends asymmetric signing keys (ES256). The Worker can verify tokens against the project's JWKS at `/auth/v1/.well-known/jwks.json` or with `auth.getClaims()` [6].
- JWKS keys are cached for up to 20 minutes, which matters when a key is rotated or revoked [6].
- `@supabase/server` runs on Workers with `nodejs_compat`. Its `withClaims` middleware lets anonymous requests through, so it is not an auth gate on its own [14] (medium confidence).
- **No first-party example was found** of supabase-js on Workers forwarding a user token. The pattern rests on [4][5] and needs a spike.

**Roles (PRD `CAP-1`, `INV-7`):** Supabase documents a pattern [7]:
- `user_roles` and `role_permissions` tables
- a `custom_access_token_hook` that adds a `user_role` claim to the token
- a security-definer `authorize(permission)` function that RLS policies call

One inference, not stated in the documentation: a role change takes effect only when the user's token refreshes.

**Region:**
- There is **no Africa region**. Supabase offers 17 regions in the Americas, Europe and Asia-Pacific, and the region cannot be changed after a project is created [8].
- A South Africa option existed during the alpha and was removed [9] (medium confidence).
- Supabase states that choosing a region "is a data-location control, not proof of regulatory compliance" [8]. POPIA's rule on sending personal data abroad applies whichever EU or UK region is chosen (see [South African rules](#south-african-rules-vat-invoices-and-popia)).

**Plan and operations:**

| | Free | Pro |
|---|---|---|
| Price | $0 | from $25/month, including $10 of compute credit (covers a Micro instance) |
| Database | 500 MB | 8 GB |
| Monthly active users | 50k | 100k |
| Egress | 5 GB | 250 GB |
| Backups | None | Daily, kept 7 days |
| Point-in-time recovery | Not available | +$100/month |
| Pausing | After 1 week of inactivity | Never |

Sources: [3][10]. Free is unsuitable for a live payment system because it has no backups and pauses itself.

- **Scheduled jobs:** pg_cron is available as "Supabase Cron" and can call HTTP endpoints through pg_net [11]. The existing order-expiry job already uses it.
- **Private files:** private storage buckets serve files through expiring signed URLs, suitable for invoice PDFs [3].
- **Data processing agreement:** accepted through Supabase's terms, including EU standard contractual clauses and the UK Addendum. A signable copy is also offered in the dashboard [12].
- **SOC 2 report:** only on the Team plan ($599/month) [13].

## Cloudflare: Workers, Access, Turnstile

**Bottom line:**
- Move to **Workers Paid ($5/month)**. Free allows 10 ms of CPU and 50 outbound calls per request, which PDF generation and the PayFast ITN checks can exceed.
- Put `/admin/*` and `/checkin/*` behind **Cloudflare Access**. It is free for up to 50 users.
- Add **Turnstile** to checkout and sign-in.
- Use **Cron Triggers** and, optionally, **Queues** for email and retries.

**Workers plans and limits:**
- **Free:** 100,000 requests a day, 10 ms CPU per request, 50 outbound calls per request [20][21].
- **Paid:** $5/month minimum. It includes 10M requests and 30M CPU-ms a month, then $0.30 per million requests [20].
  - CPU defaults to 30 s per request and can be raised to 5 min. Outbound calls default to 10,000 per request [21].
- Static asset requests are free and unlimited [20].
- Worker size limit: 64 MiB uncompressed [21].
- Config: `wrangler.jsonc` with `run_worker_first` route patterns (for example `/api/*`) and `not_found_handling: "single-page-application"` [22]. The current repo already uses this layout.

**Background work:**
- **Cron Triggers:** 5 per account on Free, 1,000 on Paid, billed as normal requests [21][20].
- **Queues:** available on Free (10,000 operations a day). Paid includes 1M operations a month, then $0.40 per million [20] (single source).
- **Rate Limiting binding:** counts per location and is approximate. Cloudflare recommends a Durable Object for a strict global limit [23].
- Inference, not from a source: exactly-once handling, such as one admission per QR scan, belongs in the database (a row lock or unique constraint), not in KV.

**Cloudflare Access for staff areas:**
- The Zero Trust Free plan costs $0 for up to 50 users and includes Access [24].
- The Worker verifies the `Cf-Access-Jwt-Assertion` header:
  - against the team's JWKS at `https://<team>.cloudflareaccess.com/cdn-cgi/access/certs` (keys rotate about every 6 weeks)
  - checking `iss`, `aud`, `exp` and `nbf` [25]
- `ctx.access` has limits with Static Assets [25]. Verify in code rather than relying on it.
- **Not confirmed this run:** scoping Access to a path such as `/admin/*`, and the one-time-PIN or Google login options.

**Turnstile:**
- The server verifies each token by posting to `https://challenges.cloudflare.com/turnstile/v0/siteverify`.
- Tokens last 300 s and are single-use. An `idempotency_key` makes retries safe.
- Checkout should also check that `hostname` and `action` match [26].
- Pricing was not confirmed. The belief that it is free for this use is unverified.

**Environments and secrets:**
- `env.staging` and `env.production` blocks. Bindings and vars are not inherited between them.
- `secrets.required` makes a deploy fail when a secret is missing.
- Local development reads `.dev.vars.<env>` [22].
- Workers Logs are on by default. Their pricing moved to "Cloudflare Observability pricing" from 2026-12-01, with no figures published yet. Logpush is Paid-only [20][22].

## Email, QR scanning, PDFs and CSV

**Bottom line:**
- Use **Resend Pro ($20/month)**. The free plan's cap of 100 emails a day is too low for ticket emails when sales open.
- Send through the **REST API with `fetch`**, an `Idempotency-Key` and a `User-Agent` header, through an **outbox table plus a retry job**. The telecoms repo already runs this pattern.
- For scanning at the door, use **native `BarcodeDetector` with a zxing-wasm polyfill**. Do not use html5-qrcode.
- For invoices, use **pdf-lib on the Worker**. Cloudflare Browser Rendering is the fallback.

**Resend:**

| Plan | Price | Allowance |
|---|---|---|
| Free | $0 | 3,000 emails a month, 100 a day, 3 domains |
| Pro | $20/month | 50k emails a month, no daily cap, 10 domains |
| Pro | $35/month | 100k emails a month |

- Over the allowance, emails cost $0.90 per 1,000 [50].
- Sending to past delegates is priced separately as **Marketing**, by number of contacts (free up to 1,000 contacts) [50].
- The API allows 10 requests a second per team. A missing `User-Agent` header gets a 403 [51].
- Attachments can be sent as base64 content or as a URL, up to 40 MB per email.
- `Idempotency-Key` stops duplicates for 24 hours [52].
- Batch sends allow up to 100 emails and **no attachments** [53] (medium confidence).
- Resend has a guide for Cloudflare Workers. The SDK's React rendering is marked "Node.js only", so render the HTML first or call the REST API [54].
- Sending region is fixed per domain (us-east-1, eu-west-1 and others). Account data stays in the US either way [55] (medium confidence).
- **Evidence from code:** the telecoms repo sends with raw `fetch` from a `notification_outbox` table. It uses retries with backoff, an `email_log` and React Email templates, and its emails link to the portal instead of attaching PDFs (telecoms `notification-runner-v3/index.ts:169-233`; `memory/email_templates_react_email.md:11`).
- Its sign-in emails go through a Supabase **Send Email hook** verified with a Standard Webhooks HMAC, with Resend SMTP as the fallback (telecoms `config.toml:131-140`; `auth-email-hook/index.ts:101-143`). Its own notes say the live hook registration was still waiting on the owner (telecoms `memory/invite_link_never_worked_hook_unregistered_20260907.md:17`).
- This repo's `worker/email.js` sends one email per order and skips sending when the API key is missing (`worker/email.js:15-65`).

**QR scanning at the door (informs PRD `OQ-8`):**
- The native `BarcodeDetector` is experimental and needs HTTPS [56].
- It is **off by default in iOS Safari** and missing from Firefox, but works in Chrome on Android [57]. Staff iPhones therefore need a fallback.
- html5-qrcode is in maintenance mode, looking for new owners, and not merging pull requests [58] (one source).
- The `barcode-detector` polyfill (zxing-wasm) registers only when the native API is missing. Its `.wasm` file can be served from our own site for offline use [59] (medium confidence).
- **Not researched within budget:** offline check-in patterns (IndexedDB queues, syncing later) and Background Sync support on Safari.

**PDF invoices and tickets:**
- pdf-lib is pure JavaScript and runs on Workers. Embedding custom fonts has a reported problem [60] (low to medium confidence: test it).
- Cloudflare Browser Rendering can print HTML to PDF:
  - Free: 10 browser-minutes a day.
  - Paid: 10 browser-hours a month, then $0.09 an hour [61].
- The telecoms repo builds PDFs in the browser with `@react-pdf/renderer` (telecoms `packages/ui/src/pdf/InvoiceDocument.tsx:17`). A tax invoice should be generated and stored on the server instead, so the copy on record cannot be changed (an inference).

**CSV exports:**
- OWASP warns about formula injection. Fields starting with `=`, `+`, `-`, `@`, tab or carriage return need a `'` prefix and quoting. Even so, the fix is not fully reliable in Excel [62][63].

## What the existing code needs, epic by epic

Evidence comes from this repo at commit `d331003` ([current-code digest](digests/codebase-current-r1-1.md)) and from the Afrilink-telecoms repo ([telecoms digest](digests/codebase-telecoms-r1-1.md)). Epic ids refer to the [PRD epic map](../prd-conference-portal/prd-conference-portal.md#epic-map).

| Epic | What exists in this repo | What the code needs | Reusable pattern in telecoms repo |
|---|---|---|---|
| **E01 Accounts, roles and My Tickets** | No accounts. Every API route is unauthenticated. The Worker uses the service-role key (`worker/index.js:18-22`). `orders` and `tickets` have no RLS policies (`supabase/events-schema.sql:167-183`) | Supabase Auth sign-in, `user_roles` and an access-token hook, RLS on all personal and payment tables, a Worker auth middleware that forwards the user's JWT, and a My Tickets page | Roles in `app_metadata`, `is_staff()` RLS helpers, a staff promotion script, PKCE sign-in (telecoms `_shared/auth.ts:52-93`; `scripts/ops-promote-staff.mjs`). No access-token hook there |
| **E02 Individual registration** | One ticket type per order, at most 10 tickets (`events-schema.sql:47`). Tickets have no attendee fields (`:61-66`). Buyer details only (`BookingModal.jsx:164-195`). A late payment can oversell (`EVENTS_SETUP.md:204-207`) | An order-lines table, a delegate on each ticket, promo codes, early-bird price windows, a stored consent record, the capacity hold (`INV-3`), a tax invoice per order, Turnstile on checkout, and a stored raw-notice log with duplicate protection | `payfast_webhook_event` raw store and de-duplication, `payment` with a unique `idempotency_key` (telecoms `initial_schema.sql:278-292`) |
| **E03 Company bulk booking** | None | Companies table, booker role, pro-forma document, EFT matching screen for finance, unassigned tickets, delegate assignment | `invoice` / `invoice_line` with VAT columns, `INV-YYYY-NNNNNN` numbering (telecoms `initial_schema.sql:197-255`); guest payment by token (`payfast-public-initiate`) |
| **E04 Refunds** | Manual: dashboard refund, then hand-edit status and `sold` (`EVENTS_SETUP.md:199-200`) | Refund-request table and states, approval screen, PayFast Refunds API call (or manual record), ticket voiding, credit note | `refund_record` RPC and `credit_note` table with `CN-YYYY-NNNNNN` numbering (telecoms `20260717155917_refund_recording_foundation.sql:26`); REVERSED-notice handling (`payfast-webhook/index.ts:809-875`) |
| **E05 Check-in** | QR holds `AFRILINK-TICKET:<uuid>` (`TicketPage.jsx:21`). `tickets.checked_in_at` exists but nothing sets it (`EVENTS_SETUP.md:195-197`) | A `/checkin` page behind Access: camera scan with BarcodeDetector plus polyfill, an atomic admit function in the database (single admission, voided tickets refused), an attendance view, and an offline decision (`OQ-8`) | None |
| **E06 Organiser console** | None. Admin happens in the Supabase dashboard (`EVENTS_SETUP.md:168-200`) | `/admin` behind Access plus role checks: events, ticket types, promo codes, orders, refunds, exports (CSV with injection guard), users and roles, audit log | Admin-console tables and helpers (telecoms `20260430194315_admin_console_tables.sql`, `..._helpers.sql`) |
| **E07 Delegate database** | Buyer name, email and phone per order only. The consent checkbox is not stored (`BookingModal.jsx:182-195`) | `delegates` table keyed by email (`OQ-12`), consent table with wording and timestamp, invitation sending through Resend Marketing or the outbox, unsubscribe handling | Outbox, runner and `email_log` pipeline (telecoms `notification-runner-v3/index.ts`) |
| **E08 Event archive** | Past events derived from dates, `event_media` gallery, home reel (`worker/index.js:64-67`; `EventsReel.jsx:21-28`) | Archive entry fields (summary, highlights) and publishing from the console | None |

**Cross-cutting code work:**
- **Payment records:** the telecoms repo writes the payment and marks the invoice paid in two separate steps, and records this as a risk (telecoms `memory/payfast_webhook_dual_write_risk.md:7-14`). This repo's `complete_order()` does both in one database function (`events-schema.sql:139-156`). Keep that design as tickets, invoices and the delegate's consent are added.
- **Ticket email:** today's email is sent inline, not queued, and is skipped when the key is missing (`worker/email.js:15-19`). Move it to the outbox pattern so a Resend failure never loses an email.
- **Tests:** neither repo tests the payment-notice flow end to end. The telecoms repo unit-tests its signature code (telecoms `_shared/payfast/sign.test.ts`, 8 tests).

## South African rules: VAT invoices and POPIA

*This is research, not legal advice. Points marked "needs a lawyer" should go to Afrilink's legal adviser.*

**Bottom line:**
- Generate a **SARS-compliant tax invoice for every paid order**, and a **credit note for every refund**, from one unbroken numbering sequence.
- Treat a **pro-forma as a request for payment only**. It is not a tax invoice.
- Record **opt-in consent** with its wording and time before inviting past delegates who are not "customers".
- Put **written operator agreements** in place with Supabase, Resend and Cloudflare.
- Register Afrilink's **information officer** with the Information Regulator.

**VAT:**
- The rate is **15%**. The planned rise to 15.5% from 1 May 2025 was reversed [70][71], and the 2026 Budget kept 15% [72].
- **A tax invoice must show** [73]:
  - "Tax Invoice"
  - the supplier's name, address and VAT number
  - the buyer's name and address, plus their VAT number if they are a vendor
  - a serial number and the date
  - a description and the quantity
  - the value, the VAT and the total
- **Full or abridged invoice:**
  - Above R5,000 a full tax invoice is required.
  - At R5,000 or less, an abridged invoice without the buyer's details is allowed.
  - At R50 or less, no invoice is needed [73][74].
- **Timing:** a tax invoice must be issued within 21 days of the supply [73].
- **Electronic invoices** are acceptable if they are complete, legible and retrievable [74] (commentary).
- **Pro-forma invoices** are not valid tax invoices [74] (commentary). The company flow (`E03`) issues the tax invoice only once payment is confirmed (`INV-2`).
- **Credit notes (VAT Act s21)** are required when a supply is cancelled or its price changes [75]. They must show:
  - "credit note"
  - both parties' details (the buyer's are not needed after an abridged invoice)
  - the date
  - the reduced amount and the excess VAT
  - a short reason
  - a reference to the original transaction
- When the buyer is an individual who is not a VAT vendor, Afrilink can reduce its output VAT only after repaying that VAT to the buyer [75].
- VAT records must be kept for **5 years** [74] (commentary; the statute was not read).

**POPIA:**
- **Inviting past delegates (s69)** [80]:
  - Electronic marketing needs **consent**, unless the person is a **customer**. A customer is someone whose details were obtained in a sale, being marketed Afrilink's own similar services, and given a chance to object at collection and in every message.
  - A person who is not a customer may be asked for consent **only once**.
  - **Every message must identify Afrilink and give an opt-out address.**
- **Consent form:** the April 2025 amended Regulations make the consent form flexible ("substantially similar" to Form 4). They also say **an opt-out box is not consent** [76] (commentary).
- **Transfers abroad (s72):** sending personal data outside South Africa needs one of these [81]:
  - adequate protection by law, binding rules or a **binding agreement**
  - consent
  - necessity to perform the contract with the data subject
  - a contract in the data subject's interest
  - a benefit to them where consent is impracticable

  Supabase's DPA, with its standard contractual clauses [12], is the likely "binding agreement" route. That needs a lawyer.
- **Operators (s20, s21):** each provider that processes the data needs a **written contract** requiring security measures, and must tell Afrilink **immediately** about a breach [82][83].
- **Breaches (s22):** notify the Information Regulator and the affected delegates **as soon as reasonably possible**, in writing, with prescribed content [84].
- **Information officer:** must be registered with the Regulator through its eServices portal [85] (medium confidence).
- **Consumer Protection Act:** it does not apply to company buyers with turnover or assets of **R2 million or more** [86] (medium confidence). For individuals, s17 allows a "reasonable cancellation penalty" [87] (low confidence; the statute text was not read). This matters for the refund policy (`OQ-3`). Needs a lawyer.
- **Online sales law (ECTA):** the 7-day cooling-off right excludes leisure services booked for a specific date [77]. **Whether a business conference counts is a question for a lawyer.** The list of disclosures a selling website must show (s43) **was not retrieved**.

## Cross-area insights

- **The PayFast sandbox gap and the refund design are linked.** If refunds cannot run in the sandbox [31], the refund epic (`E04`) can only be tested against live with small real payments. Plan a "R5 live test" step and a manual-record fallback (the telecoms pattern) from the start.
- **Resend sits on three paths.** It carries Supabase sign-in mail (custom SMTP [1]), ticket and invoice mail, and the marketing invitations that POPIA governs (s69 opt-out in every message [80]). Marketing is a separate Resend product priced per contact [50]. Keep transactional and marketing mail on separate subdomains, as Supabase advises [1].
- **Moving data abroad needs a contract.** No Africa region exists at Supabase [8]. Resend keeps account data in the US [55]. So POPIA's cross-border rule (s72) applies [81], and the signed DPA becomes the compliance document [12].
- **Invoices on the server, not in the browser.** The telecoms repo renders PDFs in the browser. A tax invoice is a legal record that must be retrievable for five years [74], so generate it once on the server and store it in a private bucket [3]. Email a link rather than an attachment, which also avoids Resend's batch limit on attachments [53].

## Recommendations

Each recommendation feeds the architect's implementation plan for the PRD.

**Platforms and accounts:**

| Platform | Plan | Fixed cost / year | What to set up | Confidence |
|---|---|---|---|---|
| Cloudflare Workers | Paid | $60 ($5/month) [20] | Custom domain route, `env.staging` and `env.production`, Cron Triggers | High |
| Cloudflare Zero Trust (Access) | Free, up to 50 users | $0 [24] | Access apps for `/admin/*` and `/checkin/*`; one-time-PIN login | High (price); path scoping unverified |
| Cloudflare Turnstile | — | $0 (unverified) | Widget on checkout and sign-in; siteverify in the Worker [26] | Medium |
| Supabase | Pro, one project per environment | $300 per project ($25/month) [3] | Region `eu-west-2` or `eu-central-1`; new API keys; asymmetric JWT; custom SMTP; access-token hook; pg_cron | High |
| Supabase point-in-time recovery | Optional | $1,200 ($100/month) [3] | Consider for the production project during event season | High |
| Resend | Pro | $240 ($20/month) [50] | Verified domain (SPF, DKIM, DMARC); separate subdomains for transactional and marketing mail | High (single source) |
| Resend Marketing | Free up to 1,000 contacts, then from $40/month | $0 to $480 [50] | Only if invitations go through Resend Marketing | Medium |
| PayFast | Pay per payment | $0 fixed [32] | Verified company account [40]; passphrase; notify URL; sandbox account | High (single source) |

[ASSUMPTION: a staging Supabase project on Free is enough for testing. It has no backups and pauses after a week of inactivity [3].]

**Payment fees on a R5,000 ticket**, from the published rates with 15% VAT added [32][70]:
- card: about R186
- Instant EFT: about R115

**Secrets inventory.** All live in Worker secrets, never in the browser (PRD `INV-8`). Telecoms equivalents are named where they exist.

| Service | Secret or variable | Used for |
|---|---|---|
| PayFast | `PAYFAST_MERCHANT_ID`, `PAYFAST_MERCHANT_KEY`, `PAYFAST_PASSPHRASE`, `PAYFAST_MODE` | Checkout form, payment notices, Refunds API |
| Supabase | `SUPABASE_URL`, publishable key, secret key | User-scoped queries (publishable) and system jobs (secret) |
| Resend | `RESEND_API_KEY`, `EVENTS_FROM_EMAIL`, webhook secret | Transactional mail, bounce and complaint webhooks |
| Supabase Auth | SMTP credentials (Resend), or the hook secret if a Send Email hook is used | Sign-in emails |
| Cloudflare Access | Team domain, the application's AUD tag | Verifying staff JWTs [25] |
| Turnstile | Site key (public), secret key | Bot protection [26] |
| Cron | A cron secret | Protecting scheduled endpoints (telecoms pattern) |

**Setup checklist (start now; lead times first):**
1. **PayFast** company verification: CIPC registration, proof of address, bank letter. Publish the refund policy and terms [40].
2. **Information officer** registration on the Regulator's eServices portal [85].
3. **Operator contracts:** sign or accept DPAs with Supabase [12], Resend and Cloudflare (s21 [83]).
4. **Resend** domain verification and DNS records.
5. **Supabase Pro** production project in the chosen EU region (it cannot be changed later [8]).
6. **Cloudflare:** Workers Paid, the Zero Trust team, and Turnstile keys.
7. **SARS VAT details** for invoices: VAT number and registered address (PRD `OQ-6`).

**Decisions for the architect:**
1. **Auth pattern on Workers** (`OQ-15`): forward the user's JWT with the publishable key, or enforce roles in the Worker with the secret key. Spike first.
2. **Sign-in method** (`OQ-5`): magic link or one-time code. Consider that email security scanners may open links before the user does (a lead, not researched).
3. **Email path:** an outbox table drained by a Cron Trigger, or Cloudflare Queues [20].
4. **PDF generation:** pdf-lib (fonts need testing [60]) or Browser Rendering [61].
5. **Check-in offline mode** (`OQ-8`): online only with a database lock, or an IndexedDB queue that syncs later (not researched).
6. **Invoice numbering and VAT:** one sequence for invoices and credit notes, full or abridged by amount [73].
7. **Payment-notice hardening:** store each raw notice before validating, de-duplicate by PayFast's payment ID, and keep the validate postback.
8. **Migrating to the new keys:** legacy Supabase keys are deprecated in early 2027 [4], so start on the new keys.

## Open questions

| Question | What it would take |
|---|---|
| Are PayFast refunds and Onsite testable in the sandbox? What are PayFast's notice retry schedule and IP list? | A sandbox spike, plus a question to PayFast support (its developer docs did not render for the researcher) |
| Is there a first-party example of supabase-js on Workers running as the signed-in user? | A spike against a Supabase Pro project |
| Magic link or one-time code? | Read Supabase's passwordless guide on link prefetching; decide with Afrilink |
| An offline check-in design | Research PWA patterns (IndexedDB, Background Sync on Safari) |
| ECTA s43 website disclosures; Consumer Protection Act s17 and Regulation 5 cancellation penalties; whether a conference counts as "leisure" under ECTA | A lawyer, or a fresh run with access to the statute text |
| Turnstile pricing; Access path scoping | Read the Cloudflare Turnstile plans page and the Access self-hosted app docs |
| Resend DPA, webhook signing and DNS records | Read the Resend legal and domain docs |
| Will PayFast fees be absorbed or added to ticket prices? | An Afrilink business decision |

## Source appendix

| # | Supports | Publisher | Pub date | Accessed | Confidence |
|---|---|---|---|---|---|
| [1] | Auth email limits, custom SMTP, deliverability | [Supabase](https://supabase.com/docs/guides/auth/auth-smtp) | undated | 2026-12-08 | high |
| [2] | Auth rate limits | [Supabase](https://supabase.com/docs/guides/auth/rate-limits) | undated | 2026-12-08 | high |
| [3] | Plans, pricing, backups, storage | [Supabase](https://supabase.com/pricing) | current | 2026-12-08 | high |
| [4] | Publishable and secret keys, deprecation | [Supabase](https://supabase.com/docs/guides/api/api-keys) | undated | 2026-12-08 | high |
| [5] | Forwarding the Authorization header | [Supabase](https://supabase.com/docs/guides/functions/auth) | undated | 2026-12-08 | medium |
| [6] | Asymmetric signing keys, JWKS | [Supabase](https://supabase.com/docs/guides/auth/signing-keys) | undated | 2026-12-08 | high |
| [7] | RBAC with an access-token hook | [Supabase](https://supabase.com/docs/guides/database/postgres/custom-claims-and-role-based-access-control-rbac) | undated | 2026-12-08 | high |
| [8] | Regions; no Africa region | [Supabase](https://supabase.com/docs/guides/platform/regions) | undated | 2026-12-08 | high |
| [9] | SA region removed after alpha | [GitHub](https://github.com/supabase/supabase/discussions/3515) | undated | 2026-12-08 | medium |
| [10] | Pricing, second source | [Schematic](https://schematichq.com/blog/supabase-pricing) | 2026 | 2026-12-08 | medium |
| [11] | Supabase Cron | [Supabase](https://supabase.com/docs/guides/cron) | undated | 2026-12-08 | medium |
| [12] | DPA and SCCs | [Supabase](https://supabase.com/legal/dpa) | undated | 2026-12-08 | high |
| [13] | SOC 2 on Team only | [Supabase](https://supabase.com/docs/guides/security/soc-2-compliance) | undated | 2026-12-08 | high |
| [14] | @supabase/server on Workers | [Supabase](https://supabase.github.io/server/documents/getting-started.html) | undated | 2026-12-08 | medium |
| [20] | Workers, Queues and KV pricing | [Cloudflare](https://developers.cloudflare.com/workers/platform/pricing/) | 2026-12-03 | 2026-12-08 | high |
| [21] | Workers limits | [Cloudflare](https://developers.cloudflare.com/workers/platform/limits/) | 2026-11-25 | 2026-12-08 | high |
| [22] | Wrangler configuration | [Cloudflare](https://developers.cloudflare.com/workers/wrangler/configuration/) | undated | 2026-12-08 | high |
| [23] | Rate Limiting binding | [Cloudflare](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) | 2026-11-12 | 2026-12-08 | high |
| [24] | Zero Trust Free plan | [Cloudflare](https://www.cloudflare.com/plans/sase-zero-trust/) | undated | 2026-12-08 | high |
| [25] | Access JWT validation | [Cloudflare](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/) | 2026-11-17 | 2026-12-08 | high |
| [26] | Turnstile siteverify | [Cloudflare](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/) | 2026-12-01 | 2026-12-08 | high |
| [30] | Onsite payments and methods | [PayFast](https://payfast.io/features/on-site-payments/) | undated | 2026-12-08 | medium |
| [31] | SDK: Onsite not in sandbox, Refunds API | [PayFast (GitHub)](https://github.com/Payfast/payfast-php-sdk) | undated | 2026-12-08 | high |
| [32] | Fees, payout and refund fees | [PayFast](https://payfast.io/fees/) | ©2026 | 2026-12-08 | high (single) |
| [33] | Source IP check by hostname | [WooCommerce](https://woocommerce.com/document/payfast-source-ip-validation-filter/) | ©2026 | 2026-12-08 | high |
| [34] | ITN hosts, validate postback | [dj-payfast](https://dj-payfast.readthedocs.io/en/latest/webhooks.html) | undated | 2026-12-08 | medium |
| [35] | ITN IP ranges | third-party snippet | undated | 2026-12-08 | low |
| [36] | ITN error causes | [PayFast support](https://payfast.kayako.com/article/321-what-causes-the-itn-security-check-errors) | undated | 2026-12-08 | medium |
| [37] | Refunds API endpoint | [APIs.io](https://apis.io/apis/payfast/payfast-refunds-api/) | undated | 2026-12-08 | medium |
| [38] | Dashboard refunds and methods | [PayFast](https://payfast.io/?p=1643) | undated | 2026-12-08 | high |
| [39] | Refunds paid from balance | [PayFast support](https://payfast.kayako.com/article/55-how-do-i-refund-a-payment) | undated | 2026-12-08 | medium |
| [40] | Merchant verification documents | [PayFast](https://payfast.io/faq/) | undated | 2026-12-08 | medium |
| [41] | Verification time | [PayFast blog](https://payfast.io/?p=29694) | undated | 2026-12-08 | medium |
| [50] | Resend pricing | [Resend](https://resend.com/pricing) | undated | 2026-12-08 | high (single) |
| [51] | Rate limit, User-Agent | [Resend](https://resend.com/docs/api-reference/introduction) | undated | 2026-12-08 | high |
| [52] | Attachments, idempotency | [Resend](https://resend.com/docs/api-reference/emails/send-email) | undated | 2026-12-08 | high |
| [53] | Batch sending limits | [Resend](https://resend.com/docs/dashboard/emails/batch-sending) | undated | 2026-12-08 | medium |
| [54] | Resend on Workers | [Resend](https://resend.com/docs/send-with-cloudflare-workers) | undated | 2026-12-08 | medium |
| [55] | Sending regions | [Resend](https://resend.com/docs/dashboard/domains/regions) | undated | 2026-12-08 | medium |
| [56] | BarcodeDetector | [MDN](https://developer.mozilla.org/en-US/docs/Web/API/BarcodeDetector) | undated | 2026-12-08 | high |
| [57] | BarcodeDetector support | [caniuse](https://caniuse.com/mdn-api_barcodedetector) | undated | 2026-12-08 | high |
| [58] | html5-qrcode maintenance | [GitHub](https://github.com/mebjas/html5-qrcode) | undated | 2026-12-08 | medium |
| [59] | barcode-detector polyfill | [GitHub](https://github.com/Sec-ant/barcode-detector) | undated | 2026-12-08 | medium |
| [60] | pdf-lib on Workers | [boxpdf](https://earonesty.github.io/boxpdf) | undated | 2026-12-08 | low-medium |
| [61] | Browser Rendering pricing | [Cloudflare](https://developers.cloudflare.com/browser-rendering/pricing/) | 2026-11-20 | 2026-12-08 | high |
| [62] | CSV injection | [OWASP](https://owasp.org/www-community/attacks/CSV_Injection) | undated | 2026-12-08 | medium-high |
| [63] | CSV injection CVE | [Symfony](https://symfony.com/cve-2021-41270) | 2021 | 2026-12-08 | medium |
| [70] | VAT increase reversed | [National Treasury](https://www.gov.za/news/media-statements/treasury-reversal-vat-increase-24-apr-2025) | 2025-04-24 | 2026-12-08 | medium |
| [71] | Court order on the VAT rate | [SARS](https://www.sars.gov.za/media-release/sars-welcomes-court-order-relating-to-the-vat-rate-originally-announced-to-come-into-effect-on-1-may-2025/) | 2025-04 | 2026-12-08 | medium |
| [72] | 2026 Budget keeps VAT at 15% | [SAnews](https://www.sanews.gov.za/south-africa/proposed-vat-increase-officially-withdrawn) | 2026-02 | 2026-12-08 | medium |
| [73] | Tax invoice requirements | [SARS](https://www.sars.gov.za/businesses-and-employers/tax-invoices/) | 2021-03-11 | 2026-12-08 | high |
| [74] | Invoice commentary, pro-forma, retention | [SA Tax Faculty](https://www.taxfaculty.ac.za/news/read/vat-invoice-requirements) | 2023-12-07 | 2026-12-08 | medium |
| [75] | VAT Act s21 credit notes | [Acts Online](https://www.acts.co.za/value-added-tax-act-1991/21__credit_and_debit_notes) | current | 2026-12-08 | high |
| [76] | Amended POPIA Regulations 2025 | [Moonstone](https://www.moonstone.co.za/amended-popia-regulations-tighten-the-screws-on-direct-marketing/) | 2025-04-24 | 2026-12-08 | medium |
| [77] | ECTA s42 exclusions | [Acts Online](https://www.acts.co.za/electronic-communications-and-transactions-act-2002/42__scope_of_application) | current | 2026-12-08 | high |
| [80] | POPIA s69 | [popia.co.za](https://popia.co.za/section-69-direct-marketing-by-means-of-unsolicited-electronic-communications/) | current | 2026-12-08 | high |
| [81] | POPIA s72 | [popia.co.za](https://popia.co.za/section-72-transfers-of-personal-information-outside-republic/) | current | 2026-12-08 | high |
| [82] | POPIA s20 | [popia.co.za](https://popia.co.za/section-20-information-processed-by-operator-or-person-acting-under-authority/) | current | 2026-12-08 | high |
| [83] | POPIA s21 | [popia.co.za](https://popia.co.za/section-21-security-measures-regarding-information-processed-by-operator/) | current | 2026-12-08 | high |
| [84] | POPIA s22 | [popia.co.za](https://popia.co.za/section-22-notification-of-security-compromises/) | current | 2026-12-08 | high |
| [85] | Information officer registration | [Information Regulator](https://eservices.inforegulator.org.za/about/default.aspx) | 2024 | 2026-12-08 | medium |
| [86] | CPA R2 million threshold | [gov.za](https://www.gov.za/documents/consumer-protection-act-determination-threshold-applicable-size-juristic-person) | 2011 | 2026-12-08 | medium |
| [87] | CPA cancellation penalty | [Accounting Academy](https://www.accountingacademy.co.za/news/read/cpa-guidelines-for-calculating-cancellation-penalty) | undated | 2026-12-08 | low |

**Staleness:** pricing and version claims ([3], [20], [32], [50]) should be re-checked by **2027-01-08**, the one-month window for version and pricing claims. Supabase's key deprecation date [4] is the claim most likely to change.
