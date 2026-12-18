# Agentic Chat Events

The events an agent sends in the agentic chat API, for Python agents to use.
They're generated from the schemas in
[agentic-chat-api-spec](../../typescript/agentic-chat-api-spec).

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
