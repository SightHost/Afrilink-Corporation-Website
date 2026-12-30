---
title: 'Delegates see their own tickets and QR codes, and update their details'
type: feature
ticket: '2'
created: '2026-12-14'
status: built
baseline_revision: 'c0c672f5ccc69b029dabb51973b7852cb40ffe1d'
route: full
route_source: auto
risk: high
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
followup_review_recommended: false
context: ['_bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md', '_bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md', '_bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md']
warnings: [oversized]
deferred: []
---

<intent-contract>

## Intent

**Traces:** E01-REQ-15, E01-REQ-16, E01-REQ-17, E01-REQ-18, E01-REQ-19, E01-REQ-20, INV-7, INV-9, INV-13, INV-14, INV-15, OKR-3

**Problem:** A signed-in delegate sees only an empty state: there is no `delegates` table, no link from an account to a person, no `can_see_ticket()`, no tickets RLS for delegates, no My Tickets, ticket detail or profile screens, and no `portal_actions` for OKR-3. Tickets today carry only the order's buyer (no per-ticket delegate, no void state).

**Approach:** One forward migration adds `delegates` (one per lower-cased email, AD-16), `tickets.delegate_id` and `tickets.voided_at` (E02/E03 fill them), `portal_actions`, `can_see_ticket()` (named delegate or order buyer), a tickets RLS policy, self-scoped read `my_tickets()`, `record_portal_action()`, `update_my_details()`, a trigger that keeps an account linked to the delegate of its verified email (so a self-service email change cannot carry the link), and a trigger that creates the buyer's delegate when an order is paid; existing data is backfilled. The Worker adds `/api/me/tickets`, `/api/me/tickets/:id`, `/api/me/profile`; the account app gets My Tickets (offline copy), ticket detail and profile, built from new `src/ui` `QrCode`, `TicketPass`, `StatusPill`.

## Boundaries & Constraints

**Always:** INV-7 (RLS on `delegates`, `portal_actions`, `tickets`; every function granted to `authenticated` checks the caller first, `FORBIDDEN`). INV-9 (QR value is exactly `AFRILINK-TICKET:<uuid>`; no name or email in it). INV-13 (screens only from `src/ui`; no raw `<button>/<input>/<select>/<textarea>`). INV-14 (WCAG 2.2 AA: visible labels, status in words, QR has a text label, errors in text). INV-15 (event dates shown in SAST with the "SAST" label; stored UTC). OKR-3 (each ticket list/view and each detail save writes one `portal_actions` row with ids only). Spine conventions: `security definer` + `set search_path = ''` (+ `set app.via_fn = 'on'` when writing), `execute` revoked from `public, anon` then granted narrowly, upper-case error codes, camelCase JSON, one-line JSON logs without emails, names or tokens, Worker files `// @ts-check`, zod at the route edge. `/api/tickets/:id`, `/api/orders/:id`, `/events/ticket/?id=`, guest checkout and ITN keep their current responses byte for byte (E01-REQ-18, AD-17).

**Never:** No company-booker visibility rule (E03 extends `can_see_ticket`), no `assign_delegate` / void / replace functions (E02/E03), no consent fields or orders/refunds screens (E02, E04, E07), no admin delegate merge/email-correction function (deferred, unsettled), no `anonymise_delegate` (E07), no service worker. Never edit an existing migration; never let the browser change a delegate's email; never import `systemClient` in the new routes; never touch `_bmad/`, never `git add -A`, never push.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| E01-REQ-15 | My Tickets | delegate named on 2 tickets, 1 void; plus a legacy ticket on an order they bought | `GET /api/me/tickets` → the live named ticket and the bought one, each with state, holder, event, type; UI shows each with a QR code | none named/bought → `{ tickets: [] }`, EmptyState "No tickets yet. Tickets you buy, or that a company books for you, appear here." |
| E01-REQ-16 | Others' ticket | `GET /api/me/tickets/<other or unknown uuid>` | 403 `FORBIDDEN` "This ticket isn't on your account." (unknown ids answer the same, no existence leak) | malformed id → 404 `NOT_FOUND` |
| E01-REQ-16, INV-7 | RLS | linked delegate selects `tickets`, `delegates` | only tickets `can_see_ticket` allows; only own delegate row | plain user → 0 |
| E01-REQ-17 | Link by email | auth user's email becomes confirmed (`email_confirmed_at` set) and a delegate has that email | `delegates.user_id` = user, `linked_at` set, one audit row `link_delegate` | link failure raises a warning and never blocks sign-in |
| E01-REQ-17, AD-16 | Email change | linked user's auth `email` changes | old delegate unlinked (audited); delegate of the new verified email, if any, linked; no delegate's email changes | — |
| E01-REQ-17 | Paid order | `complete_order` marks an order paid | delegate for `buyer_email` exists (created from buyer name/phone if new); linked if a confirmed account has that email | failure → warning, payment still commits |
| E01-REQ-18 | Old links | `GET /api/tickets/:id` with and without a bearer; `/events/ticket/?id=` page | same 200 body and headers as before | — |
| E01-REQ-19 | Own details | `PUT /api/me/profile` `{ firstName, lastName, phone?, jobTitle?, company? }` | only the caller's delegate row changes; returns `{ profile }`; audit row lists changed field names | no delegate → 403; bad values or an `email` key → 400 (`INVALID_DETAILS` / `INVALID_REQUEST`) |
| E01-REQ-20, OKR-3 | Portal action | ticket list (non-empty) / ticket view / details save | one `portal_actions` row: `tickets_listed` / `ticket_viewed` + ticket id / `details_saved` | recording failure on a read is logged and does not fail the read |
| INV-9 | QR | any ticket | QR encodes `AFRILINK-TICKET:<uuid>`; void ticket shows no QR | — |
| INV-14 | Offline | list fetch fails with `NETWORK` | last saved tickets with Alert "You're offline. Your tickets below are the last saved copy." | no saved copy → ErrorState with retry |

