from collections.abc import Mapping
from typing import Any
from uuid import UUID, uuid4

from agentic_answers_agent.stream_events import (
    StreamEvent,
    TextBlockDeltaEvent,
    TextBlockEndedEvent,
    TextBlockStartedEvent,
)


# Turns the events Strands' stream_async yields into the events the agent
# streams. Anything it doesn't turn into an event, such as tool calls and
# thinking, never leaves the agent.
class StreamEventTranslator:
    def __init__(self) -> None:
        self._text_block_id: UUID | None = None

    def translate(self, strands_event: Mapping[str, Any]) -> list[StreamEvent]:
        match strands_event:
            case {"data": str(text)} if text:
                return self._text_delta(text)
            case {"event": {"contentBlockStop": _}}:
                return self._end_text_block()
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
