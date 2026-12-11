#!/usr/bin/env bash

# Deploys the environment's private config bucket, then uploads the private
# repo's prompts and guardrail topics at the commit private-config-version
# pins, or PRIVATE_CONFIG_VERSION overrides, so the rest of a deploy can read
# them. Uses the private repo's clone in GOVUK_CHAT_V2_PRIVATE_DIR, or
# govuk-chat-v2-private next to this repo by default. Pass --skip-credentials
# where AWS credentials come from somewhere other than the GDS CLI, or a caller
# has already checked them.

set -e

if [ "${1:-}" != "--skip-credentials" ]; then
  "$(dirname "${BASH_SOURCE[0]}")/check-dev-aws-credentials.sh" --quiet
fi

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PRIVATE_DIR="${GOVUK_CHAT_V2_PRIVATE_DIR:-$REPO_ROOT/../govuk-chat-v2-private}"
PRIVATE_CONFIG_VERSION="${PRIVATE_CONFIG_VERSION:-$(cat "$REPO_ROOT/private-config-version")}"
UPLOAD_SCRIPT="$PRIVATE_DIR/scripts/upload-private-config.sh"

if [ ! -x "$UPLOAD_SCRIPT" ]; then
  echo "No upload script at $UPLOAD_SCRIPT: clone govuk-chat-v2-private" \
    "next to this repo, or set GOVUK_CHAT_V2_PRIVATE_DIR to its clone" >&2
  exit 1
fi

echo "== Deploying the private config bucket =="

cd "$REPO_ROOT/cdk"

OUTPUTS_FILE="cdk-outputs/PrivateConfigStack.json"
CDK_VALIDATION=false pnpm exec cdk --app "pnpm bin/private-config-app.ts" \
  --output cdk.out/private-config deploy PrivateConfigStack \
  --require-approval never --outputs-file "$OUTPUTS_FILE"
BUCKET="$(jq -r '.[].BucketName' "$OUTPUTS_FILE")"

echo "== Uploading private config $PRIVATE_CONFIG_VERSION =="

"$UPLOAD_SCRIPT" "$BUCKET" "$PRIVATE_CONFIG_VERSION"
