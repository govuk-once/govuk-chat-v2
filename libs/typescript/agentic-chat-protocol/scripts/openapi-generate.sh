#!/usr/bin/env bash

# Regenerates the OpenAPI document for each API version from the Zod
# schemas. Run it after changing a schema, and commit the result.

set -e

cd "$(dirname "${BASH_SOURCE[0]}")/.."

node src/openapi/generate.ts
scripts/format.sh >/dev/null
