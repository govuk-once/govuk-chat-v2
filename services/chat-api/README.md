# Chat API

TypeScript Lambda serverless HTTP API.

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

A thread runs one message at a time. Invoking a thread that is already
running, reusing a `runId`, or reusing a message id all return `409`. The
claim on a thread is released when the run ends, and leases for the
lambda's timeout so an instance that dies without releasing cannot block
the thread for longer than it could have been running.

Nothing is recorded for a run that ends in an error. A run and its message
are stored as the run finishes, just before `RUN_FINISHED` reaches the
client, and expire alongside the thread.

The stream carries only `RUN_STARTED`, `RUN_FINISHED`, `RUN_ERROR`,
`TEXT_MESSAGE_*` and the agent's `guardrailTriggered` event. The agent already
sends only these. The API checks each event's type again, and drops and logs
the type of anything else, such as tool calls and `RAW` events, before it
streams or stores anything.

### When the guardrail steps in

When the agent's guardrail blocks a user message or an assistant message, the
agent sends a `guardrailTriggered` event, which the
[agent's README](../agentic-answers-agent/README.md#when-the-guardrail-steps-in)
describes. The API stores the event's `content` as the assistant turn's
message, in place of what streamed, and sets the assistant turn's
`guardrailBlocked` to the event's `blocked`. It then passes the event on, with
only the fields it has checked, so a client that's already streamed the
assistant message can show `content` in its place. If the API can't read the
event, it ends the stream with `RUN_ERROR` rather than store an assistant
message the guardrail may have blocked.

## Turns

Each run is also stored as a user turn and an assistant turn.
`GET /v1/threads/{threadId}/turns` returns a thread's turns, oldest first.
Each has an `id`, a `sender` of `user` or `assistant`, a `createdAt` and
its `messages`, as AG-UI message objects. If the guardrail stepped in, the
run's assistant turn also has `guardrailBlocked`: `user` or `assistant`,
for the message it blocked. A page holds up to 100 turns, with
`earlierTurnsUrl` and `laterTurnsUrl` to reach the rest.

## Feedback

An end user can react to an assistant message once, with
`POST /v1/threads/{threadId}/messages/{messageId}/feedback` and a body of
`{ "reaction": "positive" }` or `{ "reaction": "negative" }`. The
`messageId` is the message's `id` from `GET /v1/threads/{threadId}/messages`.
A recorded reaction returns `201` with `{}`.

It returns `404` if the thread isn't the end user's, or the message isn't
in it, has expired or is a user message. It returns `409` if the message
already has a reaction, and `422` if the `end-user-id` header, `threadId`
or `messageId` isn't a UUID, or the body has anything other than a
recognised reaction. A reaction can't be changed once given.

A reaction expires a year after it is given, so it can outlive the message
it is for.

In `GET /v1/threads/{threadId}/messages`, an assistant message with a
reaction has `feedback`, with its `reaction` and `createdAt`. One without a
reaction has a `feedbackUrl` instead, the relative path to give feedback on
it. User messages have neither.

## Rate limits

These limits apply at the API Gateway, before the lambda runs:

- `POST /v1/threads/invoke` accepts 15 requests a second, with a burst of
  30, and each other endpoint accepts 180 requests a second, with a burst
  of 360. These apply to the whole stage, not to each client, so every
  client shares them.
- Each end user, identified by the `end-user-id` header, can send 15
  `POST /v1/threads/invoke` requests a minute, and 180 other requests a
  minute, such as listing messages or giving feedback. Each request counts
  towards exactly one of these, so other requests don't use up the
  allowance for invoking the agent.

Requests over any limit receive `429` with the API's usual
`{ "error": "..." }` body. The per-end-user limits are evaluated before
authentication, so an unauthenticated flood is counted and blocked too.

The per-end-user limits are WAF rate rules. WAF checks the counts about
every ten seconds, so a burst can exceed a limit before blocking
begins, and blocking lasts until the count for the last minute drops
below the limit again.
