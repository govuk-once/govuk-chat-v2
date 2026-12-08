# Chat AG-UI

The AG-UI events and messages GOV.UK Chat sends, shared between services.

## Syncing the Python package

[libs/python/chat-agui](../../python/chat-agui) validates the invoke events the
agent sends with JSON Schema files generated from these schemas, and lists the
same versions. After changing an invoke event for the agent, or releasing a
version, regenerate them and commit the result:

```
./scripts/sync-python-package.sh
```

CI fails if they're out of date.

## Development

Run the checks CI runs with:

```
./scripts/dev-checks.sh
```
