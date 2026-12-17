#!/usr/bin/env bash

# Lints each version's OpenAPI spec, skipping default.yaml as it links to one
# of them.

set -e

cd "$(dirname "${BASH_SOURCE[0]}")/.."

pnpm exec redocly lint openapi/[0-9]*.yaml
