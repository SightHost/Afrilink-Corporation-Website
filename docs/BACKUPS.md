# Backups and restore — runbook

Production runs on the Supabase Free plan, which has no managed backups and no
point-in-time recovery (architecture AD-28). We take our own: an encrypted copy of the
whole database and of every issued tax invoice and credit note, stored in a private
Cloudflare R2 bucket.

## What runs when

| When | What | Where it goes | Kept |
|---|---|---|---|
| Every night at 00:30 UTC (02:30 SAST) | `Backups` workflow, job `backup`, kind `nightly` | `nightly/` | 30 days |
| Every production deploy, after approval and right before `supabase db push` | step "Back up production before migrating" in `ci.yml` `deploy-production`, kind `pre-migration` | `nightly/` | 30 days |
| By hand at the close of each sales day during the first sales week | `Backups` → Run workflow → action `backup`, kind `nightly` | `nightly/` | 30 days |
| By hand after each event closes | `Backups` → Run workflow → action `backup`, kind `post-event` | `post-event/` | 5 years (no expiry rule; delete by hand) |
| By hand, at least once before sales open and then monthly | `Backups` → Run workflow → action `restore` | — | — |

A failed backup fails the run. For the nightly schedule GitHub emails only the user who last
changed the `cron` line in `.github/workflows/backup.yml`, not necessarily the repository
owner. So the repository owner should make the commit that last touches the schedule (or
re-save it in a small commit of their own), and keep **Settings → Notifications → Actions →
failed workflows** turned on. If the pre-migration backup fails, the production migration
and deploy do not run.

**Check that the backup is recent.** This repository is public, and GitHub switches off
scheduled workflows in a public repository after 60 days with no repository activity. It
sends no failure email for that, and `nightly/` copies expire after 30 days, so a silent
stop would in time leave no nightly backup at all. Once a week, open **Actions → Backups**
and confirm the last scheduled run is from the past day. If GitHub shows "This scheduled
workflow is disabled", press **Enable workflow** and run a `nightly` backup by hand.

Each backup is one object in the bucket `afrilink-portal-backups`:

```
nightly/afrilink-portal-2026-12-14T00-30-05Z-nightly.tar.gz.age
nightly/afrilink-portal-2026-12-14T09-12-40Z-pre-migration.tar.gz.age
post-event/afrilink-portal-2027-03-20T16-00-00Z-post-event.tar.gz.age
```

The time in the name is UTC. Inside (after decryption) is a `.tar.gz` holding:

