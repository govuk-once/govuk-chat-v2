#!/usr/bin/env bash

# Fails when openapi.yaml has changed since this branch left main but its
# info.version hasn't, so a client can tell which contract it was built
# against.

set -eo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

SPEC=openapi.yaml
BASE=$(git merge-base HEAD origin/main)
SPEC_AT_BASE="$BASE:./$SPEC"

if ! git cat-file -e "$SPEC_AT_BASE" 2>/dev/null; then
    echo "$SPEC is new since main, so there is no version to compare."
    exit 0
fi

if git diff --quiet "$BASE" -- "$SPEC"; then
    echo "$SPEC is unchanged since main."
    exit 0
fi

read_version() {
    node --input-type=module -e "
        import { parse } from 'yaml';
        import { readFileSync } from 'node:fs';
        console.log(parse(readFileSync(0, 'utf8')).info.version);
    "
}

BASE_VERSION=$(git show "$SPEC_AT_BASE" | read_version)
VERSION=$(read_version < "$SPEC")

if [ "$VERSION" = "$BASE_VERSION" ]; then
    echo "$SPEC has changed since main, but its info.version is still" \
         "$VERSION. Change info.version in src/openapi/document.ts and" \
         "run scripts/openapi-generate.sh." >&2
    exit 1
fi

echo "$SPEC has changed since main, from $BASE_VERSION to $VERSION."
