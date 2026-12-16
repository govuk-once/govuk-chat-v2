import json
import sys
from pathlib import Path
from typing import TypedDict

HEADER = """\
# Don't edit this file. scripts/generate-models.sh generates it from the
# agent events that libs/typescript/agentic-chat-api-spec exports.
"""


class ExportedVersion(TypedDict):
    version: int
    events: list[str]


class ExportedMetadata(TypedDict):
    default: int
    versions: list[ExportedVersion]


def main() -> None:
    metadata: ExportedMetadata = json.loads(Path(sys.argv[1]).read_text())
    sys.stdout.write(render_metadata_module(metadata))


def render_metadata_module(metadata: ExportedMetadata) -> str:
    versions = [entry["version"] for entry in metadata["versions"]]
    event_names = list(
        dict.fromkeys(
            name for entry in metadata["versions"] for name in entry["events"]
        )
    )
    imports = "\n".join(
        f"from agentic_chat_agent_events.events import {_module_name(version)}"
        for version in versions
    )
    modules = "".join(f"{version!r}: {_module_name(version)}," for version in versions)
    events_by_version = "".join(
        f"{entry['version']!r}: ({_literals(entry['events'])},),"
        for entry in metadata["versions"]
    )
    return f"""{HEADER}
from types import ModuleType
from typing import Literal

{imports}

type ApiVersion = Literal[{_literals(versions)}]

type AgentEventName = Literal[{_literals(event_names)}]

# Oldest first
SUPPORTED_API_VERSIONS: tuple[ApiVersion, ...] = ({_literals(versions)},)

DEFAULT_API_VERSION: ApiVersion = {metadata["default"]!r}

EVENTS_MODULES_BY_API_VERSION: dict[ApiVersion, ModuleType] = {{{modules}}}

AGENT_EVENT_NAMES_BY_API_VERSION: dict[
    ApiVersion, tuple[AgentEventName, ...]
] = {{{events_by_version}}}
"""


def _module_name(version: int) -> str:
    return f"v{version}"


def _literals(values: list[str] | list[int]) -> str:
    return ", ".join(repr(value) for value in values)


if __name__ == "__main__":
    main()
