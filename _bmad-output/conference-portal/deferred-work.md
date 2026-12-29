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
