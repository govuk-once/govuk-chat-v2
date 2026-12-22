#!/usr/bin/env bash

# Regenerates the types that record which schemas each API version registers.
# Run it after adding, removing or re-versioning a schema, and commit the
# result. In CI, it fails if the committed file is out of date.

set -e

cd "$(dirname "${BASH_SOURCE[0]}")/.."

generated=src/schemas/registered.generated.ts

node src/schema-types/generate.ts
# The formatter only checks in CI, but the generated file needs formatting
# there too, so it can be compared with the committed one.
CI= scripts/format.sh "$generated"

if [ -n "$CI" ] && [ -n "$(git status --porcelain -- "$generated")" ]; then
  git diff -- "$generated"
  echo "The schema types are out of date. Run" \
    "scripts/generate-schema-types.sh and commit the result."
  exit 1
fi
