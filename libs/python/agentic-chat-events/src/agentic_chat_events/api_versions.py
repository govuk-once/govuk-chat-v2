import re
from typing import TypeIs

from agentic_chat_events.events.metadata import (
    DEFAULT_API_VERSION,
    SUPPORTED_API_VERSIONS,
    ApiVersion,
)

# A version as a number, with or without its v, such as 1, "1" or "v1".
VERSION_PATTERN = re.compile(r"v?(\d+)")


class ApiVersionError(ValueError):
    pass


def resolve_api_version(
    requested: str | int | None, *, default_if_missing: bool = False
) -> ApiVersion:
    """Return the supported API version requested.

    The version can be a number or a string such as "1" or "v1". A missing or
    unsupported one raises ApiVersionError, except that default_if_missing
    gives DEFAULT_API_VERSION for a missing one, for calling an agent
    directly, such as with agentcore dev.
    """
    if requested is None:
        if default_if_missing:
            return DEFAULT_API_VERSION
        raise ApiVersionError("No API version given")

    number = _version_number(requested)
    if not _is_supported(number):
        raise ApiVersionError(f"Unsupported API version: {requested!r}")
    return number


def _is_supported(number: int | None) -> TypeIs[ApiVersion]:
    return number in SUPPORTED_API_VERSIONS


def _version_number(requested: str | int) -> int | None:
    # A bool is an int in Python, but true in a payload isn't version 1.
    if isinstance(requested, bool):
        return None
    if isinstance(requested, int):
        return requested
    match = VERSION_PATTERN.fullmatch(requested)
    return int(match[1]) if match else None
