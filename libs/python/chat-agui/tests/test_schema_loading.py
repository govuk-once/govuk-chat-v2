import json

import pytest

from chat_agui import schema_loading
from chat_agui.schema_loading import load_invoke_event_schemas
from chat_agui.versions import CHAT_AGUI_VERSIONS, DEFAULT_AGUI_VERSION


@pytest.fixture(autouse=True)
def clear_cache():
    load_invoke_event_schemas.cache_clear()
    yield
    load_invoke_event_schemas.cache_clear()


@pytest.fixture
def schema_file(tmp_path, monkeypatch):
    path = tmp_path / "generated_schemas/invoke_event" / DEFAULT_AGUI_VERSION
    path.mkdir(parents=True)
    (path / "Greeting.json").write_text(
        json.dumps(
            {
                "$id": "urn:greeting",
                "properties": {
                    "type": {"const": "GREETING"},
                    "text": {"type": "string"},
                },
            }
        )
    )
    monkeypatch.setattr(schema_loading, "files", lambda _package: tmp_path)


class TestLoadInvokeEventSchemas:
    @pytest.mark.parametrize("version", CHAT_AGUI_VERSIONS)
    def test_finds_the_generated_schemas_of_each_version(self, version):
        assert load_invoke_event_schemas(version)

    @pytest.mark.usefixtures("schema_file")
    def test_identifies_a_schema_by_its_id_and_event_type(self):
        [schema] = load_invoke_event_schemas(DEFAULT_AGUI_VERSION)

        assert schema.id == "urn:greeting"
        assert schema.event_type == "GREETING"

    @pytest.mark.usefixtures("schema_file")
    def test_masks_event_content_in_errors(self):
        [schema] = load_invoke_event_schemas(DEFAULT_AGUI_VERSION)
        event = {"type": "GREETING", "text": ["something private"]}

        [error] = schema.validator.iter_errors(event)

        assert "something private" not in error.message
