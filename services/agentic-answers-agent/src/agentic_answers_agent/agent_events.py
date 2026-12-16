from collections.abc import AsyncIterator
from typing import Any
from uuid import uuid4

from ag_ui.core import (
    ActivitySnapshotEvent,
    BaseEvent,
    CustomEvent,
    EventType,
    RawEvent,
    TextMessageContentEvent,
    TextMessageEndEvent,
    TextMessageStartEvent,
)
from ag_ui_strands import ToolResultContext

from agentic_answers_agent.guardrail_blocks import (
    BLOCKED_INPUT_MESSAGE,
    BLOCKED_OUTPUT_MESSAGE,
    BlockedRole,
    blocked_role,
)
from agentic_answers_agent.tools.out_of_scope import RESPONSES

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
                return self._guardrail_triggered(
                    blocked_role(self._last_guardrail_trace)
                )
        return strands_event

    def _is_broadcast(self, event: BaseEvent) -> bool:
        return any(
            event.type == event_type
            and all(getattr(event, name, None) == value for name, value in attributes)
            for event_type, attributes in BROADCAST_EVENTS
        )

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
