# Creating a new API version

A change that would break clients needs a new version of the API. See
[Versioning](design.md#versioning) for which changes those are. Everything
else is made in every supported version without one.

A new version starts from the one before it and changes only what's
different, so most of the work is in redefining the schemas that changed.

## 1. Add the version

In [`src/api-versions.ts`](../src/api-versions.ts), name the version and add
it to the end of `API_VERSIONS`, as a draft:

```ts
export const V2 = 2;

export const API_VERSIONS = [
  { version: V1, status: 'experimental', summary: 'Initial API spec' },
  { version: V2, status: 'draft', summary: 'Text blocks have a title' },
] as const satisfies readonly ApiVersionDefinition[];
```

The summary is shown in the version's OpenAPI document, so say what it
changes. A draft version gets an OpenAPI document, but clients can't use it
yet: API Gateway has no routes for it, chat-api rejects it, and agents can't
send its events.

## 2. Define its schemas and events

Copy the latest version's module, such as `src/versions/v1.ts`, to
`src/versions/v2.ts`, and add v2 to each object in
[`src/versions/all.ts`](../src/versions/all.ts), such as `[V2]: v2.schemas`
in `schemasByVersion`. Each object must have every version, so the type
checker shows any you've missed.

Then change what's different in v2. Define a changed schema beside the one
it replaces, under a name of its own, and give it in v2's `schemas` under the
name it's documented under:

```ts
// src/schemas/blocks.ts
export const TextBlockV2 = TextBlock.extend({ title: z.string() }).meta({
  ...TextBlock.meta(),
  id: 'TextBlock',
});
```

A version takes every schema its modules export, so leave the new schema out
of each version's spread of its module, or the version takes it under its
own name, and a test fails as that isn't its id:

```ts
// src/versions/v2.ts
const { TextBlockV2, ...v2Blocks } = blocks;

export const schemas = {
  ...v2Blocks,
  // …
  TextBlock: TextBlockV2,
};
```

```ts
// src/versions/v1.ts
const { TextBlockV2: _TextBlockV2, ...v1Blocks } = blocks;
```

A test also fails for a schema with an id that no version has. Change v2's
`agentEvent` and `apiEvent` only to add or remove an event, as they read each
event from `schemas`, so they take a changed one from there.

When you define a changed schema:

- **Give it its `meta` again.** Zod's `.extend()` drops a schema's `meta`, so
  spread the old schema's and give its `id`, which is the name it's
  documented under. A test fails for any schema whose `id` isn't its name in
  a version.
- **Redefine every schema that embeds it, all the way up.** A schema embeds
  the object it was built with, so `Message` still holds v1's `TextBlock`
  until v2 gives a `Message` of its own. For `TextBlock`, that's `Block`,
  both messages, `Message`, `MessagesPage` and the text block events.
  Search `src/schemas/` for the schema's name to find them.
- **Reuse the schemas that haven't changed**, rather than copying their
  definitions. The events export refers back to the version that introduced
  a schema by whether it's the same object, so a copy is exported again as
  new.

## 3. Check it

Regenerate the OpenAPI documents, and compare the new version's with the
one before:

```
./scripts/generate-openapi-specs.sh
diff openapi/v1.yaml openapi/v2.yaml
```

The diff should show your change wherever the changed schema appears. If it
shows nothing, the schemas the document uses still embed the old one: see
step 2. If generating fails with `Duplicate schema id`, some of them embed
the new schema and some the old one.

Then run `./scripts/dev-checks.sh`, and commit the documents with the change.

## 4. Release it

When the version is ready for clients to try, make it `experimental`. That
makes it supported, so:

- API Gateway routes it, and chat-api accepts it in a request
- it's in the events export, so regenerate agentic-chat-events' models with
  its `./scripts/generate-models.sh`, and agents can send its events

Code that builds a body whose schema changed, such as a response in
chat-api, has to build each version's shape. `SchemaInfer` without a version
is now a union of both, so the type checker shows where.

Make it `stable` once it won't change in breaking ways.

## 5. Make it the default

Set `DEFAULT_API_VERSION` to the new version, once it's the one clients
should use. `openapi/default.yaml` and the published API reference follow,
and so does code typed with `DefaultApiVersion`. The type checker then shows
where that code needs to change for the new version.

## 6. Retire the old version

Mark an old version `deprecated` while clients move off it, and `retired`
once it no longer works. A retired version gets no OpenAPI document, and is
no longer supported.
