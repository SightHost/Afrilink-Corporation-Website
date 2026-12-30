---
title: 'Staff and delegates sign in, and each role reaches only its screens and records'
type: feature
ticket: '1'
created: '2026-12-14'
status: built
baseline_revision: 'a9b06ccfc51defb0b6e098e040c76fb15ec43b13'
route: full
route_source: auto
risk: high
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
followup_review_recommended: true
context: ['_bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md', '_bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md', '_bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md']
warnings: [oversized]
deferred: []
---

<intent-contract>

## Intent

**Traces:** E01-REQ-01, E01-REQ-02, E01-REQ-03, E01-REQ-04, E01-REQ-05, E01-REQ-06, E01-REQ-07, E01-REQ-08, E01-REQ-09, E01-REQ-10, E01-REQ-11, E01-REQ-12, E01-REQ-13, E01-REQ-14, INV-7, INV-8, INV-11, INV-13, INV-14, OKR-4

**Problem:** Nobody can sign in: there is no role table, no `has_role()`, no Supabase token check in the Worker, and the three portal apps are "coming soon" placeholders. The console job-status read runs on the secret key (`worker/jobs/status.js`) because no staff role existed.

**Approach:** Add the E01 roles migration (`user_roles`, `has_role()` with admin ⊃ event_team ⊃ checkin_staff, audited `grant_role`/`revoke_role`, access-token hook, staff read policies, write-grant revokes, `admin_ops_status()`), a Worker `requireUser` middleware (ES256 JWKS via jose, then `userClient`), `/api/config`, `/api/me`, and `/api/admin/*` = Access → user → staff role. Front end: email-code sign-in with invisible Turnstile at `/account/sign-in`, session and role gates on all three apps. Link-free OTP templates and Supabase CLI auth config are committed; real-project steps are documented as human steps.

## Boundaries & Constraints

**Always:** INV-7 (the database is the enforcement layer: RLS for reads, a `has_role()` check inside every function granted to `authenticated`). INV-8 (browser gets only the publishable key, Supabase URL and Turnstile site key; secret key stays in `lib/supabase.js` `systemClient`). INV-11 (every role grant/revoke writes an `audit_log` row in its transaction; manual `user_roles` edits flagged `source = 'sql'`). INV-13 (screens built only from `src/ui`; no raw `<button>/<input>/<select>/<textarea>`). INV-14 (WCAG 2.2 AA: visible labels, errors in text, no puzzle, status never by colour alone). OKR-4 (role changes go through functions, so manual edits are countable). Spine conventions: security definer + `set search_path = ''` + `set app.via_fn = 'on'` on state-changing functions, `execute` revoked from `public, anon, authenticated` then granted narrowly, `raise exception 'FORBIDDEN'`, policies call `(select public.has_role(...))`, one-line JSON logs without emails/tokens, Worker files `// @ts-check`. Guest checkout, `/api/events`, `/api/orders/:id`, `/api/tickets/:id`, ITN and public pages stay reachable without sign-in and byte-identical. Role name is `checkin_staff` (AD-6).

**Never:** No My Tickets list, `delegates` table, `can_see_ticket()`, link-account-by-email, profile edits or `record_portal_action` (story 2, ref 2.2). No user-management screens (E06). No `admit_ticket` or `/api/checkin/*` (E05). No passwords or magic links (AD-5). Never edit an existing migration (forward-only; another agent may patch them); never read `SUPABASE_SERVICE_ROLE_KEY`/`SUPABASE_ANON_KEY`; no real project refs, keys or emails (named placeholders only). Never touch `_bmad/`, never `git add -A`, never push.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| E01-REQ-01, E01-REQ-03 | Send code | valid email, Turnstile token obtained | `signInWithOtp({ email, options: { captchaToken, shouldCreateUser: true } })` once; code step shown | Turnstile error/timeout → Alert, `signInWithOtp` never called |
| E01-REQ-02 | Templates | every file in `supabase/templates/` | contains `{{ .Token }}`; no `href`, `http`, `ConfirmationURL`, `TokenHash` | node test fails |
| E01-REQ-04 | Good code | 6 digits | `verifyOtp({ email, token, type: 'email' })`; redirect to safe `next` or `/account/` | — |
| E01-REQ-05 | Wrong/expired code | Auth error | "That code is wrong or has expired." + "Send a new code" (re-sends with a fresh Turnstile token) | — |
| E01-REQ-09 | Bad token | no/garbage/tampered/expired/wrong-issuer/HS256/`role≠authenticated` bearer on `/api/me` | 401 `UNAUTHENTICATED` envelope, no Supabase data call | logged code only |
| E01-REQ-10 | Query as user | valid ES256 token | PostgREST calls carry `apikey` = publishable key and the caller's `Authorization` | — |
| E01-REQ-06, E01-REQ-07 | has_role | admin / event_team / finance / checkin_staff(event 5) / no role | admin passes event_team and checkin_staff (any event); event_team passes checkin_staff; finance only finance; checkin_staff only its event (or null event) | unknown role → `INVALID_ROLE` |
| E01-REQ-08 | Grant/revoke | admin calls `grant_role`/`revoke_role` | row changes, one `audit_log` row (`actor_kind = 'user'`, actor = admin, entity `user_roles`); repeat grant/revoke changes nothing, writes nothing | last admin revoke → `LAST_ADMIN` |
| E01-REQ-11 | RLS per role | each role selects tables | matrix in Design Notes, e.g. delegate sees only own `user_roles` rows, 0 orders/tickets/audit/outbox | — |
| E01-REQ-12 | Function caller | plain user calls every `public` function granted to `authenticated` | `FORBIDDEN` (self-scoped read `has_role` allowlisted, returns false) | test fails if a granted function is untested |
| E01-REQ-13 | Console gate | `/api/admin/*` with Access but no bearer / delegate / finance / event_team / admin | 401 `UNAUTHENTICATED` / 403 `FORBIDDEN` / passes / passes / passes; `ops-status`: event_team → 403 (DB), admin → 200 | — |
| E01-REQ-13 | Console page | `/admin/` signed out / delegate / staff | redirect to `/account/sign-in?next=/admin/` / "This page is for the Afrilink event team." + link home / console | — |
| E01-REQ-14 | Access scope | `/api/checkin`-style and `/checkin/` paths | no Access check in the Worker for `/checkin*`; `/api/admin/*` still Access first | — |

