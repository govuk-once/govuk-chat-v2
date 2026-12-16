#!/usr/bin/env bash

# Regenerates the OpenAPI spec for each API version. Run it after changing a
# schema or endpoint, and commit the result. In CI, it fails if the committed
# specs are out of date.

set -e

cd "$(dirname "${BASH_SOURCE[0]}")/.."

node src/openapi/generate.ts
echo "OpenAPI specs generated, now formatting"
# The formatter only checks in CI, but generated specs need formatting there
# too, so they can be compared with the committed ones.
CI= scripts/format.sh openapi

if [ -n "$CI" ] && [ -n "$(git status --porcelain -- openapi)" ]; then
  git status --short -- openapi
  echo "The OpenAPI specs are out of date. Run" \
    "scripts/generate-openapi-specs.sh and commit the result."
  exit 1
fi
