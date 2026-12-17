# Agentic answers agent

An AgentCore agent that answers questions about GOV.UK. It searches GOV.UK
content in GOV.UK Chat V1's OpenSearch index, using the connection details in
the `govuk-chat-v2-opensearch` secret. That secret is only in the dev account
for now.

It comes in two versions, which share the agent's setup in
`src/agentic_answers_agent/agent_setup.py`:

- `agentic_chat_api_main.py` streams the Agentic Chat API's stream events,
  from
  [agentic-chat-api-spec](../../libs/typescript/agentic-chat-api-spec/README.md).
  This is the version that runs, locally and when deployed.
- `main.py` streams AG-UI events. The Chat API only relays AG-UI events for
  now, so switch to this version to use the agent with the Chat API and
  demo-ui.

A Bedrock guardrail, created by the agent's stack, checks each user message
and each assistant message. When a message is outside the scope of GOV.UK
Chat, the agent calls its `out_of_scope` tool, which responds with a fixed
message for the kind of message it is. Each version sends its own events for
these, which the sections on each version describe.

## Choosing the version

`agentcore/agentcore.json` sets which version runs. Change its runtime's
`entrypoint` and `protocol` together:

| Version          | `entrypoint`                                         | `protocol` |
| ---------------- | ---------------------------------------------------- | ---------- |
| Agentic Chat API | `src/agentic_answers_agent/agentic_chat_api_main.py` | `HTTP`     |
| AG-UI            | `src/agentic_answers_agent/main.py`                  | `AGUI`     |

The agent's CDK stack reads the same `entrypoint`, so deploy again after
switching to change the deployed version too. `protocol` only tells the
AgentCore CLI how to talk to the agent locally.

## Usage

Deploy the agent's infrastructure with:

```
./scripts/cdk-deploy.sh
```

Then run it on your own machine with:

```
./scripts/agentcore-inspector.sh --logs
```

For the AG-UI version, ask it a question about GOV.UK in the Inspector's
chat pane, such as "How do I renew my passport?".

The Inspector's chat pane only shows AG-UI events, so it stays empty for the
Agentic Chat API version. Send it a message from a second terminal instead:

```
curl -N localhost:8080/invocations \
  -H 'Content-Type: application/json' \
  -H "X-Amzn-Bedrock-AgentCore-Runtime-Session-Id: $(uuidgen)" \
  -d '{"endUserId": "dev-user", "input": {"type": "textInput", "content": "How do I renew my passport?"}}'
```

Send the same session id again to carry on the conversation.

After changing the agent's code, stop and restart the script to pick up the
changes. You do not need to deploy the stack again.

See the
[AgentCore CLI wrapper](../../libs/python/agentcore-cli-wrapper/README.md) for
what that needs and what else you can pass it.

## Telling which message the guardrail blocked

Both versions read the guardrail's last trace to tell whether it blocked the
user message or the assistant message.

Both are in `src/agentic_answers_agent/guardrail_blocks.py`, with the same
wording as the guardrail's own messages in the CDK config.

A block with no trace counts as a blocked assistant message, so a blocked
assistant message is never kept by mistake.

Once a tool such as search has returned, the guardrail checks its result as
the latest message, so a block on the input may not be the user's message. For
now, it still counts as a blocked user message, so the user is told their
message contained banned content when it might not have. We'll look at that
separately.

## The Agentic Chat API version

### Invoking it

The request body has the end user's id and their message, as a `textInput`
from the Agentic Chat API:

```json
{
  "endUserId": "user-123",
  "input": { "type": "textInput", "content": "How do I renew my passport?" }
}
```

The agent keeps the conversation in AgentCore Memory, keyed by the AgentCore
session id, so a caller sends the same session id for every message in a
conversation. A request without a session id gets a `400`, and an invalid
body a `422`.

### Events

The agent streams Server-Sent Events, each with one event as JSON in its
`data`. A stream starts with `invokeStartedEvent`, whose `invokeId` is
AgentCore's request id, and ends with `invokeSucceededEvent` or
`invokeFailedEvent`. In between, the agent sends:

- the model's text as `textBlockStartedEvent`, `textBlockDeltaEvent` and
  `textBlockEndedEvent`, one block for each text content block the model
  writes
- a guardrail block as a `guardrailTriggered` `updateEvent`, then a
  `componentBlockEvent`
- an out-of-scope response as a `componentBlockEvent`

It sends nothing else: tool calls and results, thinking and the guardrail's
trace never leave the agent. `src/agentic_answers_agent/stream_event_translator.py`
turns Strands' events into these, and `stream_events.py` defines them.

Any error ends the stream with `invokeFailedEvent`, whose `reason` is the
error's type. The error's message could hold the conversation, so it's never
sent or logged.

#### When the guardrail steps in

