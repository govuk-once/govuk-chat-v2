# Don't edit this file. scripts/generate-models.sh generates it from the
# agent events that libs/typescript/agentic-chat-api-spec exports.

from typing import Annotated, Any, Literal
from uuid import UUID

from pydantic import MISSING, AnyUrl, ConfigDict, Field

from agentic_chat_events.agent_event_model import AgentEventModel


class InvokeStartedEvent(AgentEventModel):
    """
    The agent has been invoked with the user's message.
    """

    model_config = ConfigDict(
        extra="forbid",
    )
    type: Literal["invokeStartedEvent"] = "invokeStartedEvent"
    invoke_id: Annotated[str, Field(min_length=1)]
    """
    The agent's id for the invocation, in whatever format the agent
    gives it.
    """


class InvokeSucceededEvent(AgentEventModel):
    """
    The agent's invocation succeeded.
    """

    model_config = ConfigDict(
        extra="forbid",
    )
    type: Literal["invokeSucceededEvent"] = "invokeSucceededEvent"


class TextContent(AgentEventModel):
    model_config = ConfigDict(
        extra="forbid",
    )
    type: Literal["textContent"] = "textContent"
    text: str
    format: Literal["markdown", "plain"]
    """
    Instruction for how a client should render this text.
    """


class TextBlockStartedEvent(AgentEventModel):
    """
    A text block has started streaming, in the format given. Its text
    follows as deltas.
    """

    model_config = ConfigDict(
        extra="forbid",
    )
    type: Literal["textBlockStartedEvent"] = "textBlockStartedEvent"
    block_id: UUID
    format: Literal["markdown", "plain"]
    """
    Instruction for how a client should render this text.
    """


class TextBlockDeltaEvent(AgentEventModel):
    """
    More of a streamed text block's text.
    """

    model_config = ConfigDict(
        extra="forbid",
    )
    type: Literal["textBlockDeltaEvent"] = "textBlockDeltaEvent"
    block_id: UUID
    delta: Annotated[str, Field(min_length=1)]
    """
    Text to add to the end of the block's text.
    """


class TextBlockEndedEvent(AgentEventModel):
    """
    A streamed text block is complete. A client can use it to finish
    rendering the block, such as to announce it to screen readers.
    """

    model_config = ConfigDict(
        extra="forbid",
    )
    type: Literal["textBlockEndedEvent"] = "textBlockEndedEvent"
    block_id: UUID


class TextBlock(AgentEventModel):
    """
    Text to render in the format its content gives, such as Markdown. It
    holds what the end user types and what the assistant writes.
    """

    model_config = ConfigDict(
        extra="forbid",
    )
    id: UUID
    type: Literal["textBlock"] = "textBlock"
    content: TextContent


class ComponentBlockStartedEvent(AgentEventModel):
    """
    A component block has started streaming. Its `componentBlockType`
    says which component it is, before the data arrives as snapshots. A
    client can use it to start rendering the component, such as with a
    loading state.
    """

    model_config = ConfigDict(
        extra="forbid",
    )
    type: Literal["componentBlockStartedEvent"] = "componentBlockStartedEvent"
    block_id: UUID
    component_block_type: Literal[
        "guardrailNotice", "outOfScopeNotice", "sourcesSummary"
    ]


class ComponentBlockSnapshotEvent(AgentEventModel):
    """
    A streamed component block's data so far.
    """

    model_config = ConfigDict(
        extra="forbid",
    )
    type: Literal["componentBlockSnapshotEvent"] = "componentBlockSnapshotEvent"
    block_id: UUID
    data: dict[str, Any]
    """
    The block's data so far, replacing any earlier snapshot. It may be
    incomplete, so it isn't checked against the block's schema.
    """


class GuardrailNoticeComponentBlockData(AgentEventModel):
    model_config = ConfigDict(
        extra="forbid",
    )
    content: TextContent


class GuardrailNoticeComponentBlock(AgentEventModel):
    """
    **Example only:** this component and its data need review before use.

    A notice that a guardrail blocked the end user's message or the
    assistant's.
    """

    model_config = ConfigDict(
        extra="forbid",
    )
    id: UUID
    type: Literal["componentBlock"] = "componentBlock"
    component_block_type: Literal["guardrailNotice"] = "guardrailNotice"
    data: GuardrailNoticeComponentBlockData
    fallback_content: TextContent | MISSING = MISSING
    """
    The component as text, for a client that can't render it. The API also
    makes it into a fallback block for a client on an older API version.
    Without it, those clients show nothing for the block.
    """


class OutOfScopeNoticeComponentBlockData(AgentEventModel):
    model_config = ConfigDict(
        extra="forbid",
    )
    content: TextContent


