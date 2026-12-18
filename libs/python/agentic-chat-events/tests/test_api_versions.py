import pytest

from agentic_chat_events import api_versions
from agentic_chat_events.api_versions import (
    ApiVersionError,
    resolve_api_version,
)


@pytest.fixture(autouse=True)
def stand_in_versions(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(api_versions, "SUPPORTED_API_VERSIONS", (1, 2))
    monkeypatch.setattr(api_versions, "DEFAULT_API_VERSION", 1)


class TestResolveApiVersion:
    @pytest.mark.parametrize("requested", [2, "v2"])
    def test_returns_a_supported_version(self, requested):
        assert resolve_api_version(requested) == 2

    @pytest.mark.parametrize("requested", [3, "2.0", True])
    def test_raises_for_an_unsupported_version(self, requested):
        with pytest.raises(ApiVersionError, match="Unsupported"):
            resolve_api_version(requested, default_if_missing=True)

    def test_raises_for_a_missing_version(self):
        with pytest.raises(ApiVersionError, match="No API version"):
            resolve_api_version(None)

    def test_returns_the_default_for_a_missing_version_if_asked(self):
        assert resolve_api_version(None, default_if_missing=True) == 1