</intent-contract>

## Code Map

- `supabase/migrations/20261215000000_e01_roles.sql` -- read-only: `has_role`, grant/revoke pattern, policies `to authenticated`, AD-8 write revokes to mirror. `20261214010000_f0_audit.sql` -- reuse `write_audit(action, entity, entity_id, fields[], job)` and trigger fn `audit_manual_edit()`. `20261214020000_f0_outbox.sql` -- `complete_order` (do not redefine; the paid trigger hooks `orders` instead). `create_order` stores `buyer_email` lower-trimmed.
- `supabase/tests/e01_rls_per_role_test.sql`, `e01_function_grants_test.sql`, `baseline_schema_test.sql` (`columns_are` on tickets), `f0_audit_test.sql` -- update expectations for the new tables, columns, policies and granted functions (tests may be adjusted; migrations never).
- `worker/routes/me.js` + `me.test.js` -- pattern for `requireUser` routes (`c.var.user`, `c.var.db`, `json(..., { 'cache-control': 'no-store' })`). `worker/lib/db-errors.js` `throwDbError` + `DB_ERROR_MESSAGES` (add `INVALID_DETAILS`, `INVALID_ACTION`). `worker/lib/http.js` `UUID_RE`, `json`. `worker/middleware/errors.js` `ApiError`. `worker/routes/checkout.js` -- zod + `INVALID_REQUEST` pattern. `worker/index.js` -- mount new routes beside `meRoutes`.
- `worker/routes/public.js` -- `/api/tickets/:id`, `/api/orders/:id`: leave unchanged. `scripts/check-system-client.mjs` -- new routes must not reach `systemClient`.
- `worker/test/fake-backend.js` -- emulates PostgREST + RLS (`rlsRows`, `caller`, user-RPC branch, `RELATIONS`, `seed()`, `USERS`, `IDS`). Add `delegates`, `portal_actions`, ticket columns, RPC fakes mirroring the SQL. `worker/test/parity.test.js` compares the legacy router on the same seed: keep it green.
- `src/apps/account/App.jsx` (wouter `Router base="/account"`, `ssrPath`), `AccountHome.jsx` (sign-out, console/check-in links, empty state to replace), `src/apps/PortalShell.jsx` (add optional nav), `src/apps/RoleGate.jsx`, `src/lib/auth/AuthProvider.jsx` (`/api/me` network failure handling), `src/lib/api/client.js` `apiFetch` (`ApiError` status 0 `NETWORK`), `src/apps/testAuth.js`, `src/apps/account/SignIn.test.jsx` (test style, axe).
- `src/views/TicketPage.jsx` -- existing QR rendering (`qrcode` `toString` SVG, `errorCorrectionLevel: 'M'`, margin 1); leave the page unchanged. `src/lib/eventsApi.js` `formatEventDate`, `formatEventTime`, `placeLabel` (SAST). `src/ui/index.js`, `src/ui/primitives/{Badge,Card,Alert,EmptyState,Field,Button,Spinner}.jsx`.
- `vitest.ui.config.js` -- UI test globs (`src/ui`, `src/apps`, `src/lib`).

## Tasks & Acceptance

