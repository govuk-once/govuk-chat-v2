#!/usr/bin/env bash

# Builds an API reference with Redoc for each version's OpenAPI document, at
# <version>/index.html in the directory given, and a page at its root that
# redirects to the default version's.

set -e

if [ -z "$1" ]; then
  echo "Usage: $0 <output-directory>" >&2
  exit 1
fi

mkdir -p "$1"
site="$(cd "$1" && pwd)"

cd "$(dirname "${BASH_SOURCE[0]}")/.."

# Inlining Redoc keeps the published pages from loading it from Redocly's CDN,
# and pins it to the version in our lockfile.
for spec in openapi/v[0-9]*.yaml; do
  version="$(basename "$spec" .yaml)"
  pnpm exec redocly build-docs "$spec" --inlineBundle \
    --output "$site/$version/index.html"
done

default_version="$(basename "$(readlink openapi/default.yaml)" .yaml)"

# GitHub Pages can't send redirects, so the page redirects itself.
cat >"$site/index.html" <<HTML
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>GOV.UK Chat - Agentic Chat API</title>
    <meta http-equiv="refresh" content="0; url=$default_version/" />
    <link rel="canonical" href="$default_version/" />
  </head>
  <body>
    <p><a href="$default_version/">Go to the API reference</a></p>
  </body>
</html>
HTML
