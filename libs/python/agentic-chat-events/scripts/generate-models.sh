#!/usr/bin/env bash

# Generates a module of Pydantic models for each API version's agent events,
# from the events exported by libs/typescript/agentic-chat-api-spec, and a
# metadata module listing them. Run it after changing an agent event, and
# commit the result. In CI, it fails if the committed models are out of date.

set -e

cd "$(dirname "${BASH_SOURCE[0]}")/.."

events_directory="src/agentic_chat_events/events"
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
rm -rf "$events_directory"
mkdir "$events_directory"
touch "$events_directory/__init__.py"

# Defines each class once, in the module of the version that introduced it.
# Pydantic can't apply Zod's UUID pattern to a UUID, so the warning that it's
# dropped is expected.
PYTHONWARNINGS="ignore:Pydantic does not take pattern on UUID" \
  uv run datamodel-codegen --input "$export_directory/schemas" \
  --output "$events_directory/_datamodel"
# Gathers each version's classes into a module of its own.
uv run python -m agentic_chat_events_codegen.version_modules \
  "$events_directory/_datamodel" "$events_directory"
uv run python -m agentic_chat_events_codegen.metadata \
  "$export_directory/metadata.json" >"$events_directory/metadata.py"
uv run ruff check --fix --quiet "$events_directory"
uv run ruff format --quiet "$events_directory"

if [ -n "$CI" ] && [ -n "$(git status --porcelain -- "$events_directory")" ]; then
  git status --short -- "$events_directory"
  echo "The generated models are out of date. Run" \
    "scripts/generate-models.sh and commit the result."
  exit 1
fi

echo "Generated models in $events_directory"
