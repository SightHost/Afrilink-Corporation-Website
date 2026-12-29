---
title: "Today's site and checkout run on the new structure in staging and production"
type: refactor
ticket: '5'
created: '2026-12-14'
status: built
baseline_revision: '11e9863eef4ce8d33545d561f484bf1da70ff172'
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

**Traces:** F0-REQ-01, F0-REQ-02, F0-REQ-03, F0-REQ-04, F0-REQ-05, F0-REQ-06, F0-REQ-07, F0-REQ-19, F0-REQ-20, F0-REQ-21, INV-1, INV-8

**Problem:** The schema is one hand-run SQL file, the Worker is a hand-written router reading the legacy `service_role` key, errors are bare strings, and deploys are manual to a single environment with no CI checks.

**Approach:** Turn `events-schema.sql` into the baseline Supabase CLI migration, refactor the Worker onto Hono 4 route modules with a zod-validated checkout and the `{error:{code,message}}` envelope, read only the new publishable/secret keys, split `wrangler.jsonc` into `staging` and `production` environments with `secrets.required`, add the `systemClient` import guard, and add a GitHub Actions CI/deploy workflow. Visitors see no change.

## Boundaries & Constraints

**Always:** INV-1 (one Worker serves site and `/api`; Supabase is the only system of record). INV-8 (secret key, PayFast passphrase, Resend key never reach the browser). Success responses of every existing `/api` path stay byte-identical (status, body, `content-type: application/json; charset=utf-8`, `cache-control`). QR payload `AFRILINK-TICKET:<uuid>`, ticket/order UUID links, page routes and `.github/workflows/deploy.yml` (GitHub Pages) stay unchanged. The baseline migration keeps every object of `events-schema.sql` and stays re-runnable. Worker files are ES modules with `// @ts-check`. Library majors: hono 4.x, zod 4.x, vitest 4.x, `@cloudflare/vitest-pool-workers` 0.23.x, supabase CLI 3.x.

**Never:** No business-feature change. Do not move `worker/payfast.js` or `worker/email.js` (E02 and story 1.7 own those moves). No outbox, audit, `src/ui`, UI raw-element guard (story 1.6), backup workflow (story 1.8), auth middleware or JWKS (E01/spike 1.1). Never read `SUPABASE_SERVICE_ROLE_KEY` or `SUPABASE_ANON_KEY`. No real secrets, project refs or account ids invented; leave clearly named placeholders. Never touch the unrelated modified `_bmad/` files; never `git add -A`; never push.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| F0-REQ-05 | Events list | `GET /api/events` (also `/api/events/`) | Same `{upcoming,past}` body and `cache-control: public, max-age=60` as legacy | DB error → 500 `INTERNAL` |
| F0-REQ-05 | Checkout ok | valid body | Same `{action,fields,orderId}` as legacy | — |
| F0-REQ-06 | Checkout invalid | bad JSON; missing ticket type; quantity 0/11; name < 2; bad email | 400 `{error:{code:"INVALID_REQUEST",message:<legacy text>}}`, first failing field in legacy order | — |
| F0-REQ-06 | Checkout DB codes | RPC raises `SOLD_OUT` etc. | legacy status + message, `code` = the DB code | unknown DB error → 500 `INTERNAL` |
| F0-REQ-06 | Unknown order | `GET /api/orders/<unknown or non-uuid>` | 404 `{error:{code:"NOT_FOUND",message:"Not found"}}` | — |
| F0-REQ-05 | Order / ticket | paid order; ticket of paid order | Same body, `cache-control: no-store` | unpaid-order ticket → 404 `NOT_FOUND` |
| F0-REQ-05 | ITN | valid COMPLETE notice; repeat notice; CANCELLED | 200 `OK` text; tickets issued once; email once; order → failed | bad id 400 `BAD_REQUEST`, unknown order 400 `UNKNOWN_ORDER`, failed checks 400 `INVALID_NOTIFICATION` |
| F0-REQ-06 | Unknown API path / wrong method | `GET /api/nope`, `GET /api/checkout` | 404 `NOT_FOUND` "Not found" | — |
| F0-REQ-06 | Crash | handler throws | 500 `{error:{code:"INTERNAL",message:"Something went wrong. Please try again."}}`, details logged | — |
| F0-REQ-07 | Guard | non-allowlisted module imports `systemClient`, a namespace of `lib/supabase.js`, or an allowlisted route | guard exits non-zero naming file | — |
| F0-REQ-03 | Legacy key | any `worker/` file mentions `SUPABASE_SERVICE_ROLE_KEY`/`SUPABASE_ANON_KEY` | guard exits non-zero | — |
| F0-REQ-04 | Missing secret | deploy env lacks a `secrets.required` name | wrangler deploy fails naming it | — |

