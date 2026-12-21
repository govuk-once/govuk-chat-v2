import json
import sys
from pathlib import Path
from typing import TypedDict

from agentic_chat_events_codegen import GENERATED_FILE_HEADER


class ExportedMetadata(TypedDict):
    default: int
    versions: list[int]


def main() -> None:
    metadata: ExportedMetadata = json.loads(Path(sys.argv[1]).read_text())
    sys.stdout.write(render_metadata_module(metadata))


def render_metadata_module(metadata: ExportedMetadata) -> str:
    versions = metadata["versions"]
    return f"""{GENERATED_FILE_HEADER}
from typing import Literal

type ApiVersion = Literal[{_literals(versions)}]

SUPPORTED_API_VERSIONS: tuple[ApiVersion, ...] = ({_literals(versions)},)

DEFAULT_API_VERSION: ApiVersion = {metadata["default"]!r}
"""


def _literals(values: list[int]) -> str:
    return ", ".join(repr(value) for value in values)


if __name__ == "__main__":
    main()
