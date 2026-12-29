---
title: 'Emails queue through the outbox and every change is audited'
type: feature
ticket: '7'
created: '2026-12-14'
status: built
baseline_revision: '9213e72c4443ff9629c7adb147e30aae50e9daad'
route: full
route_source: auto
risk: high
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
followup_review_recommended: true
context: ['_bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md']
warnings: [oversized]
deferred: []
---

<intent-contract>

## Intent

**Traces:** F0-REQ-08, F0-REQ-09, F0-REQ-10, F0-REQ-11, F0-REQ-12, F0-REQ-13, F0-REQ-22, F0-REQ-26, F0-REQ-27, INV-11

**Problem:** The ITN handler sends the ticket email straight to Resend, so a Resend failure loses the email and nothing retries it. No function writes an audit row, manual SQL edits go unnoticed, signed links have no route, and nobody is warned when mail or the scheduler stalls.

**Approach:** Add an `audit_log` (append-only, written inside every state-changing function, plus a trigger that flags edits made outside portal functions) and an `email_outbox` that `complete_order` fills in the payment transaction. A Worker Cron Trigger drains it every minute (claim → Resend with `Idempotency-Key` → mark sent/retry/failed, 8 attempts, heartbeat each run), `kickOutbox()` starts a drain from the ITN, `/api/links/:purpose/:id` verifies HMAC links, and an Access-guarded `/api/admin/ops-status` feeds stale-outbox and stale-heartbeat warnings into the console shell.

## Boundaries & Constraints

**Always:** INV-11 (actor, time and change recorded for every state change). The ticket email's recipient, subject and HTML stay byte-identical to today (parity test proves it). AD-3: only allowlisted modules (`routes/payfast.js`, `routes/public.js`, `routes/checkout.js`, `routes/links.js`, `jobs/**`) import `systemClient`; other routes import only `kickOutbox` from `jobs/kick.js`. AD-27: every new function is `security definer`, `set search_path = ''`, schema-qualified, `execute` revoked from `public, anon, authenticated` and granted to `service_role` only. AD-20: audit rows hold ids and field names only, never personal values. Logs are one-line JSON without emails, names or tokens. Worker files are ES modules with `// @ts-check`. Existing `/api` success responses unchanged. Migrations forward-only; never edit the baseline migration.

**Never:** No `apply_payment`, `payment_notices`, documents table, document rendering or document-link handler (E02, `story-tax-invoice-for-every-payment`); no consents table or unsubscribe handler (E07); no `has_role`, staff auth middleware or JWKS for Supabase tokens (E01); no invitation sending subdomain. No Cloudflare Queues. Never read `SUPABASE_SERVICE_ROLE_KEY`. Never touch `_bmad/`; never `git add -A`; never push.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| F0-REQ-08, F0-REQ-11 | Payment completes | `create_order` → `complete_order` | Exactly one `email_outbox` row (`template = 'ticket-confirmation'`, recipient = buyer email, `order_id`) in the same transaction; repeat `complete_order` adds none | — |
| F0-REQ-11 | ITN COMPLETE | valid notice | 200 `OK`; drain started via `waitUntil(kickOutbox())`; one email with the same `from`/`to`/`subject`/`html` as legacy | repeat notice → no new row, no new email |
| F0-REQ-09 | Resend 500 ×3 | one pending row, Resend fails 3 times then succeeds; row made due between drains | status `sent`, `attempts = 4`, one email delivered | each failure sets `next_attempt_at` by backoff |
| F0-REQ-09 | Attempts exhausted | 8th send fails | status `failed`, `last_error` = HTTP status and Resend error name only | no 9th claim |
| F0-REQ-09 | Permanent reject | Resend 422 | status `failed` at once | — |
| F0-REQ-09 | Crash mid-drain | Resend accepted, then `mark_outbox_sent` fails; lease (5 min) expires | row re-claimed and re-sent with the same `Idempotency-Key` (row id); one email delivered | — |
| F0-REQ-09 | No Resend key | `RESEND_API_KEY` unset | no row claimed; heartbeat still written | log line |
| F0-REQ-26 | Any drain run | cron, kick, zero or more rows | `job_heartbeats` row for `outbox-drain` updated | heartbeat failure logged, never thrown |
| F0-REQ-10 | Stale outbox | pending/sending row created 16 min ago | `ops-status` lists warning `OUTBOX_STALE`; console shows it | — |
| F0-REQ-27 | Stale heartbeat | last beat 61 min ago, or none | warning `HEARTBEAT_STALE`; console shows it | — |
| F0-REQ-10 | Guard | `/api/admin/ops-status` without valid `Cf-Access-Jwt-Assertion`, or Access vars unset | 401 `UNAUTHORIZED` envelope | fail closed |
| F0-REQ-12 | Function audit | `create_order`, `complete_order`, `fail_order`, `expire_unpaid_orders`, outbox functions | one `audit_log` row per changed row, `source = 'function'`, `actor_kind = 'system'` + `job` (or `user` + `auth.uid()`) | — |
| F0-REQ-13 | Manual edit | `update orders set buyer_phone = …` outside a function | audit row `source = 'sql'`, `actor_kind = 'sql'`, `changed_fields = {buyer_phone}` | — |
| INV-11 | Append-only | `update`/`delete`/`truncate audit_log` as any role | raises `AUDIT_LOG_APPEND_ONLY`; no role holds update/delete grants | — |
| F0-REQ-22 | Signed link | tampered sig, wrong purpose, malformed or past `exp` | 403 envelope (`LINK_INVALID` / `LINK_EXPIRED`) | unknown purpose → 404 `NOT_FOUND`; valid link with no handler yet → 404 `NOT_FOUND` |