</intent-contract>

## Code Map

- `worker/index.js` -- Hono app; `/api/admin/*` uses `requireAccess` then mounts `jobs/status.js`. Rewire to admin chain; mount `routes/config.js`, `routes/me.js`, `routes/admin/`.
- `worker/middleware/access.js` -- pattern to copy for `auth.js` (module-level `createRemoteJWKSet` cache, fail closed, one-line JSON log). Access 401 code stays `UNAUTHORIZED`.
- `worker/lib/supabase.js` `userClient(env, authorization)`; `worker/middleware/errors.js` `ApiError`, `errorResponse`; `worker/lib/http.js` `json`; `worker/lib/env.js` add `TURNSTILE_SITE_KEY`.
- `worker/jobs/status.js` + `status.test.js` -- move to `worker/routes/admin/ops-status.js` (+ test): keep `buildOpsStatus`/response shape, read via `userClient` `rpc('admin_ops_status')`. Delete the old files. `scripts/check-system-client.mjs` forbids `systemClient` in `routes/admin/` (no change to the guard).
- `worker/test/fake-backend.js` -- add Supabase JWKS (`/auth/v1/.well-known/jwks.json`, ES256), `userToken({ sub, email, expiresInS, issuer, key, alg, role })`, `user_roles` seed table, emulated `has_role`/`admin_ops_status` RPCs and `user_roles` RLS keyed on the bearer's `sub` when `apikey` is the publishable key. `worker/test/helpers.js` `run()`.
- `supabase/migrations/20261214010000_f0_audit.sql` -- read-only; reuse `write_audit(action, entity, entity_id, fields, job)` and trigger fn `audit_manual_edit()`. `20261214020000_f0_outbox.sql` -- `outbox_status(interval)` stays service_role-only.
- `supabase/tests/f0_audit_test.sql` -- pgTAP style to copy (begin/no_plan/rollback, temp sig tables, `set local role`).
- `supabase/config.jsonc` -- CLI 3.x JSONC; `auth.email` (otp_length 6), commented `captcha`, `smtp`, `template`, `hook` blocks.
- `src/apps/{account,console,checkin}/App.jsx`, `src/apps/PortalShell.jsx`, `src/apps/console/OpsStatus.jsx` (+test, 401/403 handling) -- shells to turn into gated apps. `src/lib/paths.js` `withBase`. `src/ui/index.js` (Button, Card, FormField/TextInput, Alert, Badge, Spinner, EmptyState).
- `wrangler.jsonc` vars per env; deploy jobs grep `YOUR-STAGING|YOUR-WORKERS-SUBDOMAIN` and `YOUR-PRODUCTION`.
- `docs/EVENTS_SETUP.md` Step 7 item 8 (Access), `.dev.vars.example`.

## Tasks & Acceptance

