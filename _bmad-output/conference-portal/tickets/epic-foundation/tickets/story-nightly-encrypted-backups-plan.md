---
title: 'Nightly encrypted backups restore cleanly'
type: feature
ticket: '8'
created: '2026-12-14'
status: built
baseline_revision: 'baab05e36f5aec00cedcbc93464ffe1c4b4ce557'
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

**Traces:** F0-REQ-23, F0-REQ-24, F0-REQ-25, F0-REQ-28, INV-16

**Problem:** Production runs on Supabase Free (AD-28): no managed backups, no point-in-time recovery. Paid orders and issued tax documents could be lost, and nothing proves a backup restores.

**Approach:** `.github/workflows/backup.yml` dumps production (roles, schema, data) with `supabase db dump` over the IPv4 session pooler, copies the private `documents` bucket, tars and `age`-encrypts the lot to a public key, and uploads it to the private R2 bucket `afrilink-portal-backups` (`nightly/` or `post-event/` prefix) with the S3-compatible API. The same backup script runs in `ci.yml` right before the production `supabase db push`. A manual restore job decrypts the latest backup into the Supabase CLI local stack, runs the pgTAP suite and a row/document count check. A lifecycle script and a runbook cover R2 retention, keys and restore.

## Boundaries & Constraints

**Always:** INV-16 — backups carry issued documents byte-for-byte; the restore check fails if any `storage.objects` row of the `documents` bucket has no file in the archive. The backup job only reads production (dump + storage download; no writes, no `db push`). Any failed step fails the run (`set -euo pipefail`; GitHub then emails the owner, F0-REQ-24). Plaintext dumps live only under `$RUNNER_TEMP` and are deleted in an `always()` step. Shell is bash on `ubuntu-latest`. Supabase CLI 3.6 syntax: `--remote="$URL"` with `=`. Helpers are Node built-ins only (plus `@supabase/supabase-js`, already a dependency) and tested with `node --test`.

**Never:** Do not touch `src/`, `_bmad/`, `worker/`, `wrangler.jsonc`. No new npm dependencies; no `package.json` change (tests go in `scripts/*.test.mjs`, which `npm run test:guards` already runs). No real keys, account ids or URLs invented — named placeholders only. Do not expire `post-event/`. Outbox, heartbeat and keep-alive (story 1.7) are out of scope. Never `git add -A`; never push.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| F0-REQ-23 | Nightly | cron, secrets set | `nightly/afrilink-portal-<YYYY-MM-DDTHH-MM-SSZ>-nightly.tar.gz.age` in R2; log prints key and size | — |
| F0-REQ-23 | Pre-migration | `deploy-production` approved | backup `…-pre-migration` uploaded before `supabase db push` | backup fails → push and deploy never run |
| F0-REQ-25 | Post-event | dispatch `kind=post-event` | object under `post-event/` | — |
| F0-REQ-23 | No documents bucket | bucket missing or empty | archive has empty `documents/`; manifest `documents.bucket_present=false`; run succeeds | other storage errors fail the run |
| F0-REQ-24 | Bad secret | wrong DB password / missing secret | run fails naming the missing variable or the failing command | owner notified by GitHub |
| F0-REQ-28 | Restore | dispatch `action=restore` (optional `key`, default latest under `nightly/`) | decrypt, restore, `supabase test db` passes, counts match | no object found / decrypt fails / any mismatch → fail |
| INV-16 | Missing document | DB references a `documents` object absent from archive | restore check fails, listing the names | — |
| F0-REQ-28 | Table not there yet | no `public.invoices` / `public.credit_notes` | check prints "not in this backup" and passes | — |

</intent-contract>

## Code Map

- `.github/workflows/ci.yml` -- `deploy-production` job: env holds `SUPABASE_DB_URL`, `SUPABASE_SECRET_KEY`; insert the pre-migration backup step before "Apply migrations to production". Keep everything else.
- `.github/workflows/ci.yml` `pgtap` job -- reuse its `npx supabase start -x realtime,imgproxy,mailpit,studio,edge-runtime,logflare,vector,supavisor,postgres-meta` exclusion list.
- `supabase/tests/baseline_schema_test.sql` -- pgTAP suite (own transaction, rolls back; checks `event-media` bucket and `expire-unpaid-orders` cron job, so the restore must bring `storage` and `cron` data).
- `supabase/config.jsonc` -- seed enabled with `./seed.sql` (file absent). Local DB `postgresql://postgres:postgres@127.0.0.1:54322/postgres`.
- `scripts/*.test.mjs` -- picked up by `npm run test:guards` (`node --test "scripts/*.test.mjs"`) and the CI `guards` job.
- `docs/EVENTS_SETUP.md` Step 7 -- environments/secrets table; link the runbook.
- `supabase db dump --dry-run` (CLI 3.6): role dump skips reserved roles; schema dump excludes `auth|storage|cron|…`; data dump (`--data-only --use-copy`) includes `auth`, `storage`, `cron` data and starts with `SET session_replication_role = replica`.

