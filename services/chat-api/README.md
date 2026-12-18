# Chat API

The HTTP API that client applications use to hold conversations with
GOV.UK Chat on behalf of their end users. It sends each user message to the
[agentic-answers-agent](../agentic-answers-agent/README.md) and streams the
reply back as [AG-UI](https://docs.ag-ui.com) events. It also stores each
conversation so a client can list its earlier messages and record feedback
on replies.

Clients authenticate with Cognito client credentials and identify the end
user in an `end-user-id` header. It runs as TypeScript Lambda functions
behind API Gateway, and stores data in DynamoDB.

## Usage

To deploy:

```
./scripts/cdk-deploy.sh
```

To invoke:

```
GATEWAY_URL=$(scripts/fetch-cdk-output.sh ChatApiStack GatewayUrl)
export TOKEN_ENDPOINT=$(scripts/fetch-cdk-output.sh ChatApiStack TokenEndpoint)
export USER_POOL_ID=$(scripts/fetch-cdk-output.sh ChatApiStack UserPoolId)
export APP_CLIENT_ID=$(scripts/fetch-cdk-output.sh ChatApiStack AppClientId)

./scripts/api-curl.sh -X POST "${GATEWAY_URL%/}/v1/threads/invoke" \
  -H "Content-Type: application/json" \
  -H "end-user-id: $(uuidgen)" \
  -d '{
    "threadId": "'"$(uuidgen)"'",
    "runId": "'"$(uuidgen)"'",
    "messages": [
      { "id": "'"$(uuidgen)"'", "role": "user", "content": "Tell me about Statutory Sick Pay" }
    ]
  }'
```

## Threads

A thread belongs to the end user in the `end-user-id` header. It is
identified by that header and the client's `threadId` together, so two end
users sending the same `threadId` get separate threads. The API generates
its own id for each thread and uses it as the agent runtime session. The
client never sees that id. `RUN_STARTED` and `RUN_FINISHED` carry the
client's `threadId`. Threads expire a year after their last message.

## Runs and messages

A `runId` and the id of the last message in a request must each be unused
within their thread. They are user input, so they are not expected to be
unique across threads or users, and nothing here looks them up by id alone.
A message id counts as used once a message stored in the thread has it,
whether the user or the agent sent it. The agent's text messages in a run
are stored as one, under the last one's id, so only that id counts for them.
Its other messages, such as activities, are stored under their own ids.

A thread runs one message at a time. Invoking a thread that is already
running, reusing a `runId`, or reusing a message id all return `409`. The
claim on a thread is released when the run ends, and leases for the
lambda's timeout so an instance that dies without releasing cannot block
the thread for longer than it could have been running.

Nothing is recorded for a run that ends in an error. A run and its turns
are stored as the run finishes, just before `RUN_FINISHED` reaches the
client, and expire alongside the thread.

Of the events the agent sends, the stream carries only `RUN_STARTED`,
`RUN_FINISHED`, `RUN_ERROR`, `TEXT_MESSAGE_*` and `ACTIVITY_SNAPSHOT` for
the activity types in `RELAYED_ACTIVITIES`: the agent's
`guardrailTriggered` and `outOfScope`. The agent already sends only these.
The API checks again, and drops and logs the type of anything else, such as
tool calls and `RAW` events, before it streams or stores anything. It checks
a relayed activity, and its content against the schema for its type, and
ends the run with `RUN_ERROR` if it can't read either.

## Turns

Each run is stored as a user turn and an assistant turn.
`GET /v1/threads/{threadId}/turns` returns a thread's turns, oldest first.
Each has an `id`, a `sender` of `user` or `assistant`, a `createdAt` and
its `messages`, as AG-UI message objects. An assistant turn has one
assistant message, holding the run's text, followed by its activities, as
clients show an activity on the assistant message before it. When the run
has a `guardrailTriggered` activity, the assistant message holds the
activity's `content` instead, so the text the guardrail blocked is never
stored. A page holds up to 100 turns, with `earlierTurnsUrl` and
`laterTurnsUrl` to reach the rest.

Just before `RUN_FINISHED`, the stream has a `CUSTOM` event named
`turnIds`, with the run's `userTurnId` and `assistantTurnId`.

## Feedback

An end user can react to an assistant turn once, with
`POST /v1/threads/{threadId}/turns/{turnId}/feedback` and a body of
`{ "reaction": "positive" }` or `{ "reaction": "negative" }`. The
`turnId` is the turn's `id` from `GET /v1/threads/{threadId}/turns`, or
the `assistantTurnId` from the `turnIds` event.
A recorded reaction returns `201` with `{}`.

It returns `404` if the thread isn't the end user's, or the turn isn't
in it, has expired or is a user turn. It returns `409` if the turn
already has a reaction, and `422` if the `end-user-id` header, `threadId`
or `turnId` isn't a UUID, or the body has anything other than a
recognised reaction. A reaction can't be changed once given.

A reaction expires a year after it is given, so it can outlive the turn
it is for.

In `GET /v1/threads/{threadId}/turns`, an assistant turn with a
reaction has `feedback`, with its `reaction` and `createdAt`. One without a
reaction has a `feedbackUrl` instead, the relative path to give feedback on
it. User turns have neither.

## Rate limits

These limits apply at the API Gateway, before the lambda runs. The endpoints
that invoke the agent, `POST /v1/threads/invoke` and adding a message to an
agentic chat conversation, are limited as invokes:

- Each invoke endpoint accepts 15 requests a second, with a burst of 30, and
  each other endpoint accepts 180 requests a second, with a burst of 360.
  These apply to the whole stage, not to each client, so every client
  shares them.
- Each end user, identified by the `end-user-id` header, can send 15 invoke
  requests a minute, across both invoke endpoints, and 180 other requests a
  minute, such as listing turns or giving feedback. Each request counts
  towards exactly one of these, so other requests don't use up the
  allowance for invoking the agent.

Requests over any limit receive `429` with the API's usual
`{ "error": "..." }` body. The per-end-user limits are evaluated before
authentication, so an unauthenticated flood is counted and blocked too.

The per-end-user limits are WAF rate rules. WAF checks the counts about
every ten seconds, so a burst can exceed a limit before blocking
begins, and blocking lasts until the count for the last minute drops
below the limit again.

## Agentic chat API

> [!WARNING]
> An experimental replacement for the AG-UI endpoints above, which may
> change at any time.

The [agentic chat API](../../libs/typescript/agentic-chat-api-spec/README.md)
is served under `/agentic-chat/v{version}`, such as `/agentic-chat/v1`, from
the schemas in its spec library, with a route for each supported version.
Errors have the body that library's `HttpError` and `HttpValidationError`
schemas describe, except for those API Gateway returns itself: `429` has the
chat API's body, while `401`, and the `403` for a path with no route, such as
one with an unsupported version, have API Gateway's default body.

`POST /agentic-chat/v1/conversations`, with a body of `{}`, creates a
conversation for the end user and returns it with `201`. A conversation
expires a day after it's created if it has no messages, and a year after its
latest one otherwise.

```
./scripts/api-curl.sh -X POST "${GATEWAY_URL%/}/agentic-chat/v1/conversations" \
  -H "Content-Type: application/json" \
  -H "end-user-id: $(uuidgen)" \
  -d '{}'
```

`GET /agentic-chat/v1/conversations/{conversationId}` returns the end user's
conversation. It returns `404` for a conversation that has expired or is
another end user's, as for one that doesn't exist.

`POST /agentic-chat/v1/conversations/{conversationId}/messages` adds the end
user's message, sends it to the agent, and streams the assistant message
back as the spec's events. It needs the agent version that emits them,
rather than AG-UI. The agent keeps the conversation in its memory, under the
conversation's id, so it's sent only the new message.

A conversation answers one message at a time, so adding one while another is
being answered returns `409`, as invoking a busy thread does. The API checks
the agent's events against the version's schemas, and drops and logs the
type of any the agent doesn't emit in it. It adds the updates that give the
messages' ids and, once both are stored, the assistant message's
`feedbackUrl`. Nothing is stored for an invocation that fails, and the
stream ends with `invokeFailedEvent`. A guardrail that clears the assistant
message clears it from what's stored too.

With the `id` from creating a conversation as `CONVERSATION_ID`, and the
`end-user-id` it was created with as `END_USER_ID`:

```
./scripts/api-curl.sh -N -X POST \
  "${GATEWAY_URL%/}/agentic-chat/v1/conversations/$CONVERSATION_ID/messages" \
  -H "Content-Type: application/json" \
  -H "end-user-id: $END_USER_ID" \
  -d '{"type": "textInput", "content": "Tell me about Statutory Sick Pay"}'
```

`GET /agentic-chat/v1/conversations/{conversationId}/messages` returns a page
of up to 100 of the conversation's messages, oldest first, starting with the
latest, as the stored user and assistant messages with their blocks. A page
links to those either side of it with `earlierMessagesUrl` and
`laterMessagesUrl`, which carry a `cursor`. An assistant message has its
`feedback`, or a `feedbackUrl` until it has some. It returns `404` for a
conversation the end user doesn't have, as showing one does.

`POST /agentic-chat/v1/conversations/{conversationId}/messages/{messageId}/feedback`,
with a body of `{ "reaction": "positive" }` or `{ "reaction": "negative" }`,
records the end user's reaction to an assistant message, and returns it with
`201`. A message can have one reaction, which can't be changed, so another
returns `409`. It returns `404` if the conversation isn't the end user's, or
the message isn't an assistant message in it. A reaction expires a year after
it's given, so it can outlive its message.