**Execution:**
- [x] `supabase/migrations/20261215000000_e01_roles.sql` -- `user_roles`, `has_role`, `grant_role`, `revoke_role`, `custom_access_token_hook`, `admin_ops_status`, policies, grants per Design Notes; attach `audit_manual_edit` to `user_roles`; revoke `insert, update, delete, truncate` on `events, ticket_types, orders, tickets, event_media, user_roles, email_outbox, job_heartbeats` from `anon, authenticated` (AD-8).
- [x] `supabase/tests/e01_roles_test.sql` -- structure, constraints, `has_role` implication table, grant/revoke + audit rows, idempotency, `LAST_ADMIN`, `INVALID_ROLE`/`EVENT_REQUIRED`/`USER_NOT_FOUND`, manual insert flagged `sql`, hook adds `app_roles`, hook grants.
- [x] `supabase/tests/e01_rls_per_role_test.sql` -- gate 4: one user per role (plus plain), row counts per table per role per the RLS matrix, anon sees none, no write grants for anon/authenticated.
- [x] `supabase/tests/e01_function_grants_test.sql` -- gate 5: list every `public` function `authenticated` can execute; assert it equals the tested set; each guarded one `throws_ok(..., 'FORBIDDEN')` as a plain user; `has_role` is the only allowlisted self-read.
- [x] `supabase/templates/{magic-link,confirmation}.html` + `scripts/auth-templates.test.mjs` -- 6-digit `{{ .Token }}`, no link; test also checks `config.jsonc` points every template at a file and sets `otp_length: 6`.
- [x] `supabase/config.jsonc` -- `otp_length 6`, `otp_expiry 600`, templates (`confirmation`, `magic_link`) with subjects, custom access token hook, captcha `turnstile` with the Turnstile always-pass test secret for local, `remotes.staging`/`remotes.production` overrides (placeholder `project_id`, `site_url`, SMTP `smtp.resend.com:465`, user `resend`, `pass: env(RESEND_API_KEY)`, captcha `secret: env(SUPABASE_AUTH_CAPTCHA_SECRET)`).
- [x] `scripts/grant-first-admin.sql` -- one-off DO block a person runs: edit email placeholder (refuses unchanged placeholder), user must have signed in once, refuses when an admin exists, inserts the `admin` row (audited `source = 'sql'` by the trigger).
- [x] `worker/middleware/auth.js` -- `requireUser`: Bearer → `jwtVerify` against `${SUPABASE_URL}/auth/v1/.well-known/jwks.json`, issuer `${SUPABASE_URL}/auth/v1`, audience `authenticated`, `algorithms: ['ES256']`, required `exp`, `sub`; `role` claim must be `authenticated`; sets `c.var.user` `{ id, email }` and `c.var.db = userClient(env, header)`. `requireStaff`: own `user_roles` rows → `isStaff` (event_team, finance, admin) else 403 `FORBIDDEN` "This page is for the Afrilink event team.".
- [x] `worker/lib/roles.js` -- `ROLES`, `roleAccess(rows)` → `{ console, checkin, admin }` mirroring `has_role` implications (screen choice only).
- [x] `worker/lib/db-errors.js` -- `throwDbError(error)`: `FORBIDDEN` → 403, other known codes → 400 with message, else rethrow (INTERNAL).
- [x] `worker/routes/config.js` -- `GET /config` → `{ supabaseUrl, supabasePublishableKey, turnstileSiteKey }`, `cache-control: public, max-age=300`.
- [x] `worker/routes/me.js` -- `GET /me` (requireUser) → `{ user: { id, email }, roles: [{ role, eventId }], access }`, `no-store`; own rows only (`.eq('user_id', id)`).
- [x] `worker/routes/admin/index.js`, `worker/routes/admin/ops-status.js` (+ `ops-status.test.js`); delete `worker/jobs/status.js`, `worker/jobs/status.test.js`; `worker/index.js` -- `/api/admin/*`: `requireAccess`, `requireUser`, `requireStaff`, then admin routes.
- [x] `worker/test/fake-backend.js`, `worker/middleware/auth.test.js`, `worker/routes/me.test.js`, `worker/routes/config.test.js` -- every Worker matrix row (REQ-09, REQ-10, REQ-13, REQ-14) incl. public routes still work with no token.
- [x] `package.json` -- `wouter@^3.13`.
- [x] `src/lib/auth/` -- `config.js` (fetch `/api/config` once), `client.js` (lazy supabase-js browser client, auth only, AD-4), `turnstile.js` (load `challenges.cloudflare.com/turnstile/v0/api.js?render=explicit`, invisible `execute` mode, `getToken()` resolves a fresh token or rejects on error/timeout 20 s), `AuthProvider.jsx` + `useAuth.js` (session, `me`, signOut; client injectable for tests), `safeNext.js` (only same-site `/account`, `/admin`, `/checkin` paths).
- [x] `src/lib/api/client.js` -- `apiFetch(path, init)`: bearer from session, envelope → `ApiError { status, code, message }`; 401 → redirect to sign-in with `next`.
- [x] `src/apps/RoleGate.jsx` -- `need: 'signed-in' | 'console' | 'checkin'`: loading Skeleton/Spinner; signed out → `location.assign(withBase('/account/sign-in?next=…'))`; lacking role → "This page is for the Afrilink event team." / "This page is for Afrilink check-in staff." with link to `/account/`; never leaks data.
- [x] `src/apps/account/App.jsx`, `src/apps/account/SignIn.jsx`, `src/apps/account/AccountHome.jsx` -- wouter `Router base="/account"`: `/sign-in` (email step → code step, per matrix), `/` gated home (email, "Organiser console" link when `access.console`, "Sign out", EmptyState "Your tickets appear here." pending story 2).
- [x] `src/apps/console/App.jsx`, `src/apps/checkin/App.jsx`, `src/apps/console/OpsStatus.jsx` -- wrap in `RoleGate`; OpsStatus fetches via `apiFetch`; 403 → "Job status is shown to admins only."; keep existing states.
- [x] `src/apps/**/*.test.jsx` -- SignIn (send, Turnstile failure no send, wrong code + resend, success redirect, axe), RoleGate (each branch), OpsStatus updated.
- [x] `wrangler.jsonc`, `worker/lib/env.js`, `.dev.vars.example`, `docs/EVENTS_SETUP.md` -- `TURNSTILE_SITE_KEY` var per env (local: Turnstile always-pass test site key; staging/production `YOUR-STAGING-…`/`YOUR-PRODUCTION-…` placeholders); new docs section "Sign-in, roles and the first admin" with every human step.

