#!/usr/bin/env bash
set -e

# Runs every linter for the package. CI runs the individual `lint-*.sh`
# scripts as separate jobs, so each reports on its own.
cd "$(dirname "${BASH_SOURCE[0]}")"

echo "== ESLint =="
./lint-eslint.sh

echo "== Redocly =="
./lint-openapi-specs.sh