</intent-contract>

## Code Map

- `worker/routes/payfast.js` -- ITN. Today: `complete_order` RPC, then reads `ticket_types` + `events` and calls `sendTicketEmail`; CANCELLED/FAILED does a direct `orders` PATCH. Both change.
- `worker/email.js` -- legacy sender; its HTML is the template source. `worker/test/legacy-index.js` imports it (line 11) and must keep working.
- `worker/pdf/signed-link.js` -- `signLink`/`verifyLink` (purpose-prefixed HMAC, constant-time verify, returns 400 bad exp / 403 bad sig / 410 expired). Imported by `spikes/pdf/worker-pdflib.js:14`; paths also in `spikes/pdf/README.md` lines 62, 85.
- `worker/index.js` -- Hono app; `export default { fetch: app.fetch }` (add `scheduled`). `worker/lib/supabase.js` `systemClient`; `worker/middleware/errors.js` `ApiError`, `errorResponse`; `worker/lib/http.js` `json`, `UUID_RE`; `worker/lib/env.js` `Env` typedef.
- `scripts/check-system-client.mjs` -- AD-3 guard; `worker/index.js` is exempt from rule 4, `worker/test/**` and `*.test.js` excluded. No change expected.
- `worker/test/fake-backend.js` -- in-memory PostgREST/Resend; RPCs are emulated by name (`create_order`, `complete_order`). `worker/test/helpers.js` `run()` calls `handler.fetch(req, env)` with no ctx. `worker/test/parity.test.js` compares legacy vs new incl. `emails`. `worker/index.test.js:205-255` ITN tests.
- `supabase/migrations/20261214000000_baseline_events_schema.sql` -- `create_order` (`returns orders`), `complete_order` (`returns setof tickets`), cron `expire-unpaid-orders` doing a raw `update orders`. Read-only.
- `supabase/tests/baseline_schema_test.sql:130-133` -- asserts the cron command contains `status = 'expired'`; must be updated when the cron calls a function.
- `wrangler.jsonc` -- top-level + `env.staging` + `env.production`, each with own `vars` and `secrets.required`; `scripts/write-secrets-file.mjs` reads the top-level list.
- `src/apps/console/App.jsx`, `src/apps/PortalShell.jsx` -- console shell (title/body props); `src/ui` exports `Alert` (tones info/success/warning/danger), `Badge`, `Spinner`. `vitest.ui.config.js` includes only `src/ui/**`.
- `jose` 6.x is in the lockfile (transitive); add it as a direct dependency.
- `docs/EVENTS_SETUP.md` Steps 4 and 7, "Behaviour worth knowing"; `.dev.vars.example`.

## Tasks & Acceptance