**Acceptance Criteria:**
- E01-REQ-13, E01-REQ-14: WHEN a delegate opens `/admin/` on staging, Cloudflare Access shall ask for a staff identity and the console shall then refuse the delegate; WHEN anyone opens `/checkin/`, Access shall not ask.
- E01-REQ-01, E01-REQ-02: WHEN a person requests a code on staging, the email shall show 6 digits and contain no URL.
- E01-REQ-11, E01-REQ-12: WHEN `npx supabase test db` runs, the per-role RLS suite and the function-grants test shall pass.
- INV-8: WHEN `npm run build` runs, `dist/` shall contain no secret names.

## Implementation Notes

Implemented 2026-12-14 against baseline `a9b06cc`. Nothing committed or staged.

**Decisions**
- Error codes beyond the plan: `grant_role` also raises `EVENT_NOT_ALLOWED` (an event on a non-checkin role) and `EVENT_NOT_FOUND` (unknown event id); both map to 400 in `worker/lib/db-errors.js`. `has_role` validates the role name before the session, so a typo in a policy fails loudly even for a null `auth.uid()` (anon never evaluates it: policies are `to authenticated`).
- `grant_role` looks for an existing row first (repeat → existing id, no audit row) and keeps `on conflict on constraint user_roles_unique do nothing` only as a race guard. `revoke_role` locks every admin row before the `LAST_ADMIN` check so two concurrent revokes cannot remove the last two admins.
- `user_roles` grants: `revoke all` from `public, anon, authenticated, service_role`, then `select` to `authenticated` and `service_role` (mirrors `audit_log`). The access-token hook is security definer, so `supabase_auth_admin` needs only `usage on schema public` and `execute`, no table grant or policy.
- `/api/admin/*` chain is `requireAccess, requireUser, requireStaff` via one `app.use`; admin routes mount at `/api/admin` from `worker/routes/admin/index.js`. `ops-status.js` defines its own `DRAIN_JOB = 'outbox-drain'` because importing `worker/jobs/outbox.js` from a route breaks the AD-3 import guard (rule 4).
- `requireUser` rejects a malformed bearer before calling jose and logs `{ route, code: 'UNAUTHENTICATED', reason }` (jose error code or `missing` / `malformed` / `role` / `not_configured`), never the token or email.
- Front end: the browser supabase-js client is lazy (`import()`), so it ships as its own chunk; sessions are stored under one key (`afrilink-portal-auth`) shared by the three apps. `apiFetch` redirects to sign-in only on `401 UNAUTHENTICATED`; Access's `401 UNAUTHORIZED` stays an error (signing in again cannot fix it). `signOut` uses `scope: 'local'` (this browser only).
- Verify also sends a fresh Turnstile token (`verifyOtp({ email, token, type: 'email', options: { captchaToken } })`), per Design Notes "Turnstile"; a Turnstile failure at the code step shows an Alert and does not call `verifyOtp`.
- `PortalShell` now renders its children only after hydration (spinner while pending; "not available on this preview site" on GitHub Pages), so nothing session-dependent is prerendered. The account app's wouter `Router` gets `ssrPath={withBase('/account/')}` so the Astro prerender works and hydration starts from the prerendered path before switching to the real one.
- The "Organiser console" link on `/account/` is joined by a "Check-in" link when `access.checkin`; the console and check-in apps link back with "My tickets" (EXPERIENCE.md navigation chrome).
- `supabase/config.jsonc` remotes use `replacestagingrefxxx` / `replaceproductionref` as `project_id` placeholders: the CLI refuses to load a config whose remote `project_id` is not 20 lower-case letters (found by running `npx supabase start`). `admin_email` is `YOUR-AUTH-SENDER@YOUR-TRANSACTIONAL-SUBDOMAIN`. Local captcha uses Cloudflare's always-pass test secret `1x0000000000000000000000000000000AA`, paired with the invisible always-pass site key `1x00000000000000000000BB` in `wrangler.jsonc`.
- Docs: interim role management (before E06) is a SQL Editor snippet that sets `request.jwt.claims` to the admin's own `sub` and calls `grant_role` / `revoke_role`, so rows are audited as that admin (`source = 'function'`), not as manual edits.

