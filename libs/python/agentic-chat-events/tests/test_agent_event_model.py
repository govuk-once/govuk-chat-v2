from typing import Literal
from uuid import uuid4

import pytest
from pydantic import MISSING, ValidationError

from agentic_chat_events.agent_event_model import AgentEventModel
from agentic_chat_events.events.metadata import SUPPORTED_API_VERSIONS, models_for


@pytest.fixture(params=SUPPORTED_API_VERSIONS, ids=lambda version: f"v{version}")
def models(request: pytest.FixtureRequest):
    return models_for(request.param)


def notice(models, fallback_content):
    return models.GuardrailNoticeComponentBlock(
        id=uuid4(),
        data={"content": {"text": "Hi", "format": "plain"}},
        fallback_content=fallback_content,
    )


def sources_summary(models, fallback_content=MISSING):
    return models.SourcesSummaryComponentBlock(
        id=uuid4(),
        data={"sources": [{"url": "https://www.gov.uk/", "title": "GOV.UK"}]},
        fallback_content=fallback_content,
    )


MUST_RESOLVE = "must resolve to a TextContent object"


class TestCheckFallbackContentPointsToText:
    def test_accepts_a_pointer_to_text_in_the_block(self, models):
        notice(models, {"type": "jsonPointer", "pointer": "/data/content"})

    def test_accepts_text(self, models):
        sources_summary(
            models, {"type": "textContent", "text": "GOV.UK", "format": "plain"}
        )

    @pytest.mark.parametrize("pointer", ["/data/sources/0/title", "/data/missing"])
    def test_rejects_a_pointer_to_anything_but_text(self, models, pointer):
        with pytest.raises(ValidationError, match=MUST_RESOLVE):
            sources_summary(models, {"type": "jsonPointer", "pointer": pointer})

    def test_checks_fallback_content_set_after_creation(self, models):
        block = sources_summary(models)

        with pytest.raises(ValidationError, match=MUST_RESOLVE):
            block.fallback_content = models.JsonPointer(pointer="/data/sources")

    def test_ignores_a_model_that_isnt_a_component_block(self):
        class NotAComponentBlock(AgentEventModel):
            type: Literal["notAComponentBlock"] = "notAComponentBlock"
            fallback_content: dict[str, str]

        NotAComponentBlock(
            fallback_content={"type": "jsonPointer", "pointer": "/missing"}
        )