| File | Content |
|---|---|
| `roles.sql` | custom database roles (`supabase db dump --role-only`) |
| `schema.sql` | schema of `public` and other app schemas (`supabase db dump`) |
| `data.sql` | rows of the app tables and of `auth`, `storage` and `cron`; not `vault` or the migration history (`supabase db dump --data-only --use-copy`) |
| `documents/` | every file of the private `documents` bucket, byte for byte, same paths as in storage |
| `manifest.json` | kind, time, git commit, `migration_version` (production's last applied migration, read-only from `supabase_migrations.schema_migrations`), row count per table, documents summary (`bucket_present`, `files`, `bytes`; an empty or missing bucket gives `bucket_present: false`) |

The archive is encrypted with [age](https://age-encryption.org) to Afrilink's public key.
GitHub never holds the private key except in the `restore` environment (see below), and the
nightly job cannot decrypt what it wrote.

Scripts: `scripts/backup.sh`, `scripts/restore-drill.sh`, `scripts/r2-lifecycle.sh`,
helpers `scripts/backup-manifest.mjs` and `scripts/backup-documents.mjs`.

## Setup (once)

### 1. R2 bucket and API tokens

1. Cloudflare dashboard → **R2** → **Create bucket** → name `afrilink-portal-backups`,
   location automatic. Leave public access **off**.
2. Note the **Account ID** (R2 overview page, right side).
3. **R2 → Manage API tokens → Create API token**:
   - Permission **Object Read & Write**, scoped to `afrilink-portal-backups` only, no expiry
     or a long one. This is the token GitHub uses. Copy the **Access Key ID** and
     **Secret Access Key** (shown once).
4. For the lifecycle rule (step 4) create a second, short-lived token with **Admin Read &
   Write**, or set the rule in the dashboard instead.

### 2. age key pair

On a trusted computer (install age: `winget install FiloSottile.age`, `brew install age` or
`sudo apt install age`):

```bash
age-keygen -o afrilink-backups.agekey
```

It prints `Public key: age1…`. The public key goes to GitHub (it can only encrypt). The file
`afrilink-backups.agekey` holds the private key (`AGE-SECRET-KEY-1…`), which is the **only**
way to read a backup.

Where the private key lives (decide and write the names here):

- Primary: the company password manager, item "Afrilink portal backups age key", shared with
  `<OWNER NAME>` and `<SECOND PERSON>`.
- Offline: a printed copy (or USB stick) in `<SAFE / LOCATION>`.
- In GitHub only as the `restore` environment secret (step 3).

Delete the `.agekey` file from the computer once it is stored. Without the private key every
backup is unreadable; losing it means losing the backups.

To add a second key holder with their own key, put both public keys in
`BACKUP_AGE_RECIPIENT`, separated by a space. Either private key then decrypts.

### 3. GitHub settings

Repository → **Settings → Environments**:

| Environment | Settings |
|---|---|
| `backup` (new) | **Deployment branches**: `main` only. No required reviewers (the nightly run must not wait). Secrets `SUPABASE_DB_URL` (production session pooler connection string, IPv4), `SUPABASE_SECRET_KEY` (production secret key). Variable `SUPABASE_URL` (production project URL, `https://<project-ref>.supabase.co`) |
| `restore` (new) | **Deployment branches**: `main` only, and **Required reviewers** (it holds the key that decrypts every backup). Secret `BACKUP_AGE_IDENTITY`: the whole content of the `.agekey` file |
| `production` (exists) | Add variable `SUPABASE_URL` (same production project URL), for the pre-migration backup |

The R2 token can read and delete every backup, so keep it out of repository secrets (any
branch's workflow can read those). Add these two as **environment secrets** in each of
`backup`, `restore` and `production`:

| Secret | Value |
|---|---|
| `R2_ACCESS_KEY_ID` | Access Key ID of the Object Read & Write token |
| `R2_SECRET_ACCESS_KEY` | its Secret Access Key |

Repository → **Settings → Secrets and variables → Actions → Variables** (not secret):

| Variable | Value |
|---|---|
| `R2_ACCOUNT_ID` | Cloudflare account ID |
| `BACKUP_AGE_RECIPIENT` | the `age1…` public key (several separated by spaces) |

The workflows read `secrets.R2_…` the same way whether the secret is set on the environment
or the repository; the environment keeps it to approved jobs on `main`.

The scripts name every missing setting and stop, so a forgotten one shows up in the first
run's log.

### 4. Retention (lifecycle rule)

`nightly/` objects expire after 30 days; `post-event/` has no rule. Apply it once, in Git
Bash or any bash with the AWS CLI v2, using the Admin token from step 1:

```bash
R2_ACCOUNT_ID=<account id> R2_ACCESS_KEY_ID=<admin key id> R2_SECRET_ACCESS_KEY=<admin secret> \
  bash scripts/r2-lifecycle.sh
```

It prints the rule R2 now holds: one rule, prefix `nightly/`, `Expiration.Days = 30`,
incomplete uploads aborted after 1 day. Revoke the Admin token afterwards. (Dashboard
alternative: bucket → **Settings → Object lifecycle rules** → add the same rule.)

### 5. First run

**Actions → Backups → Run workflow** → action `backup`, kind `nightly`. The run summary shows
the object key and size. Then run the restore drill below once.

## Restore drill (F0-REQ-28)

**Actions → Backups → Run workflow** → action `restore`. Leave `key` empty for the newest
backup under `nightly/`, or paste a key (for example a `post-event/…` one).

The job downloads and decrypts the backup, starts a fresh Supabase local stack in Docker with
**no migrations**, restores `roles.sql`, `schema.sql`, `SET session_replication_role = replica`
and `data.sql` in one transaction, then:

1. compares every table's row count with `manifest.json` (it also prints the counts of
   `public.orders`, `public.tickets`, `public.invoices` and `public.credit_notes`, or "not in
   this backup" for tables that do not exist yet);
2. checks that every `storage.objects` row of the `documents` bucket has its file in the
   archive with the byte size the row records (`metadata->>'size'`), listing any missing or
   different file;
3. applies, in filename order, each `supabase/migrations/*.sql` newer than the backup's
   `migration_version`, one transaction per file, logging each. A backup taken before a
   deploy (for example the `pre-migration` copy, or while a production approval is pending)
   is behind `main`, and today's pgTAP suite tests today's schema. A backup without
   `migration_version` gets no migrations, and the log says so;
4. runs the pgTAP suite (`supabase/tests`) against the restored database.

The backup job itself also fails, before encrypting, when any `documents` row in its own
`data.sql` has no file in the copy (for example when `SUPABASE_URL` points at the wrong
project).

Any failure fails the run. A failed drill is an AD-28 trigger to move production to Supabase
Pro; investigate before the next sale.

## Full restore into a Supabase project (disaster recovery)

Use this when production is lost or damaged. Restore into a **new** project when possible,
then point the Worker at it; restoring over a live database overwrites newer data.

1. Get the backup (any machine with the AWS CLI and age):
   ```bash
   export AWS_ACCESS_KEY_ID=<R2 key id> AWS_SECRET_ACCESS_KEY=<R2 secret> AWS_DEFAULT_REGION=auto
   aws s3 ls s3://afrilink-portal-backups/nightly/ --endpoint-url https://<account id>.r2.cloudflarestorage.com
   aws s3 cp s3://afrilink-portal-backups/nightly/<name>.tar.gz.age . --endpoint-url https://<account id>.r2.cloudflarestorage.com
   age -d -i afrilink-backups.agekey -o backup.tar.gz <name>.tar.gz.age
   mkdir backup && tar -C backup -xzf backup.tar.gz
   ```
2. Create the new Supabase project (same region, Postgres major version 17), open
   **Connect → Session pooler** and copy the connection string.
3. Restore (Supabase's documented order; `psql` 15 or newer):
   ```bash
   psql "<session pooler connection string>" --single-transaction -v ON_ERROR_STOP=1 \
     -f backup/roles.sql -f backup/schema.sql \
     -c 'SET session_replication_role = replica' -f backup/data.sql
   ```
   The data includes `storage.buckets` and `storage.objects` rows for every bucket, but not the
   files. The backup holds files for the `documents` bucket only (step 4). Files of other
   buckets, such as `event-media` (event covers and galleries), are not in the backup: upload
   them again from their originals, with upsert, or their rows point at nothing.
4. Upload the files under `backup/documents/` into the new project's `documents` bucket with
   the same paths. Step 3 already restored their `storage.objects` rows, so a plain upload
   fails with "already exists": upload with **upsert**. From the repo root (after `npm ci`),
   with the new project's URL and secret key:
   ```bash
   SUPABASE_URL=<new project URL> SUPABASE_SECRET_KEY=<new secret key> node --input-type=module -e '
   import { createClient } from "@supabase/supabase-js";
   import { readdirSync, readFileSync } from "node:fs";
   import { join, relative, sep } from "node:path";
   const root = process.argv[1];
   const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY);
   for (const e of readdirSync(root, { recursive: true, withFileTypes: true })) {
     if (!e.isFile()) continue;
     const file = join(e.parentPath, e.name);
     const name = relative(root, file).split(sep).join("/");
     const { error } = await db.storage.from("documents")
       .upload(name, readFileSync(file), { upsert: true, contentType: "application/pdf" });
     if (error) throw new Error(`${name}: ${error.message}`);
     console.log("uploaded", name);
   }' backup/documents
   ```
   Check that a few invoices open.
5. Record the migration history so later `supabase db push` runs do not re-apply the
   baseline: `npx supabase migration repair --status applied <version> --remote="<connection string>"`
   for every file in `supabase/migrations/` up to the backup's `manifest.json`
   `migration_version`. Newer ones are then applied by the next `supabase db push`.
6. Update `SUPABASE_URL`, the publishable key and the secret key in `wrangler.jsonc` and the
   GitHub `production` and `backup` environments, then redeploy. Create new API keys in the
   new project; the old project's keys do not carry over.
7. Run the restore drill against the next nightly backup to confirm the new setup.

## Decrypting on a second machine

Any computer with age can read a backup if it has the private key. Copy the key from the
password manager into a file only you can read, decrypt, then delete the key file:

```bash
age -d -i afrilink-backups.agekey -o backup.tar.gz <name>.tar.gz.age
tar -tzf backup.tar.gz        # list the content
rm afrilink-backups.agekey
```

On Windows, `winget install FiloSottile.age` installs `age.exe`; the same commands work in
PowerShell or Git Bash. Decrypted backups hold personal data and tax records: keep them on an
encrypted disk and delete them when done.

## Post-event copy and the 5-year rule

After each event closes (final refunds done, last invoices issued), run **Backups → Run
workflow** → action `backup`, kind `post-event`. This copy has no expiry rule.

SARS requires records to be kept for 5 years. Put a calendar reminder **5 years after the
event date** to delete that event's `post-event/` object (R2 dashboard → bucket → object →
Delete, or `aws s3 rm`). Keep the object list in this table:

| Event | Object key | Delete after |
|---|---|---|
| _(none yet)_ | | |
