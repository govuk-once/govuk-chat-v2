# Agentic Chat Events

The events an agent sends in the agentic chat API, for Python agents to use.
They're generated from the schemas in
[agentic-chat-api-spec](../../typescript/agentic-chat-api-spec).

## Usage

Each request to an agent says which API version it wants events in. To get
that version, and the models for it:

```python
from agentic_chat_events import models_for, resolve_api_version

api_version = resolve_api_version(requested_version)
models = models_for(api_version)
```

`resolve_api_version` accepts `1`, `"1"` or `"v1"`, and raises an
`ApiVersionError` if the version is missing or one we don't support. When
you're calling an agent directly, such as with `agentcore dev`, there may not
be a version, so pass `default_if_missing=True` to use the default.

To send an event, create it with snake_case fields and serialise it to JSON,
which uses camelCase. You don't need to set `type`:

```python
event = models.InvokeStartedEvent(invoke_id=invoke_id)
event.model_dump_json()  # {"type":"invokeStartedEvent","invokeId":"..."}
```

For an event with nested objects, create those from their models too:

```python
event = models.TextBlockEvent(
    block=models.TextBlock(
        id=uuid4(),
        content=models.TextContent(text="Hello", format="markdown"),
    )
)
```

### Models only some versions have

If a model is only in some API versions, it's `None` in the others, so check
for it before you use it:

```python
if models.ActivityEvent:
    models.ActivityEvent(...)
```

## Development

After changing an agent event in agentic-chat-api-spec, regenerate the models
and commit the result. CI fails if they're out of date.

```
./scripts/generate-models.sh
```

Run the checks CI runs with:

```
./scripts/dev-checks.sh
```
