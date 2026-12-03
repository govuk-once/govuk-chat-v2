#!/usr/bin/env bash

# Aims to install all the development dependencies for the project and
# can be run on local machines and within sandboxes
#
# Usage: install-dependencies.sh [--reinstall]
#   --reinstall  reinstall every tool and dependency, even those already
#                installed

set -euo pipefail

mise_reinstall_flag=""
uv_reinstall_flag=""
pnpm_reinstall_flag=""

for arg in "$@"; do
  case "$arg" in
    --reinstall)
      mise_reinstall_flag="--force"
      uv_reinstall_flag="--reinstall"
      pnpm_reinstall_flag="--force"
      ;;
    *)
      echo "Error: unknown argument '$arg'" >&2
      echo "Usage: $0 [--reinstall]" >&2
      exit 1
      ;;
  esac
done

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "== Installing tools with mise =="
if ! command -v mise >/dev/null 2>&1; then
    echo "Error: 'mise' is not installed, go to https://mise.jdx.dev/getting-started.html to install" >&2
    exit 1
fi

mise trust "${ROOT_DIR}/mise.toml"
mise install $mise_reinstall_flag

echo "== Checking mise is activated =="
mise_dir="${MISE_DATA_DIR:-$HOME/.local/share/mise}"
if [[ ":$PATH:" != *":$mise_dir/"* ]]; then
    echo "Error: Mise executables not in your PATH, go to https://mise.jdx.dev/getting-started.html for activation instructions"
    exit 1
fi

echo "== Installing uv python dependencies =="
uv sync --all-packages --dev $uv_reinstall_flag

echo "== Installing pnpm dependencies =="
pnpm install $pnpm_reinstall_flag

echo "== Installing Playwright's Chromium =="
pnpm --filter @govuk-chat-v2/cloud-tests exec playwright install chromium $pnpm_reinstall_flag

echo "== Checking Playwright's system dependencies =="
if ! pnpm --filter @govuk-chat-v2/cloud-tests exec playwright install-deps --dry-run chromium >/dev/null; then
    echo "== Installing Playwright's system dependencies =="
    pnpm --filter @govuk-chat-v2/cloud-tests exec playwright install-deps chromium
fi