**Files touched**
- New: `supabase/migrations/20261215000000_e01_roles.sql`; `supabase/tests/e01_roles_test.sql`, `e01_rls_per_role_test.sql`, `e01_function_grants_test.sql`; `supabase/templates/confirmation.html`, `magic-link.html`; `scripts/auth-templates.test.mjs`, `scripts/grant-first-admin.sql`; `worker/middleware/auth.js` (+`auth.test.js`), `worker/lib/roles.js`, `worker/lib/db-errors.js`, `worker/routes/config.js` (+test), `worker/routes/me.js` (+test), `worker/routes/admin/index.js`, `worker/routes/admin/ops-status.js` (+test); `src/lib/auth/{config.js,client.js,turnstile.js,useAuth.js,AuthProvider.jsx,safeNext.js}` (+`safeNext.test.js`, `turnstile.test.js`), `src/lib/api/client.js` (+test); `src/apps/RoleGate.jsx` (+test), `src/apps/testAuth.js` (test helper), `src/apps/account/{SignIn.jsx,signInCopy.js,AccountHome.jsx}` (+`SignIn.test.jsx`).
- Changed: `worker/index.js`, `worker/lib/env.js`, `worker/test/fake-backend.js`; `src/apps/PortalShell.jsx`, `src/apps/{account,console,checkin}/App.jsx`, `src/apps/console/OpsStatus.jsx` (+test), `src/lib/paths.js` (exports `BASE_PATH`); `supabase/config.jsonc`; `wrangler.jsonc`, `.dev.vars.example`, `docs/EVENTS_SETUP.md`; `package.json` / `package-lock.json` (`wouter@^3.13.0`); `vitest.ui.config.js` (also runs `src/lib/**/*.test.*`).
- Existing pgTAP tests adjusted (not migrations): `supabase/tests/baseline_schema_test.sql` ("orders and tickets have no policies" now allows the authenticated-only staff policies) and `supabase/tests/f0_audit_test.sql` (authenticated now holds `select` on `audit_log` under the admin policy; `audit_log` has exactly that one policy).
- Deleted: `worker/jobs/status.js`, `worker/jobs/status.test.js` (moved to `worker/routes/admin/ops-status*.js`).

**Verification**
- `npm test`: Worker 220 passed (baseline 166, minus 18 moved status tests, plus the new suites), UI 152 passed (baseline 82). `npm run guards` ok; `npm run test:guards` 64 passed (53 + 11 template/config tests). `npx oxlint` 0 errors (one warning in the new code: the existing `set-state-in-effect` pattern in `PortalShell.jsx`). `npm run build` ok; the secret-name grep over `dist/` is empty. `npx wrangler deploy --dry-run --env staging` and `--env production` build and bind `TURNSTILE_SITE_KEY`. `npx supabase start` fails only on Docker (config parses).
- pgTAP files were not executed (no Docker); they were read against the migration for names, signatures and grants.

**Surprises**
- The F0 tests asserted "orders and tickets have no policies" and "authenticated cannot read audit_log"; the plan's grants make both false, so those two assertions were updated.
- `npm install wouter` printed allow-scripts notices for esbuild/workerd (pre-existing policy); tests and builds were unaffected.

**Review follow-up (same day)**
- `supabase/config.jsonc`: `auth.email.enable_confirmations: true` (base; remotes inherit) so nobody gets a confirmed account for an address they do not own; new users get the `confirmation` template's code, which `verifyOtp({ type: 'email' })` already accepts, so the sign-in screens are unchanged. Each remote sets `auth.rate_limit.email_sent: 100` (the local 2/hour would otherwise reach the Resend-backed projects). `signing_keys_path` stays commented, with a note on generating a local ES256 key.
- Link-free `{{ .Token }}` templates added for `recovery`, `email_change`, `invite` and `reauthentication` (`supabase/templates/*.html`) and wired in config; `scripts/auth-templates.test.mjs` now requires all six template keys, confirmations on, a remote email rate limit, and no committed `signing_keys_path` (21 tests).
- Local dev: `.dev.vars.example` and `docs/EVENTS_SETUP.md` say to run `npx supabase gen signing-key --algorithm ES256` and set `signing_keys_path` in the working copy only (local Auth otherwise signs HS256, which the Worker refuses); `supabase/.gitignore` ignores `signing_keys.json`.

