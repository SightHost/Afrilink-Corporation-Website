# Deferred work

## Deferred from: code review (2026-12-29) of story-site-and-checkout-on-new-structure-plan.md

- An older run's pending production approval can redeploy an older Worker over a newer one (concurrency group serialises but does not order by commit) [.github/workflows/ci.yml] — PLAUSIBLE; settle with two queued runs on real Actions, approving the older one last

## Deferred from: code review (2026-12-29) of story-shared-component-library-plan.md

- Focused empty date segment probably renders #5A5E6E on #040922 (about 3.05:1) [src/ui/dates/DateControls.jsx:34] — PLAUSIBLE; settle in a browser or the compiled CSS on a focused empty segment
- Targets below the 44px floor: Radio rows, Alert dismiss (24px), Select options (40px); date pickers about 62px tall [src/ui/primitives/Field.jsx:234] — PLAUSIBLE; settle with a browser layout check

## Deferred from: code review (2026-12-29) of story-outbox-and-audit-log-plan.md

- `claim_outbox` can claim more than `p_batch` rows if the planner rescans the `LIMIT ... FOR UPDATE SKIP LOCKED` subquery [supabase/migrations/20261214020000_f0_outbox.sql:172] — PLAUSIBLE; settle with EXPLAIN (ANALYZE) on a realistic backlog with a concurrent claim; a materialized CTE removes the question
- With Access at the edge, an expired session answers the ops-status request with a cross-origin 302, so the panel shows the generic error, not the sign-in hint [src/apps/console/OpsStatus.jsx:50] — PLAUSIBLE; settle in a browser against a real Access application
- `scheduled` is exported both as a named function and on the default object; nothing proves the cron fires in workerd [worker/index.js:79] — PLAUSIBLE; settle with `wrangler dev --test-scheduled` or one cron tick on staging

## Deferred from: code review (2026-12-29) of story-nightly-encrypted-backups-plan.md

- Roles, schema and data are three separate dumps and the nightly run is not serialised with `deploy-production`; a migration between dumps gives a backup that uploads but does not restore [scripts/backup.sh:83] — PLAUSIBLE (narrow window); a shared concurrency group with deploy-production removes it
- `npx supabase stop --no-backup` runs after the drill's EXIT trap deleted the `--workdir` project; a non-zero exit would turn a passed drill red [.github/workflows/backup.yml:112] — PLAUSIBLE; settle on one real restore run
- Loading hosted `auth`, `storage` and `cron` rows into the local stack, with exact row-count equality, has never been run [scripts/restore-drill.sh:117] — PLAUSIBLE; settle with one real drill (plan lists this as a residual risk)

## Deferred from: code review (2026-12-29) of story-sign-in-and-role-access-plan.md

- An `interaction-only` Turnstile widget appended outside the card may be unseen and time out after 20 s; whether Supabase enforces captcha on verify [src/lib/auth/turnstile.js:80] — PLAUSIBLE; settle on staging with the real site key
- `custom_access_token_hook` is tested only as the owner role, not as `supabase_auth_admin` [supabase/tests/e01_roles_test.sql:262] — PLAUSIBLE; settle with one sign-in on a live project

## Deferred from: code review (2026-12-29) of story-my-tickets-plan.md

- The link trigger assumes the order in which Supabase Auth writes `email` and `email_confirmed_at`; the hosted project's Confirm email setting [supabase/migrations/20261215010000_e01_delegates.sql:273] — PLAUSIBLE; settle against the local or staging auth service and the dashboard

## Deferred from: code review (2026-12-29) of story-named-tickets-through-payfast-plan.md

- Two listed PayFast source ranges could not be confirmed (`198.27.127.184/29`, `13.245.74.0/24` in AWS af-south-1) [worker/payfast.js:22] — PLAUSIBLE; settle against PayFast's current published list
- If PayFast sends `CANCELLED` when a buyer cancels, `fail_order` releases the hold and the cart cannot be kept (E02-REQ-28) [worker/routes/payfast.js:151] — PLAUSIBLE; settle with a sandbox cancel
- After browser Back from PayFast the pay button may stay on "Redirecting to PayFast…" (bfcache) [src/views/EventCheckoutPage.jsx:322] — PLAUSIBLE; settle in Chrome and Safari
- The pgTAP files for this story have never been executed [supabase/tests/e02_checkout_test.sql] — settle with the CI `pgtap` job; no CI run exists for this branch

## Deferred from: code review (2026-12-29) of story-tax-invoice-for-every-payment-result.md

- Production embeds fonts through a path no test runs; parsing two TTFs per invoice may not fit the CPU limit for a batch of 20 [worker/pdf/fonts.js:10] — PLAUSIBLE; settle by rendering one invoice on staging
- `createSignedUrl` under the caller's session with the `storage.objects` policy is unproven [worker/routes/documents.js:46] — PLAUSIBLE; settle on staging (result file already lists it NOT VERIFIED)
