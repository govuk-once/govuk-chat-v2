#!/usr/bin/env bash

# Writes the JSON Schema of the events agents send, a file for each API version
# in a schemas directory, and a metadata.json listing those versions and the
# default, to the directory given.

set -e

if [ $# -ne 1 ]; then
  echo "Usage: $0 <output directory>" >&2
  exit 1
fi

if [ ! -d "$1" ]; then
  echo "Error: $1 is not a directory" >&2
  exit 1
fi

source_directory="$(dirname "${BASH_SOURCE[0]}")/../src/export-events"
node "$source_directory/generate-schemas.ts" "$1"
node "$source_directory/generate-metadata.ts" "$1"

echo "Exported agent events to $1"