</intent-contract>

## Code Map

- `worker/index.js` -- legacy hand router; handlers `listEvents`, `checkout`, `payfastItn`, `orderStatus`, `ticket`, `CHECKOUT_ERRORS`, `json()`, `UUID_RE`, `EMAIL_RE`, `db()`. Behaviour source of truth; becomes the Hono app.
- `worker/payfast.js`, `worker/email.js` -- reuse unchanged (`payfastHost`, `signCheckoutFields`, `validateItn`, `sendTicketEmail`).
- `src/lib/eventsApi.js` -- only `startCheckout` reads `data.error`; `fetchOrder`/`fetchTicket` throw fixed text.
- `supabase/events-schema.sql` -- baseline content; referenced only by `docs/EVENTS_SETUP.md`.
- `wrangler.jsonc` -- single env today, `run_worker_first: ["/api/*"]`, custom-domain routes, placeholder `SUPABASE_URL`. Installed wrangler 4.151 supports `secrets.required` (deploy fails with "The following required secrets have not been set: …"); not inherited, so repeat it per env.
- `.dev.vars.example`, `README.md` (Deploying section), `docs/EVENTS_SETUP.md` -- reference legacy key and `npm run deploy`.
- `.oxlintrc.json` -- lint config; `npm run lint` = `oxlint`.
- `.github/workflows/deploy.yml` -- GitHub Pages preview; do not edit.

## Tasks & Acceptance

