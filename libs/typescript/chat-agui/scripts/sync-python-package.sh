#!/usr/bin/env bash

# Syncs libs/python/chat-agui with this library: exports the schemas of the
# invoke events the agent sends as JSON Schema files, which it validates
# events with, and the versions it lists.
#
# With --check it changes nothing, and fails if the two are out of sync.

set -e

cd "$(dirname "${BASH_SOURCE[0]}")/.."

PYTHON_LIBRARY="$(cd ../../python/chat-agui && pwd)"
PYTHON_PACKAGE="$PYTHON_LIBRARY/src/chat_agui"

generate_into() {
  node bin/sync-python-package.ts "$1"

  # Format what's exported as the Python library's checks expect, so they
  # leave it alone
  pnpm exec prettier --write "$1/generated_schemas" --log-level warn
  uv run --directory "$PYTHON_LIBRARY" ruff format --quiet "$1/versions.py"
}

check() {
  EXPECTED="$(mktemp -d)"
  trap 'rm -rf "$EXPECTED"' EXIT
  generate_into "$EXPECTED"

  local in_sync=true
  for generated in generated_schemas versions.py; do
    diff -ru "$PYTHON_PACKAGE/$generated" "$EXPECTED/$generated" || in_sync=false
  done

  if [ "$in_sync" = false ]; then
    echo "libs/python/chat-agui is out of sync with its source data. Run" \
      "libs/typescript/chat-agui/scripts/sync-python-package.sh" >&2
    return 1
  fi
}

case "${1:-}" in
  "") generate_into "$PYTHON_PACKAGE" ;;
  --check) check ;;
  *)
    echo "Usage: $0 [--check]" >&2
    exit 1
    ;;
esac