**Execution:**
- [x] `supabase/migrations/20261215010000_e01_delegates.sql` -- tables, columns, indexes, functions, triggers, policies, grants and backfill per Design Notes.
- [x] `supabase/tests/e01_delegates_test.sql` -- structure; email key; paid-order trigger creates/links; confirm-email link (REQ-17) + audit row; unconfirmed not linked; email change unlinks/relinks; `can_see_ticket` truth table; `my_tickets` hides void in the list, returns void by id; `record_portal_action` own ticket → one row (REQ-20), other's → FORBIDDEN; `update_my_details` changes only own row, audit + `details_saved`, `INVALID_DETAILS`.
- [x] `supabase/tests/e01_rls_per_role_test.sql`, `e01_function_grants_test.sql`, `baseline_schema_test.sql` -- add `delegates`, `portal_actions` and a linked delegate to gate 4; gate 5 set gains the four new functions (mutators FORBIDDEN for a plain user; `can_see_ticket`, `my_tickets` allowlisted self-reads returning false / 0 rows); tickets columns.
- [x] `worker/routes/me-tickets.js`, `worker/routes/me-profile.js`, `worker/index.js`, `worker/lib/db-errors.js` -- endpoints per Design Notes.
- [x] `worker/test/fake-backend.js`, `worker/routes/me-tickets.test.js`, `worker/routes/me-profile.test.js` -- every Worker matrix row incl. REQ-16 403, REQ-18 `/api/tickets/:id` unchanged with/without bearer, portal-action calls, recording failure tolerated, 401 without token.
- [x] `src/ui/domain/QrCode.jsx`, `src/ui/domain/TicketPass.jsx`, `src/ui/primitives/StatusPill.jsx`, `src/ui/index.js` (+ tests) -- contracts per Design Notes.
- [x] `src/apps/account/{App.jsx,MyTickets.jsx,TicketDetail.jsx,Profile.jsx,AccountHome.jsx,ticketCache.js,useMyTickets.js}`, `src/apps/PortalShell.jsx`, `src/lib/auth/AuthProvider.jsx`, `src/apps/RoleGate.jsx` -- routes `/`, `/tickets/:id`, `/profile`; offline copy; sign-out clears it.
- [x] `src/apps/account/*.test.jsx`, `src/apps/RoleGate.test.jsx` -- list with QR (void absent), detail (void → no QR), 403 copy, offline copy, profile save/validation/403, sign-out clears cache, axe on each screen.
- [x] `src/ui/shells/Sidebar.jsx`, `src/ui/shells/PortalShell.jsx`, `src/ui/primitives/Drawer.jsx`, `src/ui/index.js` (+ tests) -- sidebar shell per Design Notes "Shell"; the signed-in `/account` routes use it; sign-in, console and check-in keep `src/apps/PortalShell.jsx`.
- [x] `docs/EVENTS_SETUP.md` -- short section "My Tickets and delegate records" (migration, backfill, email-change behaviour, OKR-3 query).

**Acceptance Criteria:**
- E01-REQ-15, E01-REQ-16, E01-REQ-18: WHEN a delegate named on two tickets signs in on staging, My Tickets shall show both with QR codes, a third person's ticket id shall return 403, and an old `/events/ticket/?id=` link shall still open.
- INV-7, E01-REQ-16: WHEN `npx supabase test db` runs, gate 4 (with delegates and portal_actions) and gate 5 (with the new functions) shall pass.
- OKR-3: WHEN the team counts portal actions after the event, `select action, count(*) from portal_actions group by action` shall return the counts without any personal data column.
- INV-13: WHEN `npm run guards` runs, it shall pass with the new screens.

## Implementation Notes

**2026-12-14, implementation (dev agent).**

Files touched:
- DB: new `supabase/migrations/20261215010000_e01_delegates.sql`, new `supabase/tests/e01_delegates_test.sql`; updated `supabase/tests/e01_rls_per_role_test.sql` (delegates and portal_actions in the matrix, a linked-delegate fixture linked by the auth trigger, write refusals), `e01_function_grants_test.sql` (the four functions in the set; mutators FORBIDDEN; `can_see_ticket` false and `my_tickets` empty for a plain user, even for a paid ticket bought with their email), `baseline_schema_test.sql` (tickets columns).
- Worker: new `worker/routes/me-tickets.js`, `worker/routes/me-profile.js` (+ `.test.js`); `worker/index.js` (mounted beside `meRoutes`), `worker/lib/db-errors.js` (`INVALID_DETAILS`, `INVALID_ACTION`), `worker/test/fake-backend.js` (seed: `delegates`, `portal_actions`, `audit_log`, ticket `delegate_id`/`voided_at`, an `OFFICE_ORDER` with a named, a void and an unnamed ticket; RLS for tickets through `fakeCanSeeTicket`; RPC fakes `can_see_ticket`, `my_tickets`, `record_portal_action`, `update_my_details`; `complete_order` creates the buyer delegate like the trigger).
- UI library: new `src/ui/domain/{QrCode,TicketPass}.jsx`, `src/ui/primitives/{StatusPill,Drawer}.jsx`, `src/ui/shells/{Sidebar,PortalShell}.jsx`, tests `src/ui/domain/domain.test.jsx`, `src/ui/shells/shells.test.jsx`; `src/ui/index.js` (exports, plus `RouterProvider` re-export), `src/ui/lib/dates.js` (`formatSastDate`, `formatSastTime`), `src/ui/primitives/Badge.jsx` (a `BadgeTone` typedef only), `src/ui/tokens/tailwind-preset.js` (`spacing.admin-sidebar` 256px, missing until now).
- Account app: `src/apps/account/App.jsx` (routes `/`, `/tickets/:id`, `/profile`, placeholders `/orders`, `/company`, `/company/bookings`), new `AccountShell.jsx`, `MyTickets.jsx`, `TicketDetail.jsx`, `Profile.jsx`, `ticketCache.js`, `useMyTickets.js`, `copy.js`, `account.test.jsx`; `AccountHome.jsx` (now just My Tickets); `SignIn.test.jsx` (home assertions follow the new empty state, fetch routed by URL); `src/lib/auth/{AuthProvider.jsx,useAuth.js}` (offline state), `src/apps/RoleGate.jsx` (+ test).
- Docs: `docs/EVENTS_SETUP.md` section "My Tickets and delegate records".

