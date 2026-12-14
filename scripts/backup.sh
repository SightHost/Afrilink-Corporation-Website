#!/usr/bin/env bash
# Encrypted backup of the production Supabase project to Cloudflare R2
# (AD-28; F0-REQ-23, F0-REQ-24, INV-16). Runbook: docs/BACKUPS.md.
#
# Dumps roles, schema and data with `supabase db dump` over the session pooler,
# reads production's last applied migration, copies the private `documents`
# bucket byte for byte (failing if any `documents` row in the dump was not
# copied), writes manifest.json,
# then tars, age-encrypts and uploads one object to
#   s3://afrilink-portal-backups/<nightly|post-event>/afrilink-portal-<UTC>-<kind>.tar.gz.age
# Read-only against production: dumps and storage downloads, nothing else.
#
# Usage: bash scripts/backup.sh nightly|pre-migration|post-event
# Runs from .github/workflows/backup.yml and, as `pre-migration`, from the
# `deploy-production` job in .github/workflows/ci.yml. Needs Docker (the CLI
# runs pg_dump in a container), Node with `npm ci` done, the AWS CLI and psql
# (installed if missing).
#
# Required environment:
#   SUPABASE_DB_URL        production session pooler connection string (IPv4)
#   SUPABASE_URL           production project URL
#   SUPABASE_SECRET_KEY    production secret key (storage download)
#   BACKUP_AGE_RECIPIENT   age public key(s), space-separated (age1...)
#   R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY
#
# Plaintext lives only in $RUNNER_TEMP/afrilink-backup and is deleted on exit.

set -euo pipefail

BUCKET="afrilink-portal-backups"
KIND="${1:-}"
case "$KIND" in
  nightly | pre-migration | post-event) ;;
  *)
    echo "usage: bash scripts/backup.sh nightly|pre-migration|post-event" >&2
    exit 2
    ;;
esac

missing=()
for name in SUPABASE_DB_URL SUPABASE_URL SUPABASE_SECRET_KEY BACKUP_AGE_RECIPIENT \
  R2_ACCOUNT_ID R2_ACCESS_KEY_ID R2_SECRET_ACCESS_KEY; do
  if [ -z "${!name:-}" ]; then missing+=("$name"); fi
done
if [ "${#missing[@]}" -gt 0 ]; then
  echo "::error::Backup cannot run. Missing settings: ${missing[*]}. See docs/BACKUPS.md (Setup)." >&2
  exit 1
fi

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

WORK="${RUNNER_TEMP:-${TMPDIR:-/tmp}}/afrilink-backup"
ARCHIVE="$WORK/archive"
OUT="$WORK/backup.tar.gz.age"
rm -rf "$WORK"
mkdir -p "$ARCHIVE/documents"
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
  echo "::error::The AWS CLI (v2) is not installed; it uploads to R2." >&2
  exit 1
fi

CREATED_AT="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
GIT_SHA="${GITHUB_SHA:-$(git rev-parse HEAD 2>/dev/null || echo unknown)}"
KEY="$(node scripts/backup-manifest.mjs key "$KIND" "$CREATED_AT")"

step "Dumping roles"
npx supabase db dump --remote="$SUPABASE_DB_URL" --role-only -f "$ARCHIVE/roles.sql"
step "Dumping schema"
npx supabase db dump --remote="$SUPABASE_DB_URL" -f "$ARCHIVE/schema.sql"
step "Dumping data"
npx supabase db dump --remote="$SUPABASE_DB_URL" --data-only --use-copy -f "$ARCHIVE/data.sql"

step "Reading production's migration level"
# Read-only; the restore drill applies newer migrations before running pgTAP.
# Before the first `supabase db push` there is no history table: report none.
MIGRATION_VERSION=""
HAS_HISTORY="$(psql "$SUPABASE_DB_URL" -X -A -t -v ON_ERROR_STOP=1 \
  -c "select to_regclass('supabase_migrations.schema_migrations') is not null")"
if [ "$HAS_HISTORY" = "t" ]; then
  MIGRATION_VERSION="$(psql "$SUPABASE_DB_URL" -X -A -t -v ON_ERROR_STOP=1 \
    -c "select coalesce(max(version),'') from supabase_migrations.schema_migrations")"
fi
echo "Last applied migration: ${MIGRATION_VERSION:-none}"

step "Copying the documents bucket"
node scripts/backup-documents.mjs "$ARCHIVE/documents" >"$WORK/documents.json"
cat "$WORK/documents.json"
# INV-16: every documents row in the dump must have its file (catches a wrong SUPABASE_URL)
node scripts/backup-manifest.mjs check-dump-docs "$ARCHIVE/data.sql" "$ARCHIVE/documents"

step "Writing the manifest"
node scripts/backup-manifest.mjs manifest "$KIND" "$CREATED_AT" "$GIT_SHA" \
  "$ARCHIVE/data.sql" "$WORK/documents.json" "$MIGRATION_VERSION" >"$ARCHIVE/manifest.json"

step "Encrypting"
recipients=()
for r in $BACKUP_AGE_RECIPIENT; do recipients+=(-r "$r"); done
tar -C "$ARCHIVE" -czf - roles.sql schema.sql data.sql manifest.json documents |
  age "${recipients[@]}" -o "$OUT"
rm -rf "$ARCHIVE"
SIZE="$(wc -c <"$OUT" | tr -d ' ')"

step "Uploading to R2"
export AWS_ACCESS_KEY_ID="$R2_ACCESS_KEY_ID"
export AWS_SECRET_ACCESS_KEY="$R2_SECRET_ACCESS_KEY"
export AWS_DEFAULT_REGION=auto
# R2 does not need the newer default checksum headers of AWS CLI 2.23+
export AWS_REQUEST_CHECKSUM_CALCULATION=when_required
export AWS_RESPONSE_CHECKSUM_VALIDATION=when_required
ENDPOINT="https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com"

aws s3 cp "$OUT" "s3://$BUCKET/$KEY" --endpoint-url "$ENDPOINT" --only-show-errors
REMOTE_SIZE="$(aws s3api head-object --bucket "$BUCKET" --key "$KEY" --endpoint-url "$ENDPOINT" \
  --query ContentLength --output text)"
if [ "$REMOTE_SIZE" != "$SIZE" ]; then
  echo "::error::Uploaded object is $REMOTE_SIZE bytes, local file is $SIZE bytes: $KEY" >&2
  exit 1
fi

echo "Backup uploaded: s3://$BUCKET/$KEY ($SIZE bytes)"
if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
  {
    echo "### Backup ($KIND)"
    echo ""
    echo "- Object: \`s3://$BUCKET/$KEY\`"
    echo "- Size: $SIZE bytes (encrypted)"
    echo "- Taken at: $CREATED_AT (UTC), commit \`$GIT_SHA\`"
  } >>"$GITHUB_STEP_SUMMARY"
fi
