import ast

import pytest

from agentic_chat_events_codegen.version_modules import (
    DATAMODEL_PACKAGE,
    render_version_module,
)

# Stand-ins for datamodel-codegen's output: v2 changes StartedEvent and
# drops DroppedEvent.
DATAMODEL_MODULES = {
    "v1": """
class TextContent(AgentEventModel): ...
class TextBlockEvent(AgentEventModel):
    content: TextContent
class StartedEvent(AgentEventModel): ...
class DroppedEvent(AgentEventModel): ...
type AgentEvent = Annotated[
    TextBlockEvent | StartedEvent | DroppedEvent, Field(discriminator="type")
]
""",
    "v2": """
from . import v1
class StartedEvent(AgentEventModel):
    content: v1.TextContent
type AgentEvent = v1.TextBlockEvent | StartedEvent
""",
}


def imported_from(rendered: str) -> dict[str, str]:
    return {
        alias.name: node.module.removeprefix(f"{DATAMODEL_PACKAGE}.")
        for node in ast.parse(rendered).body
        if isinstance(node, ast.ImportFrom) and node.module
        if node.module.startswith(DATAMODEL_PACKAGE)
        for alias in node.names
    }


def assigned(rendered: str, name: str) -> ast.expr:
    [value] = [
        node.value
        for node in ast.parse(rendered).body
        if (isinstance(node, ast.Assign) and ast.unparse(node.targets[0]) == name)
        or (isinstance(node, ast.TypeAlias) and node.name.id == name)
    ]
    return value


class TestRenderVersionModule:
    def test_imports_each_class_from_the_version_that_defines_it(self):
        rendered = render_version_module("v2", DATAMODEL_MODULES)

        assert imported_from(rendered) == {
            "TextBlockEvent": "v1",
            "TextContent": "v1",
            "StartedEvent": "v2",
        }
        assert set(ast.literal_eval(assigned(rendered, "__all__"))) == {
            "TextBlockEvent",
            "TextContent",
            "StartedEvent",
            "AgentEvent",
            "Models",
        }

    def test_gives_models_the_versions_classes_and_none_for_others(self):
        rendered = render_version_module("v2", DATAMODEL_MODULES)
        [models] = [
            node
            for node in ast.parse(rendered).body
            if isinstance(node, ast.ClassDef) and node.name == "Models"
        ]

        assert {
            ast.unparse(node.targets[0]): ast.unparse(node.value)
            for node in models.body
            if isinstance(node, ast.Assign)
        } == {
            "TextBlockEvent": "TextBlockEvent",
            "TextContent": "TextContent",
            "StartedEvent": "StartedEvent",
            "DroppedEvent": "None",
        }

    def test_keeps_the_order_of_the_events_in_the_union(self):
        rendered = render_version_module("v1", DATAMODEL_MODULES)
        union = assigned(rendered, "AgentEvent")

        assert isinstance(union, ast.Subscript)
        assert isinstance(union.slice, ast.Tuple)
        assert ast.unparse(union.slice.elts[0]) == (
            "TextBlockEvent | StartedEvent | DroppedEvent"
        )

    def test_raises_for_two_classes_with_the_same_name_in_a_version(self):
        datamodel_modules = {
            **DATAMODEL_MODULES,
            "v2": DATAMODEL_MODULES["v2"].replace(
                "content: v1.TextContent", "previous: v1.StartedEvent"
            ),
        }

        with pytest.raises(ValueError, match="StartedEvent"):
            render_version_module("v2", datamodel_modules)

    def test_raises_for_a_module_without_an_agent_event_union(self):
        datamodel_modules = {"v1": "class StartedEvent(AgentEventModel): ..."}

        with pytest.raises(ValueError, match="No AgentEvent union"):
            render_version_module("v1", datamodel_modules)

    def test_raises_for_a_reference_to_a_class_that_isnt_there(self):
        datamodel_modules = {
            **DATAMODEL_MODULES,
            "v2": DATAMODEL_MODULES["v2"].replace("v1.TextContent", "v1.Missing"),
        }

        with pytest.raises(ValueError, match="No class Missing"):
            render_version_module("v2", datamodel_modules)
