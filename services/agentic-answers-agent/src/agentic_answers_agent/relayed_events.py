from ag_ui.core import BaseEvent, CustomEvent, EventType

# Only these of ag-ui-strands' events, and the guardrailTriggered event, leave
# the agent. Others, such as RAW, TOOL_CALL_RESULT and REASONING_*, can carry
# the guardrail's trace, a tool's full result or the model's thinking.
RELAYED_EVENT_TYPES = frozenset(
    {
        EventType.RUN_STARTED,
        EventType.RUN_FINISHED,
        EventType.RUN_ERROR,
        EventType.TEXT_MESSAGE_START,
        EventType.TEXT_MESSAGE_CONTENT,
        EventType.TEXT_MESSAGE_END,
    }
)


def is_relayed(event: BaseEvent) -> bool:
    match event:
        case CustomEvent(name="guardrailTriggered"):
            return True
    return event.type in RELAYED_EVENT_TYPES