**Execution:**
- [x] `supabase/migrations/20261214010000_f0_audit.sql` -- `audit_log` table, `write_audit()` helper, append-only trigger, `audit_manual_edit()` trigger on `orders` and `tickets`; redefine `create_order` (audit row), add `fail_order(uuid)` and `expire_unpaid_orders()`; reschedule cron `expire-unpaid-orders` (same `*/10` schedule) to `select public.expire_unpaid_orders()`; grants per AD-27 -- AD-20, AD-8.
- [x] `supabase/migrations/20261214020000_f0_outbox.sql` -- `email_outbox`, `job_heartbeats`; functions `claim_outbox(int)`, `mark_outbox_sent(uuid, text)`, `mark_outbox_failed(uuid, text, boolean)`, `record_heartbeat(text, jsonb)`, `outbox_status(interval)`; redefine `complete_order` to also enqueue the ticket email and write audit rows -- AD-14, AD-28.
- [x] `supabase/tests/f0_audit_test.sql`, `supabase/tests/f0_outbox_test.sql` (pgTAP) -- every Matrix row that lives in SQL: tables/RLS/grants, function grants (anon/authenticated cannot execute, service_role can), purchase → one outbox row + audit rows and zero `sql` rows, repeat adds nothing, manual `update orders` → `sql` row with field names, manual ticket insert flagged, append-only, claim/skip-locked semantics, retry backoff, 8-attempt cap, lease reclaim, `outbox_status` counts, `fail_order`/`expire_unpaid_orders` audit. Update `supabase/tests/baseline_schema_test.sql` cron command assertion to the new function call.
- [x] `worker/email/templates/ticket-confirmation.js` + `worker/email/templates/index.js` -- `render(data, { siteUrl })` → `{ subject, html }` reproducing `worker/email.js` output exactly from the outbox `data` snapshot; registry keyed by template key.
- [x] `worker/email/resend.js` -- `sendEmail(env, { idempotencyKey, from, to, subject, html, text? })`: POST with `Authorization`, `Idempotency-Key`, `User-Agent: afrilink-portal`; returns `{ ok: true, id }` or `{ ok: false, status, error, permanent }` (permanent for 400/422; network error → status 0, retryable). Body keys `from, to, subject, html` (+`text` only when given).
- [x] `worker/jobs/outbox.js` -- `drainOutbox(env, opts)` with `DRAIN_JOB = 'outbox-drain'`: claim batches via `claim_outbox`, render, send, `mark_outbox_sent` / `mark_outbox_failed`; unknown template → permanent fail; stop on deadline; heartbeat in `finally` (fail-open); returns a count summary. Options injectable (batch size, pacing between sends, deadline) so tests run fast.
- [x] `worker/jobs/kick.js` -- `kickOutbox(env)`: runs a drain, swallows and logs errors, resolves `undefined`.
- [x] `worker/jobs/status.js` -- Hono routes: `GET /admin/ops-status` → `outbox_status` RPC → JSON (`no-store`) `{ outbox: { pending, stalePending, oldestPendingAt, failed }, heartbeat: { job, lastBeatAt }, warnings: [{ code, message }], checkedAt }`; warnings `OUTBOX_STALE` (stalePending > 0), `HEARTBEAT_STALE` (none or older than 1 h), `OUTBOX_FAILED` (failed > 0).
- [x] `worker/middleware/access.js` -- `requireAccess`: verifies `Cf-Access-Jwt-Assertion` with jose against `https://<ACCESS_TEAM_DOMAIN>/cdn-cgi/access/certs` (issuer `https://<ACCESS_TEAM_DOMAIN>`, audience `ACCESS_AUD`, expiry); missing header, invalid token or unset vars → 401 `UNAUTHORIZED`.
- [x] `worker/lib/signed-link.js` (git mv from `worker/pdf/signed-link.js`, drop the SPIKE header) + `worker/routes/links.js` -- `GET` and `POST /links/:purpose/:id`: purpose not in `documents|unsubscribe` → 404; `verifyLink` failure → 403 `LINK_INVALID` (bad/malformed) or `LINK_EXPIRED`; valid → handler registry (empty now) → 404 `NOT_FOUND`. Update the spike import and README paths.
- [x] `worker/routes/payfast.js` -- COMPLETE: after `complete_order` returns tickets, `c.executionCtx.waitUntil(kickOutbox(env))`; drop the ticket_types read and `sendTicketEmail`. CANCELLED/FAILED: `rpc('fail_order', { p_order_id })`.
- [x] `worker/index.js` -- mount `links` under `/api`, `app.use('/api/admin/*', requireAccess)` then status routes under `/api`; export `scheduled(controller, env, ctx)` → `ctx.waitUntil(drainOutbox(env))`.
- [x] `worker/email.js` → `worker/test/legacy-email.js` (git mv; legacy router import path updated, header notes it is frozen).
- [x] `worker/lib/env.js` -- add `LINK_SIGNING_SECRET`, `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD`.
- [x] `wrangler.jsonc` -- `triggers.crons: ["* * * * *"]` top-level and in each env; vars `ACCESS_TEAM_DOMAIN: ""`, `ACCESS_AUD: ""` in each `vars`; `LINK_SIGNING_SECRET` in every `secrets.required`.
- [x] `worker/test/fake-backend.js`, `worker/test/helpers.js` -- fake RPCs mirroring the SQL (`complete_order` also enqueues the snapshot row, `fail_order`, `claim_outbox` incl. lease reclaim, `mark_outbox_*` with the same backoff, `record_heartbeat`, `outbox_status`); tables `email_outbox`, `job_heartbeats`; Resend fake records headers, honours `Idempotency-Key` (same key after a success returns the first id without a new email), option to fail the first N sends with a given status, option to fail one named RPC once; Access JWKS endpoint. `run()` passes a ctx whose `waitUntil` promises are awaited before returning.
- [x] Worker tests -- `worker/jobs/outbox.test.js`, `worker/jobs/status.test.js`, `worker/routes/links.test.js`, `worker/email/templates/ticket-confirmation.test.js` (golden compare with `worker/test/legacy-email.js` output), ITN tests in `worker/index.test.js` updated (email via outbox; CANCELLED via `fail_order`; scheduled handler drains); parity test keeps comparing emails.
- [x] `src/apps/console/OpsStatus.jsx` + `src/apps/console/OpsStatus.test.jsx`; `src/apps/PortalShell.jsx` optional `children` rendered when not on the preview host; `src/apps/console/App.jsx` renders `<OpsStatus />`; `vitest.ui.config.js` includes `src/apps/**/*.test.{js,jsx}`. States: loading (Spinner), 401 → info Alert "Sign in through Cloudflare Access to see job status.", other error → info Alert, each warning → warning Alert with its message, none → success Badge. Times shown in SAST.
- [x] `package.json` -- `jose` direct dependency (^6.2).
- [x] `docs/EVENTS_SETUP.md`, `.dev.vars.example` -- outbox and cron behaviour, `LINK_SIGNING_SECRET` (≥ 32 chars, e.g. `openssl rand -base64 48`), Access vars and the `/api/admin/*` Access application, audit log and how to read manual edits.