## Tasks & Acceptance

**Execution:**
- [x] `scripts/backup-manifest.mjs` -- pure helpers + small CLI: `countCopyRows(sql)` (rows per `COPY "s"."t" … FROM stdin;` block up to `\.`), `buildManifest(...)`, `countsQuery(counts)` (SQL returning `table\tcount` for each counted table), `compareCounts(expected, actualTsv)`, `missingDocuments(objectNames, fileList)`, `objectKey(kind, date)` / prefix mapping (`nightly`, `pre-migration` → `nightly/`; `post-event` → `post-event/`), `pickLatestKey(keys)`.
- [x] `scripts/backup-documents.mjs` -- download every object of bucket `documents` (recursive `list`, paged) to a directory with supabase-js and the secret key; missing bucket → empty dir + `{bucket_present:false}`; prints JSON summary. Storage client injectable for tests.
- [x] `scripts/backup-manifest.test.mjs`, `scripts/backup-documents.test.mjs` -- node:test for every helper and matrix row that is unit-testable (COPY parsing incl. empty table and escaped newlines, key naming, latest pick, mismatch, missing doc, absent invoice tables, missing bucket, nested folders, paging, other storage error).
- [x] `scripts/backup.sh <kind>` -- check required env (`SUPABASE_DB_URL`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `BACKUP_AGE_RECIPIENT`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`); install `age` if missing; `npx supabase db dump` ×3 (roles, schema, data `--use-copy`); copy documents; manifest; `tar | age -r` → `aws s3 cp` to `s3://afrilink-portal-backups/<key>` at `https://$R2_ACCOUNT_ID.r2.cloudflarestorage.com`; `head-object` to confirm; write key to `$GITHUB_STEP_SUMMARY` when set; trap removes the work dir.
- [x] `scripts/restore-drill.sh [key]` -- resolve key (latest under `nightly/` unless given), download, `age -d -i` from `BACKUP_AGE_IDENTITY`, untar; empty `supabase/migrations` and start the local stack; `psql --single-transaction -v ON_ERROR_STOP=1` roles, schema, `SET session_replication_role = replica`, data; `npx supabase test db`; counts and document check via `backup-manifest.mjs`; prints a summary.
- [x] `.github/workflows/backup.yml` -- `schedule` (nightly), `workflow_dispatch` (inputs `action` backup|restore, `kind` nightly|post-event, `key`), `workflow_call` (input `kind`). Job `backup` (environment `backup`) and job `restore` (environment `restore`, dispatch only). `concurrency` per workflow+action, no cancel. `permissions: contents: read`.
- [x] `.github/workflows/ci.yml` -- in `deploy-production`, add R2/age env and `SUPABASE_URL` (environment variable), and a "Back up production before migrating" step running `scripts/backup.sh pre-migration` before `supabase db push`.
- [x] `scripts/r2-lifecycle.json` + `scripts/r2-lifecycle.sh` -- one rule: prefix `nightly/` expires after 30 days, abort incomplete multipart after 1 day; nothing for `post-event/`. Script applies with `aws s3api put-bucket-lifecycle-configuration` and prints the result of `get-bucket-lifecycle-configuration`.
- [x] `docs/BACKUPS.md` -- runbook: what runs when, human setup (R2 bucket + API token, age key pair, GitHub environments/secrets/variables with exact names, lifecycle), where the private key lives offline, restore drill, manual full restore, decrypting on a second machine, post-event copy and 5-year deletion reminder. Link from `docs/EVENTS_SETUP.md` Step 7.

**Acceptance Criteria:**
- F0-REQ-23: WHEN the nightly schedule fires, the backup job shall upload one age-encrypted object named by UTC date under `nightly/`.
- F0-REQ-24: IF any backup or restore step fails, THEN the workflow run shall end failed.
- F0-REQ-25: WHEN `scripts/r2-lifecycle.sh` has run, the bucket's lifecycle shall list a 30-day expiry on `nightly/` and no rule on `post-event/`.
- F0-REQ-28: WHEN the restore job is dispatched, it shall restore the latest backup into a fresh local stack, run the pgTAP suite and fail on any count or document mismatch.
- INV-16: WHEN the production migration job runs, a backup shall complete before `supabase db push` starts.

## Implementation Notes

- Empty or missing `documents` bucket: both report `bucket_present: false` (as the I/O matrix says) with an empty `documents/`, and the run succeeds. The backup also fails before encrypting if any `documents` row in its own `data.sql` was not copied.
- The manifest records `migration_version` (production's last applied migration, read-only). The restore drill applies repo migrations newer than it, one transaction per file, before pgTAP, so an older backup is tested against today's suite. The document check also compares each file's byte size with `storage.objects.metadata->>'size'`.
- R2 keys belong in environment secrets (`backup`, `restore`, `production`), and `restore` is limited to `main` with required reviewers (runbook).
- Restore drill does not touch the repo's `supabase/migrations`: it copies `supabase/config.jsonc` and `supabase/tests` into `$RUNNER_TEMP/afrilink-restore/project` with an empty `migrations/` and runs the CLI with `--workdir` (same `project_id`, so the workflow's `npx supabase stop --no-backup` from the repo root stops it). Safer for anyone running it on a workstation.
- Count and document checks run before `supabase test db` (pgTAP rolls back, but the local pg_cron keeps writing `cron.job_run_details`); that table may grow, never shrink (`GROWING_TABLES`). The drill always reports `public.orders`, `public.tickets`, `public.invoices`, `public.credit_notes` (absent → "not in this backup").
- Extra CLI subcommand `describe` (one-line manifest summary) to keep shell free of inline JS (shellcheck SC2016).
- `BACKUP_AGE_RECIPIENT` accepts several space-separated public keys.
- Upload is verified by `head-object` ContentLength equal to the local encrypted size. AWS CLI checksum env (`when_required`) set for R2.
- `.gitattributes`: `*.sh text eol=lf` so Windows checkouts keep the bash scripts runnable.
- Verified: `npm run test:guards` 38/38; `@action-validator/cli` on backup.yml and ci.yml (exit 0, negative control fails); `bash -n` and shellcheck 0.12 clean on all three scripts; `npm run lint` 0 errors; env-missing smoke runs of each script. Not run: dump, upload, restore, pgTAP-on-restore (no Docker/R2/Supabase here).

## Plan Change Log

### 2026-12-14 — Review pass 1
- Trigger: review found the restore drill runs today's pgTAP suite against a backup at an older production schema (false F0-REQ-28 failures right after each deploy).
- Amended: backups record production's applied migration level (`migration_version`, read-only query; none before the first `db push`); the drill applies repo migrations newer than it, one transaction each, after the count/document checks and before pgTAP. Backup also fails if a `documents` row in `data.sql` has no copied file; restore compares byte sizes.
- Known-bad state avoided: a healthy backup reported as a failed drill (an AD-28 "move to Pro" trigger); a backup silently missing issued documents.
- KEEP: everything else of the first implementation. Applied as targeted fixes by the same implementer instead of a revert and re-derivation, since the rest of the code was unaffected.

## Review Triage Log

### 2026-12-14 — Review pass
- verdicts: 9 findings — high 0, medium 4, low 5, false 0, maybe-false 0
- findings:
  - `[medium]` `[bad_plan]` Restore drill tests an older-schema backup with the current pgTAP suite — amended plan (change log entry 1): `migration_version` in manifest, drill applies newer migrations before pgTAP; `pendingMigrations` tested. Follow-up fix by orchestrator: the version query first checks `to_regclass`, so the first production deploy (no history table yet) is not blocked.
  - `[medium]` `[patch]` INV-16 restore check proves presence, not unaltered bytes — `missing-docs` now compares each file's size with `storage.objects.metadata->>'size'`; tested. (The plan AC's INV-16 wording is a plan-file trace only; no code defect.)
  - `[medium]` `[patch]` Backup with missing documents (e.g. wrong `SUPABASE_URL`) uploads as success — `check-dump-docs` fails the backup when a `documents` row in `data.sql` has no copied file; tested.
  - `[low]` `[patch]` Empty bucket reported `bucket_present: true`, contrary to the matrix — now `false`; test updated.
  - `[medium]` `[patch]` `restore` environment (age private key) not branch-restricted; R2 keys repository-wide — runbook now restricts `restore` to `main` with required reviewers and moves R2 keys to `backup`/`restore`/`production` environment secrets; header comments updated.
  - `[low]` `[patch]` Scheduled-failure email goes to the last editor of the cron line, not necessarily the owner — runbook says the owner should make/re-save that commit and keep Actions notifications on.
  - `[low]` `[patch]` Runbook omits the first-sales-week end-of-day manual backups (arch spine Operations) — row added.
  - `[low]` `[patch]` Full-restore step 4 re-upload conflicts with restored `storage.objects` rows — now uploads with supabase-js `upsert: true`; `migration repair` limited to `migration_version`.
  - `[low]` `[reject]` `data.sql` read whole into memory — only bites near V8's ~512 MiB string cap, far above the Free-plan database today; streaming would change the helper API. Noted under residual risks.