Decisions:
- `src/apps/PortalShell.jsx` is unchanged (no horizontal nav was ever added). The signed-in `/account` routes use the sidebar shell (`AccountShell` → `src/ui/shells/PortalShell`). Sign-in, console and check-in keep the old shell. Sign-out and the staff links moved from the page into the sidebar's account menu.
- Links inside `/account` navigate client-side: `App.jsx` wraps the routes in RAC `RouterProvider`, sending hrefs under `/account` to wouter (`~` absolute paths) and others to `location.assign`. This matters offline: a full page load would fail without a service worker, but a client-side move to a saved ticket works.
- A helper `split_buyer_name(text)` (internal, no grants) splits first word / rest for the trigger and the backfill. All link and create audit rows use job `delegate-link`.
- `sync_delegate_link` returns early on an update that changes neither `email` nor `email_confirmed_at` (GoTrue may rewrite unchanged columns). Both link paths skip linking when the account already holds a delegate, so the `user_id` unique key can't raise.
- `my_tickets` calls `can_see_ticket(t.id)` per row rather than inlining the rule, so E03's booker clause applies automatically. At the planned scale (≤ 2,000 tickets per event) the per-row check is cheap. Revisit with an inlined pre-filter if it ever shows up in timings.
- `record_portal_action('tickets_listed', id)` ignores the id (stores null). `details_saved` is refused there (`INVALID_ACTION`): only `update_my_details` writes it.
- Route detail response is `{ ticket: TicketDto }`. `PUT /me/profile` lets zod check shape only (strings, generous 1000-char caps, `.strict()`); the value rules live in the function (`INVALID_DETAILS`). The client repeats them for inline field errors.
- No `ErrorState` exists in `src/ui`, so error states use `Alert tone="danger"` with a "Try again" action, as `RoleGate` already does.
- SAST formatting lives in `src/ui/lib/dates.js`. `TicketPass` does not import `src/lib/eventsApi.js`: that module imports `src/ui/index.js`, which would create an import cycle.
- QR: error correction M as on the existing ticket page, but a 4-module quiet zone (DESIGN.md "Ticket pass") instead of `TicketPage`'s margin 1. The SVG is built synchronously (qrcode's callback form) so it is there on first render and prints at once. Print size is 40 mm (≥ 35 mm).
- StatusPill `ticket` also maps `unassigned` → warning "Needs a name" (EXPERIENCE TicketPass states); unknown states throw.

Surprises:
- `toString` with a callback is synchronous in `qrcode` 1.5, so no effect or loading state was needed.
- The fake backend's uuid counter feeds outbox ids, so the buyer-delegate creation in `complete_order` runs after the outbox insert to keep the existing tests' ids.

Review fixes (same day): `App.jsx` now clears the offline ticket copy whenever the account app sees `auth.status === 'signed-out'`. This covers sign-out in another tab, a revoked or expired session, and a 401 from `/api/me`. The effect lives in the account app, so `src/lib/auth` stays free of account imports. `TicketPass` now shows `logo-dark-bg.svg` (alt "Afrilink") in its navy header. The logo is `print:hidden` because it is white artwork and the printed pass is black on white. Tests: signed-out status clears the copy; the logo renders.

Verification: Worker 257 tests (baseline 220), UI 193 (baseline 152), `npm run guards` ok, `npm run test:guards` 74 pass, `npx oxlint` exit 0 (warnings only, same kinds as existing code), `npm run build` ok, no secret names in `dist`. pgTAP was not run locally (no Docker). The SQL tests were checked by reading them against the migration; CI's pgtap job is their first run.

## Plan Change Log

### 2026-12-14 — Design change from Afrilink (mid-implementation, not a review finding)
- Trigger: the user changed the portal navigation (EXPERIENCE.md "Navigation chrome", commit `7e9371a`): left navy sidebar in the website's design language instead of the horizontal nav.
- Amended: Code Map, Tasks (new shell task), Design Notes "Shell". The horizontal PortalShell nav in Design Notes "Front end" is superseded.
- Known-bad state avoided: a horizontal-nav portal shell that would be rebuilt for E03/E06.
- KEEP: everything else in the plan (schema, rules, Worker, QR/TicketPass, offline cache) is unchanged.

