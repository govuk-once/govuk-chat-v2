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
    imports = "\n".join(
        f"from agentic_chat_events.events import {_module_name(version)}"
        for version in versions
    )
    modules = "".join(f"{version!r}: {_module_name(version)}," for version in versions)
    models_namespaces = [f"{_module_name(version)}.Models" for version in versions]
    overloads = (
        "".join(
            f"@overload\ndef models_for(api_version: Literal[{version!r}]) "
            f"-> type[{_module_name(version)}.Models]: ...\n\n\n"
            for version in versions
        )
        if len(versions) > 1
        else ""
    )
    return f"""{GENERATED_FILE_HEADER}
from types import ModuleType
from typing import Literal{", overload" if overloads else ""}

{imports}

type ApiVersion = Literal[{_literals(versions)}]

SUPPORTED_API_VERSIONS: tuple[ApiVersion, ...] = ({_literals(versions)},)

DEFAULT_API_VERSION: ApiVersion = {metadata["default"]!r}

EVENTS_MODULES_BY_API_VERSION: dict[ApiVersion, ModuleType] = {{{modules}}}


# The version's classes. Given an ApiVersion that isn't narrowed, a type
# checker sees each version's classes as a union, so using a class that
# differs between versions needs the version narrowed first.
{overloads}def models_for(api_version: ApiVersion) -> type[{" | ".join(models_namespaces)}]:
    return EVENTS_MODULES_BY_API_VERSION[api_version].Models
"""


def _module_name(version: int) -> str:
    return f"v{version}"


def _literals(values: list[int]) -> str:
    return ", ".join(repr(value) for value in values)


if __name__ == "__main__":
    main()
