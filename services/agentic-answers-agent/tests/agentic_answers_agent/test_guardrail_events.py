from typing import Any

from ag_ui.core import (
    BaseEvent,
    CustomEvent,
    EventType,
    RawEvent,
    RunFinishedEvent,
    RunStartedEvent,
    TextMessageContentEvent,
    TextMessageEndEvent,
    TextMessageStartEvent,
    ToolCallResultEvent,
)

from agentic_answers_agent.guardrail_events import (
    BLOCKED_ANSWER_MESSAGE,
    GuardrailEvents,
)


def guardrail_trace_event(guardrail: dict[str, Any]) -> RawEvent:
    return RawEvent(
        type=EventType.RAW,
        event={"event": {"metadata": {"trace": {"guardrail": guardrail}}}},
        source="strands",
    )


user_message_blocked_trace_event = guardrail_trace_event(
    {
        "inputAssessment": {
            "guardrail-id": {
                "contentPolicy": {
                    "filters": [
                        {
                            "type": "PROMPT_ATTACK",
                            "confidence": "MEDIUM",
                            "filterStrength": "HIGH",
                            "action": "BLOCKED",
                            "detected": True,
                        }
                    ]
                }
            }
        },
        "actionReason": "Guardrail blocked.",
    }
)

answer_blocked_trace_event = guardrail_trace_event(
    {
        "inputAssessment": {"guardrail-id": {}},
        "outputAssessments": {
            "guardrail-id": [
                {
                    "topicPolicy": {
                        "topics": [
                            {
                                "name": "Passports",
                                "type": "DENY",
                                "action": "BLOCKED",
                                "detected": True,
                            }
                        ]
                    }
                }
            ]
        },
        "actionReason": "No action.\nGuardrail blocked.",
    }
)

run_started = RunStartedEvent(type=EventType.RUN_STARTED, thread_id="t", run_id="r")
run_finished = RunFinishedEvent(type=EventType.RUN_FINISHED, thread_id="t", run_id="r")
agent_stopped_by_guardrail = CustomEvent(
    type=EventType.CUSTOM,
    name="AgentStopped",
    value={"stop_reason": "guardrail_intervened"},
)
search_result = ToolCallResultEvent(
    type=EventType.TOOL_CALL_RESULT,
    message_id="tool-msg-1",
    tool_call_id="tool-1",
    content="Search results",
)


def text_message(message_id: str, text: str) -> list[BaseEvent]:
    return [
        TextMessageStartEvent(
            type=EventType.TEXT_MESSAGE_START, message_id=message_id, role="assistant"
        ),
        TextMessageContentEvent(
            type=EventType.TEXT_MESSAGE_CONTENT, message_id=message_id, delta=text
        ),
        TextMessageEndEvent(type=EventType.TEXT_MESSAGE_END, message_id=message_id),
    ]


def processed(events: list[BaseEvent]) -> list[BaseEvent]:
    guardrail_events = GuardrailEvents()
    return [
        processed_event
        for event in events
        for processed_event in guardrail_events.process(event)
    ]


def guardrail_triggered(
    blocked: str, message_ids: list[str], content: str
) -> CustomEvent:
    return CustomEvent(
        type=EventType.CUSTOM,
        name="guardrailTriggered",
        value={"blocked": blocked, "messageIds": message_ids, "content": content},
    )


def test_passes_an_ordinary_run_through_unchanged():
    events = [run_started, *text_message("msg-1", "SSP is weekly."), run_finished]

    assert processed(events) == events


def test_tells_a_blocked_user_message_from_its_trace():
    blocked_input_message = text_message(
        "msg-1", "The message you sent contained banned content"
    )

    assert processed(
        [
            run_started,
            *blocked_input_message,
            user_message_blocked_trace_event,
            agent_stopped_by_guardrail,
            run_finished,
        ]
    ) == [
        run_started,
        *blocked_input_message,
        user_message_blocked_trace_event,
        guardrail_triggered(
            "user", ["msg-1"], "The message you sent contained banned content"
        ),
        run_finished,
    ]


def test_puts_the_blocked_answer_message_in_place_of_a_blocked_answer():
    events = processed(
        [
            run_started,
            *text_message("msg-1", "Searching for passports"),
            search_result,
            *text_message("msg-2", "A harmful answer"),
            answer_blocked_trace_event,
            agent_stopped_by_guardrail,
            run_finished,
        ]
    )

    assert agent_stopped_by_guardrail not in events
    assert events[-2:] == [
        guardrail_triggered("assistant", ["msg-1", "msg-2"], BLOCKED_ANSWER_MESSAGE),
        run_finished,
    ]


def test_counts_an_input_block_after_a_tool_has_returned_as_a_blocked_answer():
    events = processed(
        [
            search_result,
            user_message_blocked_trace_event,
            agent_stopped_by_guardrail,
            run_finished,
        ]
    )

    assert events[-2] == guardrail_triggered("assistant", [], BLOCKED_ANSWER_MESSAGE)


def test_counts_a_block_without_a_trace_as_a_blocked_answer():
    events = processed([agent_stopped_by_guardrail, run_finished])

    assert events[-2] == guardrail_triggered("assistant", [], BLOCKED_ANSWER_MESSAGE)


def test_passes_other_reasons_the_agent_stopped_through():
    max_tokens = CustomEvent(
        type=EventType.CUSTOM,
        name="AgentStopped",
        value={"stop_reason": "max_tokens"},
    )

    assert processed([max_tokens, run_finished]) == [max_tokens, run_finished]
