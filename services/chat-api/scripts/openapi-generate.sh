#!/usr/bin/env bash

# Regenerates openapi.yaml from the API's Zod schemas. Run it after changing
# a request or response schema, and commit the result.

set -e

cd "$(dirname "${BASH_SOURCE[0]}")/.."

node src/openapi/generate.ts