When the guardrail blocks a user message or an assistant message, Strands
ends the invocation with `guardrail_intervened`, and the agent sends a
`guardrailTriggered` update, then a `guardrailNotice` component block:

```json
{
  "type": "updateEvent",
  "updateType": "guardrailTriggered",
  "source": "assistantMessage",
  "clearAssistantMessage": true
}
```

```json
{
  "type": "componentBlockEvent",
  "block": {
    "id": "6f1c2a4e-…",
    "type": "componentBlock",
    "componentBlockType": "guardrailNotice",
    "data": {
      "content": {
        "type": "textContent",
        "text": "The generated response did not meet our quality standards, please rephrase and ask again.",
        "format": "plain"
      }
    },
    "fallbackContent": {…}
  }
}
```

To tell which message was blocked, the agent reads the guardrail's last trace:

- **A blocked user message.** Bedrock doesn't call the model, and streams the
  guardrail's blocked input message as text. The block's content is
  `BLOCKED_INPUT_MESSAGE`.
- **A blocked assistant message.** With async checking, some or all of the
  assistant message has already streamed, followed straight away by the
  guardrail's blocked output message. The block's content is
  `BLOCKED_OUTPUT_MESSAGE`.

The update's `source` says which it was. Either way some text has already
streamed, so the update always sets `clearAssistantMessage`, for the client
to show the notice in its place.

#### When a message is out of scope

The `out_of_scope` tool ends the turn with the canned response for the
category the model chose, from
`src/agentic_answers_agent/tools/out_of_scope.py`. Strands doesn't stream
that response, so the agent sends the tool's result as an
`outOfScopeNotice` component block, with the response as markdown in its
`content` and `fallbackContent`.

## The AG-UI version

### Events

Of ag-ui-strands' events, the agent sends only the ones the Chat API and its
clients need: `RUN_STARTED`, `RUN_FINISHED`, `RUN_ERROR`, `TEXT_MESSAGE_*`
and its own `guardrailTriggered` and `outOfScope` activities. It drops the
rest, such as tool calls, thinking and `RAW` events, which can carry the
guardrail's trace, a tool's full result or the model's thinking. So the
inspector doesn't show searches either.

The Chat API checks each event's type against its own list too, so a new
event for clients needs adding in both places: to `BROADCAST_EVENTS` in
`src/agentic_answers_agent/agent_events.py`, and to the Chat API's
`src/streaming/agent-event-stream.ts`. List an `ACTIVITY_SNAPSHOT` event
with its `activity_type`, as `guardrailTriggered` is, so that only the
activities we expect go out. The Chat API also needs a schema for each
activity's content.

Anything of our own for a client to show goes out as an
[activity](https://docs.ag-ui.com/concepts/messages#activity-messages)
rather than a `CUSTOM` event. Activities are messages, so they can be stored
in the turn and shown again when a thread loads, and they're never sent to
the model.

#### When the guardrail steps in

When the guardrail blocks a user message or an assistant message,
ag-ui-strands sends a `CUSTOM` event named `AgentStopped`, with `stop_reason`
set to `guardrail_intervened`, once the agent has finished. The agent sends a
`guardrailTriggered` activity in its place:

```json
{
  "type": "ACTIVITY_SNAPSHOT",
  "messageId": "6f1c2a4e-…",
  "activityType": "guardrailTriggered",
  "content": {
    "blocked": "assistant",
    "content": "The generated response did not meet our quality standards, please rephrase and ask again."
  }
}
```

`blocked` is `user` or `assistant`. A client shows `content` in place of the
assistant messages the run streamed. Each activity gets a new `messageId`,
as activities share an id space with text messages.

To tell which message was blocked, the agent reads the guardrail's last trace,
from a `RAW` event:

- **A blocked user message.** Bedrock doesn't call the model, and streams the
  guardrail's blocked input message as the assistant message. The activity's
  `content` is `BLOCKED_INPUT_MESSAGE`.
- **A blocked assistant message.** With async checking, some or all of the
  assistant message has already streamed, followed straight away by the
  guardrail's blocked output message. The activity's `content` is
  `BLOCKED_OUTPUT_MESSAGE`, to show in place of both.

#### When a message is out of scope

The `out_of_scope` tool ends the turn with the canned response for the
category the model chose, from
`src/agentic_answers_agent/tools/out_of_scope.py`. ag-ui-strands doesn't
stream that response, so the agent sends it as an ordinary assistant
message, followed by an `outOfScope` activity with the category:

```json
{
  "type": "ACTIVITY_SNAPSHOT",
  "messageId": "2b7e0c1d-…",
  "activityType": "outOfScope",
  "content": { "category": "non_english" }
}
```

A client can show the response like any other, and use the activity to tell
an out-of-scope response apart. The tool call itself is never sent.
