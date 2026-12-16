#!/usr/bin/env bash

# Builds an API reference for an OpenAPI document with Redoc and opens it in a
# browser. Builds the default version's document, or the file given.

set -e

cd "$(dirname "${BASH_SOURCE[0]}")/.."

page="$(mktemp -d)/api-reference.html"
pnpm exec redocly build-docs "${1:-openapi/default.yaml}" --output "$page"

if command -v open >/dev/null; then
  open "$page"
else
  xdg-open "$page"
fi
