from collections.abc import AsyncIterator
from typing import Any, Literal
from uuid import uuid4

from ag_ui.core import (
    ActivitySnapshotEvent,
    BaseEvent,
    CustomEvent,
    EventType,
    RawEvent,
    RunErrorEvent,
    RunFinishedEvent,
    TextMessageContentEvent,
    TextMessageEndEvent,
    TextMessageStartEvent,
)
from ag_ui_strands import ToolResultContext

from agentic_answers_agent.tools.out_of_scope import RESPONSES
from agentic_answers_agent.tools.search_govuk import SearchFailure

# Each has the same wording as the guardrail's own message, in
# cdk/src/bedrock-guardrail-configs/basic-guardrail.ts, which Bedrock streams
# first. With async checking, it streams the blocked output message straight
# onto the end of the cut-off assistant message, so the client replaces both.
#
# TODO: These are placeholders that content designers haven't reviewed. We
# could pass them to the agent as parameters from the guardrail's config, so
# there's only one copy.
BLOCKED_INPUT_MESSAGE = "The message you sent contained banned content."
BLOCKED_OUTPUT_MESSAGE = (
    "The generated response did not meet our quality standards, "
    "please rephrase and ask again."
)

# Fixed, as the search's own error can include the OpenSearch host.
SEARCH_FAILED_ERROR_CODE = "SEARCH_FAILED"
SEARCH_FAILED_ERROR_MESSAGE = "The agent could not search GOV.UK."

type BlockedRole = Literal["user", "assistant"]

type BroadcastEvent = tuple[EventType, frozenset[tuple[str, str]]]


def _broadcast_event(event_type: EventType, **attributes: str) -> BroadcastEvent:
    return event_type, frozenset(attributes.items())


# Keep this in sync with RELAYED_EVENT_TYPES and RELAYED_ACTIVITIES in the
# Chat API's src/streaming/agent-event-stream.ts, which drops anything else.
#
# TODO: Find a better way to keep the agent's and the Chat API's events in
# sync. See CHAT-1378.
BROADCAST_EVENTS: frozenset[BroadcastEvent] = frozenset(
    {
        _broadcast_event(EventType.RUN_STARTED),
        _broadcast_event(EventType.RUN_FINISHED),
        _broadcast_event(EventType.RUN_ERROR),
        _broadcast_event(EventType.TEXT_MESSAGE_START),
        _broadcast_event(EventType.TEXT_MESSAGE_CONTENT),
        _broadcast_event(EventType.TEXT_MESSAGE_END),
        _broadcast_event(
            EventType.ACTIVITY_SNAPSHOT, activity_type="guardrailTriggered"
        ),
        _broadcast_event(EventType.ACTIVITY_SNAPSHOT, activity_type="outOfScope"),
    }
)


class AgentEvents:
    def __init__(self) -> None:
        self._last_guardrail_trace: dict[str, Any] | None = None
        self.search_failure = SearchFailure()

    def handle(self, strands_event: BaseEvent) -> list[BaseEvent]:
        event = self._transform(strands_event)
        return [event] if self._is_broadcast(event) else []

    def _transform(self, strands_event: BaseEvent) -> BaseEvent:
        match strands_event:
            case RawEvent(
                event={"event": {"metadata": {"trace": {"guardrail": dict(trace)}}}}
            ):
                self._last_guardrail_trace = trace
            case CustomEvent(
                name="AgentStopped", value={"stop_reason": "guardrail_intervened"}
            ):
                return self._guardrail_triggered(self._blocked_role())
            case RunFinishedEvent(usage=usage) if self.search_failure.happened:
                return RunErrorEvent(
                    type=EventType.RUN_ERROR,
                    message=SEARCH_FAILED_ERROR_MESSAGE,
                    code=SEARCH_FAILED_ERROR_CODE,
                    usage=usage,
                )
        return strands_event

    def _is_broadcast(self, event: BaseEvent) -> bool:
        return any(
            event.type == event_type
            and all(getattr(event, name, None) == value for name, value in attributes)
            for event_type, attributes in BROADCAST_EVENTS
        )

    # Bedrock can stop the agent with guardrail_intervened without sending a
    # trace, if tracing is turned off or the metadata chunk that carries it
    # never arrives. Strands' own safety net redacts memory in that case, and
    # we do the same: it counts as a blocked assistant message, so what
    # streamed is never kept.
    # https://github.com/strands-agents/harness-sdk/blob/python/v1.65.0/strands-py/src/strands/models/bedrock.py#L1736-L1739
    #
    # TODO: Look into blocks after a tool has returned. The guardrail then
    # checks the tool's result as the latest message, so a block on the input
    # may be because of the tool's result, not the user's message. For now we
    # still count it as a blocked user message, so the user is told their
    # message contained banned content when it might not have.
    def _blocked_role(self) -> BlockedRole:
        if self._last_guardrail_trace and self._has_blocked_policy(
            self._last_guardrail_trace.get("inputAssessment")
        ):
            return "user"
        return "assistant"

    # Activity messages share an id space with text messages, so this can't
    # reuse the id of the text the run streamed.
    def _guardrail_triggered(self, blocked: BlockedRole) -> ActivitySnapshotEvent:
        content = BLOCKED_INPUT_MESSAGE if blocked == "user" else BLOCKED_OUTPUT_MESSAGE
        return ActivitySnapshotEvent(
            type=EventType.ACTIVITY_SNAPSHOT,
            message_id=str(uuid4()),
            activity_type="guardrailTriggered",
            content={"blocked": blocked, "content": content},
        )

    # The same rule as Strands' own _find_detected_and_blocked_policy: any
    # policy, however deeply nested, that was detected and blocked.
    # https://github.com/strands-agents/harness-sdk/blob/python/v1.65.0/strands-py/src/strands/models/bedrock.py#L1905-L1926
    def _has_blocked_policy(self, assessment: object) -> bool:
        match assessment:
            case {"action": "BLOCKED", "detected": True}:
                return True
            case dict():
                return any(
                    self._has_blocked_policy(value) for value in assessment.values()
                )
            case list():
                return any(self._has_blocked_policy(item) for item in assessment)
        return False


# ag-ui-strands doesn't stream the canned response the out_of_scope tool ends the
# turn with, so this sends it, followed by an outOfScope activity with its
# category. ag-ui-strands also calls this when Strands rejects the tool's
# input, such as an unknown category. The model then sees the error and
# carries on, so this sends nothing.
#
# Each response gets a new message id, rather than the context's, because
# ag-ui-strands gives every tool result in a batch the same one.
async def out_of_scope_response(context: ToolResultContext) -> AsyncIterator[BaseEvent]:
    match context.tool_input:
        case {"category": str() as category} if category in RESPONSES:
            message_id = str(uuid4())
            yield TextMessageStartEvent(
                type=EventType.TEXT_MESSAGE_START,
                message_id=message_id,
                role="assistant",
            )
            yield TextMessageContentEvent(
                type=EventType.TEXT_MESSAGE_CONTENT,
                message_id=message_id,
                delta=RESPONSES[category],
            )
            yield TextMessageEndEvent(
                type=EventType.TEXT_MESSAGE_END, message_id=message_id
            )
            yield ActivitySnapshotEvent(
                type=EventType.ACTIVITY_SNAPSHOT,
                message_id=str(uuid4()),
                activity_type="outOfScope",
                content={"category": category},
            )
