import ast
import sys
from types import ModuleType
from typing import Any

import pytest

from agentic_chat_events_codegen.metadata import (
    ExportedMetadata,
    render_metadata_module,
)

METADATA: ExportedMetadata = {
    "default": 1,
    "versions": [
        {"version": 1, "events": ["FirstEvent", "SharedEvent"]},
        {"version": 2, "events": ["SharedEvent", "SecondEvent"]},
    ],
}


@pytest.fixture
def version_modules(monkeypatch: pytest.MonkeyPatch) -> dict[str, ModuleType]:
    # Stands in for the package too, as the rendered imports find a module
    # already imported, such as the real v1, as an attribute of its package.
    package = ModuleType("agentic_chat_events.events")
    modules = {name: ModuleType(name) for name in ("v1", "v2")}
    for name, module in modules.items():
        setattr(package, name, module)
    monkeypatch.setitem(sys.modules, "agentic_chat_events.events", package)
    return modules


def run_rendered(metadata: ExportedMetadata) -> dict[str, Any]:
    namespace: dict[str, Any] = {}
    # Runs only the module rendered from the metadata a test gives it.
    exec(render_metadata_module(metadata), namespace)  # noqa: S102
    return namespace


class TestRenderMetadataModule:
    def test_maps_each_version_to_its_module(self, version_modules):
        rendered = run_rendered(METADATA)

        assert rendered["EVENTS_MODULES_BY_API_VERSION"] == {
            1: version_modules["v1"],
            2: version_modules["v2"],
        }

    def test_lists_each_event_name_once_across_versions(self):
        module = ast.parse(render_metadata_module(METADATA))
        [alias] = [
            node
            for node in module.body
            if isinstance(node, ast.TypeAlias) and node.name.id == "AgentEventName"
        ]

        assert isinstance(alias.value, ast.Subscript)
        assert ast.literal_eval(alias.value.slice) == (
            "FirstEvent",
            "SharedEvent",
            "SecondEvent",
        )

    def test_keeps_each_versions_own_event_names(self, version_modules):
        rendered = run_rendered(METADATA)

        assert rendered["AGENT_EVENT_NAMES_BY_API_VERSION"] == {
            1: ("FirstEvent", "SharedEvent"),
            2: ("SharedEvent", "SecondEvent"),
        }