## Review Triage Log

### 2026-12-14 — Review pass
- verdicts: 3 findings — high 0, medium 1, low 2, false 0, maybe-false 0
- findings:
  - `[medium]` `[patch]` The saved ticket copy (holder names and ticket UUIDs) was cleared only by the sidebar "Sign out" button. A session ending any other way left it in localStorage: sign-out in another tab, a revoked token, or a 401 from `/api/me`. — Fixed: `src/apps/account/App.jsx` `ClearCacheWhenSignedOut` clears every `afrilink-my-tickets:` key whenever `auth.status` becomes `signed-out`. A test covers a 401 from `/api/me`.
  - `[low]` `[patch]` The TicketPass navy header had no `logo-dark-bg.svg`, which DESIGN.md "Ticket pass" requires. — Fixed: the logo was added to the header, hidden in print because the artwork is white. A test checks its src.
  - `[low]` `[reject]` The fake `complete_order` creates the buyer's delegate but never links it to a confirmed account, unlike the SQL `sync_buyer_delegate`. — The fake has no `auth.users` model, so the fix needs new fake structure. The real behaviour is covered by `e01_delegates_test.sql` (pgTAP), so this is a fidelity gap only in the test double.

## Design Notes

**Schema.** `delegates(id uuid pk default gen_random_uuid(), email text not null unique check (email = lower(btrim(email)) and email <> ''), first_name, last_name, phone, job_title, company text null, user_id uuid unique null references auth.users on delete set null, linked_at timestamptz, created_at/updated_at timestamptz not null default now())`; RLS on; `audit_manual_edit` attached. `tickets` add `delegate_id uuid null references delegates` (index) and `voided_at timestamptz null`. Index `orders (buyer_email)`. `portal_actions(id bigint identity pk, occurred_at timestamptz default now(), user_id uuid references auth.users on delete set null, delegate_id uuid not null references delegates on delete cascade, action text check in ('tickets_listed','ticket_viewed','details_saved'), ticket_id uuid null references tickets on delete set null)`; RLS on; ids only (AD-26).

**Rules.** `can_see_ticket(p_ticket_id uuid) → boolean` (stable definer): caller's linked delegate `d` exists AND (`t.delegate_id = d.id` OR the ticket's order `buyer_email = d.email`); null uid → false. Legacy tickets (no `delegate_id`) belong to the buyer through the second clause. Comment: E03 adds the company-booker clause here. `my_tickets(p_ticket_id uuid default null)` (stable definer) returns `id, state ('void' if voided_at, 'checked_in' if checked_in_at, else 'active'), holder_name (delegate's first+last, else order buyer_name), checked_in_at, ticket_type, event_title, event_starts_at, event_ends_at, event_venue, event_city`, for tickets `can_see_ticket` allows and whose order is `paid`; null id → non-void only, ordered by event start then ticket created_at, id; an id → that ticket even if void. `record_portal_action(p_action text, p_ticket_id uuid default null)`: no linked delegate → `FORBIDDEN` (first); action not `tickets_listed`/`ticket_viewed` → `INVALID_ACTION`; `ticket_viewed` needs a ticket `can_see_ticket` allows else `FORBIDDEN`. `update_my_details(p_first_name, p_last_name, p_phone, p_job_title, p_company text)`: no linked delegate → `FORBIDDEN` (first); trimmed first/last required ≤ 100, phone null or `^[0-9 +()-]{6,30}$`, job/company ≤ 120 else `INVALID_DETAILS`; empty → null; updates only `user_id = auth.uid()`; when fields changed: `updated_at`, `write_audit('update_my_details','delegates', id, changed, 'portal')`; always inserts `details_saved`; returns the row. No parameter names an actor or a delegate id (AD-27).

**Link triggers** (definer, `set app.via_fn = 'on'`, body in `begin … exception when others then raise warning 'DELEGATE_LINK_FAILED: %', sqlstate; end`, so sign-in and payment never fail on it). `sync_delegate_link()` after insert or update of `email, email_confirmed_at` on `auth.users`: unlink any delegate linked to this user whose email ≠ the user's lower-trimmed email or when unconfirmed (audit `unlink_delegate`); if confirmed, link the unlinked delegate with that email (audit `link_delegate`, job `delegate-link`). `sync_buyer_delegate()` after insert or update of `status` on `orders` when `status = 'paid'`: insert the delegate for `buyer_email` (`first_name` = first word of `buyer_name`, `last_name` = the rest, `phone` = `buyer_phone`) `on conflict (email) do nothing` (audit `create_delegate`); then link it if unlinked and a confirmed auth user has that email. Backfill in the migration: delegates for every distinct paid `buyer_email` (latest order's name/phone), then link confirmed users. The backfill runs between `set app.via_fn = 'on';` and `reset app.via_fn;` (session level: the CLI may not wrap a file in one transaction) so its rows are not counted as manual edits, and writes no audit rows (a one-off migration, recorded in its header).

