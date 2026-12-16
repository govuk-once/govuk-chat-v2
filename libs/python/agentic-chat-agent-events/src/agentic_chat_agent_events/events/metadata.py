# Don't edit this file. scripts/generate-models.sh generates it from the
# agent events that libs/typescript/agentic-chat-api-spec exports.

from types import ModuleType
from typing import Literal

from agentic_chat_agent_events.events import v1

type ApiVersion = Literal[1]

type AgentEventName = Literal[
    "InvokeStartedEvent",
    "InvokeSucceededEvent",
    "InvokeFailedEvent",
    "TextBlockStartedEvent",
    "TextBlockDeltaEvent",
    "TextBlockEndedEvent",
    "TextBlockEvent",
    "ComponentBlockStartedEvent",
    "ComponentBlockSnapshotEvent",
    "ComponentBlockEndedEvent",
    "ComponentBlockEvent",
    "GuardrailTriggeredUpdateEvent",
]

# Oldest first
SUPPORTED_API_VERSIONS: tuple[ApiVersion, ...] = (1,)

DEFAULT_API_VERSION: ApiVersion = 1

EVENTS_MODULES_BY_API_VERSION: dict[ApiVersion, ModuleType] = {
    1: v1,
}

AGENT_EVENT_NAMES_BY_API_VERSION: dict[ApiVersion, tuple[AgentEventName, ...]] = {
    1: (
        "InvokeStartedEvent",
        "InvokeSucceededEvent",
        "InvokeFailedEvent",
        "TextBlockStartedEvent",
        "TextBlockDeltaEvent",
        "TextBlockEndedEvent",
        "TextBlockEvent",
        "ComponentBlockStartedEvent",
        "ComponentBlockSnapshotEvent",
        "ComponentBlockEndedEvent",
        "ComponentBlockEvent",
        "GuardrailTriggeredUpdateEvent",
    ),
}
