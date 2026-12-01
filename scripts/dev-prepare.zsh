#!/usr/bin/env zsh

# This script has to be run as source so it can set up env vars for the
# current shell
#
# The reason it has loads of `return 1` is so that if it hits an error it can
# stop processing.
if [[ "${ZSH_EVAL_CONTEXT}" == "toplevel" ]]; then
    echo "Error: This script must be sourced, not executed" >&2
    echo "Use: source ${(%):-%x}" >&2
    exit 1
fi

# Find project root directory with cryptic ZSH parameter expansion
ROOT_DIR="${${(%):-%x}:A:h:h}"
CURRENT_DIR="$(pwd)"

if test "$CURRENT_DIR" != "$ROOT_DIR"; then
    echo "== Changing directory to ${ROOT_DIR}"
    cd $ROOT_DIR
fi

echo "== Checking GitHub Authentication =="
if [[ -z "${GITHUB_TOKEN}" ]]; then
    if command -v gh >/dev/null 2>&1; then
        if ! gh auth status >/dev/null 2>&1; then
            echo "Error: You are not logged into GitHub CLI."
            echo "Run: gh auth login"
            return 1
         fi
         echo "Setting GITHUB_TOKEN from GitHub CLI"
         export GITHUB_TOKEN=$(gh auth token)
    else
        echo "Error: 'gh' (GitHub CLI) is not installed."
        echo "Install it via Homebrew: brew install gh"
        return 1
    fi
else
    echo "GITHUB_TOKEN already set, skipping export"
fi

echo "== Checking gh is set up as credential helper =="
if git config --global --get-all credential.https://github.com.helper 2>/dev/null | grep -q 'gh auth git-credential'; then
  echo "gh is configured as git credential helper"
else
  echo "gh not configured, running setup-git..."
  gh auth setup-git
fi

echo "== Installing tools with mise =="
if ! command -v mise >/dev/null 2>&1; then
    echo "Error: 'mise' is not installed, go to https://mise.jdx.dev/getting-started.html to install"
    return 1
fi
mise trust "${ROOT_DIR}/mise.toml" || return 1
mise install || return 1

local mise_dir="${MISE_DATA_DIR:-$HOME/.local/share/mise}"
if [[ ":$PATH:" != *":$mise_dir/"* ]]; then
    echo "Error: Mise executables not in your PATH, go to https://mise.jdx.dev/getting-started.html for activation instructions"
    return 1
fi

echo "== Installing uv python dependencies =="
uv sync --all-packages --dev || return 1

echo "== Installing pnpm dependencies =="
pnpm install || return 1

echo "== Installing Playwright's Chromium =="
pnpm --filter @govuk-chat-v2/cloud-tests exec playwright install chromium || return 1

echo "== Checking Docker is installed =="
if command -v docker >/dev/null 2>&1; then
    docker --version || return 1
else
    echo "Error: 'docker' is not installed, go to https://docs.docker.com/get-started/get-docker/ to install"
    return 1
fi

echo "== Checking GDS CLI is installed =="
if command -v gds >/dev/null 2>&1; then
    gds --version || return 1
else
    echo "Error: GDS CLI is not installed, go to https://github.com/alphagov/gds-cli to install"
    return 1
fi

if ! ${ROOT_DIR}/scripts/check-dev-aws-credentials.sh --no-suggestion; then
    source ${ROOT_DIR}/scripts/refresh-dev-aws-credentials.zsh
fi

if test "$CURRENT_DIR" != "$ROOT_DIR"; then
    echo "== Changing back to ${CURRENT_DIR}"
    cd $CURRENT_DIR
fi
