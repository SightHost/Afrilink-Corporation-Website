#!/usr/bin/env bash
# Applies scripts/r2-lifecycle.json to the backup bucket (AD-28; F0-REQ-25):
# objects under nightly/ (nightly and pre-migration backups) expire after 30
# days; incomplete multipart uploads are aborted after 1 day; post-event/ has
# no rule, so post-event copies stay until deleted by hand (5-year SARS
# retention, see docs/BACKUPS.md). Prints the configuration R2 then reports.
#
# Usage: bash scripts/r2-lifecycle.sh
# Required environment: R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY
# (a token allowed to change bucket settings: R2 "Admin Read & Write").

set -euo pipefail

BUCKET="afrilink-portal-backups"

missing=()
for name in R2_ACCOUNT_ID R2_ACCESS_KEY_ID R2_SECRET_ACCESS_KEY; do
  if [ -z "${!name:-}" ]; then missing+=("$name"); fi
done
if [ "${#missing[@]}" -gt 0 ]; then
  echo "Missing settings: ${missing[*]}" >&2
  exit 1
fi
if ! command -v aws >/dev/null 2>&1; then
  echo "The AWS CLI (v2) is not installed." >&2
  exit 1
fi

# A relative file:// path works with the AWS CLI on Linux, macOS and Git Bash on Windows
cd "$(dirname "${BASH_SOURCE[0]}")"
export AWS_ACCESS_KEY_ID="$R2_ACCESS_KEY_ID"
export AWS_SECRET_ACCESS_KEY="$R2_SECRET_ACCESS_KEY"
export AWS_DEFAULT_REGION=auto
export AWS_REQUEST_CHECKSUM_CALCULATION=when_required
export AWS_RESPONSE_CHECKSUM_VALIDATION=when_required
ENDPOINT="https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com"

aws s3api put-bucket-lifecycle-configuration --bucket "$BUCKET" --endpoint-url "$ENDPOINT" \
  --lifecycle-configuration file://r2-lifecycle.json
echo "Lifecycle now on $BUCKET:"
aws s3api get-bucket-lifecycle-configuration --bucket "$BUCKET" --endpoint-url "$ENDPOINT"
