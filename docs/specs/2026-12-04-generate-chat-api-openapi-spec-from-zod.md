# Generate the Chat API's OpenAPI spec from Zod

**Date:** 2026-12-04
**Status:** accepted
**Ticket:** [CHAT-1160](https://gdsgovukagents.atlassian.net/browse/CHAT-1160)

**3-minute read, 2 decisions.** The [build sheet](#build-sheet) is for
whoever builds it. The
[draft API spec comparison](./2026-12-04-generate-chat-api-openapi-spec-from-zod/draft-api-spec-comparison.md)
records which endpoints from the draft we built, dropped or left for later.
You don't need either to review.

## In one sentence

We'll generate an OpenAPI spec for the Chat API from the Zod schemas the
handlers use, so client teams have one reliable description of the API
and CI fails when code and spec drift apart.

## Before and after

| Today                                                      | After                                                        |
| ---------------------------------------------------------- | ------------------------------------------------------------ |
| Zod describes requests; responses exist only in handlers   | Zod describes both, and `openapi.yaml` is generated from it  |
| Client teams work from a draft spec that no longer matches | Client teams are linked to `openapi.yaml` on GitHub          |
| A handler can send a body nothing describes                | A body that doesn't match its schema fails as a logged `500` |
| Nothing checks the contract in CI                          | CI lints the spec and fails when it differs from the schemas |

## What you'll experience

**Building a client.** You open `services/chat-api/openapi.yaml` from the
Chat API README. It covers every live endpoint: Cognito auth, the
`end-user-id` header, parameters, bodies, and every error response,
including those API Gateway sends before the lambda runs. The invoke
stream is documented as server-sent events of JSON with a `type`, linking
to AG-UI's events, until
[CHAT-1403](https://gdsgovukagents.atlassian.net/browse/CHAT-1403)
documents each event.

**Changing the API.** You change a Zod schema, run
`scripts/openapi-generate.sh` and commit the regenerated file. Forget, and
a test tells you to run it. Change a handler's response but not its
schema, and its tests fail with a `500`. Return a status code the spec
doesn't list, and a contract test fails. An `@ag-ui/core` upgrade that
changes its message schemas fails the drift test in the upgrade pull
request.

## Decide

### 1. Should we generate the OpenAPI spec from Zod, or write it by hand?

**Recommended:** generate it from Zod with
[zod-openapi](https://www.npmjs.com/package/zod-openapi), and commit the
output.

We spiked both against the same brief:

- [`spike/openapi-generated-from-zod`](https://github.com/govuk-once/govuk-chat-v2/commit/d56d769945eca378f47e7f147f5f2a00c60b1f31)
- [`spike/openapi-hand-written`](https://github.com/govuk-once/govuk-chat-v2/commit/8aaf028d9af88c3a3dc144497e1a024f6cf7ec04)

Generating keeps the contract in one place. Requests are already validated
with Zod, and responses get schemas the handlers use. A test regenerates
the spec and compares, so it can't drift. Turns reuse `@ag-ui/core`'s
message schemas, which matters because our next contract changes are
mostly AG-UI: storing AG-UI objects and streaming more kinds of event.
CHAT-1403 can document events the same way.

It costs readability and a workaround. Reusing AG-UI's broadest schemas
made the output long: in the spike a user turn took about 250 lines,
allowing image and audio parts we never store. We'll narrow them to what
we send, picking fields from AG-UI's schemas so they stay AG-UI messages:
a turn's messages have an `id`, a `role` and string `content`. That also
drops AG-UI's `z.custom()` metadata, which zod-openapi can't render. It
still needs an override for the regexes Zod adds beside `format: uuid`,
which an upgrade could break.

- **Alternative:** write `openapi.yaml` by hand and check every handler
  test's requests and responses against it, as
  [Chat V1](https://github.com/alphagov/govuk-chat/blob/main/docs/api_openapi_specification.yml)
  does. The spike's YAML was about 690 lines and read better. But each
  request rule is written twice, in Zod and YAML, and some can't be
  written in YAML, such as "the last message must be from the user". It
  needed a 420-line validation helper, as no maintained JavaScript
  validator handles OpenAPI 3.2 and event streams. And it only catches
  drift a test produces: adding a field to a handler without a new test
  passed.

### 2. What should the API do when a response doesn't match the spec?

**Recommended:** fail closed, with no mode that only warns. Handlers build
JSON success bodies through a helper that parses them with the strict
schema the spec is generated from, and a mismatch becomes a logged `500`,
even on a path no test covers. Error bodies are typed against their
schemas, as they're only ever built from a string or Zod's issues.

This is what the ticket asks for: the API can't send a response the spec
doesn't describe. Handler tests go through the same check, so CI catches
a mismatch before it ships.

The stream is CHAT-1403's to decide, as its `200` has gone before any
event is sent. The plan is to fail closed there too: an event that fails
its schema ends the run with `RUN_ERROR`, as other stream failures do.

- **Alternative:** log a warning and send the body anyway, by default or
  behind an environment variable, and drop stream events that fail. A
  schema slip would never cost a client a `500`, but clients would get
  bodies and partial answers the spec doesn't describe, with the logs the
  only sign. We can add a switch if fail closed proves too strict.

## Know

- **A contract test fails** when a handler test gets a status code the
  spec doesn't list.
- **The spec is OpenAPI 3.2,** the first version that can describe each
  item of an event stream, with `itemSchema`. Redocly lints it.
- **Gateway responses are documented as they behave today:** Cognito's
  `401` and `403` with API Gateway's `{ message }` body, the WAF and
  throttling `429`s, and middy's `415` for a non-JSON body.
- **The spec's `info.version` changes with it.** CI fails a pull request
  that changes `openapi.yaml` but not its `info.version`, so a client can
  tell which contract it was built against. It starts at `1.0.0`, as in
  the spike.
- **Redocly's telemetry is off,** with `REDOCLY_TELEMETRY=off`.

## Following precedent

Zod validates requests, and vitest tests sit beside the code. Each new task gets a script in `services/chat-api/scripts`, wired
into `dev-checks.sh` and `chat-api-ci.yaml`, with the lint script shared
from `scripts/shared`. Dependencies go in the single `pnpm-lock.yaml`.

## Not in this change

- Changing what the API accepts or returns.
- Publishing or hosting the spec, or generating demo-ui's types from it.
- How we serve clients on older app versions. Once Chat V2 is in the app,
  several app versions will use the API at once, so `openapi.yaml` becomes
  the contract they all rely on, and every change to it shows up as a diff
  to review. How the API learns what a client can handle, such as a client
  version or a list of capabilities, is being agreed with the app team.
- Documenting each AG-UI event the stream can carry, which
  [CHAT-1403](https://gdsgovukagents.atlassian.net/browse/CHAT-1403)
  will do. The plan is to narrow the events the relay passes on from
  `@ag-ui/core`'s schemas, as for turns, derive the relay's allowed event
  types from them, and check each event before it is sent.
- The issues the spikes found, listed under
  [Follow-up tickets](#follow-up-tickets), which get separate tickets.

## What could bite us

- **A forgotten schema update breaks an endpoint.** The runtime check
  fails closed, so a field added to a handler but not its schema returns
  `500` on every request. The handler's tests go through the same check,
  so CI catches it first.
- **Viewer support for 3.2 is unconfirmed.** Swagger UI or a team's code
  generator may not render `itemSchema` well.
- **Upgrades move the generated file.** A Dependabot pull request for Zod,
  zod-openapi or `@ag-ui/core` can fail the drift test or the overrides,
  and needs someone to regenerate and review the diff.

## Delivery

1. **Generate the spec:** response schemas, `openapi.yaml`, linting, the
   drift test and the README link. Handlers only change to type their
   responses.
2. **Enforce it:** the runtime response check and the status code contract
   test.

The split lets reviewers judge the document before the runtime check
changes how the API behaves.

---

## Build sheet

Reference for the implementer. It records agreed facts, not arguments.

Versions: Zod 4.6.7, `@ag-ui/core` 1.0.3. Start from
[`spike/openapi-generated-from-zod`](https://github.com/govuk-once/govuk-chat-v2/commit/d56d769945eca378f47e7f147f5f2a00c60b1f31),
which has working versions of most of this.

### Steps

**Pull request 1: generate the spec.**

1. Add dev dependencies `zod-openapi`, `yaml` and `@redocly/cli`.
2. Add `src/schemas/responses.ts`: success bodies for turns and feedback,
   and the `{ error }`, `{ error, details }` and gateway
   `{ message }` error bodies. Turn messages pick `id`, `role` and
   `content` from AG-UI's user and assistant message schemas, with
   `content` a string. Narrow `src/schemas/turn-messages.ts` to them, so
   stored and documented turns share one schema.
3. Describe the invoke `200` as `text/event-stream`, with an `itemSchema`
   whose `data` is JSON with a string `type`, linking to AG-UI's events.
4. Add `src/openapi/document.ts`, building the document with
   `createDocument`. It holds:
   - the Cognito client credentials security scheme, with the
     `chat-api/invoke` scope
   - the three live endpoints, invoke, turns and feedback, with headers,
     parameters and bodies
   - shared error responses for `401`, `403`, `404`, `409`, `415`, `422`,
     `429` and `500`, used where each endpoint returns them
5. Add `src/openapi/generate.ts` and `scripts/openapi-generate.sh`, writing
   `openapi.yaml` with `aliasDuplicateObjects: false` and formatting it
   with prettier's `format` API, so the formatting check passes on it.
6. Add `src/openapi/document.test.ts`, failing when `openapi.yaml` differs
   from what's generated and formatted, with a message naming the script
   to run.
7. Add `scripts/shared/pnpm-redocly-lint.sh`, with telemetry off, and link
   it as `services/chat-api/scripts/openapi-lint.sh`. Run it in
   `dev-checks.sh` and in `chat-api-ci.yaml`.
8. Add `scripts/openapi-check-version.sh`, failing when `openapi.yaml`
   differs from `origin/main` but its `info.version` doesn't. Run it in
   `dev-checks.sh` and in `chat-api-ci.yaml`.
9. Type each handler's response bodies against `responses.ts`.
10. Link `openapi.yaml` from the Chat API README.

**Pull request 2: enforce it.**

1. Add `buildJsonResponse(statusCode, schema, body)` in
   `src/http/json-response.ts`, parsing the body before returning it.
2. Build the turns and feedback success responses with it.
3. Add a contract test helper that the handler tests' `runHandler` goes
   through, failing when the response's status code isn't in the document
   for that operation.
4. Mark this spec implemented.

### Edge cases

- If a success body fails its schema, then the handler logs the Zod issues
  and returns `500` with `{ error }`. The body isn't logged.
- If an assistant message id isn't a UUID, then the schema still accepts
  it: assistant ids are documented as strings.
- If the request schema transforms its input, such as `cursor`, then the
  document shows the input side, as a base64url string.

### Checks

- **Pull request 1:** `scripts/dev-checks.sh` passes, including the drift
  test, Redocly lint and the version check. Changing a schema and
  regenerating without changing `info.version` fails the version check.
  Open `openapi.yaml` in Swagger UI and Redocly's preview, and check the
  invoke stream renders.
- **Pull request 2:** handler tests pass through the contract helper.
  Removing a field from a response schema makes that handler's tests fail
  with `500`, and removing a status code from the document makes the
  contract test fail.

### Follow-up tickets

Raise one for each, after confirming it:

- the stream passes on fields inside allowed events, such as `rawEvent`
  and `metadata`, and `RUN_STARTED.input` may carry internal ids
- the agent's `CUSTOM` guardrail event is dropped
- a stream can end without `RUN_FINISHED` or `RUN_ERROR`
- error bodies differ: `{ message }` from API Gateway, and a `422`
  without `details` for malformed JSON