**Grants.** All four callable functions: revoke `public, anon`; grant `authenticated`. Triggers' functions and any helper: revoke from `public, anon, authenticated, service_role`. `delegates`: revoke all from `anon, authenticated`; `select` to `authenticated` and `service_role`; policies "delegates read own record" (`user_id = (select auth.uid())`) and "event team reads delegates" (`(select public.has_role('event_team'))`). `portal_actions`: same grants; policy event team reads. `tickets`: add policy "people read tickets they may see" `using (public.can_see_ticket(id))`. Gate 4 adds: linked delegate sees own delegate row and only their tickets; event_team/admin all delegates and portal_actions.

**Worker.** `routes/me-tickets.js`: `GET /me/tickets` → `rpc('my_tickets')` → `{ tickets: TicketDto[] }`; when non-empty `rpc('record_portal_action', { p_action: 'tickets_listed' })`. `GET /me/tickets/:id` → `UUID_RE` else 404; `rpc('my_tickets', { p_ticket_id })` empty → 403 `FORBIDDEN` "This ticket isn't on your account."; then `ticket_viewed`. Record failures: `console.error(JSON.stringify({ route, ticketId?, code: 'PORTAL_ACTION_FAILED' }))`, response unaffected. `TicketDto = { id, state, holderName, checkedInAt, ticketType, event: { title, startsAt, endsAt, venue, city } }`. `routes/me-profile.js`: `GET /me/profile` → own `delegates` row (`.eq('user_id', id).maybeSingle()`) → `{ profile: { email, firstName, lastName, phone, jobTitle, company } | null }`; `PUT /me/profile` zod `.strict()` (unknown keys incl. `email` → 400 `INVALID_REQUEST`) → `rpc('update_my_details')` → `throwDbError`. All `no-store`, behind `requireUser`.

**Front end.** `QrCode({ value, size?, label })` throws unless `value` matches `^AFRILINK-TICKET:[0-9a-f-]{36}$`; renders `qrcode` SVG in `role="img"` with `aria-label={label}`; export `ticketQrValue(id)`. `TicketPass({ ticket, printable? , action? })`: event title, date and time `formatEventDate/Time` + "SAST", venue, ticket type, holder, `StatusPill kind="ticket"` (active → "Valid", checked_in → "Checked in", void → "Void"; words always shown), QR at ≥ 35 mm print width with the ticket id under it, no QR when void ("This ticket is void."). Account routes: `/` My Tickets (cards linking "Open ticket" to `/tickets/:id`, sign-out and staff links kept), `/tickets/:id` (TicketPass printable, "Print ticket", "Back to my tickets"; 403 → "This ticket isn't on your account." + link), `/profile` (fields First name, Last name, Phone `tel`, Job title, Company with `autocomplete`; email read-only with "To change your email address, contact the Afrilink events team."; "Save details"; success Alert "Your details are saved."; no delegate → "Your details appear here after your first booking."). PortalShell nav "My tickets", "Profile". Offline: `ticketCache.js` stores the last list per user in `localStorage` (`afrilink-my-tickets:v1:<userId>`); on `NETWORK` show it with the offline Alert; detail falls back to the cached ticket; sign-out removes every `afrilink-my-tickets:` key. AuthProvider: when `/api/me` fails with `NETWORK` and a session exists, status `signed-in`, `offline: true`, `me` from the session user (no roles, no access); RoleGate treats offline as the error state for `console`/`checkin`.

**Shell (supersedes "PortalShell nav" above; EXPERIENCE.md "Navigation chrome", DESIGN.md `admin-sidebar`).** `src/ui/shells/Sidebar.jsx`: reusable by a later `AdminShell` — props `{ groups: [{ label?, items: [{ href, label, icon, active }] }], header?, footer?, accountMenu? }`; navy `surface-inverse` background, `text-on-inverse` text, `logo-dark-bg.svg` at the top, gold left bar plus `aria-current="page"` on the active item (never colour alone: the bar plus weight), lucide icons, 256px (`admin-sidebar` spacing token; add it to the Tailwind preset only if missing, no new colours). `src/ui/shells/PortalShell.jsx`: `{ title, nav, account, children }`; `≥ lg` fixed sidebar + content on the website's light page background with the corporate section-heading style for `title`, Plus Jakarta Sans scale, rounded cards, pill buttons; `< lg` slim navy top bar (logo + "Menu" button, `aria-expanded`) opening `src/ui/primitives/Drawer.jsx` (RAC `ModalOverlay`/`Modal`/`Dialog`, focus trapped, `Esc` closes, left side for navigation) holding the same Sidebar. Items: "My tickets" `/account/`, "Orders" `/account/orders`, "Profile" `/account/profile`; group "Company" (Company `/account/company`, Bookings `/account/company/bookings`) only when `me.roles` has `company_booker`; account menu at the bottom (email, "Organiser console" / "Check-in" when `access` allows, "Sign out"); foot link "Back to afrilinkcorp.co.za" → `withBase('/')`. Keep the hydration/preview-host behaviour of `src/apps/PortalShell.jsx` (children only after hydration; preview message on `*.github.io`). Orders and Company routes are placeholders (EmptyState "Your orders appear here." / "Company bookings appear here.") until E03/E04.

