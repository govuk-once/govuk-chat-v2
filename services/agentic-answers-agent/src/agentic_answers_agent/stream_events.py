from typing import Any, Literal
from uuid import UUID, uuid4

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

# The events the agent streams, from the Agentic Chat API's stream event
# schemas in libs/typescript/agentic-chat-api-spec/src/schemas.
#
# TODO: Hand-written copies of those schemas for now. See CHAT-1378 for
# keeping them in sync.


class StreamModel(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel, validate_by_name=True, frozen=True
    )

    # The API leaves out a field with no value, rather than sending null.
    def to_json(self) -> dict[str, Any]:
        return self.model_dump(mode="json", by_alias=True, exclude_none=True)


class TextContent(StreamModel):
    type: Literal["textContent"] = "textContent"
    text: str
    format: Literal["markdown", "plain"]


class ComponentBlockContent(StreamModel):
    content: TextContent


class GuardrailNoticeComponentBlock(StreamModel):
    id: UUID = Field(default_factory=uuid4)
    type: Literal["componentBlock"] = "componentBlock"
    component_block_type: Literal["guardrailNotice"] = "guardrailNotice"
    data: ComponentBlockContent
    fallback_content: TextContent | None = None


class OutOfScopeNoticeComponentBlock(StreamModel):
    id: UUID = Field(default_factory=uuid4)
    type: Literal["componentBlock"] = "componentBlock"
    component_block_type: Literal["outOfScopeNotice"] = "outOfScopeNotice"
    data: ComponentBlockContent
    fallback_content: TextContent | None = None


class InvokeStartedEvent(StreamModel):
    type: Literal["invokeStartedEvent"] = "invokeStartedEvent"
    invoke_id: str


class InvokeSucceededEvent(StreamModel):
    type: Literal["invokeSucceededEvent"] = "invokeSucceededEvent"


class InvokeFailedEvent(StreamModel):
    type: Literal["invokeFailedEvent"] = "invokeFailedEvent"
    reason: str | None = None
    content: TextContent | None = None


class TextBlockStartedEvent(StreamModel):
    type: Literal["textBlockStartedEvent"] = "textBlockStartedEvent"
    block_id: UUID
    format: Literal["markdown", "plain"]


class TextBlockDeltaEvent(StreamModel):
    type: Literal["textBlockDeltaEvent"] = "textBlockDeltaEvent"
    block_id: UUID
    delta: str


class TextBlockEndedEvent(StreamModel):
    type: Literal["textBlockEndedEvent"] = "textBlockEndedEvent"
    block_id: UUID


class ComponentBlockEvent(StreamModel):
    type: Literal["componentBlockEvent"] = "componentBlockEvent"
    block: GuardrailNoticeComponentBlock | OutOfScopeNoticeComponentBlock


class GuardrailTriggeredUpdateEvent(StreamModel):
    type: Literal["updateEvent"] = "updateEvent"
    update_type: Literal["guardrailTriggered"] = "guardrailTriggered"
    source: Literal["userMessage", "assistantMessage"]
    clear_assistant_message: bool | None = None


type StreamEvent = (
    InvokeStartedEvent
    | InvokeSucceededEvent
    | InvokeFailedEvent
    | TextBlockStartedEvent
    | TextBlockDeltaEvent
    | TextBlockEndedEvent
    | ComponentBlockEvent
    | GuardrailTriggeredUpdateEvent
)