**Execution:**
- [x] `package.json` -- add deps `hono@^4.13`, `zod@^4.6`; devDeps `vitest@^4.1`, `@cloudflare/vitest-pool-workers@^0.23`, `supabase@^3.5`; scripts `test` (vitest run), `guards` (node scripts/check-system-client.mjs), `test:guards` (node --test scripts/), `deploy:staging`, `deploy:production` (`wrangler deploy --env …`); remove bare `deploy`. Keep existing `allowScripts`.
- [x] `worker/lib/supabase.js` -- `systemClient(env)` (only reader of `SUPABASE_SECRET_KEY`) and `userClient(env, authorization)` (publishable key + forwarded header); both `persistSession:false, autoRefreshToken:false`.
- [x] `worker/lib/http.js` -- `json()` helper with legacy headers, `UUID_RE`, `EMAIL_RE`.
- [x] `worker/middleware/errors.js` -- `ApiError(status, code, message)`, `errorResponse`, Hono `onError` (ApiError → envelope; else log and 500 `INTERNAL`), `notFound` (`/api*` → 404 envelope, else `env.ASSETS.fetch`).
- [x] `worker/routes/public.js`, `worker/routes/checkout.js`, `worker/routes/payfast.js` -- port the legacy handlers verbatim in behaviour; checkout body validated by a zod schema reproducing legacy coercion, trimming, slicing and messages.
- [x] `worker/index.js` -- `new Hono({ strict: false })`, mount routes under `/api`, error handlers, `export default { fetch: app.fetch }`.
- [x] `worker/**/*.test.js` + `vitest.config.js` -- Workers-pool tests with Supabase mocked (fake `fetch` emulating PostgREST, PayFast validate and DNS). Parity test: a verbatim copy of the baseline router at `worker/test/legacy-index.js` and the new app get identical requests; success responses must match exactly and error responses must match status with `error.message` equal to the legacy string. Cover every I/O matrix row.
- [x] `scripts/check-system-client.mjs` + `scripts/check-system-client.test.mjs` -- AD-3 guard and legacy-key check over `worker/**/*.js` (excluding tests); node:test cases for pass and each fail mode.
- [x] `supabase/config.toml` (`npx supabase init`), `supabase/migrations/20261214000000_baseline_events_schema.sql` (events-schema.sql content with an updated header), `supabase/tests/baseline_schema_test.sql` (pgTAP: tables, columns, view, functions and their revoked grants, RLS on all five tables, three policies, `event-media` bucket, `expire-unpaid-orders` cron job, plus a `create_order`→`complete_order` behaviour check including `SOLD_OUT` and idempotent repeat). Delete `supabase/events-schema.sql`.
- [x] `wrangler.jsonc` -- top-level becomes local-dev only (name `afrilink-corporation-local`, no routes, `workers_dev: false`); `env.staging` (name `afrilink-corporation-staging`, `workers_dev: true`, sandbox) and `env.production` (name `afrilink-corporation`, existing custom-domain routes, `PAYFAST_MODE` stays `sandbox`); each env with its own `vars` (placeholder `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SITE_URL` for staging) and `secrets.required: [SUPABASE_SECRET_KEY, PAYFAST_MERCHANT_ID, PAYFAST_MERCHANT_KEY, PAYFAST_PASSPHRASE, RESEND_API_KEY]`; `run_worker_first` and assets kept.
- [x] `.github/workflows/ci.yml` -- on `pull_request` and `push` to `main`: jobs `lint`, `test` (build then vitest), `guards`, `pgtap` (supabase CLI local stack, `supabase test db`). On `push` to `main` only: `deploy-staging` (environment `staging`; `supabase db push --db-url` then `wrangler deploy --env staging`) after all checks; `deploy-production` (environment `production`, needs staging; same steps with `--env production`), gated by environment protection rules.
- [x] `src/lib/eventsApi.js` -- `startCheckout` reads `data.error?.message` (fallback for string), same fallback text.
- [x] `.dev.vars.example`, `README.md`, `docs/EVENTS_SETUP.md` -- new key names, migrations, environments, CI deploy, required GitHub secrets/environments.

**Acceptance Criteria:**
- F0-REQ-01: WHEN `supabase db reset` runs on a fresh local stack, the database shall hold every object that `events-schema.sql` defined, as checked by the pgTAP suite.
- F0-REQ-02: WHEN `wrangler deploy --dry-run --env staging` or `--env production` runs, wrangler shall resolve distinct worker names with their own vars.
- F0-REQ-19: WHEN a pull request opens, CI shall run oxlint, Worker tests, pgTAP tests and the import guard.
- F0-REQ-20, F0-REQ-21: WHEN `main` changes, CI shall migrate and deploy staging, and production shall run only through the `production` environment approval.
- INV-8: The built `dist/` shall contain no secret names or values.

## Implementation Notes

**Installed versions:** hono 4.13.26, zod 4.6.7, vitest 4.1.12, @cloudflare/vitest-pool-workers 0.23.0 (the only 0.23.x), supabase CLI 3.6.0. `allowScripts` left unchanged. npm warns that workerd@1.20260815.1 and esbuild have unapproved install scripts, but tests and the build work without them.

