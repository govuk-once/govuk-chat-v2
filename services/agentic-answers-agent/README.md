# Agentic answers agent

An AgentCore agent that answers questions about GOV.UK, and streams its
answers as AG-UI events. It searches GOV.UK content in GOV.UK Chat V1's
OpenSearch index, using the connection details in the
`govuk-chat-v2-opensearch` secret. That secret is only in the dev account
for now.

If a search fails, such as when OpenSearch is down, the agent doesn't
answer. It logs why and ends the run with a `RUN_ERROR` whose code is
`SEARCH_FAILED`. The error's message is fixed, as the search's own error can
include the OpenSearch host.

A Bedrock guardrail, created by the agent's stack, checks each user message
and each assistant message. When it steps in, the agent sends a
`guardrailTriggered` activity, which [Events](#events) describes.

When a message is outside the scope of GOV.UK Chat, the agent calls its
`out_of_scope` tool, which responds with a fixed message for the kind of
message it is, and sends an `outOfScope` activity.

## Usage

Deploy the agent's infrastructure with:

```
./scripts/cdk-deploy.sh
```

Then run it on your own machine with:

```
./scripts/agentcore-inspector.sh
```

Ask it a question about GOV.UK, such as "How do I renew my passport?".

After changing the agent's code, stop and restart the script to pick up the
changes. You do not need to deploy the stack again.

See the
[AgentCore CLI wrapper](../../libs/python/agentcore-cli-wrapper/README.md) for
what that needs and what else you can pass it.

## Events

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

### When the guardrail steps in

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

Both are in `src/agentic_answers_agent/agent_events.py`, with the same
wording as the guardrail's own messages in the CDK config.

A block with no trace counts as a blocked assistant message, so a blocked
assistant message is never kept by mistake.

Once a tool such as search has returned, the guardrail checks its result as
the latest message, so a block on the input may not be the user's message. For
now, it still counts as a blocked user message, so the user is told their
message contained banned content when it might not have. We'll look at that
separately.

### When a message is out of scope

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