## Plan Change Log

## Review Triage Log

### 2026-12-14 — Review pass
- verdicts: 5 findings — high 2, medium 2, low 1, false 0, maybe-false 0
- findings:
  - `[high]` `[patch]` `config.jsonc` remotes inherit `rate_limit.email_sent: 2` while enabling Resend SMTP, so `config push` caps each project at 2 sign-in emails an hour (E01-REQ-01) — each remote now sets `rate_limit.email_sent: 100`; template test asserts ≥ 30.
  - `[high]` `[patch]` `enable_confirmations: false` lets anyone `signUp({ email: victim, password })` and own a confirmed `auth.users` row that the first-admin script and role grants later trust by email (AD-5, INV-7) — base config now `enable_confirmations: true` (remotes inherit); new users get the `{{ .Token }}` confirmation code, which `verifyOtp({ type: 'email' })` accepts; test asserts it; docs explain.
  - `[medium]` `[patch]` Only `confirmation` and `magic_link` templates replaced; `recovery`, `email_change`, `invite` keep link-bearing defaults (`resetPasswordForEmail` sends a sign-in link) (AD-5, E01-REQ-02) — four link-free `{{ .Token }}` templates added and wired; test requires exactly the six keys and checks every file.
  - `[medium]` `[patch]` Local dev claimed sign-in works with `npx supabase start`, but with no `signing_keys_path` local Auth signs HS256 and the ES256-only Worker answers 401 — `.dev.vars.example` and docs now say to generate an ES256 key and set `signing_keys_path` in the working copy only; `supabase/.gitignore` ignores `signing_keys.json`; committed config stays without it (test asserts).
  - `[low]` `[reject]` `user_roles` cascades from `auth.users`/`events` deletes are logged `source = 'sql'` and inflate OKR-4 — real, but account and event deletions are rare and a fix needs a deletion function or trigger exemption (new structure, not a direct correction); recorded as an unsettled decision for E06/E07 (account deletion owner).

## Design Notes

**Schema.** `user_roles(id uuid pk default gen_random_uuid(), user_id uuid not null references auth.users on delete cascade, role text check in (delegate, company_booker, event_team, finance, checkin_staff, admin), event_id bigint references events on delete cascade, granted_at timestamptz default now(), granted_by uuid)`, `check ((role = 'checkin_staff') = (event_id is not null))`, `unique nulls not distinct (user_id, role, event_id)`, index on `user_id`. `has_role(p_role text, p_event_id bigint default null)`: stable, definer, `auth.uid()` null → false; unknown role → `INVALID_ROLE`; event_team ← {event_team, admin}; checkin_staff ← {event_team, admin} or own checkin_staff row matching `p_event_id` (any event when null); others exact. `grant_role(p_user_id, p_role, p_event_id default null) returns uuid` and `revoke_role(...) returns boolean`: `has_role('admin')` first else `FORBIDDEN`; audit via `write_audit(fn, 'user_roles', row id, array['user_id','role','event_id'], 'console')`; no-op repeats write nothing. `admin_ops_status()` returns `public.outbox_status()` after `has_role('admin')`. Hook: `custom_access_token_hook(event jsonb)` sets `claims.app_roles` (distinct role names, `[]` when none); execute only `supabase_auth_admin`.

**Grants.** `has_role`, `grant_role`, `revoke_role`, `admin_ops_status`: revoke from `public, anon`; grant `authenticated` (and `service_role` for `has_role`). Policies are `to authenticated` so anon never evaluates `has_role`.

**RLS matrix (gate 4)** — rows visible:

| table | anon | plain / delegate | checkin_staff | finance | event_team | admin |
|---|---|---|---|---|---|---|
| user_roles | 0 | own | own | own | own | all |
| orders, tickets | 0 | 0 | 0 | all | all | all |
| audit_log | 0 | 0 | 0 | 0 | 0 | all |
| email_outbox, job_heartbeats | 0 | 0 | 0 | 0 | 0 | 0 |
| events (published) | published | published | published | published | published | published |

Add `select` grants to `authenticated` where a policy exists (`user_roles`, `orders`, `tickets`, `audit_log`).

**Runtime auth config.** One build serves staging and production, so the browser reads `/api/config` instead of build-time env. The publishable key and Turnstile site key are public by design.

