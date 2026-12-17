from typing import Any

from strands.agent import AgentResult
from strands.telemetry.metrics import EventLoopMetrics
from strands.types.content import Message

from agentic_answers_agent.guardrail_blocks import (
    BLOCKED_INPUT_MESSAGE,
    BLOCKED_OUTPUT_MESSAGE,
)
from agentic_answers_agent.stream_event_translator import StreamEventTranslator
from agentic_answers_agent.stream_events import (
    ComponentBlockEvent,
    GuardrailTriggeredUpdateEvent,
    StreamEvent,
    TextBlockDeltaEvent,
    TextBlockEndedEvent,
    TextBlockStartedEvent,
)

type StrandsEvent = dict[str, Any]


def text(delta: str) -> StrandsEvent:
    return {"data": delta, "delta": {"text": delta}}


content_block_stop: StrandsEvent = {"event": {"contentBlockStop": {}}}

user_message_blocked_trace: StrandsEvent = {
    "event": {
        "metadata": {
            "trace": {
                "guardrail": {
                    "inputAssessment": {
                        "guardrail-id": {
                            "contentPolicy": {
                                "filters": [{"action": "BLOCKED", "detected": True}]
                            }
                        }
                    }
                }
            }
        }
    }
}


def result(stop_reason: Any) -> StrandsEvent:
    message: Message = {"role": "assistant", "content": []}
    return {
        "result": AgentResult(
            stop_reason=stop_reason,
            message=message,
            metrics=EventLoopMetrics(),
            state={},
        )
    }


def tool_use(name: str, tool_use_id: str = "tool-1") -> StrandsEvent:
    return {
        "message": {
            "role": "assistant",
            "content": [
                {"toolUse": {"toolUseId": tool_use_id, "name": name, "input": {}}}
            ],
        }
    }


def tool_result(status: str, text: str, tool_use_id: str = "tool-1") -> StrandsEvent:
    return {
        "message": {
            "role": "user",
            "content": [
                {
                    "toolResult": {
                        "toolUseId": tool_use_id,
                        "status": status,
                        "content": [{"text": text}],
                    }
                }
            ],
        }
    }


def translated(strands_events: list[StrandsEvent]) -> list[StreamEvent]:
    translator = StreamEventTranslator()
    return [
        event
        for strands_event in strands_events
        for event in translator.translate(strands_event)
    ]


def component_block(event: StreamEvent) -> tuple[str, str]:
    assert isinstance(event, ComponentBlockEvent)
    return event.block.component_block_type, event.block.data.content.text


def guardrail_source(event: StreamEvent) -> str:
    assert isinstance(event, GuardrailTriggeredUpdateEvent)
    assert event.clear_assistant_message
    return event.source


class TestTranslateText:
    def test_starts_a_text_block_and_ends_it_with_its_content_block(self):
        events = translated([text("SSP "), text("is weekly."), content_block_stop])

        match events:
            case [
                TextBlockStartedEvent(block_id=started_id),
                TextBlockDeltaEvent(block_id=first_delta_id, delta="SSP "),
                TextBlockDeltaEvent(block_id=second_delta_id, delta="is weekly."),
                TextBlockEndedEvent(block_id=ended_id),
            ]:
                assert {first_delta_id, second_delta_id, ended_id} == {started_id}
            case _:
                raise AssertionError(events)

    def test_gives_each_text_content_block_its_own_block(self):
        events = translated(
            [
                text("Searching"),
                content_block_stop,
                tool_use("search_govuk_content"),
                text("SSP is weekly."),
                content_block_stop,
            ]
        )

        started_ids = [
            event.block_id
            for event in events
            if isinstance(event, TextBlockStartedEvent)
        ]
        assert len(set(started_ids)) == 2

    def test_drops_events_it_does_not_send(self):
        assert (
            translated(
                [
                    {"reasoningText": "Thinking", "delta": {}, "reasoning": True},
                    content_block_stop,
                    {"current_tool_use": {"name": "search_govuk_content"}},
                    tool_use("search_govuk_content"),
                    tool_result("success", "Search results"),
                    text(""),
                    result("end_turn"),
                ]
            )
            == []
        )


class TestTranslateGuardrail:
    def test_sends_the_blocked_input_message_when_the_trace_blocked_the_user(self):
        [update, notice] = translated(
            [user_message_blocked_trace, result("guardrail_intervened")]
        )

        assert guardrail_source(update) == "userMessage"
        assert component_block(notice) == ("guardrailNotice", BLOCKED_INPUT_MESSAGE)

    def test_sends_the_blocked_output_message_without_a_trace(self):
        [update, notice] = translated([result("guardrail_intervened")])

        assert guardrail_source(update) == "assistantMessage"
        assert component_block(notice) == ("guardrailNotice", BLOCKED_OUTPUT_MESSAGE)


class TestTranslateOutOfScope:
    def test_sends_the_out_of_scope_tools_response_as_a_notice(self):
        [event] = translated(
            [tool_use("out_of_scope"), tool_result("success", "Ask your MP.")]
        )

        assert component_block(event) == ("outOfScopeNotice", "Ask your MP.")

    def test_sends_nothing_when_the_out_of_scope_tool_rejects_its_input(self):
        events = translated(
            [tool_use("out_of_scope"), tool_result("error", "Invalid category")]
        )

        assert events == []
