from collections.abc import Mapping
from typing import Any
from uuid import UUID, uuid4

from strands.agent import AgentResult

from agentic_answers_agent.guardrail_blocks import (
    BLOCKED_INPUT_MESSAGE,
    BLOCKED_OUTPUT_MESSAGE,
    blocked_role,
)
from agentic_answers_agent.stream_events import (
    ComponentBlockContent,
    ComponentBlockEvent,
    GuardrailNoticeComponentBlock,
    GuardrailTriggeredUpdateEvent,
    StreamEvent,
    TextBlockDeltaEvent,
    TextBlockEndedEvent,
    TextBlockStartedEvent,
    TextContent,
)


# Turns the events Strands' stream_async yields into the events the agent
# streams. Anything it doesn't turn into an event, such as tool calls,
# thinking and the guardrail's trace, never leaves the agent.
class StreamEventTranslator:
    def __init__(self) -> None:
        self._last_guardrail_trace: dict[str, Any] | None = None
        self._text_block_id: UUID | None = None

    def translate(self, strands_event: Mapping[str, Any]) -> list[StreamEvent]:
        match strands_event:
            case {"data": str(text)} if text:
                return self._text_delta(text)
            case {"event": {"contentBlockStop": _}}:
                return self._end_text_block()
            case {"event": {"metadata": {"trace": {"guardrail": dict(trace)}}}}:
                self._last_guardrail_trace = trace
            case {"result": AgentResult(stop_reason="guardrail_intervened")}:
                return self._guardrail_triggered()
        return []

    def _text_delta(self, text: str) -> list[StreamEvent]:
        events: list[StreamEvent] = []
        if self._text_block_id is None:
            self._text_block_id = uuid4()
            events.append(
                TextBlockStartedEvent(block_id=self._text_block_id, format="markdown")
            )
        events.append(TextBlockDeltaEvent(block_id=self._text_block_id, delta=text))
        return events

    # Thinking and tool use blocks end too, but only a text block has been
    # started.
    def _end_text_block(self) -> list[StreamEvent]:
        if self._text_block_id is None:
            return []
        ended = TextBlockEndedEvent(block_id=self._text_block_id)
        self._text_block_id = None
        return [ended]

    # Bedrock streams the guardrail's own message as text, whichever message
    # it blocked, so the client clears what's streamed and shows the notice
    # in its place.
    def _guardrail_triggered(self) -> list[StreamEvent]:
        user_message_blocked = blocked_role(self._last_guardrail_trace) == "user"
        message = (
            BLOCKED_INPUT_MESSAGE if user_message_blocked else BLOCKED_OUTPUT_MESSAGE
        )
        text = TextContent(text=message, format="plain")
        block = GuardrailNoticeComponentBlock(
            data=ComponentBlockContent(content=text), fallback_content=text
        )
        return [
            GuardrailTriggeredUpdateEvent(
                source="userMessage" if user_message_blocked else "assistantMessage",
                clear_assistant_message=True,
            ),
            ComponentBlockEvent(block=block),
        ]
