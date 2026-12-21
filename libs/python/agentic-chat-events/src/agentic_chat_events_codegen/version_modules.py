import ast
import sys
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import NamedTuple

from agentic_chat_events_codegen import GENERATED_FILE_HEADER

DATAMODEL_PACKAGE = "agentic_chat_events.events._datamodel"


@dataclass(frozen=True)
class _SchemaClassLocation:
    module: str
    name: str


# A class named in the source, with where it's written.
class _FoundSchemaClass(NamedTuple):
    line_number: int
    column_offset: int
    schema_class_location: _SchemaClassLocation


def main() -> None:
    datamodel_directory, output_directory = map(Path, sys.argv[1:3])
    datamodel_modules = {
        path.stem: path.read_text() for path in datamodel_directory.glob("v*.py")
    }
    for module in datamodel_modules:
        (output_directory / f"{module}.py").write_text(
            render_version_module(module, datamodel_modules)
        )


# Reads datamodel-codegen's modules as source rather than importing them, as
# importing any module of the package runs its __init__.py, which imports the
# version modules being generated.
def render_version_module(module: str, datamodel_modules: Mapping[str, str]) -> str:
    trees = {name: ast.parse(source) for name, source in datamodel_modules.items()}
    events = _agent_event_members(module, trees)
    classes = _schema_classes_for_version(events, trees)
    class_names = sorted(location.name for location in classes)
    names = sorted([*class_names, "AgentEvent", "Models"])
    namespace = "".join(
        f"    {name} = {name if name in class_names else None}\n"
        for name in _class_names_in_any_version(trees)
    )
    union = " | ".join(location.name for location in events)
    return f"""{GENERATED_FILE_HEADER}
from typing import Annotated

from pydantic import Field

{_imports_code(classes)}

__all__ = [{", ".join(repr(name) for name in names)}]

# Written here rather than taken from datamodel-codegen's AgentEvent, which
# loses its discriminator when its events come from more than one version.
type AgentEvent = Annotated[{union}, Field(discriminator="type")]


# The version's classes, for models_for to return, as a function can't be
# typed as returning a particular module. A class that only other versions
# have is None, so an agent can check whether this version has it.
class Models:
{namespace}"""


def _class_names_in_any_version(trees: Mapping[str, ast.Module]) -> list[str]:
    return sorted(
        {
            location.name
            for module in trees
            for location in _schema_classes_for_version(
                _agent_event_members(module, trees), trees
            )
        }
    )


def _agent_event_members(
    module: str, trees: Mapping[str, ast.Module]
) -> list[_SchemaClassLocation]:
    for node in trees[module].body:
        if isinstance(node, ast.TypeAlias) and node.name.id == "AgentEvent":
            return _schema_class_locations(node.value, module, trees)
    raise ValueError(f"No AgentEvent union in _datamodel/{module}.py")


# The version's events and every class they use, such as TextBlock and
# TextContent, wherever they're defined. Starting from the events, rather than
# taking every earlier version's classes, leaves out any a later version drops.
def _schema_classes_for_version(
    events: list[_SchemaClassLocation], trees: Mapping[str, ast.Module]
) -> list[_SchemaClassLocation]:
    found: list[_SchemaClassLocation] = []
    pending = list(events)
    while pending:
        location = pending.pop(0)
        if location not in found:
            found.append(location)
            pending.extend(
                _schema_class_locations(
                    _class_definition_node(location, trees), location.module, trees
                )
            )
    names = [location.name for location in found]
    duplicates = sorted({name for name in names if names.count(name) > 1})
    # Two classes with the same name means a schema containing a changed one
    # wasn't registered again for the version.
    if duplicates:
        raise ValueError(f"Classes with the same name in one version: {duplicates}")
    return found


def _class_definition_node(
    location: _SchemaClassLocation, trees: Mapping[str, ast.Module]
) -> ast.ClassDef:
    for node in trees[location.module].body:
        if isinstance(node, ast.ClassDef) and node.name == location.name:
            return node
    raise ValueError(f"No class {location.name} in _datamodel/{location.module}.py")


# The _datamodel classes named anywhere within node, such as in a union or a
# class's fields.
def _schema_class_locations(
    node: ast.AST, module: str, trees: Mapping[str, ast.Module]
) -> list[_SchemaClassLocation]:
    found: list[_FoundSchemaClass] = []
    for child in ast.walk(node):
        match child:
            # A reference to a class defined in another file, i.e. a schema for
            # an earlier version.
            case ast.Attribute(value=ast.Name(id=other_module), attr=name) if (
                other_module in trees
            ):
                schema_class_location = _SchemaClassLocation(other_module, name)
            # A class that is defined in this file, i.e. a schema first
            # introduced in this version.
            case ast.Name(id=name) if _defines_class(trees[module], name):
                schema_class_location = _SchemaClassLocation(module, name)
            case _:
                continue
        found.append(
            _FoundSchemaClass(child.lineno, child.col_offset, schema_class_location)
        )
    # Sorted by each class's line number and column offset in the file it's
    # read from, because walking the AST isn't in source order, and the
    # AgentEvent union keeps the order it's written in.
    in_written_order = sorted(
        found,
        key=lambda found_class: (found_class.line_number, found_class.column_offset),
    )
    return [found_class.schema_class_location for found_class in in_written_order]


def _defines_class(tree: ast.Module, name: str) -> bool:
    return any(
        isinstance(node, ast.ClassDef) and node.name == name for node in tree.body
    )


def _imports_code(classes: list[_SchemaClassLocation]) -> str:
    by_module: dict[str, list[str]] = {}
    for location in classes:
        by_module.setdefault(location.module, []).append(location.name)
    return "\n".join(
        f"from {DATAMODEL_PACKAGE}.{module} import ({', '.join(sorted(names))},)"
        for module, names in by_module.items()
    )


if __name__ == "__main__":
    main()