**Decisions**
- Hono only passes `Error` instances to `onError`. It rethrows anything else out of `fetch()`, and supabase-js returns plain error objects. The `wrapNonErrors` middleware (`worker/middleware/errors.js`, mounted first) wraps those objects so a DB error still becomes the 500 `INTERNAL` envelope, as in the legacy try/catch.
- The checkout zod schema is `z.preprocess(legacy coercion) → z.object(checks)`. Using per-field `z.unknown().transform()` failed: zod 4 marks such keys "nonoptional", so a missing `phone` was rejected. Fields are declared in the legacy check order and the first issue is reported.
- Internal errors are logged as one-line JSON `{route, code, message}` (spine logging convention). The legacy log was plain text.
- `scripts/check-system-client.mjs` excludes `*.test.js` and `worker/test/**`, which hold the frozen legacy router and test fakes. It also fails when code outside `lib/supabase.js` reads `SUPABASE_SECRET_KEY`. Comments are ignored for that rule but not for the legacy-key rule. It handles named, aliased, namespace, default, dynamic and extensionless imports, `export … from` and `export *`.
- CI deploys pass the Worker secrets with `wrangler deploy --secrets-file`. `scripts/write-secrets-file.mjs` builds the file from GitHub environment secrets and fails, naming any missing ones. Without this, the first deploy of the new `afrilink-corporation-staging` Worker fails: wrangler cannot satisfy `secrets.required` for a Worker that does not exist yet. With it, the GitHub environment is the source of truth for secrets.
- The top-level wrangler config also has `secrets.required`, so `wrangler dev` warns about missing secrets (harmless). Side effect: once `secrets` is defined, wrangler dev loads from `.dev.vars` only keys that are declared vars or required secrets, so an ad-hoc `PAYFAST_IP_CHECK` in `.dev.vars` is ignored locally.
- Staging `SITE_URL` and all `SUPABASE_URL` / `SUPABASE_PUBLISHABLE_KEY` values are named placeholders. `account_id` is the existing one; nothing new was invented.
- `test` CI job also greps `dist/` for secret names (INV-8).

**Plan deviations, all forced by the installed tools**
- `npx supabase init` in CLI 3.x writes `supabase/config.jsonc`, not `config.toml`. It also wrote `supabase/.gitignore` (ignores `.temp`) and `supabase/README.md`. All kept; the generated config is unchanged.
- CI uses `supabase db push --remote "$SUPABASE_DB_URL" --yes`. CLI 3.6 prints that `--db-url` is deprecated, to be removed in v4.
- `test:guards` is `node --test "scripts/*.test.mjs"`. Node 24 treats `node --test scripts/` as a module path and fails with MODULE_NOT_FOUND.
- `vitest.config.js` uses compatibility date `2026-08-22`, not wrangler's `2026-10-01`. The workerd that pool-workers 0.23.0 pins (1.20260815) refuses newer dates. `wrangler dev` (workerd 1.20261012) was checked separately at `2026-10-01`. The pool package also prints that it was renamed to `@cloudflare/vitest-plugin`; the plan pins 0.23, so it was kept.
- Tests import the Worker modules directly and pass their own `env`. No wrangler `configPath`, so tests need no `dist/`. CI still builds first, as planned.

**Behaviour differences from legacy (deliberate, outside the success-byte-identical guarantee)**
- All error bodies use the envelope. ITN 400s change from `text/plain` to JSON.
- A JSON `null` checkout body used to crash (500); it now returns 400 "Please choose a ticket type.", the same answer as for `{}`.
- `HEAD` on `/api` GET routes: Hono answers it like GET with no body. Legacy returned 404 JSON. PayFast and the site never send HEAD.
- Trailing slashes: `strict: false` accepts a single trailing slash, which covers the documented `/api/events/`. Legacy stripped any number of slashes.
- `worker/test/legacy-index.js` is the baseline file with only its two relative import paths changed (`./` → `../`) and a header comment.
- The baseline migration's RLS comment still says "service-role key". The file body is kept identical to `events-schema.sql`; only the header changed.

