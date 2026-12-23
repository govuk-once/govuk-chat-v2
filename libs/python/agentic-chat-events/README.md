# Agentic Chat Events

The events an agent sends in the agentic chat API, for Python agents to use.
They're generated from the schemas in
[agentic-chat-api-spec](../../typescript/agentic-chat-api-spec).

## Usage

Each request to an agent says which API version it wants events in. To get
that version:

```python
from agentic_chat_events import resolve_api_version

api_version = resolve_api_version(requested_version)
```

It raises an `ApiVersionError` if the version is missing or one we don't
support. When you're calling an agent directly, such as with `agentcore dev`,
pass `default_if_missing=True` to use the default instead.

Then create the invocation's events with an `EventEmitter`, which fills in the
ids that link them:

```python
from agentic_chat_events import EventEmitter

emitter = EventEmitter(api_version, invoke_id=invoke_id)

yield emitter.invoke_started().model_dump_json()

yield emitter.text_block_started().model_dump_json()
yield emitter.text_block_delta(
    "Statutory Sick Pay is paid by your employer"
).model_dump_json()
yield emitter.text_block_ended().model_dump_json()

sources = emitter.component_block_started("sourcesSummary")
yield sources.model_dump_json()
yield emitter.component_block_ended(
    sources.block_id,
    emitter.component_blocks.sources_summary(
        [
            {
                "url": "https://www.gov.uk/statutory-sick-pay",
                "title": "Statutory Sick Pay",
            }
        ]
    ),
).model_dump_json()

yield emitter.invoke_succeeded().model_dump_json()
```

Methods return Pydantic models for you to send as JSON; the emitter doesn't
send them itself. It raises if events come out of order, such as a block event
before the invocation has started or after it has ended, a delta without a text
block started, or the invocation succeeding with a block still in progress.

For anything the emitter doesn't cover, such as a component block's fallback
content, `models_for` gives the version's models:

```python
from agentic_chat_events import models_for

models = models_for(api_version)

sources = emitter.component_blocks.sources_summary(
    [
        {
            "url": "https://www.gov.uk/statutory-sick-pay",
            "title": "Statutory Sick Pay",
        }
    ]
)
sources.fallback_content = models.TextContent(
    text="Source: [Statutory Sick Pay](https://www.gov.uk/statutory-sick-pay)",
    format="markdown",
)
yield emitter.component_block(sources).model_dump_json()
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
