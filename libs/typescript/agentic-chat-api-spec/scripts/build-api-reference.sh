#!/usr/bin/env bash

# Builds an API reference with Redoc for each version's OpenAPI document, at
# <version>/index.html in the directory given.

set -e

if [ -z "$1" ]; then
  echo "Usage: $0 <output-directory>" >&2
  exit 1
fi

mkdir -p "$1"
site="$(cd "$1" && pwd)"

cd "$(dirname "${BASH_SOURCE[0]}")/.."

for spec in openapi/v[0-9]*.yaml; do
  version="$(basename "$spec" .yaml)"
  pnpm exec redocly build-docs "$spec" --output "$site/$version/index.html"
done
