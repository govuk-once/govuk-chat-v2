# Don't edit this file. scripts/generate-models.sh generates it from the
# agent events that libs/typescript/agentic-chat-api-spec exports.

from typing import Literal

type ApiVersion = Literal[1]

SUPPORTED_API_VERSIONS: tuple[ApiVersion, ...] = (1,)

DEFAULT_API_VERSION: ApiVersion = 1
