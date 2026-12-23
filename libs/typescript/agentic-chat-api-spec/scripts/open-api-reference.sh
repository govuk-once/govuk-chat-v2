#!/usr/bin/env bash

# Builds the API references and opens one in a browser: the default version's,
# or that of the version given, such as v1.

set -e

cd "$(dirname "${BASH_SOURCE[0]}")/.."

if [ -n "$1" ]; then
  version="v${1#v}"
else
  version="$(basename "$(readlink openapi/default.yaml)" .yaml)"
fi

if [ ! -f "openapi/$version.yaml" ]; then
  echo "There's no OpenAPI document for $version in openapi/" >&2
  exit 1
fi

site="$(mktemp -d)"
scripts/build-api-reference.sh "$site"
page="$site/$version/index.html"

if command -v open >/dev/null; then
  open "$page"
else
  xdg-open "$page"
fi