**Verification run here**
- `npm test`: 3 files, 84 tests pass. Matrix rows are covered in `worker/index.test.js`; 32 parity scenarios in `worker/test/parity.test.js`, including multi-step ITN complete → repeat → order and ticket pages; `worker/lib/supabase.test.js` covers the client factories. Mutating `public.js` (cache-control, holder) made 4 parity tests fail, so the parity check is sensitive.
- `npm run guards`: ok. `npm run test:guards`: 15 pass. `npm run lint`: 0 errors, and no warnings in the new files.
- `npx wrangler deploy --dry-run --env staging|production`: builds and binds each environment's own vars with no warnings. `unstable_readConfig` resolves the names `afrilink-corporation-local` / `-staging` / `afrilink-corporation`, routes only on production, and 5 required secrets per environment.
- `dist/` has no secret names (grep empty).
- `wrangler dev` smoke test: `/api/nope` gives the 404 envelope, bad JSON on checkout gives the 400 envelope, `/events/` is served from assets (200). The server was stopped afterwards.
- Not run (no Docker or accounts): `supabase/tests/baseline_schema_test.sql` (pgTAP, `no_plan()`), the `pgtap` and deploy jobs of `ci.yml`. These were reviewed by reading only. `ci.yml` parses as YAML.

**Review fixes**
- `ci.yml`: the workflow concurrency group is now `github.ref` for pull requests and `github.run_id` otherwise. Before, a `main` run waiting for production approval could cause later `main` runs to be dropped.
- `supabase db push --remote="$SUPABASE_DB_URL"` now uses `=` in `ci.yml` and the docs, because `--remote` takes an optional value.
- Each deploy job's first step fails while `wrangler.jsonc` still holds that environment's `YOUR-…` placeholders.
- Checkout uses `refine(Number.isInteger)` instead of zod `.int()`, which rejected unsafe integers the legacy check accepted. Added a parity case for `ticketTypeId: 1e16`.
- Added ITN tests for a wrong `merchant_id` and for a source IP that is not PayFast.
- Docs: Step 7 now says to delete any legacy `SUPABASE_SERVICE_ROLE_KEY` secret from the production Worker.
- Fixed the run line in the guard test file's header.

**Files touched:** `package.json`, `package-lock.json`, `vitest.config.js`, `wrangler.jsonc`, `worker/index.js`, `worker/lib/{supabase,http,env}.js`, `worker/middleware/errors.js`, `worker/routes/{public,checkout,payfast}.js`, `worker/index.test.js`, `worker/lib/supabase.test.js`, `worker/test/{legacy-index,fake-backend,helpers}.js`, `worker/test/parity.test.js`, `scripts/check-system-client.mjs`, `scripts/check-system-client.test.mjs`, `scripts/write-secrets-file.mjs`, `supabase/config.jsonc`, `supabase/.gitignore`, `supabase/README.md`, `supabase/migrations/20261214000000_baseline_events_schema.sql`, `supabase/tests/baseline_schema_test.sql`, `supabase/events-schema.sql` (deleted, unstaged), `.github/workflows/ci.yml`, `src/lib/eventsApi.js`, `.dev.vars.example`, `README.md`, `docs/EVENTS_SETUP.md`.

## Plan Change Log

## Review Triage Log

### 2026-12-14 — Review pass
- verdicts: 10 findings — high 1, medium 2, low 5, false 2, maybe-false 0
- findings:
  - `[medium]` `[patch]` ci.yml workflow-level concurrency queues later `main` pushes behind a run awaiting production approval, so some commits skip checks and staging — group is now `github.ref` for PRs, `github.run_id` for pushes.
  - `[high]` `[patch]` `supabase db push --remote "$URL"` does not bind the URL (`--remote[=<url>]` per `supabase db push --help`) — changed to `--remote="$SUPABASE_DB_URL"` in ci.yml and docs.
  - `[low]` `[patch]` zod 4 `.int()` rejects unsafe integers that legacy passed to the DB (status 400 vs 404) — replaced with `.refine(Number.isInteger)`, parity case `ticketTypeId: 1e16` added.
  - `[false]` `[reject]` INV-8 check covers secret names only, not values — the build job has no secrets in its environment, so no value can be embedded in `dist/`; names check plus no env access is complete.
  - `[low]` `[reject]` ITN body has no zod schema (AD-23) — ticket scope is behaviour parity; ITN is form-encoded and validated by signature/postback over the raw params, and adding a schema adds complexity with no observed harm.
  - `[low]` `[patch]` wrong `merchant_id` and non-PayFast source IP were not tested at Worker level — two INVALID_NOTIFICATION tests added.
  - `[medium]` `[patch]` CI would auto-deploy placeholder vars — each deploy job now fails first while that environment's `YOUR-…` placeholders remain.
  - `[low]` `[patch]` docs never say to remove the legacy `SUPABASE_SERVICE_ROLE_KEY` secret from the production Worker — EVENTS_SETUP Step 7 item 7 added.
  - `[low]` `[patch]` stale `node --test scripts/` header in guard test — now `npm run test:guards`.
  - `[false]` `[reject]` `allowScripts` added against baseline — it was a pre-existing uncommitted working-tree change (workerd approval) the plan said to keep; tests run with it.

