# Spike versioning the API by media type

**Date:** 2026-12-14
**Status:** experiment

**3-minute read, 3 decisions.** The [build sheet](#build-sheet) is for
whoever builds it. You don't need it to review.

## In one sentence

We'll build a throwaway `POST /agentic-chat/conversations` endpoint that
serves two versions of its contract, chosen by media type, to explore what
a versioned API of our own would mean if we replaced AG-UI.

## Before and after

| Today                                             | After the spike                                               |
| ------------------------------------------------- | ------------------------------------------------------------- |
| The API has one contract, under a `/v1` prefix    | One endpoint serves two contracts at the same URL             |
| Clients send and accept `application/json`        | Clients name a version in `Accept` and `Content-Type`         |
| A Zod schema validates each request               | The version picks which Zod schemas validate and shape a body |
| A conversation is an AG-UI thread, made on invoke | A Conversation is created on its own, in `conversation-store` |

## What you'll experience

You check out the spike branch, deploy chat-api to your dev environment and
create a conversation:

```http
POST /agentic-chat/conversations
end-user-id: 0b6a…
Content-Type: application/vnd.agentic-chat+json; version=2026-12-01
Accept: application/vnd.agentic-chat+json; version=2026-12-01

{}
```

You get a `201` back, labelled with your version:

```json
{
  "id": "3f1c9a7e-2b4d-4e8a-9c61-5d7f0b2a8e14",
  "type": "conversation",
  "messagesUrl": "/agentic-chat/conversations/3f1c9a7e-2b4d-4e8a-9c61-5d7f0b2a8e14/messages"
}
```

You repeat it with `version=2027-03-01`. Now `{}` is refused with a `422`,
as this version requires `firstMessageAt`. Send one and the response adds
`firstMessageAt` and `lastMessageAt`, with `lastMessageAt` `null`. Leave
the headers out and you get `2026-12-01`, the default. Name a version that
doesn't exist and you get a `415` or `406`.

Nothing is merged. Findings go in Kevin Dew's notes, to feed the decision
on replacing AG-UI.

## Decide

### 1. Where should a request carry its version?

**Recommended:** as a `version` parameter on a vendor media type,
`application/vnd.agentic-chat+json`, in `Accept` for the response and
`Content-Type` for the request.

Every version shares one URL per resource, and the version travels with
each request in both directions. It costs visibility: API Gateway, its
logs and WAF route on the path, so they can't tell versions apart, and the
Lambda does all the negotiation.

- **Alternative:** a path prefix, such as `/v2/...`, as `/v1` is today, or
  a custom `API-Version` header. A path is easy to see and route, but each
  version needs its own routes, and URLs the API hands out, such as
  `messagesUrl`, carry a version a client may not want.

### 2. What version does a request without one get?

**Recommended:** the version a constant names as the default, starting
at `2026-12-01`.

Adding a version doesn't change what an unversioned client gets. Moving
the default is a deliberate, one-line change. The cost is that an
unversioned client stays on old behaviour until the default moves, and
moving it is a breaking change for that client.

- **Alternative:** always the latest, so an unversioned client gets new
  behaviour without asking, but breaks whenever a version adds a rule.
  Or reject the request, so every client must choose.

### 3. How should the code hold several versions?

**Recommended:** each version gets its own complete request and response
schemas in `services/chat-api/src/agentic-chat-protocol`. A function
returns the schemas for a given version, and one handler serves every
version, working with a union of the versions' bodies.

You can read a version's contract on its own, and adding one means adding
an entry, not editing branches. It costs repetition, as most fields are
the same in each version. The handler must narrow the union by version
before it can read a field only some versions have, such as
`firstMessageAt`.

- **Alternative:** one schema per endpoint, with the handler branching on
  version for the fields that differ. Less repeated, but each version's
  contract is spread across conditions.

## Know

- **Versions are dates,** `2026-12-01` and `2027-03-01`.
- **Plain `application/json` and `*/*` count as no version,** so default
  clients such as curl and `fetch` get the default version.
- **An unknown version is refused:** `415` when `Content-Type` names it,
  `406` when `Accept` does. `Content-Type` and `Accept` naming different
  versions is a `406`.
- **The response's `Content-Type` names the version served,** so a client
  can check what it got.
- **Access is unchanged.** Cognito auth, the `end-user-id` header and
  WAF's per-user limit for other requests all apply.
- **Conversations go in a new ElectroDB service, `conversation-store`,**
  on the existing chat-api table, with the same one-year expiry as threads.
- **`/agentic-chat` has no `/v1` prefix,** as the media type carries the
  version.

## Following precedent

The handler uses `endUserRequestHandler` and middy, with Zod validating
requests. `Conversation` is modelled on `Thread`. It gets its own Lambda
in `chat-api-stack.ts`, with vitest tests beside the code.

## Not in this change

- Merging the spike. It lives on a branch.
- Generating an OpenAPI spec for either version.
- Any other endpoint, including the `messagesUrl` it links to.
- Linking conversations to threads, runs or turns.
- Changes to demo-ui.
- Deprecating or retiring a version.

## What could bite us

- **The shared validators take one schema, fixed when the handler is
  built.** The versioned one gets its schema per request, so the event's
  body is a union. Narrowing it by version may be awkward to type. How
  awkward is one of the spike's findings.

## Delivery

One spike branch, deployed to a developer's own dev environment and never
merged. Only this spec goes through a pull request.

---

## Build sheet

Reference for the implementer. It records agreed facts, not arguments.

### Steps

1. Branch `spike/agentic-chat-api-versioning` from `main`.
2. Add `src/agentic-chat-protocol/versions.ts`: the media type, the
   versions as a const tuple, and a `DEFAULT_VERSION` constant set to
   `2026-12-01`.
3. Add `src/agentic-chat-protocol/conversation-schemas.ts`, keyed by
   version:
   - `2026-12-01`: request `{}`, strict. Response `id`, `type`
     (`'conversation'`), `messagesUrl`.
   - `2027-03-01`: request `{ firstMessageAt }`, an ISO datetime, strict.
     Response adds `firstMessageAt` and `lastMessageAt`, nullable.
   - A function returning the request and response schemas for a version,
     and union types of every version's request and response bodies.
4. Add `src/http/agentic-chat-version.ts`: middleware that reads the
   version from `Content-Type` and `Accept`, defaults to `DEFAULT_VERSION`,
   rejects unknown versions, validates the body with that version's
   request schema, and puts the version on the event.
5. Add `src/persistence/conversation-store.ts`: a `Conversation` entity in
   service `conversation-store`, entity `conversation`, version `1`, with
   `conversationId`, `endUserId`, `createdAt`,
   `updatedAt`, `expiresAt`, and optional `firstMessageAt` and
   `lastMessageAt`. Primary key `pk: conversationId`, `sk: []`. Expiry from
   `chatRegularRetention`.
6. Add `src/persistence/conversations.ts`: `createConversation`, a put
   conditioned on the record being absent.
7. Add `src/handlers/agentic-chat/create-conversation.ts`: returns `201`
   with the body from the negotiated version's response schema and a
   `Content-Type` naming that version.
8. In `chat-api-stack.ts`, add the Lambda with `CHAT_API_TABLE_NAME`,
   grant it write access to the table, and route
   `POST /agentic-chat/conversations` to it.
9. Deploy with `scripts/cdk-deploy.sh` and run the checks below against it.

### Edge cases

- If `Content-Type` and `Accept` are missing, plain `application/json`
  or `*/*`, then the request is treated as `DEFAULT_VERSION`.
- If one header names a version and the other doesn't, then the named
  version is used.
- If they name different versions, then `406`.
- If either names a version not in `versions.ts`, then `415` or `406`.
- If `2026-12-01` receives `firstMessageAt`, then `422`, as its body is
  strict.
- If `2026-12-01` creates a conversation, then `firstMessageAt` isn't
  stored, and a `2027-03-01` view of it would show `null`.

### Checks

- `scripts/dev-checks.sh` passes.
- Unit tests cover version negotiation, each version's request and
  response schemas, and the handler for each version.
- A CDK test asserts the new Lambda and route exist.
- Against the dev deployment: each version with a valid and an invalid
  body, no headers, and an unknown version.
