#!/usr/bin/env bash

# Checks openapi.yaml is valid OpenAPI. The test suite checks it matches the
# Zod schemas it's generated from.

set -e

cd "$(dirname "${BASH_SOURCE[0]}")/.."

REDOCLY_TELEMETRY=off REDOCLY_SUPPRESS_UPDATE_NOTICE=true \
  pnpm exec redocly lint openapi.yaml
