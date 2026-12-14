from typing import Any

import jsonschema_rs
from ag_ui.core import BaseEvent

from chat_agui.schema_loading import InvokeEventSchema, load_invoke_event_schemas
from chat_agui.versions import ChatAguiVersion


class UnknownInvokeEventError(ValueError):
    def __init__(self, event_type: str | None) -> None:
        super().__init__(f"Unknown invoke event type: {event_type}")
        self.event_type = event_type


class InvalidInvokeEventError(ValueError):
    """An event that doesn't match any schema for its type.

    `errors` has why it doesn't match each schema, by the schema's `$id`.
    """

    def __init__(self, errors: dict[str, list[str]]) -> None:
        super().__init__(
            "Invalid invoke event: "
            + "; ".join(
                f"{schema_id}: {', '.join(messages)}"
                for schema_id, messages in errors.items()
            )
        )
        self.errors = errors


def is_valid_invoke_event(
    version: ChatAguiVersion, event: dict[str, Any] | BaseEvent
) -> bool:
    event = _normalise_event(event)
    return _matches_any(_schemas_for_type(version, event.get("type")), event)


def validate_invoke_event(
    version: ChatAguiVersion, event: dict[str, Any] | BaseEvent
) -> None:
    """Raise if `event` isn't a valid invoke event.

    Raises UnknownInvokeEventError if its type isn't one of the invoke events,
    or InvalidInvokeEventError if it's malformed.
    """
    event = _normalise_event(event)
    event_type = event.get("type")
    schemas = _schemas_for_type(version, event_type)
    if not schemas:
        raise UnknownInvokeEventError(event_type)
    if not _matches_any(schemas, event):
        raise InvalidInvokeEventError(
            {
                schema.id: [
                    _format_validation_error(error)
                    for error in schema.validator.iter_errors(event)
                ]
                for schema in schemas
            }
        )


def _normalise_event(event: dict[str, Any] | BaseEvent) -> dict[str, Any]:
    if isinstance(event, BaseEvent):
        # Match the JSON the AG-UI library sends, as that's what the schemas describe
        # https://github.com/ag-ui-protocol/ag-ui/blob/ag-ui-protocol@1.0.0/sdks/python/ag_ui/encoder/encoder.py#L36
        return event.model_dump(mode="json", by_alias=True)
    return event


def _schemas_for_type(
    version: ChatAguiVersion, event_type: str | None
) -> list[InvokeEventSchema]:
    return [
        schema
        for schema in load_invoke_event_schemas(version)
        if schema.event_type == event_type
    ]


# Events can share a type, such as CUSTOM events, so one only has to match any of
# the schemas for its type
def _matches_any(schemas: list[InvokeEventSchema], event: dict[str, Any]) -> bool:
    return any(schema.validator.is_valid(event) for schema in schemas)


def _format_validation_error(error: jsonschema_rs.ValidationError) -> str:
    path = "/".join(str(part) for part in error.instance_path)
    return f"{path}: {error.message}" if path else error.message
