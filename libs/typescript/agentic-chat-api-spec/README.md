# Agentic Chat API Spec

The versions and schemas of an experimental API that could replace AG-UI,
shared so that multiple clients can use them.

## Development

Run the checks CI runs with:

```
./scripts/dev-checks.sh
```

Open an API reference for the default version's OpenAPI document in a
browser with:

```
./scripts/open-api-reference.sh
```

Pass it the path of another version's document, such as
`openapi/<version>.yaml`, to open that one instead. It builds the reference
when it runs, so run it again to see changes after regenerating the documents.
