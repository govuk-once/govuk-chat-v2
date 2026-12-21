# Don't edit this file. scripts/generate-models.sh generates it from the
# agent events that libs/typescript/agentic-chat-api-spec exports.

from types import ModuleType
from typing import Literal

from agentic_chat_events.events import v1

type ApiVersion = Literal[1]

SUPPORTED_API_VERSIONS: tuple[ApiVersion, ...] = (1,)

DEFAULT_API_VERSION: ApiVersion = 1

EVENTS_MODULES_BY_API_VERSION: dict[ApiVersion, ModuleType] = {
    1: v1,
}


# The version's classes. Given an ApiVersion that isn't narrowed, a type
# checker sees each version's classes as a union, so using a class that
# differs between versions needs the version narrowed first.
def models_for(api_version: ApiVersion) -> type[v1.Models]:
    return EVENTS_MODULES_BY_API_VERSION[api_version].Models
