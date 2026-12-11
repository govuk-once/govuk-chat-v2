#!/usr/bin/env bash

# Checks a developer's machine has the tools this project needs, then
# installs the project's dependencies

set -euo pipefail

if [[ -n "${IS_SBX:-}" ]]; then
    echo "This is a Docker SBX sandbox, which govuk-chat-v2-sbx-env has already"
    echo "set up with the tools and dependencies this project needs."
    exit 0
fi

SCRIPTS_DIR="$(dirname "${BASH_SOURCE[0]}")"

echo "== Checking GitHub access for CDK =="
if [[ -n "${CDK_GITHUB_TOKEN:-}" ]]; then
    echo "CDK_GITHUB_TOKEN set, no need for gh"
elif ! command -v gh >/dev/null 2>&1; then
    echo "Error: 'gh' (GitHub CLI) is not installed." >&2
    echo "Install it via Homebrew: brew install gh" >&2
    exit 1
elif ! gh auth status >/dev/null 2>&1; then
    echo "Error: You are not logged into GitHub CLI." >&2
    echo "Run: gh auth login" >&2
    exit 1
else
    echo "gh authenticated, ready for use with CDK"
fi

echo "== Checking gh is set up as credential helper =="
if git config --global --get-all credential.https://github.com.helper 2>/dev/null | grep -q 'gh auth git-credential'; then
    echo "gh is configured as git credential helper"
else
    echo "gh not configured, running setup-git..."
    gh auth setup-git
fi

echo "== Checking Docker is installed =="
if ! command -v docker >/dev/null 2>&1; then
    echo "Error: 'docker' is not installed, go to https://docs.docker.com/get-started/get-docker/ to install" >&2
    exit 1
fi
docker --version

echo "== Checking jq is installed =="
if ! command -v jq >/dev/null 2>&1; then
    echo "Error: 'jq' is not installed." >&2
    echo "Install it via Homebrew: brew install jq" >&2
    exit 1
fi
jq --version

echo "== Checking GDS CLI is installed =="
if ! command -v gds >/dev/null 2>&1; then
    echo "Error: GDS CLI is not installed, go to https://github.com/alphagov/gds-cli to install" >&2
    exit 1
fi
gds --version

echo "== Install dependencies =="
"${SCRIPTS_DIR}/install-dependencies.sh"

echo "== Done =="
echo "To authenticate with AWS, run: source ${SCRIPTS_DIR}/refresh-dev-aws-credentials.sh"
