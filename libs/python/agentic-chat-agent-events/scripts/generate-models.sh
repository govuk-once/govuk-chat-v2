#!/usr/bin/env bash

# Generates a module of Pydantic models for each API version's agent events,
# from the events exported by libs/typescript/agentic-chat-api-spec.

set -e

cd "$(dirname "${BASH_SOURCE[0]}")/.."

export_directory="$(mktemp -d)"
trap 'rm -rf "$export_directory"' EXIT

../../typescript/agentic-chat-api-spec/scripts/export-agent-events.sh "$export_directory"

versions="$(jq -r '.versions[].version' "$export_directory/metadata.json")"

for version in $versions; do
  schema="$export_directory/$version.json"
  if [ ! -f "$schema" ]; then
    echo "Error: no schema exported for version $version" >&2
    exit 1
  fi

  # Pydantic can't apply Zod's UUID pattern to a UUID, so the warning that
  # it's dropped is expected.
  PYTHONWARNINGS="ignore:Pydantic does not take pattern on UUID" \
    uv run datamodel-codegen --input "$schema" \
    --output "src/agentic_chat_agent_events/events/v$version.py"
done

uv run ruff check --fix --quiet src/agentic_chat_agent_events/events
uv run ruff format --quiet src/agentic_chat_agent_events/events

echo "Generated models in src/agentic_chat_agent_events/events"