class OutOfScopeNoticeComponentBlock(AgentEventModel):
    """
    **Example only:** this component and its data need review before use.

    A notice that the end user's message is outside what GOV.UK Chat can
    help with. It's only worth a component if it's shown differently to
    text; otherwise a text block would do.
    """

    model_config = ConfigDict(
        extra="forbid",
    )
    id: UUID
    type: Literal["componentBlock"] = "componentBlock"
    component_block_type: Literal["outOfScopeNotice"] = "outOfScopeNotice"
    data: OutOfScopeNoticeComponentBlockData
    fallback_content: TextContent | MISSING = MISSING
    """
    The component as text, for a client that can't render it. The API also
    makes it into a fallback block for a client on an older API version.
    Without it, those clients show nothing for the block.
    """


class SourcesSummaryComponentBlockDataSource(AgentEventModel):
    model_config = ConfigDict(
        extra="forbid",
    )
    url: AnyUrl
    title: str


class SourcesSummaryComponentBlockData(AgentEventModel):
    model_config = ConfigDict(
        extra="forbid",
    )
    sources: Annotated[
        list[SourcesSummaryComponentBlockDataSource], Field(min_length=1)
    ]


class SourcesSummaryComponentBlock(AgentEventModel):
    """
    **Example only:** this component and its data need review before use.

    The web pages used to produce the assistant message.
    """

    model_config = ConfigDict(
        extra="forbid",
    )
    id: UUID
    type: Literal["componentBlock"] = "componentBlock"
    component_block_type: Literal["sourcesSummary"] = "sourcesSummary"
    data: SourcesSummaryComponentBlockData
    fallback_content: TextContent | MISSING = MISSING
    """
    The component as text, for a client that can't render it. The API also
    makes it into a fallback block for a client on an older API version.
    Without it, those clients show nothing for the block.
    """


class GuardrailTriggeredUpdateEvent(AgentEventModel):
    """
    A guardrail was triggered by the end user's or the assistant's message.
    """

    model_config = ConfigDict(
        extra="forbid",
    )
    type: Literal["updateEvent"] = "updateEvent"
    update_type: Literal["guardrailTriggered"] = "guardrailTriggered"
    source: Literal["userMessage", "assistantMessage"]
    """
    Whose message triggered the guardrail.
    """
    clear_assistant_message: bool | MISSING = MISSING
    """
    Whether to clear the assistant message streamed so far.
    """


class InvokeFailedEvent(AgentEventModel):
    """
    The agent invocation failed and user needs informing.
    """

    model_config = ConfigDict(
        extra="forbid",
    )
    type: Literal["invokeFailedEvent"] = "invokeFailedEvent"
    reason: str | MISSING = MISSING
    """
    Why the invocation failed, for debugging rather than for clients to
    act on.
    """
    content: TextContent | MISSING = MISSING
    """
    Content to render to the user about the failure.
    """


class TextBlockEvent(AgentEventModel):
    """
    A whole text block, sent at once rather than streamed.
    """

    model_config = ConfigDict(
        extra="forbid",
    )
    type: Literal["textBlockEvent"] = "textBlockEvent"
    block: TextBlock


class ComponentBlockEvent(AgentEventModel):
    """
    A whole component block, sent at once rather than streamed.
    """

    model_config = ConfigDict(
        extra="forbid",
    )
    type: Literal["componentBlockEvent"] = "componentBlockEvent"
    block: Annotated[
        GuardrailNoticeComponentBlock
        | OutOfScopeNoticeComponentBlock
        | SourcesSummaryComponentBlock,
        Field(discriminator="component_block_type"),
    ]
    """
    A block to render as a predefined UI component. `componentBlockType`
    says which component it is, and `data` gives its attributes.

    A client is expected to render every component in its API version. One
    that can't, such as while it's partway through supporting a version,
    shows the block's `fallbackContent` instead, or nothing if it has
    none. A client is never sent a component from a newer API version: it
    gets a fallback block in its place.
    """


class ComponentBlockEndedEvent(AgentEventModel):
    """
    A streamed component block is complete, carrying the whole, valid
    block. A client can use it to end any loading state.
    """

    model_config = ConfigDict(
        extra="forbid",
    )
    type: Literal["componentBlockEndedEvent"] = "componentBlockEndedEvent"
    block_id: UUID
    block: Annotated[
        GuardrailNoticeComponentBlock
        | OutOfScopeNoticeComponentBlock
        | SourcesSummaryComponentBlock,
        Field(discriminator="component_block_type"),
    ]
    """
    A block to render as a predefined UI component. `componentBlockType`
    says which component it is, and `data` gives its attributes.

    A client is expected to render every component in its API version. One
    that can't, such as while it's partway through supporting a version,
    shows the block's `fallbackContent` instead, or nothing if it has
    none. A client is never sent a component from a newer API version: it
    gets a fallback block in its place.
    """


type AgentEvent = Annotated[
    InvokeStartedEvent
    | InvokeSucceededEvent
    | InvokeFailedEvent
    | TextBlockStartedEvent
    | TextBlockDeltaEvent
    | TextBlockEndedEvent
    | TextBlockEvent
    | ComponentBlockStartedEvent
    | ComponentBlockSnapshotEvent
    | ComponentBlockEndedEvent
    | ComponentBlockEvent
    | GuardrailTriggeredUpdateEvent,
    Field(discriminator="type"),
]
