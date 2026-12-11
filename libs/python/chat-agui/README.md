# Chat AG-UI

Validates the AG-UI events the Python agents send against the definitions in
[libs/typescript/chat-agui](../../typescript/chat-agui).

## Usage

```python
from chat_agui import DEFAULT_AGUI_VERSION, validate_invoke_event

validate_invoke_event(DEFAULT_AGUI_VERSION, event)
```

`event` can be an AG-UI event or a `dict`. This raises an
`UnknownInvokeEventError` if its type isn't one we define, or an
`InvalidInvokeEventError` if it's malformed.

## Generated files

`generated_schemas/` and `versions.py` are generated from
libs/typescript/chat-agui. Don't edit them: change the TypeScript and
[sync this package](../../typescript/chat-agui/README.md#syncing-the-python-package).

## Development

Run the checks CI runs with:

```
./scripts/dev-checks.sh
```
