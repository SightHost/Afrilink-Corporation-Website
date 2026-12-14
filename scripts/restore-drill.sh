#!/usr/bin/env bash
# Backup restore drill (AD-28 gate 8; F0-REQ-28, INV-16). Runbook: docs/BACKUPS.md.
#
# Downloads one backup from R2 (the newest under nightly/ unless a key is
# given), decrypts it, and restores it into a fresh Supabase CLI local stack
# started with NO migrations, using Supabase's documented sequence:
#   psql --single-transaction roles.sql, schema.sql,
#        SET session_replication_role = replica, data.sql
# Then it checks that
#   - every table's row count matches manifest.json, and
#   - every storage.objects row of the `documents` bucket has its file in the
#     archive, with the byte size the row records,
# applies the repo's migrations newer than the backup's migration_version (so
# today's pgTAP suite matches the schema), and runs the pgTAP suite.
# Any failure exits non-zero.
#
# Usage: bash scripts/restore-drill.sh [object key]
# Needs Docker, Node with `npm ci` done, the AWS CLI, psql (installed if missing).
# It starts the local stack of this repo's project_id: stop your own local
# stack first (`npx supabase stop`) when running it on a workstation.
#
# Required environment:
#   BACKUP_AGE_IDENTITY    the age private key (AGE-SECRET-KEY-1...)
#   R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY
#
# Plaintext lives only in $RUNNER_TEMP/afrilink-restore and is deleted on exit.

set -euo pipefail

BUCKET="afrilink-portal-backups"
KEY="${1:-}"
DB_URL="${RESTORE_DB_URL:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}"
# Same exclusions as the CI pgtap job: only what the schema and tests need
EXCLUDE="realtime,imgproxy,mailpit,studio,edge-runtime,logflare,vector,supavisor,postgres-meta"

missing=()
for name in BACKUP_AGE_IDENTITY R2_ACCOUNT_ID R2_ACCESS_KEY_ID R2_SECRET_ACCESS_KEY; do
  if [ -z "${!name:-}" ]; then missing+=("$name"); fi
done
if [ "${#missing[@]}" -gt 0 ]; then
  echo "::error::Restore drill cannot run. Missing settings: ${missing[*]}. See docs/BACKUPS.md (Setup)." >&2
  exit 1
fi

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

WORK="${RUNNER_TEMP:-${TMPDIR:-/tmp}}/afrilink-restore"
X="$WORK/backup"
PROJECT="$WORK/project"
rm -rf "$WORK"
mkdir -p "$X" "$PROJECT/supabase/migrations"
chmod 700 "$WORK"
trap 'rm -rf "$WORK"' EXIT

step() { echo "==> $*"; }

if ! command -v age >/dev/null 2>&1; then
  step "Installing age"
  sudo apt-get update -qq
  sudo apt-get install -y -qq age
fi
if ! command -v psql >/dev/null 2>&1; then
  step "Installing psql"
  sudo apt-get update -qq
  sudo apt-get install -y -qq postgresql-client
fi
if ! command -v aws >/dev/null 2>&1; then
  echo "::error::The AWS CLI (v2) is not installed; it downloads from R2." >&2
  exit 1
fi

export AWS_ACCESS_KEY_ID="$R2_ACCESS_KEY_ID"
export AWS_SECRET_ACCESS_KEY="$R2_SECRET_ACCESS_KEY"
export AWS_DEFAULT_REGION=auto
export AWS_REQUEST_CHECKSUM_CALCULATION=when_required
export AWS_RESPONSE_CHECKSUM_VALIDATION=when_required
ENDPOINT="https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com"

if [ -z "$KEY" ]; then
  step "Finding the newest backup under nightly/"
  KEY="$(aws s3api list-objects-v2 --bucket "$BUCKET" --prefix nightly/ --endpoint-url "$ENDPOINT" \
    --query 'Contents[].Key' --output text | node scripts/backup-manifest.mjs latest)"
fi
echo "Restoring s3://$BUCKET/$KEY"

step "Downloading"
aws s3 cp "s3://$BUCKET/$KEY" "$WORK/backup.tar.gz.age" --endpoint-url "$ENDPOINT" --only-show-errors

step "Decrypting"
(
  umask 077
  printf '%s\n' "$BACKUP_AGE_IDENTITY" >"$WORK/identity.txt"
)
age -d -i "$WORK/identity.txt" -o "$WORK/backup.tar.gz" "$WORK/backup.tar.gz.age"
rm -f "$WORK/identity.txt" "$WORK/backup.tar.gz.age"
tar -C "$X" -xzf "$WORK/backup.tar.gz"
rm -f "$WORK/backup.tar.gz"
for f in roles.sql schema.sql data.sql manifest.json; do
  if [ ! -f "$X/$f" ]; then
    echo "::error::The backup has no $f" >&2
    exit 1
  fi
done
mkdir -p "$X/documents"
node scripts/backup-manifest.mjs describe "$X/manifest.json"

# A project with this repo's config and tests but no migrations, so the
# dump alone has to rebuild the database
cp supabase/config.jsonc "$PROJECT/supabase/config.jsonc"
cp -R supabase/tests "$PROJECT/supabase/tests"

step "Starting a fresh local Supabase stack (no migrations)"
npx supabase start --workdir "$PROJECT" -x "$EXCLUDE"

step "Restoring roles, schema and data"
psql "$DB_URL" -X -q --single-transaction -v ON_ERROR_STOP=1 \
  -f "$X/roles.sql" \
  -f "$X/schema.sql" \
  -c 'SET session_replication_role = replica' \
  -f "$X/data.sql"

step "Checking row counts against the manifest"
node scripts/backup-manifest.mjs counts-query "$X/manifest.json" >"$WORK/counts.sql"
psql "$DB_URL" -X -q -A -t -F $'\t' -v ON_ERROR_STOP=1 -f "$WORK/counts.sql" >"$WORK/actual.tsv"
node scripts/backup-manifest.mjs compare "$X/manifest.json" "$WORK/actual.tsv"

step "Checking every documents object is in the archive"
psql "$DB_URL" -X -q -A -t -F $'\t' -v ON_ERROR_STOP=1 \
  -c "select name, coalesce(metadata->>'size', '') from storage.objects where bucket_id = 'documents' order by name" \
  >"$WORK/document-objects.tsv"
node scripts/backup-manifest.mjs missing-docs "$WORK/document-objects.tsv" "$X/documents"

step "Applying migrations newer than the backup"
PENDING="$(node scripts/backup-manifest.mjs pending-migrations "$X/manifest.json" supabase/migrations)"
if [ -z "$PENDING" ]; then
  echo "No migrations to apply."
else
  while IFS= read -r migration; do
    echo "Applying $migration"
    psql "$DB_URL" -X -q --single-transaction -v ON_ERROR_STOP=1 -f "supabase/migrations/$migration"
  done <<<"$PENDING"
fi

step "Running the pgTAP suite against the restored database"
npx supabase test db --workdir "$PROJECT"

echo "Restore drill passed: $KEY"
if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
  {
    echo "### Restore drill passed"
    echo ""
    echo "- Object: \`s3://$BUCKET/$KEY\`"
    echo "- Row counts match the manifest; every \`documents\` object is in the archive with its recorded size; pgTAP passed."
  } >>"$GITHUB_STEP_SUMMARY"
fi