**Acceptance Criteria:**
- F0-REQ-08, F0-REQ-11: WHEN a sandbox purchase completes, the ticket email shall reach the buyer through an `email_outbox` row created in the payment transaction, with one `audit_log` row for the order.
- F0-REQ-09: The deployed Worker shall list a `* * * * *` cron trigger in each environment.
- F0-REQ-12: WHEN any function added or changed by this story changes a row, an `audit_log` row shall exist for that row in the same transaction.
- INV-11: The `audit_log` shall record actor kind, actor id or job, time, action, entity, entity id and changed field names, and no personal values.
- F0-REQ-27: WHEN the drain has not run for over an hour, the console at `/admin/` shall show the heartbeat warning.

## Implementation Notes

**Status:** every Execution task is done. Worker and UI tests, guards, lint, build and both wrangler dry-runs pass locally. The pgTAP files were not run: there is no Docker here, so they run in CI only (see Risks).

**Decisions and deviations**
- `audit_log.db_role` holds the session's role (`current_setting('role')`, else `session_user`) through the helper `audit_session_role()`. The Design Notes say `current_user`, but inside a security-definer function that is always the owner (`postgres`), which would hide whether a manual edit came from the SQL editor or from `service_role`.
- `write_audit`, `audit_session_role` and the two trigger functions get `execute` revoked from `public, anon, authenticated` **and** `service_role`, with no grant at all. Portal functions call them as owner. Granting `write_audit` to `service_role`, as a literal reading of AD-27 would, would let the Worker forge `source = 'function'` rows through `/rpc`. Every callable function (`create_order`, `complete_order`, `fail_order`, `expire_unpaid_orders`, `claim_outbox`, `mark_outbox_sent`, `mark_outbox_failed`, `record_heartbeat`, `outbox_status`) is granted to `service_role` only.
- Action naming: function rows use the function name as `action` (`complete_order`), and manual rows use `insert`/`update`/`delete`. A row written for a signed-in caller still keeps its `job`. Check constraints enforce `user → actor_id`, `system → job`, and `source = 'sql' ⇔ actor_kind = 'sql'`. A manual update that changes nothing is still recorded, with empty `changed_fields`. A manual insert or delete lists every column name.
- `claim_outbox` rejects `p_batch` outside 1..100 with `INVALID_BATCH`. Rows whose lease expires on attempt 8 or later are marked `failed` with `last_error = 'LEASE_EXPIRED'`. `mark_outbox_sent` and `mark_outbox_failed` act only on `sending` rows and return `false`/`null` otherwise. `email_outbox.order_id` uses a plain FK (no cascade), so outbox history is kept.
- Drain: before each claim, the batch is capped to what fits in the time left (`floor(remaining / paceMs)`), so a claimed row is never left leased unsent. A template that throws while rendering counts as a retryable `RENDER_ERROR`; an unknown template is permanent. If `mark_outbox_*` fails, the drain logs it, counts it as `unmarked` and moves on (the lease expires and the row is reclaimed). A claim error rejects the drain after the heartbeat is written. `kickOutbox` uses a 20 s deadline to fit the waitUntil window. The ITN starts a kick only when `complete_order` returned tickets, i.e. a row was enqueued.
- Resend `last_error` is `"HTTP <status> <name>"`, where `name` must match `[a-z0-9_]`, otherwise `unknown_error`. A network error is `NETWORK_ERROR`. The response message is never stored or logged.
- ITN CANCELLED/FAILED now throws (500, so PayFast retries) if the `fail_order` RPC returns an error. The legacy PATCH ignored errors. Success responses are unchanged.
- `/api/admin/*` unknown paths also pass through `requireAccess` (401 without a token, 404 with one). Access tokens must be RS256 and carry `exp`. `ACCESS_TEAM_DOMAIN` may also be written as a URL.
- The console status helpers (`formatSast`, `OPS_STATUS_PATH`) live in `src/apps/console/opsStatusFormat.js`, so `OpsStatus.jsx` exports only its component (oxlint `only-export-components`). `OpsStatus` takes an optional `fetchImpl` prop for tests.
- `jose` was installed as `^6.3.1` (npm's caret of the latest 6.x; satisfies the plan's ^6.2 and the spine's 6.3.x).
- Outside the task list, needed for the deploy to work: `.github/workflows/ci.yml` passes `LINK_SIGNING_SECRET` to both deploy jobs (otherwise `write-secrets-file.mjs` fails on the new required secret), lists it in the header comment, and adds it to the "no secret names in dist/" grep.
- The wrangler 4.151 `deploy --dry-run` output does not print triggers. The `* * * * *` cron in all three configs was checked with wrangler's own `unstable_readConfig` instead.

**Files touched**
- New: `supabase/migrations/20261214010000_f0_audit.sql`, `supabase/migrations/20261214020000_f0_outbox.sql`, `supabase/tests/f0_audit_test.sql`, `supabase/tests/f0_outbox_test.sql`, `worker/email/templates/ticket-confirmation.js`, `worker/email/templates/index.js`, `worker/email/templates/ticket-confirmation.test.js`, `worker/email/resend.js`, `worker/jobs/outbox.js`, `worker/jobs/outbox.test.js`, `worker/jobs/kick.js`, `worker/jobs/status.js`, `worker/jobs/status.test.js`, `worker/middleware/access.js`, `worker/routes/links.js`, `worker/routes/links.test.js`, `src/apps/console/OpsStatus.jsx`, `src/apps/console/OpsStatus.test.jsx`, `src/apps/console/opsStatusFormat.js`.
- Moved (git mv): `worker/pdf/signed-link.js` → `worker/lib/signed-link.js` (SPIKE header dropped, `@ts-check` + JSDoc); `worker/email.js` → `worker/test/legacy-email.js` (frozen header).
- Changed: `supabase/tests/baseline_schema_test.sql` (cron command assertion), `worker/index.js`, `worker/index.test.js`, `worker/routes/payfast.js`, `worker/lib/env.js`, `worker/test/fake-backend.js`, `worker/test/helpers.js`, `worker/test/legacy-index.js`, `spikes/pdf/worker-pdflib.js`, `spikes/pdf/README.md`, `src/apps/PortalShell.jsx`, `src/apps/console/App.jsx`, `vitest.ui.config.js`, `wrangler.jsonc`, `package.json`, `package-lock.json`, `docs/EVENTS_SETUP.md`, `.dev.vars.example`, `.github/workflows/ci.yml`.

**Verification run (2026-12-14)**
- `npm test`: Worker 8 files / 162 tests (baseline 102), UI 4 files / 81 tests (baseline 73), all pass.
- `npm run guards`: ok. `npm run test:guards`: 53/53 pass. `npm run lint`: exit 0, 0 errors (warnings are pre-existing, in other files).
- `npm run build`: success; `dist/admin/index.html` exists; no secret names in `dist/` (incl. `LINK_SIGNING_SECRET`).
- `npx wrangler deploy --dry-run --env staging|production`: bundles build (exit 0); cron `* * * * *`, `LINK_SIGNING_SECRET` and the Access vars resolve in top-level, staging and production.

**Review fixes (2026-12-14)**
- `kickOutbox` drains with `batchSize: 10` and heartbeat job `outbox-kick` (new `job` option on `drainOutbox`, default `outbox-drain`), so only cron runs keep `outbox-drain` fresh and a dead Cron Trigger still raises `HEARTBEAT_STALE`.
- `sendEmail` uses `AbortSignal.timeout(10_000)`; a timeout is a retryable `TIMEOUT` (status 0). New `worker/email/resend.test.js`.
- `scheduled()` catches a rejected drain and logs `{ job: 'outbox-drain', code: 'DRAIN_FAILED', message }`.
- `OpsStatus` skips the fetch on `*.github.io`.
- Docs: refunds note (only the `orders` edit is flagged), Access domains include `www`, "up to 8 attempts".

**Risks / not verified**
- pgTAP (`f0_audit_test.sql`, `f0_outbox_test.sql`, updated baseline test) not executed locally. They were read against the migrations for names, signatures and grants. CI's `pgtap` job is the first real run. The assumptions most likely to fail there: the `proconfig` spellings `search_path=""` / `app.via_fn=on`, `current_setting('role')` inside a definer function, and pgTAP calls made under `set local role service_role/anon/authenticated`.
- Concurrent `skip locked` claiming across two sessions is not tested (single-session pgTAP). Only the single-session half is covered.
- Cloudflare Access must be configured per environment (Step 7.8 in `docs/EVENTS_SETUP.md`). Until it is, the console shows the sign-in hint. `LINK_SIGNING_SECRET` must be added to both GitHub environments before the next deploy.

## Plan Change Log

## Review Triage Log

### 2026-12-14 — Review pass
- verdicts: 9 findings — high 0, medium 2, low 6, false 1, maybe-false 0
- findings:
  - `[low]` `[reject]` `record_heartbeat` writes no audit row, against the literal F0-REQ-12 AC — this is a deliberate Design Notes exception: liveness telemetry runs 1,440 times a day, and auditing it would add about 100 MB a year to a 500 MB Free-plan database, where the heartbeat row is already its own record. Surfaced to the human as an unsettled decision instead of being patched.
  - `[low]` `[patch]` The EVENTS_SETUP refunds note claimed the `ticket_types.sold` edit appears as `source = 'sql'`, but `ticket_types` has no trigger — the docs now say only the `orders` edit is flagged.
  - `[medium]` `[patch]` A kick could claim 25 rows, overrun the ~30 s `waitUntil` window and leave rows leased for 5 minutes; `sendEmail` had no timeout — the kick now uses `batchSize: 10`, `sendEmail` uses `AbortSignal.timeout(10_000)` (retryable `TIMEOUT`), and `resend.test.js` covers it.
  - `[low]` `[patch]` `scheduled()` let a claim error escape with no one-line JSON log — it now catches the error and logs `DRAIN_FAILED`; tested.
  - `[medium]` `[patch]` Kicks refreshed the `outbox-drain` heartbeat, so a dead Cron Trigger was hidden during sales — `drainOutbox` gained a `job` option and kicks beat as `outbox-kick`; tested.
  - `[low]` `[patch]` The Step 7.8 Access setup left out `www.afrilinkcorp.co.za` — `www` `/admin` and `/api/admin` added.
  - `[low]` `[patch]` Step 4 said "retried up to 8 times" while the code allows 8 attempts in total — wording corrected.
  - `[low]` `[patch]` `OpsStatus` fetched once on the `*.github.io` preview before the shell hid it — it now skips the fetch on that host; tested.
  - `[false]` `[reject]` Modified `_bmad/` files break the boundary — those changes were in the working tree before this run started (git status snapshot at step 1), the diff holds no `_bmad/` path, and they are left out of the commit.

## Design Notes

**Marking portal-function context (AD-20).** Each state-changing function carries the clause `set app.via_fn = 'on'` beside `set search_path = ''`. Postgres sets it on entry and restores the prior value on exit, so a manual edit later in the same transaction is still flagged. This implements AD-20's `set_config('app.via_fn','on',true)` without leaking. `audit_manual_edit()` (security definer, `after insert or update or delete for each row`) writes a `sql` row when `current_setting('app.via_fn', true)` is not `'on'`. Later epics attach the same trigger to `payments`, `documents` and `user_roles`.

**Audit row shape.** `audit_log(id bigint identity, occurred_at timestamptz default now(), actor_kind text check in ('user','system','sql'), actor_id uuid null, job text null, source text check in ('function','sql'), action text, entity text, entity_id text, changed_fields text[], db_role text)`. `write_audit(action, entity, entity_id, changed_fields, job)` picks `user` + `auth.uid()` when present, else `system` + `job`. Jobs: `guest-checkout` (create_order), `payfast-itn` (complete_order, fail_order), `expire-unpaid-orders`, `outbox-drain`. Changed fields for `sql` updates come from comparing `to_jsonb(old)` and `to_jsonb(new)`; `db_role` = `current_user`. Grants: revoke all from `public, anon, authenticated, service_role`; grant `select` to `service_role`. A `before update or delete` row trigger and a `before truncate` statement trigger raise `AUDIT_LOG_APPEND_ONLY`.

**Audit coverage.** Every function writes one row per row it changes: `create_order` (orders insert), `complete_order` (orders, ticket_types `sold`, each ticket, the outbox row), `fail_order`, `expire_unpaid_orders` (per order), `claim_outbox` (per claimed row), `mark_outbox_sent`, `mark_outbox_failed`. Exception: `record_heartbeat` (liveness telemetry, 1,440 runs a day; its row is its own record).

**Outbox.** `email_outbox(id uuid default gen_random_uuid(), template text, recipient text, data jsonb, order_id uuid null references orders, status text check in ('pending','sending','sent','failed') default 'pending', attempts int default 0, next_attempt_at timestamptz default now(), claimed_at, sent_at, provider_id, last_error, created_at)`; index on `(status, next_attempt_at)`. Ticket email data snapshot: `{ order: { id, buyer_name, quantity, amount_cents }, event: { title, starts_at, venue, city }, ticket_type: { name }, tickets: [{ id }] }`. `claim_outbox(p_batch)`: first marks `sending` rows with expired lease (claimed > 5 min ago) and `attempts >= 8` as `failed`; then claims up to `p_batch` rows that are `pending` and due, or `sending` with expired lease, oldest first, `for update skip locked`, setting `status = 'sending'`, `claimed_at = now()`, `attempts = attempts + 1`. `mark_outbox_failed(id, error, permanent)`: `failed` when permanent or `attempts >= 8`, else `pending` with `next_attempt_at = now() + least(2^(attempts-1), 60) minutes`. `outbox_status(p_stale_after interval default '15 minutes')` returns jsonb `{ pending, stale_pending, oldest_pending_at, failed, last_beat_at }` where pending counts `pending` + `sending` and stale uses `created_at`. RLS on, no policies; `select` only for `service_role`.

**Status endpoint placement.** The console warning needs a system read before E01 brings staff roles. The handler lives in `worker/jobs/status.js` (a system-context module under AD-3's `jobs/**`), returns aggregates only, and is mounted by `worker/index.js` behind `requireAccess`. E01/E06 should move it to `routes/admin/` on `userClient` with `has_role('admin')`.

**Pacing.** Sends are sequential with a ~550 ms gap (Resend's default 2 requests/s), deadline ~45 s per run, batch 25. A 429 counts as a retryable failure.

## Verification

**Commands:**
- `npm test` -- expected: all Worker and UI tests pass (baseline 102 + 73, plus new)
- `npm run guards` and `npm run test:guards` -- expected: ok; 53+ pass
- `npm run lint` -- expected: 0 errors
- `npm run build` -- expected: success; `dist/admin/index.html` exists; no secret names in `dist/`
- `npx wrangler deploy --dry-run --env staging` and `--env production` -- expected: bundle builds and lists the `* * * * *` schedule

**Manual checks (if no CLI):**
- pgTAP files run only in CI (no Docker): read them against the migrations for column, function and grant names.

## Auto Run Result

Status: built

**Summary:** The ticket email now goes through a transactional `email_outbox`. `complete_order` enqueues it in the payment transaction. A `* * * * *` Worker Cron Trigger drains the outbox: it claims rows with `for update skip locked` and a 5-minute lease, sends through Resend with the row id as `Idempotency-Key`, and allows 8 attempts with backoff. Each run writes a heartbeat. `kickOutbox()` starts a drain from the ITN. An append-only `audit_log` is written inside every state-changing function (`create_order`, `complete_order`, the new `fail_order` and `expire_unpaid_orders`, and the outbox functions). A trigger flags manual edits on `orders`/`tickets` through the `app.via_fn` function setting. `/api/links/:purpose/:id` refuses tampered or expired HMAC links with 403, and its handlers arrive with E02/E07. `/api/admin/ops-status` sits behind a verified Cloudflare Access JWT and fails closed with 401. It feeds the stale-outbox (over 15 min), stale-heartbeat (over 1 h) and failed-email warnings in the console shell.

**Files:** two migrations (`f0_audit`, `f0_outbox`) with pgTAP suites, plus the baseline test's cron assertion; `worker/email/{resend.js,templates/}`, `worker/jobs/{outbox,kick,status}.js`, `worker/middleware/access.js`, `worker/routes/links.js`, `worker/lib/signed-link.js` (moved from `pdf/`), and `worker/routes/payfast.js` and `worker/index.js` (outbox kick, `fail_order`, `scheduled()`); test fakes and new Worker tests; `worker/email.js` moved to `worker/test/legacy-email.js` for the frozen parity router; `src/apps/console/OpsStatus.jsx` plus its test and `PortalShell` children; `wrangler.jsonc` (cron, Access vars, `LINK_SIGNING_SECRET` required), `ci.yml` (passes the new secret), `package.json` (`jose`), docs and `.dev.vars.example`.

**Review:** 7 patches applied (2 medium, 5 low), 0 deferred. 2 findings rejected: the heartbeat audit exemption (a deliberate volume trade-off, flagged for a human decision) and the `_bmad/` files (false: they predate the run).

**Follow-up review recommended:** true. Two medium findings were patched (the kick batch and timeout, and the heartbeat split). The specific unverified risk is that the SQL (both migrations, the `set app.via_fn = 'on'` function setting, the audit trigger and the pgTAP suites) has never run against Postgres. CI's `pgtap` job is its first execution.

**Verification:** `npm test` passes: Worker 9 files, 166 tests; UI 4 files, 82 tests. `npm run guards` is ok and `npm run test:guards` passes 53/53. `oxlint` exits 0. `npm run build` completes, `dist/admin/index.html` exists, and `dist/` contains no secret names. `wrangler deploy --dry-run` succeeds for `--env staging` and `--env production`. The parity test still matches the legacy ticket email byte for byte.

**Residual risks:** pgTAP has not been executed (no Docker). Concurrent claiming across sessions is untested. The staging checks have not been run: a sandbox purchase delivering through the outbox, and killing the Worker mid-drain with no double send. `LINK_SIGNING_SECRET` must be added to both GitHub environments, or the next deploy fails. Until Access (`ACCESS_TEAM_DOMAIN`, `ACCESS_AUD`) is configured, the console shows only the sign-in hint.

## Code Review

### 2026-12-29

> **Code review complete.** 3 `decision-needed`, 3 `patch`, 3 `defer`, 3 rejected.

Level: medium (two-pass reviewers, 7 slices), mode change / sharded, cleanroom checkout of the story commit; every finding re-checked against the live tree at 6f33a87.

- [ ] [Review][Patch] (decided 2026-12-29: check the deadline before each send and add a release RPC that returns unsent rows to `pending` without using an attempt) A slow Resend can leave claimed rows leased and unsent — The drain sizes a batch by the 550 ms pace only and the send loop never re-checks the deadline [worker/jobs/outbox.js:104-115]; a kick claims up to 10 rows in a 20 s budget with a 10 s send timeout, so the runtime can cut it off with rows `sending` for the 5-minute lease and one attempt used. At HEAD `kickAfterPayment` spends up to 8 s on invoices first. Options: (1) check the deadline before each send and add a release RPC that returns unsent rows to `pending` without using an attempt; (2) size the batch by pace plus send timeout; (3) accept the 5-minute delay. Recommended: 1 — keeps throughput and removes the stranded lease.
- [ ] [Review][Patch] (decided 2026-12-29: refuse truncate on the protected tables in a new migration) `TRUNCATE` on `orders` or `tickets` writes no audit row (F0-REQ-13) — The manual-edit triggers are row-level [supabase/migrations/20261214010000_f0_audit.sql:162]; later tables `consents` and `documents` refuse truncate instead. Options: (1) refuse truncate on the protected tables, as `documents` does; (2) add a statement-level trigger that writes one audit row; (3) accept. Recommended: 1 — same rule as the later tables, in a new migration.
- [x] [Review][Decision] (resolved 2026-12-29: keep 8 attempts in all; requirement wording to be changed in the epic ticket, PRD OQ-16; no code change) F0-REQ-09 "retry up to 8 times" is implemented as 8 attempts in total — `mark_outbox_failed` fails the row on the 8th attempt [supabase/migrations/20261214020000_f0_outbox.sql:228]; tests and docs pin that reading, the requirement text does not. Options: (1) keep 8 attempts and reword the requirement; (2) allow 9 attempts. Recommended: 1 — code, tests and docs already agree.
- [x] [Review][Patch] (applied 2026-12-29, uncommitted) `README.md` "Required GitHub setup" omits `LINK_SIGNING_SECRET`, which the deploy now requires [README.md:30]
- [x] [Review][Patch] (applied 2026-12-29, uncommitted) Kick runs log as `job: 'outbox-drain'` while their heartbeat is `outbox-kick`, so kick and cron failures cannot be told apart [worker/jobs/outbox.js:52]
- [x] [Review][Patch] (applied 2026-12-29, uncommitted) Ops status is fetched once on mount, so an open console tab never shows a warning that appears later (F0-REQ-27) [src/apps/console/OpsStatus.jsx:40]
- [x] [Review][Defer] `claim_outbox` can claim more than `p_batch` rows if the planner rescans the `LIMIT ... FOR UPDATE SKIP LOCKED` subquery [supabase/migrations/20261214020000_f0_outbox.sql:172] — deferred: PLAUSIBLE; settle with EXPLAIN (ANALYZE) on a realistic backlog with a concurrent claim; a materialized CTE removes the question
- [x] [Review][Defer] With Access at the edge, an expired session answers the ops-status request with a cross-origin 302, so the panel shows the generic error, not the sign-in hint [src/apps/console/OpsStatus.jsx:50] — deferred: PLAUSIBLE; settle in a browser against a real Access application
- [x] [Review][Defer] `scheduled` is exported both as a named function and on the default object; nothing proves the cron fires in workerd [worker/index.js:79] — deferred: PLAUSIBLE; settle with `wrangler dev --test-scheduled` or one cron tick on staging

Rejected:
- `record_heartbeat` writes no audit row — settled in prior review (plan Review Triage Log: deliberate exception for liveness telemetry).
- `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD` are empty, so ops status answers 401 — documented fail-closed configuration (docs/EVENTS_SETUP.md Step 8), not a code defect.
- Comment "Triggers are not inherited" in `wrangler.jsonc` may be wrong — low-impact PLAUSIBLE; repeating the key is harmless.
