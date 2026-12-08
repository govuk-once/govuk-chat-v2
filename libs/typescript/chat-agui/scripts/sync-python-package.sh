#!/usr/bin/env bash

# Syncs libs/python/chat-agui with this library: exports the schemas of the
# invoke events the agent sends as JSON Schema files, which it validates
# events with, and the versions it lists

set -e

cd "$(dirname "${BASH_SOURCE[0]}")/.."

PYTHON_LIBRARY=../../python/chat-agui

node bin/sync-python-package.ts "$PYTHON_LIBRARY/src/chat_agui"

# Format what's exported as the Python library's checks expect, so they leave
# it alone
pnpm exec prettier --write "$PYTHON_LIBRARY/src/chat_agui/generated_schemas" --log-level warn
uv run --directory "$PYTHON_LIBRARY" ruff format src/chat_agui/versions.py
