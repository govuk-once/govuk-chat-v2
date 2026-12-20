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
    "default": 2,
    "versions": [1, 2],
}


@pytest.fixture
def version_modules(monkeypatch: pytest.MonkeyPatch) -> dict[str, ModuleType]:
    # Stands in for the package too, as the rendered imports find a module
    # already imported, such as the real v1, as an attribute of its package.
    package = ModuleType("agentic_chat_events.events")
    modules = {name: ModuleType(name) for name in ("v1", "v2")}
    for name, module in modules.items():
        module.__dict__["Models"] = type("Models", (), {})
        setattr(package, name, module)
    monkeypatch.setitem(sys.modules, "agentic_chat_events.events", package)
    return modules


def run_rendered(metadata: ExportedMetadata) -> dict[str, Any]:
    namespace: dict[str, Any] = {}
    # Runs only the module rendered from the metadata a test gives it.
    exec(render_metadata_module(metadata), namespace)  # noqa: S102
    return namespace


class TestRenderMetadataModule:
    def test_lists_the_versions_and_the_default(self, version_modules):
        rendered = run_rendered(METADATA)

        assert rendered["SUPPORTED_API_VERSIONS"] == (1, 2)
        assert rendered["DEFAULT_API_VERSION"] == 2

    def test_gives_each_versions_models(self, version_modules):
        rendered = run_rendered(METADATA)

        assert rendered["models_for"](2) is version_modules["v2"].Models

    @pytest.mark.parametrize(("versions", "overloads"), [([1], 0), ([1, 2], 2)])
    def test_types_models_for_each_version_when_there_are_several(
        self, versions, overloads
    ):
        metadata: ExportedMetadata = {
            "default": 1,
            "versions": versions,
        }
        module = ast.parse(render_metadata_module(metadata))
        definitions = [
            node
            for node in module.body
            if isinstance(node, ast.FunctionDef) and node.name == "models_for"
        ]

        assert len(definitions) == overloads + 1
