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
    GuardrailTriggeredUpdateEvent,
    InvokeFailedEvent,
    InvokeStartedEvent,
    InvokeSucceededEvent,
    OutOfScopeNoticeComponentBlock,
    OutOfScopeNoticeComponentBlockData,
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
    "GuardrailTriggeredUpdateEvent",
    "InvokeFailedEvent",
    "InvokeStartedEvent",
    "InvokeSucceededEvent",
    "OutOfScopeNoticeComponentBlock",
    "OutOfScopeNoticeComponentBlockData",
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
