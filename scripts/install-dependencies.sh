#!/usr/bin/env bash

# Aims to install all the development dependencies for the project and
# can be run on local machines and within sandboxes

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "== Installing tools with mise =="
if ! command -v mise >/dev/null 2>&1; then
    echo "Error: 'mise' is not installed, go to https://mise.jdx.dev/getting-started.html to install" >&2
    exit 1
fi

mise trust "${ROOT_DIR}/mise.toml"
mise install

echo "== Checking mise is activated =="
mise_dir="${MISE_DATA_DIR:-$HOME/.local/share/mise}"
if [[ ":$PATH:" != *":$mise_dir/"* ]]; then
    echo "Error: Mise executables not in your PATH, go to https://mise.jdx.dev/getting-started.html for activation instructions"
    exit 1
fi

echo "== Installing uv python dependencies =="
uv sync --all-packages --dev

echo "== Installing pnpm dependencies =="
pnpm install

echo "== Installing Playwright's Chromium =="
pnpm --filter @govuk-chat-v2/cloud-tests exec playwright install chromium