## Design Notes

- Error codes: validation → `INVALID_REQUEST`; DB raise codes (`TICKET_TYPE_NOT_FOUND`, `EVENT_NOT_AVAILABLE`, `SALES_CLOSED`, `INVALID_QUANTITY`, `SOLD_OUT`) pass through as `code`; ITN 400s get envelopes (`BAD_REQUEST`, `UNKNOWN_ORDER`, `INVALID_NOTIFICATION`) since only PayFast reads them; ITN 200 stays text `OK`.
- Guard rule: only `routes/payfast.js`, `routes/public.js`, `routes/checkout.js`, `routes/links.js`, `jobs/**` may import `systemClient` (named, namespace or re-export). A non-allowlisted module other than `worker/index.js` may not import an allowlisted module, except `jobs/kick.js`. This catches the "through imports" path without flagging the app entry that mounts routes.
- Top-level wrangler config has a non-production name and `secrets.required`, so a bare `wrangler deploy` fails instead of overwriting production.
- The second import guard (UI raw elements) arrives with story 1.6; CI's `guards` script is where it plugs in.

## Verification

**Commands:**
- `npm run lint` -- expected: 0 errors
- `npm test` -- expected: all Worker tests pass
- `npm run guards && npm run test:guards` -- expected: guard passes on the repo; guard tests pass
- `npm run build` -- expected: success; `grep -r "SUPABASE_SECRET_KEY\|PAYFAST_PASSPHRASE" dist` finds nothing
- `npx wrangler deploy --dry-run --env staging` and `--env production` -- expected: bundle builds, names `afrilink-corporation-staging` / `afrilink-corporation`

**Manual checks (if no CLI):**
- pgTAP and CI deploy jobs cannot run locally (no Docker, no accounts); review `supabase/tests/*.sql` and `ci.yml` by reading.

## Auto Run Result

Status: built

**Summary:** Schema moved to a Supabase CLI baseline migration with a pgTAP suite; Worker refactored onto Hono 4 route modules with a zod-validated checkout and the `{error:{code,message}}` envelope, reading only the new publishable/secret keys; `wrangler.jsonc` split into local, `staging` and `production` with `secrets.required`; AD-3 `systemClient` import guard; GitHub Actions CI (lint, Worker tests, guards, pgTAP; staging migrate+deploy on `main`; production behind environment approval). Front end reads the new error envelope.

**Files:** `worker/index.js` (Hono app), `worker/lib/{supabase,http,env}.js`, `worker/middleware/errors.js`, `worker/routes/{public,checkout,payfast}.js`, `worker/index.test.js`, `worker/lib/supabase.test.js`, `worker/test/*` (legacy router copy, fake backend, parity tests), `vitest.config.js`, `scripts/check-system-client{,.test}.mjs`, `scripts/write-secrets-file.mjs`, `supabase/config.jsonc`, `supabase/migrations/20261214000000_baseline_events_schema.sql`, `supabase/tests/baseline_schema_test.sql`, `supabase/events-schema.sql` (deleted), `wrangler.jsonc`, `.github/workflows/ci.yml`, `src/lib/eventsApi.js`, `package.json`/lock, `.dev.vars.example`, `README.md`, `docs/EVENTS_SETUP.md`.

