from datetime import datetime

import jsonschema_rs
import pytest
from ag_ui.core import RunFinishedEvent, TextMessageEndEvent

from chat_agui import invoke
from chat_agui.invoke import (
    InvalidInvokeEventError,
    UnknownInvokeEventError,
    is_valid_invoke_event,
    validate_invoke_event,
)
from chat_agui.schema_loading import InvokeEventSchema
from chat_agui.versions import DEFAULT_AGUI_VERSION


def event_schema(schema_id, event_type, field):
    return InvokeEventSchema(
        id=schema_id,
        event_type=event_type,
        validator=jsonschema_rs.validator_for(
            {"properties": {field: {"type": "string"}}, "required": [field]}
        ),
    )


@pytest.fixture(autouse=True)
def schemas(monkeypatch):
    schemas = (
        event_schema("urn:greeting", "GREETING", "text"),
        event_schema("urn:turn-ids", "CUSTOM", "turnId"),
        event_schema("urn:feedback", "CUSTOM", "rating"),
        event_schema("urn:text-message-end", "TEXT_MESSAGE_END", "messageId"),
        event_schema("urn:run-finished", "RUN_FINISHED", "result"),
    )
    monkeypatch.setattr(invoke, "load_invoke_event_schemas", lambda _version: schemas)


VALID_EVENTS = [
    pytest.param({"type": "GREETING", "text": "Hello"}, id="only schema of its type"),
    pytest.param({"type": "CUSTOM", "rating": "good"}, id="one schema of a type"),
    pytest.param(TextMessageEndEvent(message_id="message-1"), id="AG-UI model"),
    pytest.param(
        RunFinishedEvent(
            thread_id="thread-1", run_id="run-1", result=datetime(2026, 1, 1)
        ),
        id="AG-UI model with a value JSON can't hold",
    ),
]


class TestIsValidInvokeEvent:
    @pytest.mark.parametrize("event", VALID_EVENTS)
    def test_accepts_an_event_matching_a_schema_of_its_type(self, event):
        assert is_valid_invoke_event(DEFAULT_AGUI_VERSION, event)

    @pytest.mark.parametrize(
        "event",
        [
            pytest.param({"type": "GREETING"}, id="malformed"),
            pytest.param({"type": "OTHER", "text": "Hello"}, id="unknown type"),
            pytest.param({"text": "Hello"}, id="no type"),
        ],
    )
    def test_rejects_any_other_event(self, event):
        assert not is_valid_invoke_event(DEFAULT_AGUI_VERSION, event)


class TestValidateInvokeEvent:
    @pytest.mark.parametrize("event", VALID_EVENTS)
    def test_accepts_an_event_matching_a_schema_of_its_type(self, event):
        validate_invoke_event(DEFAULT_AGUI_VERSION, event)

    @pytest.mark.parametrize("event_type", ["OTHER", None])
    def test_raises_for_an_unknown_type(self, event_type):
        with pytest.raises(UnknownInvokeEventError) as error:
            validate_invoke_event(DEFAULT_AGUI_VERSION, {"type": event_type})

        assert error.value.event_type == event_type

    def test_raises_with_the_errors_of_each_schema_of_its_type(self):
        with pytest.raises(InvalidInvokeEventError) as error:
            validate_invoke_event(DEFAULT_AGUI_VERSION, {"type": "CUSTOM"})

        assert error.value.errors.keys() == {"urn:turn-ids", "urn:feedback"}

    def test_names_the_field_an_error_is_in(self):
        with pytest.raises(InvalidInvokeEventError) as error:
            validate_invoke_event(DEFAULT_AGUI_VERSION, {"type": "GREETING", "text": 1})

        [message] = error.value.errors["urn:greeting"]
        assert message.startswith("text: ")
