from typing import Any

from agentic_chat_events_codegen.metadata import (
    ExportedMetadata,
    render_metadata_module,
)

METADATA: ExportedMetadata = {
    "default": 2,
    "versions": [1, 2],
}


def run_rendered(metadata: ExportedMetadata) -> dict[str, Any]:
    namespace: dict[str, Any] = {}
    # Runs only the module rendered from the metadata a test gives it.
    exec(render_metadata_module(metadata), namespace)  # noqa: S102
    return namespace


class TestRenderMetadataModule:
    def test_lists_the_versions_and_the_default(self):
        rendered = run_rendered(METADATA)

        assert rendered["SUPPORTED_API_VERSIONS"] == (1, 2)
        assert rendered["DEFAULT_API_VERSION"] == 2