**Review:** 7 patches applied (1 high, 2 medium, 4 low), 0 deferred, 3 rejected (2 false, 1 low) with reasons in the triage log.

**Follow-up review recommended:** true — a `high` was patched (`supabase db push --remote=` form); the migrate and deploy jobs have never run, so the first real CI run on `main` is the unverified risk.

**Verification:** `npx oxlint` exit 0 (no findings in worker/ or scripts/); `npm test` 3 files, 87 tests pass; `npm run guards` ok; `npm run test:guards` 15/15 pass; `npm run build` complete, no secret names in `dist/`; `wrangler deploy --dry-run --env staging|production` bundle and bind per-env vars; `write-secrets-file.mjs` with `SUPABASE_SECRET_KEY` unset exits 1 naming it.

**Residual risks:** pgTAP suite and CI pgtap/deploy jobs never executed (no Docker or accounts); placeholders in `wrangler.jsonc` block deploys until filled; worker tests use compatibility date 2026-08-22 (pool's workerd); `wrangler dev` ignores undeclared `.dev.vars` keys such as `PAYFAST_IP_CHECK`.

## Code Review

### 2026-12-29

> **Code review complete.** 1 `decision-needed`, 3 `patch`, 1 `defer`, 3 rejected.

Level: medium (two-pass reviewers, 7 slices), mode change / sharded, cleanroom checkout of the story commit; every finding re-checked against the live tree at 6f33a87.

- [ ] [Review][Patch] (decided 2026-12-29: add a first CI step that fails unless the `production` environment has required reviewers) Production approval gate fails open — `deploy-production` is gated only by `environment: production` [.github/workflows/ci.yml]. GitHub lists no `production` or `staging` environment for this repository today (only `github-pages`), and an environment that the first run creates has no required reviewers, so production would migrate and deploy unattended (F0-REQ-21). Options: (1) add a first step that reads the environment through the GitHub API and fails unless required reviewers are set; (2) keep the runbook step only; (3) make production a manual `workflow_dispatch`. Recommended: 1 — the gate then cannot be skipped by a missed setup step.
- [x] [Review][Patch] (applied 2026-12-29, uncommitted) System-client guard hides real imports: the block-comment regex in `stripComments` treats `/*` inside a line comment (`// Only /api/* ...`) as a comment start and deletes code up to the next `*/`; at HEAD both imports of `worker/routes/admin/index.js`, `worker/middleware/access.js` and `worker/routes/not-implemented.js` are invisible to the guard; backtick dynamic imports are also not matched; no test covers either [scripts/check-system-client.mjs:55]
- [x] [Review][Patch] (applied 2026-12-29, uncommitted) Documented first staging deploy cannot run: the guide and the config comment say to set `SITE_URL` after the first staging deploy, but the deploy job exits while `YOUR-WORKERS-SUBDOMAIN` is in `wrangler.jsonc` [docs/EVENTS_SETUP.md:184]
- [ ] [Review][Patch] The "logs details without personal data" test cannot fail: the crash is forced with `SITE_URL: undefined`, whose message never holds personal data, so redaction in `onError` is untested [worker/index.test.js:712]
- [x] [Review][Defer] An older run's pending production approval can redeploy an older Worker over a newer one (concurrency group serialises but does not order by commit) [.github/workflows/ci.yml] — deferred: PLAUSIBLE; settle with two queued runs on real Actions, approving the older one last

Rejected:
- Rejected ITN notice logged as plain text — fixed at HEAD (`worker/routes/payfast.js:34` uses the JSON `log()` helper).
- Only one of two import guards ran in CI — fixed at HEAD (`package.json:12` chains `check-ui-guard.mjs` and `check-demo-mode.mjs`).
- `env.SUPABASE_SERVICE_ROLE_KEY` assertion is vacuous — REFUTED: `worker/test/fake-backend.js:132` defines it.