**Turnstile.** Supabase verifies the token (captcha config); the browser only obtains it. Tokens are single-use, so each send (and verify, which may also need one) asks `getToken()` for a fresh token.

## Verification

**Commands:**
- `npm test` -- expected: Worker and UI suites pass (baseline 166 + 82, plus new; minus the moved status tests)
- `npm run guards` && `npm run test:guards` -- expected: ok; 53 + template tests pass
- `npx oxlint` -- expected: 0 errors
- `npm run build` -- expected: success; no secret names in `dist/` (`grep -rlE 'SUPABASE_SECRET_KEY|PAYFAST_PASSPHRASE|RESEND_API_KEY|LINK_SIGNING_SECRET' dist` empty)
- `npx wrangler deploy --dry-run --env staging` and `--env production` -- expected: bundle builds; `TURNSTILE_SITE_KEY` bound

**Manual checks (if no CLI):**
- pgTAP files (no Docker): read against the migration for names, signatures, grants; `npx supabase start` should fail only on Docker, not on config parsing.

## Auto Run Result

Status: built

**Summary:** Email-code sign-in and role access for E01 story 1. New migration `20261215000000_e01_roles.sql`: `user_roles` (manual edits audited as `sql`), `has_role()` with admin ⊃ event_team ⊃ checkin_staff (event-scoped), admin-only audited `grant_role`/`revoke_role` (idempotent, `LAST_ADMIN`), `admin_ops_status()`, `custom_access_token_hook` (`app_roles` claim), staff read policies (user_roles own/admin; orders and tickets finance/event_team; audit_log admin) and AD-8 write-grant revokes. pgTAP: roles, per-role RLS (gate 4), function grants (gate 5). Worker: `requireUser` (ES256 JWKS via jose, issuer/audience/exp/sub/role, 401 `UNAUTHENTICATED`, then `userClient`), `requireStaff`, `GET /api/config`, `GET /api/me`, `/api/admin/*` = Access → user → staff; ops-status moved to `routes/admin/ops-status.js` on `userClient` via `admin_ops_status`. Front end: `/account/sign-in` (email → 6-digit code, invisible Turnstile, wrong/expired code offers "Send a new code"), `RoleGate` on account, console and check-in apps, `src/lib/auth`, `src/lib/api`. Auth config: six link-free `{{ .Token }}` templates, hook, Turnstile captcha, staging/production remotes with Resend SMTP; `scripts/grant-first-admin.sql`; docs section "Sign-in, roles and the first admin".

**Files:** `supabase/migrations/20261215000000_e01_roles.sql`; `supabase/tests/e01_{roles,rls_per_role,function_grants}_test.sql`; `supabase/tests/{baseline_schema,f0_audit}_test.sql` (assertions updated for the new policies/grants); `supabase/templates/*.html` (6); `supabase/config.jsonc`, `supabase/.gitignore`; `scripts/auth-templates.test.mjs`, `scripts/grant-first-admin.sql`; `worker/middleware/auth.js` (+test), `worker/lib/{roles,db-errors,env}.js`, `worker/routes/{config,me}.js` (+tests), `worker/routes/admin/{index,ops-status}.js` (+test), `worker/index.js`, `worker/test/fake-backend.js`, `worker/jobs/status{,.test}.js` (deleted); `src/lib/auth/*`, `src/lib/api/*`, `src/lib/paths.js`, `src/apps/{RoleGate,testAuth}*`, `src/apps/account/*`, `src/apps/console/{App,OpsStatus,OpsStatus.test}.jsx`, `src/apps/checkin/App.jsx`, `src/apps/PortalShell.jsx`; `vitest.ui.config.js`; `package.json`/lock (`wouter`); `wrangler.jsonc` (`TURNSTILE_SITE_KEY`); `.dev.vars.example`; `docs/EVENTS_SETUP.md`.

**Review:** quick lens, 5 findings. 4 patches applied (2 high, 2 medium), 0 deferred, 1 rejected (low: cascaded role deletes counted as `sql` edits in OKR-4; rare, fix needs new structure; left as an unsettled decision).

**Follow-up review recommended:** true. Two high entries were patched in auth config (`enable_confirmations: true`, remote email rate limit). The unverified risk: the real Supabase sign-in flow with confirmations on (new address → `confirmation` code → `verifyOtp({ type: 'email' })`) and `config push` of the remotes block have never run against a project.

**Verification:** `npm test` Worker 220/220, UI 152/152; `npm run guards` ok (both); `npm run test:guards` 74/74; `npx oxlint` exit 0; `npm run build` ok, no secret names in `dist/`; `wrangler deploy --dry-run --env staging|production` builds and binds `TURNSTILE_SITE_KEY`; `npx supabase start` fails only on Docker (config parses).

