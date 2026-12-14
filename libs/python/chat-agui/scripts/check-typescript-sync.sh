#!/usr/bin/env bash

# Checks the files generated from libs/typescript/chat-agui are up to date

set -e

cd "$(dirname "${BASH_SOURCE[0]}")/.."

../../typescript/chat-agui/scripts/sync-python-package.sh --check
