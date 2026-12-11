import json
from dataclasses import dataclass
from functools import cache
from importlib.resources import files

import jsonschema_rs

from chat_agui.versions import ChatAguiVersion


@dataclass(frozen=True)
class InvokeEventSchema:
    id: str
    event_type: str
    validator: jsonschema_rs.Validator


@cache
def load_invoke_event_schemas(
    version: ChatAguiVersion,
) -> tuple[InvokeEventSchema, ...]:
    directory = files("chat_agui").joinpath(
        "generated_schemas", "invoke_event", version
    )
    return tuple(_parse_schema(path.read_text()) for path in directory.iterdir())


def _parse_schema(source: str) -> InvokeEventSchema:
    schema = json.loads(source)
    return InvokeEventSchema(
        id=schema["$id"],
        event_type=schema["properties"]["type"]["const"],
        # Errors can end up in logs, so mask the conversation content in them
        validator=jsonschema_rs.validator_for(schema, mask="[redacted]"),
    )