## Design Notes

- Secrets: nightly runs cannot use the `production` environment (its required reviewers would hold every night's run). Environment `backup` (deployment branch `main`) holds `SUPABASE_DB_URL`, `SUPABASE_SECRET_KEY` secrets and `SUPABASE_URL` variable for production. Environment `restore` holds `BACKUP_AGE_IDENTITY`. Repository level: secrets `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`; variables `R2_ACCOUNT_ID`, `BACKUP_AGE_RECIPIENT`. `production` environment gains variable `SUPABASE_URL`.
- The pre-migration backup is a step inside `deploy-production`, not a called job, so it runs after the approval and immediately before the push. `workflow_call` stays available for other callers.
- Pre-migration copies go to `nightly/` (they expire with nightly ones); only `post-event` is kept long term.
- Restore uses Supabase's documented roles → schema → data psql sequence into a stack started with no migrations, so it proves the dump alone rebuilds the database.
- Archive layout: `roles.sql`, `schema.sql`, `data.sql`, `documents/<object path>`, `manifest.json` (`kind`, `created_at`, `git_sha`, `counts` from `data.sql`, `documents` summary).

## Verification

**Commands:**
- `npm run test:guards` -- expected: all node:test files pass, including the new backup tests
- `npx --yes @action-validator/cli .github/workflows/backup.yml` and `… ci.yml` (or actionlint, else a YAML parse) -- expected: valid
- `bash -n scripts/backup.sh scripts/restore-drill.sh scripts/r2-lifecycle.sh` -- expected: no syntax errors; `shellcheck` if obtainable
- `npm run lint` -- expected: 0 errors

**Manual checks (if no CLI):**
- No Docker, R2 or Supabase accounts here: the dump, upload, restore and pgTAP-on-restore paths are reviewed by reading; the first real run is the owner's.

## Auto Run Result

Status: built

**Summary:** `.github/workflows/backup.yml` backs up production nightly (00:30 UTC), on dispatch (`kind` nightly|post-event) and via `workflow_call`: three `supabase db dump`s over the session pooler, a byte-checked copy of the `documents` bucket (missing bucket tolerated), a manifest (row counts, migration level), tar → `age` → R2 `afrilink-portal-backups` under `nightly/` or `post-event/`, upload size confirmed. `ci.yml` `deploy-production` runs the same `scripts/backup.sh pre-migration` right before `supabase db push`. A dispatch-only restore job decrypts the latest (or a named) backup into a fresh migration-less local stack, checks row counts and every `documents` file (presence + size), applies newer migrations, and runs the pgTAP suite. Lifecycle rule script (30 days on `nightly/`, nothing on `post-event/`) and runbook `docs/BACKUPS.md`.

**Files:** `.github/workflows/backup.yml` (new workflow); `.github/workflows/ci.yml` (pre-migration backup step, env, cleanup); `scripts/backup.sh`, `scripts/restore-drill.sh` (bash drivers); `scripts/backup-manifest.mjs`, `scripts/backup-documents.mjs` (+ `.test.mjs`) (helpers, node:test); `scripts/r2-lifecycle.json`, `scripts/r2-lifecycle.sh` (retention); `docs/BACKUPS.md` (runbook); `docs/EVENTS_SETUP.md` (Step 7 link and settings); `.gitattributes` (`*.sh eol=lf`).

**Review:** 8 patched/amended (4 medium, 4 low), 0 deferred, 1 rejected (low: whole-file read of `data.sql`, not reachable at current size).

**Follow-up review recommended:** true — two or more medium entries were patched; the unverified risk is the restore path itself (hosted `auth`/`storage`/`cron` data loaded into the CLI's local images, and the migration-level/pending-migration step), which has never run against Docker or a real dump.

**Verification:** `npm run test:guards` 42/42 pass; `bash -n` clean on the three scripts (shellcheck clean per implementer); `@action-validator/cli` valid for `backup.yml` and `ci.yml`; `oxlint scripts` clean. Not run: any dump, upload, decrypt, restore or pgTAP-on-restore (no Docker, R2 or Supabase accounts here).

**Residual risks:** first real restore may hit version differences between hosted and local internal schemas; every production deploy fails at the backup step until the backup settings exist; `data.sql` is read whole by the manifest helper (fine until hundreds of MB); open question of who holds the age private key remains Afrilink's.

## Code Review

### 2026-12-29

> **Code review complete.** 1 `decision-needed`, 4 `patch`, 3 `defer`, 0 rejected.

Level: medium (two-pass reviewers, 7 slices), mode change / sharded, cleanroom checkout of the story commit; every finding re-checked against the live tree at 6f33a87.

- [ ] [Review][Patch] (decided 2026-12-29: rebuild the schema by replaying the repo migrations up to the manifest's `migration_version`, then load data) The backup cannot rebuild objects in the `auth` and `storage` schemas — `supabase db dump` excludes those schemas from `schema.sql` [scripts/backup.sh:85]. HEAD migrations create trigger `auth_users_sync_delegate_link` on `auth.users` [supabase/migrations/20261215010000_e01_delegates.sql:305] and a read policy on `storage.objects` [supabase/migrations/20261217000000_e02_documents.sql:171]. A restore comes up without delegate linking and without the storage read policy, and the drill's pgTAP step should fail (F0-REQ-28). Options: (1) restore the schema by replaying the repo migrations up to the manifest's `migration_version`, then load data; (2) keep `schema.sql` and add a second dump of project-owned triggers and policies in `auth` and `storage`; (3) keep a hand-maintained cross-schema SQL file that the drill and runbook apply. Recommended: 1 — migrations are the source of truth and need no second list to maintain.
- [ ] [Review][Patch] Backup-time document check compares object names only, so a `SUPABASE_URL` that points at another project with the same paths passes; compare sizes from `storage.objects.metadata`, which the dump already holds (INV-16) [scripts/backup-manifest.mjs:359]
- [x] [Review][Patch] (applied 2026-12-29, uncommitted) `BACKUP_AGE_IDENTITY` and the R2 keys are set at job level in the `restore` job, so `npm ci` install scripts can read the key that decrypts every backup; scope them to the restore step [.github/workflows/backup.yml:97]
- [x] [Review][Patch] (applied 2026-12-29, uncommitted) Runbook restores `storage.objects` rows for every bucket but files only for `documents`; it does not say `event-media` files must be re-uploaded, and `data.sql` "all rows" overstates (vault and migration history are excluded) [docs/BACKUPS.md:191]
- [x] [Review][Patch] (applied 2026-12-29, uncommitted) The repository is public, so GitHub disables the nightly `schedule` after 60 days without activity and sends no failure email; with the 30-day expiry every nightly copy would then be lost; add a "backup is recent" check to the runbook and correct the comment about who is emailed [.github/workflows/backup.yml:13]
- [x] [Review][Defer] Roles, schema and data are three separate dumps and the nightly run is not serialised with `deploy-production`; a migration between dumps gives a backup that uploads but does not restore [scripts/backup.sh:83] — deferred: PLAUSIBLE (narrow window); a shared concurrency group with deploy-production removes it
- [x] [Review][Defer] `npx supabase stop --no-backup` runs after the drill's EXIT trap deleted the `--workdir` project; a non-zero exit would turn a passed drill red [.github/workflows/backup.yml:112] — deferred: PLAUSIBLE; settle on one real restore run
- [x] [Review][Defer] Loading hosted `auth`, `storage` and `cron` rows into the local stack, with exact row-count equality, has never been run [scripts/restore-drill.sh:117] — deferred: PLAUSIBLE; settle with one real drill (plan lists this as a residual risk)