**Repetition.** The new routes repeat me.js's `requireUser` + `no-store` shape; keep repeating (two small files), no helper.

## Verification

**Commands:**
- `npm test` -- expected: Worker and UI suites pass (baseline 220 + 152, plus new)
- `npm run guards` && `npm run test:guards` -- expected: ok; 74 pass
- `npx oxlint` -- expected: 0 errors
- `npm run build` -- expected: success; `grep -rlE 'SUPABASE_SECRET_KEY|PAYFAST_PASSPHRASE|RESEND_API_KEY|LINK_SIGNING_SECRET' dist` empty

**Manual checks (if no CLI):**
- pgTAP (no Docker): read `e01_delegates_test.sql` and the updated gates against the migration for names, signatures, grants and policy names; CI's pgtap job is their first run.

## Auto Run Result

Status: built

**Summary:** E01 story 2. A new migration `20261215010000_e01_delegates.sql` adds:
- `delegates`: one row per lower-cased email. Only triggers link a row to the account whose verified email matches, so a self-service auth email change unlinks rather than carrying the link.
- `tickets.delegate_id` and `tickets.voided_at`.
- `portal_actions`, which holds ids only, for OKR-3.
- `can_see_ticket()`: the named delegate or the order's buyer, so legacy tickets belong to the buyer's email.
- A tickets RLS policy and the `my_tickets()` self-read.
- `record_portal_action()` and `update_my_details()`, which is audited and records `details_saved`.
- Link triggers on `auth.users` and on orders becoming paid. A failure in either is only a warning.
- A backfill of buyer delegates and links.

The Worker adds `GET /api/me/tickets`, `GET /api/me/tickets/:id` (403 for any ticket not on the account) and `GET|PUT /api/me/profile`; the strict body refuses an `email` key. The account app has My Tickets with QR codes and an offline saved copy, a printable ticket detail, Profile, and Orders/Company placeholders. These sit inside a new navy sidebar shell, which follows the user's design change in EXPERIENCE.md "Navigation chrome" (commit `7e9371a`). The library gains `QrCode`, `TicketPass`, `StatusPill`, `Drawer`, `Sidebar` and `PortalShell` in `src/ui`.

**Files:**
- Database: `supabase/migrations/20261215010000_e01_delegates.sql` (new); `supabase/tests/e01_delegates_test.sql` (new); `supabase/tests/{e01_rls_per_role,e01_function_grants,baseline_schema}_test.sql` updated for the new tables, columns and functions.
- Worker: `worker/routes/me-tickets.js` and `me-profile.js` (new, with tests); `worker/index.js` mounts them; `worker/lib/db-errors.js` gains two codes; `worker/test/fake-backend.js` mirrors the new SQL.
- `src/ui`: `domain/{QrCode,TicketPass}.jsx`, `primitives/{StatusPill,Drawer}.jsx`, `shells/{Sidebar,PortalShell}.jsx` (all with tests); `index.js`; `lib/dates.js` (SAST helpers); `tokens/tailwind-preset.js` (`admin-sidebar` 256px); `primitives/Badge.jsx`.
- Account app: `src/apps/account/{App,AccountShell,AccountHome,MyTickets,TicketDetail,Profile}.jsx`, `copy.js`, `ticketCache.js`, `useMyTickets.js`, `account.test.jsx`, `SignIn.test.jsx`.
- Auth: `src/lib/auth/{AuthProvider.jsx,useAuth.js}` (offline state); `src/apps/RoleGate.jsx` (+ test).
- Docs: `docs/EVENTS_SETUP.md`.

**Review:** quick lens, 3 findings. 2 patches applied (1 medium, 1 low), 0 deferred. 1 rejected, low: the fake backend does not link a buyer delegate to its account, because it has no auth-users model; pgTAP covers this.

**Follow-up review recommended:** false. One medium and one low were patched, and no high.

**Verification:**
- `npm test`: Worker 257/257 (baseline 220), UI 194/194 (baseline 152).
- `npm run guards`: ok.
- `npm run test:guards`: 74/74.
- `npx oxlint`: exit 0.
- `npm run build`: ok, with no secret names in `dist/`.
- pgTAP was not executed (no Docker). The files were read against the migration.