**Residual risks:** pgTAP files never executed (no Docker) — CI `pgtap` job is their first run; spike 1.1 not run, so ES256 JWKS, captcha on verify, the access-token hook, Resend SMTP and Access path scoping are unproven on a real project; staging acceptance (code email has no URL, delegate refused at `/admin/`, `/checkin/` not behind Access) not done; deploys blocked until `TURNSTILE_SITE_KEY` and Supabase placeholders are filled.

## Code Review

### 2026-12-29

> **Code review complete.** 2 `decision-needed`, 5 `patch`, 2 `defer`, 0 rejected.

Level: medium (two-pass reviewers, 9 slices), mode change / sharded, cleanroom checkout of the story commit; every finding re-checked against the live tree at 04cce33. No CI run exists for this branch, so the pgTAP suites have still never been executed.

- [ ] [Review][Patch] (partly applied 2026-12-30, uncommitted: the first-admin script and the guide's grant recipe now require a confirmed email; still open: the same check inside `grant_role` (new migration) and turning off password sign-in) (decided 2026-12-30: require `email_confirmed_at` in the script, `grant_role` and the docs recipe, and turn off password sign-in) First-admin script and `grant_role` trust an account by email without checking it is confirmed — `scripts/grant-first-admin.sql:29` selects `auth.users` by email only and `grant_role` [supabase/migrations/20261215000000_e01_roles.sql:109] checks only that the user exists; `docs/EVENTS_SETUP.md:326` resolves grantees the same way. Anyone can pre-register the future admin's email with their own password through the public key; password sign-in is enabled (`supabase/config.jsonc:216`). Whether that password survives the owner's later code confirmation is not verified (settle on the local stack: signUp → signInWithOtp + verifyOtp → signInWithPassword). Options: (1) require `email_confirmed_at` in the script, `grant_role` and the docs recipe, and turn off password sign-in, which the portal does not use; (2) the confirmed-email checks only; (3) accept. Recommended: 1 — closes the takeover path whether or not the password survives.
- [x] [Review][Decision] (resolved 2026-12-30: accepted; reword AD-7 and E01-REQ-14 to say Access gates the console app and the database enforces roles (architecture and ticket wording, for Winston and Sofia)) Staff data and role administration are reachable without Cloudflare Access — The migration grants `authenticated` select on `orders`, `tickets`, `audit_log` and execute on `grant_role`, `revoke_role` [supabase/migrations/20261215000000_e01_roles.sql:233-272]; RLS and the function checks are correct, but a staff session can call Supabase directly, so the AD-7 / E01-REQ-14 second gate covers the Worker path only. Options: (1) accept and reword AD-7 and E01-REQ-14 to say Access gates the console app, the database enforces roles; (2) revoke direct grants and route every staff read through Worker-only functions. Recommended: 1 — follows AD-2/AD-27; option 2 is a redesign.
- [ ] [Review][Patch] `supabase config push` can ship local-development auth settings: remote overrides apply only when `project_id` matches and the committed refs are placeholders, so a skipped edit pushes the always-pass Turnstile secret, no SMTP and a localhost `site_url`; even with the right ref, remotes inherit `max_frequency: "1s"` and `minimum_password_length: 6`; nothing checks the placeholders [supabase/config.jsonc:541]
- [x] [Review][Patch] (applied 2026-12-30, uncommitted) Infrastructure failures answer 401 `UNAUTHENTICATED` (JWKS fetch error, unset `SUPABASE_URL`), which the browser treats as signed out and loops the person through sign-in; answer 5xx for key-set and configuration failures [worker/middleware/auth.js:59]
- [x] [Review][Patch] (applied 2026-12-30, uncommitted) Any `verifyOtp` error that is not a rate limit shows "That code is wrong or has expired", including network, 5xx and `captcha_failed` [src/apps/account/SignIn.jsx:211]
- [ ] [Review][Patch] `AuthProvider` loads the auth client and `/api/config` on the GitHub Pages preview, where no Worker exists [src/apps/account/App.jsx:21]
- [ ] [Review][Patch] Test gaps: no non-code failure at the verify step; `scripts/grant-first-admin.sql` untested; the fake backend denies admins `audit_log`, which the migration grants [src/apps/account/SignIn.test.jsx:131]
- [x] [Review][Defer] An `interaction-only` Turnstile widget appended outside the card may be unseen and time out after 20 s; whether Supabase enforces captcha on verify [src/lib/auth/turnstile.js:80] — deferred: PLAUSIBLE; settle on staging with the real site key
- [x] [Review][Defer] `custom_access_token_hook` is tested only as the owner role, not as `supabase_auth_admin` [supabase/tests/e01_roles_test.sql:262] — deferred: PLAUSIBLE; settle with one sign-in on a live project
