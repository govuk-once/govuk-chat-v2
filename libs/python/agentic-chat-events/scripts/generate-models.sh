#!/usr/bin/env bash

# Generates a module of Pydantic models for each API version's agent events,
# from the events exported by libs/typescript/agentic-chat-api-spec.

set -e

cd "$(dirname "${BASH_SOURCE[0]}")/.."

export_directory="$(mktemp -d)"
trap 'rm -rf "$export_directory"' EXIT

../../typescript/agentic-chat-api-spec/scripts/export-events.sh "$export_directory"

versions="$(jq -r '.versions[]' "$export_directory/metadata.json")"

for version in $versions; do
  if [ ! -f "$export_directory/schemas/v$version.json" ]; then
    echo "Error: no schema exported for version $version" >&2
    exit 1
  fi
done

# The package is generated from scratch, so a removed version's module goes.
rm -rf src/agentic_chat_events/events

# Defines each class once, in the module of the version that introduced it.
# Pydantic can't apply Zod's UUID pattern to a UUID, so the warning that it's
# dropped is expected.
PYTHONWARNINGS="ignore:Pydantic does not take pattern on UUID" \
  uv run datamodel-codegen --input "$export_directory/schemas" \
  --output src/agentic_chat_events/events

uv run ruff check --fix --quiet src/agentic_chat_events/events
uv run ruff format --quiet src/agentic_chat_events/events

echo "Generated models in src/agentic_chat_events/events"