**Residual risks:**
- The pgTAP gates 4 and 5 and `e01_delegates_test.sql` will first run in CI.
- The `auth.users` trigger is unproven against real Supabase Auth: the confirmation flow and the email-change flow with `double_confirm_changes`.
- An admin who edits an account's email in the dashboard keeps its confirmed timestamp, so the account relinks to the new address's delegate without a fresh verification.
- `my_tickets` checks `can_see_ticket` row by row. That is fine at the planned scale.
- The offline copy only helps while the page is open or held in the browser cache, because there is no service worker.
- Staging acceptance was not done.

## Code Review

### 2026-12-29

> **Code review complete.** 2 `decision-needed`, 10 `patch`, 1 `defer`, 0 rejected.

Level: medium (two-pass reviewers, 9 slices), mode change / sharded, cleanroom checkout of the story commit; every finding re-checked against the live tree at 04cce33. No CI run exists for this branch, so the pgTAP suites have still never been executed.

- [ ] [Review][Patch] (decided 2026-12-30: keep the last auth config on the device and build the client from it when the fetch fails) Saved tickets do not show on a cold load with no connection — `AuthProvider.load()` awaits `getClient()` → `loadAuthConfig()` → `fetch('/api/config')` before the session is read [src/lib/auth/AuthProvider.jsx:38]; offline that rejects, status becomes `error` and RoleGate shows "We couldn't check your sign-in". The offline copy works only in a tab already loaded online, against "keeps the last-loaded QR codes on the device for offline door use". Tests inject a fake client and miss it. Options: (1) keep the last auth config on the device and build the client from it when the fetch fails; (2) add a service worker (the plan forbids one today); (3) narrow the promise to an already-open tab. Recommended: 1 — smallest change that meets the story note.
- [ ] [Review][Patch] (decided 2026-12-30: link on sign-in: `/api/me` calls an idempotent link function for the confirmed email) A missed account link is never retried (E01-REQ-17) — `sync_delegate_link` fires only when `email` or `email_confirmed_at` changes [supabase/migrations/20261215010000_e01_delegates.sql:273-307]; a failure (logged `DELEGATE_LINK_FAILED`) or a pay-and-confirm race leaves the delegate unlinked for good, so `/api/me/tickets` returns nothing and the profile answers 403. `find_or_create_delegate` [supabase/migrations/20261216000000_e02_orders.sql:347] has the same race. Options: (1) link on sign-in: `/api/me` calls an idempotent link function for the confirmed email; (2) a scheduled repair; (3) accept. Recommended: 1 — repairs both the race and swallowed failures at the next page load.
- [x] [Review][Patch] (applied 2026-12-30, uncommitted) A failed token refresh is treated as sign-out and deletes the offline ticket copy: `getSession()`'s `error` is ignored [src/lib/auth/AuthProvider.jsx:39]
- [ ] [Review][Patch] The offline state never recovers without a reload (no `online` listener, no retry), staff lose console and check-in links meanwhile, and the copy's `savedAt` is never shown [src/apps/account/MyTickets.jsx:37]
- [ ] [Review][Patch] (partly applied 2026-12-30, uncommitted: sidebar and top bar are hidden in print; still open: the page heading and the offline alert) "Print ticket" prints the shell chrome: top bar, heading, sidebar on wide paper and the offline alert have no `print:hidden` [src/ui/shells/PortalShell.jsx:58]
- [ ] [Review][Patch] Profile submit errors: focus moves only for first name and the summary lists no per-field links (EXPERIENCE.md form contract, INV-14) [src/apps/account/Profile.jsx:90]
- [ ] [Review][Patch] Client-side navigation drops focus to `<body>` and never updates `document.title` (INV-14) [src/apps/account/App.jsx:43]
- [ ] [Review][Patch] The "void absent" UI assertion cannot fail: the void ticket is never in the stubbed response [src/apps/account/account.test.jsx:74]
- [ ] [Review][Patch] Deleting an account nulls `user_id` only: `linked_at` stays, no unlink audit row is written, and the cascade is logged as a manual SQL edit [supabase/migrations/20261215010000_e01_delegates.sql:50]
- [ ] [Review][Patch] Test gaps: no forced link failure proving sign-in and payment still commit; the backfill is asserted nowhere [supabase/tests/e01_delegates_test.sql]
- [ ] [Review][Patch] `formatSastDate`/`formatSastTime` duplicate `formatEventDate`/`formatEventTime` and can render the same instant differently (`hourCycle`) [src/ui/lib/dates.js:78]
- [ ] [Review][Patch] A second `PortalShell` re-implements the preview-host gate under the same name [src/ui/shells/PortalShell.jsx:17]
- [x] [Review][Defer] The link trigger assumes the order in which Supabase Auth writes `email` and `email_confirmed_at`; the hosted project's Confirm email setting [supabase/migrations/20261215010000_e01_delegates.sql:273] — deferred: PLAUSIBLE; settle against the local or staging auth service and the dashboard
