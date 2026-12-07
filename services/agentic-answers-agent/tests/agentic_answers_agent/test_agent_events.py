from pathlib import Path
from typing import Any
from unittest.mock import ANY

import pytest
from ag_ui.core import (
    BaseEvent,
    CustomEvent,
    Event,
    EventType,
    RawEvent,
    RunFinishedEvent,
    RunStartedEvent,
    TextMessageContentEvent,
    TextMessageEndEvent,
    TextMessageStartEvent,
    ToolCallResultEvent,
)
from pydantic import TypeAdapter

from agentic_answers_agent.agent_events import (
    BLOCKED_INPUT_MESSAGE,
    BLOCKED_OUTPUT_MESSAGE,
    BROADCAST_EVENTS,
    AgentEvents,
)

BROADCAST_EVENT_EXAMPLES = TypeAdapter(list[Event]).validate_json(
    (
        Path(__file__).parents[2] / "contract" / "broadcast-event-examples.json"
    ).read_text()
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

assistant_message_blocked_trace_event = guardrail_trace_event(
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


def streamed_text(message_id: str, text: str) -> list[BaseEvent]:
    return [
        TextMessageStartEvent(
            type=EventType.TEXT_MESSAGE_START, message_id=message_id, role="assistant"
        ),
        TextMessageContentEvent(
            type=EventType.TEXT_MESSAGE_CONTENT, message_id=message_id, delta=text
        ),
    ]


def text_message_end(message_id: str) -> TextMessageEndEvent:
    return TextMessageEndEvent(type=EventType.TEXT_MESSAGE_END, message_id=message_id)


def text_message(message_id: str, text: str) -> list[BaseEvent]:
    return [*streamed_text(message_id, text), text_message_end(message_id)]


def handled(strands_events: list[BaseEvent]) -> list[BaseEvent]:
    agent_events = AgentEvents()
    return [
        event
        for strands_event in strands_events
        for event in agent_events.handle(strands_event)
    ]


def guardrail_triggered(blocked: str, content: str) -> CustomEvent:
    return CustomEvent(
        type=EventType.CUSTOM,
        name="guardrailTriggered",
        value={"blocked": blocked, "content": content},
    )


# ag-ui-strands sends AgentStopped once the agent has finished, after the
# trace and all the streamed text, but before it ends the open text message.
class TestAgentEvents:
    def test_handle_passes_an_ordinary_run_through_unchanged(self):
        events = [run_started, *text_message("msg-1", "SSP is weekly."), run_finished]

        assert handled(events) == events

    def test_handle_tells_a_blocked_user_message_from_its_trace(self):
        blocked_input_message = streamed_text(
            "msg-1", "The message you sent contained banned content."
        )

        assert handled(
            [
                run_started,
                *blocked_input_message,
                user_message_blocked_trace_event,
                agent_stopped_by_guardrail,
                text_message_end("msg-1"),
                run_finished,
            ]
        ) == [
            run_started,
            *blocked_input_message,
            guardrail_triggered("user", BLOCKED_INPUT_MESSAGE),
            text_message_end("msg-1"),
            run_finished,
        ]

    def test_handle_replaces_a_blocked_assistant_message(self):
        events = handled(
            [
                run_started,
                *text_message("msg-1", "Searching for passports"),
                search_result,
                *streamed_text("msg-2", "A harmful message"),
                assistant_message_blocked_trace_event,
                agent_stopped_by_guardrail,
                text_message_end("msg-2"),
                run_finished,
            ]
        )

        assert agent_stopped_by_guardrail not in events
        assert events[-3:] == [
            guardrail_triggered("assistant", BLOCKED_OUTPUT_MESSAGE),
            text_message_end("msg-2"),
            run_finished,
        ]

    def test_handle_counts_a_block_without_a_trace_as_a_blocked_assistant_message(
        self,
    ):
        assert handled([agent_stopped_by_guardrail]) == [
            guardrail_triggered("assistant", BLOCKED_OUTPUT_MESSAGE)
        ]

    def test_handle_drops_events_that_are_not_broadcast(self):
        max_tokens = CustomEvent(
            type=EventType.CUSTOM,
            name="AgentStopped",
            value={"stop_reason": "max_tokens"},
        )
        raw_event = RawEvent(type=EventType.RAW, event={}, source="strands")

        assert handled([raw_event, search_result, max_tokens, run_finished]) == [
            run_finished
        ]

    @pytest.mark.parametrize("example", BROADCAST_EVENT_EXAMPLES)
    def test_handle_broadcasts_each_example(self, example: Event):
        assert handled([example]) == [example]

    @pytest.mark.parametrize(
        ("strands_events", "blocked"),
        [
            ([user_message_blocked_trace_event, agent_stopped_by_guardrail], "user"),
            ([agent_stopped_by_guardrail], "assistant"),
        ],
    )
    def test_handle_sends_guardrail_triggered_with_the_examples_fields(
        self, strands_events: list[BaseEvent], blocked: str
    ):
        [example] = [
            example
            for example in BROADCAST_EVENT_EXAMPLES
            if isinstance(example, CustomEvent)
            and example.name == "guardrailTriggered"
            and example.value["blocked"] == blocked
        ]

        assert handled(strands_events) == [
            example.model_copy(update={"value": {**example.value, "content": ANY}})
        ]


def test_broadcast_events_each_have_an_example():
    for event_type, attributes in BROADCAST_EVENTS:
        assert any(
            example.type == event_type
            and all(getattr(example, name, None) == value for name, value in attributes)
            for example in BROADCAST_EVENT_EXAMPLES
        ), (event_type, attributes)
