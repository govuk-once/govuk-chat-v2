from ag_ui.core import (
    CustomEvent,
    EventType,
    RawEvent,
    RunFinishedEvent,
    TextMessageContentEvent,
    ToolCallResultEvent,
)

from agentic_answers_agent.relayed_events import is_relayed


def test_relays_run_and_text_message_events():
    assert is_relayed(
        RunFinishedEvent(type=EventType.RUN_FINISHED, thread_id="t", run_id="r")
    )
    assert is_relayed(
        TextMessageContentEvent(
            type=EventType.TEXT_MESSAGE_CONTENT, message_id="msg-1", delta="Hi"
        )
    )


def test_relays_the_guardrail_triggered_event():
    assert is_relayed(
        CustomEvent(type=EventType.CUSTOM, name="guardrailTriggered", value={})
    )


def test_drops_other_events():
    assert not is_relayed(RawEvent(type=EventType.RAW, event={}, source="strands"))
    assert not is_relayed(
        ToolCallResultEvent(
            type=EventType.TOOL_CALL_RESULT,
            message_id="tool-msg-1",
            tool_call_id="tool-1",
            content="Search results",
        )
    )
    assert not is_relayed(
        CustomEvent(
            type=EventType.CUSTOM,
            name="AgentStopped",
            value={"stop_reason": "max_tokens"},
        )
    )
