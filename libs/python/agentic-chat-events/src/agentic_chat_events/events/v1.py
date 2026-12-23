# Don't edit this file. scripts/generate-models.sh generates it from the
# agent events that libs/typescript/agentic-chat-api-spec exports.

from typing import Annotated

from pydantic import Field

from agentic_chat_events.events._datamodel.v1 import (
    ComponentBlockEndedEvent,
    ComponentBlockEvent,
    ComponentBlockSnapshotEvent,
    ComponentBlockStartedEvent,
    GuardrailNoticeComponentBlock,
    GuardrailNoticeComponentBlockData,
    GuardrailNoticeComponentBlockFallbackContent,
    GuardrailTriggeredUpdateEvent,
    InvokeFailedEvent,
    InvokeStartedEvent,
    InvokeSucceededEvent,
    JsonPointer,
    OutOfScopeNoticeComponentBlock,
    OutOfScopeNoticeComponentBlockData,
    OutOfScopeNoticeComponentBlockFallbackContent,
    SourcesSummaryComponentBlock,
    SourcesSummaryComponentBlockData,
    SourcesSummaryComponentBlockDataSource,
    TextBlock,
    TextBlockDeltaEvent,
    TextBlockEndedEvent,
    TextBlockEvent,
    TextBlockStartedEvent,
    TextContent,
)

__all__ = [
    "AgentEvent",
    "ComponentBlockEndedEvent",
    "ComponentBlockEvent",
    "ComponentBlockSnapshotEvent",
    "ComponentBlockStartedEvent",
    "GuardrailNoticeComponentBlock",
    "GuardrailNoticeComponentBlockData",
    "GuardrailNoticeComponentBlockFallbackContent",
    "GuardrailTriggeredUpdateEvent",
    "InvokeFailedEvent",
    "InvokeStartedEvent",
    "InvokeSucceededEvent",
    "JsonPointer",
    "Models",
    "OutOfScopeNoticeComponentBlock",
    "OutOfScopeNoticeComponentBlockData",
    "OutOfScopeNoticeComponentBlockFallbackContent",
    "SourcesSummaryComponentBlock",
    "SourcesSummaryComponentBlockData",
    "SourcesSummaryComponentBlockDataSource",
    "TextBlock",
    "TextBlockDeltaEvent",
    "TextBlockEndedEvent",
    "TextBlockEvent",
    "TextBlockStartedEvent",
    "TextContent",
]

# Written here rather than taken from datamodel-codegen's AgentEvent, which
# loses its discriminator when its events come from more than one version.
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


# The version's classes, for models_for to return, as a function can't be
# typed as returning a particular module. A class that only other versions
# have is None, so an agent can check whether this version has it.
class Models:
    ComponentBlockEndedEvent = ComponentBlockEndedEvent
    ComponentBlockEvent = ComponentBlockEvent
    ComponentBlockSnapshotEvent = ComponentBlockSnapshotEvent
    ComponentBlockStartedEvent = ComponentBlockStartedEvent
    GuardrailNoticeComponentBlock = GuardrailNoticeComponentBlock
    GuardrailNoticeComponentBlockData = GuardrailNoticeComponentBlockData
    GuardrailNoticeComponentBlockFallbackContent = (
        GuardrailNoticeComponentBlockFallbackContent
    )
    GuardrailTriggeredUpdateEvent = GuardrailTriggeredUpdateEvent
    InvokeFailedEvent = InvokeFailedEvent
    InvokeStartedEvent = InvokeStartedEvent
    InvokeSucceededEvent = InvokeSucceededEvent
    JsonPointer = JsonPointer
    OutOfScopeNoticeComponentBlock = OutOfScopeNoticeComponentBlock
    OutOfScopeNoticeComponentBlockData = OutOfScopeNoticeComponentBlockData
    OutOfScopeNoticeComponentBlockFallbackContent = (
        OutOfScopeNoticeComponentBlockFallbackContent
    )
    SourcesSummaryComponentBlock = SourcesSummaryComponentBlock
    SourcesSummaryComponentBlockData = SourcesSummaryComponentBlockData
    SourcesSummaryComponentBlockDataSource = SourcesSummaryComponentBlockDataSource
    TextBlock = TextBlock
    TextBlockDeltaEvent = TextBlockDeltaEvent
    TextBlockEndedEvent = TextBlockEndedEvent
    TextBlockEvent = TextBlockEvent
    TextBlockStartedEvent = TextBlockStartedEvent
    TextContent = TextContent
