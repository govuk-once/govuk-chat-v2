from typing import get_args
from uuid import uuid4

import pytest

from agentic_chat_events.event_emitter import (
    ComponentBlockType,
    EventEmitter,
    GuardrailTriggeredSource,
    TextContentFormat,
)
from agentic_chat_events.events.metadata import SUPPORTED_API_VERSIONS

SOURCES = [
    {"url": "https://www.gov.uk/statutory-sick-pay", "title": "Statutory Sick Pay"}
]


# Every test runs against each API version, so a version whose models the
# emitter no longer fits fails here.
@pytest.fixture(params=SUPPORTED_API_VERSIONS, ids=lambda version: f"v{version}")
def new_emitter(request: pytest.FixtureRequest) -> EventEmitter:
    return EventEmitter(request.param, invoke_id="invoke-1")


@pytest.fixture
def emitter(new_emitter: EventEmitter) -> EventEmitter:
    new_emitter.invoke_started()
    return new_emitter


class TestInvokeStarted:
    def test_gives_the_invocations_id(self, new_emitter):
        assert new_emitter.invoke_started().invoke_id == "invoke-1"

    def test_raises_once_the_invocation_has_started(self, emitter):
        with pytest.raises(RuntimeError, match="already started"):
            emitter.invoke_started()


class TestInvokeSucceeded:
    def test_succeeds_once_every_block_has_ended(self, emitter):
        emitter.text_block_started()
        emitter.text_block_ended()
        block_id = emitter.component_block_started("guardrailNotice").block_id
        emitter.component_block_ended(
            block_id, emitter.component_blocks.guardrail_notice("Hi")
        )

        assert emitter.invoke_succeeded().model_dump()["type"] == (
            "invokeSucceededEvent"
        )

    @pytest.mark.parametrize(
        "start",
        [
            lambda emitter: emitter.text_block_started(),
            lambda emitter: emitter.component_block_started("guardrailNotice"),
        ],
        ids=["text_block", "component_block"],
    )
    def test_raises_while_a_block_is_in_progress(self, emitter, start):
        start(emitter)

        with pytest.raises(RuntimeError, match="still in progress"):
            emitter.invoke_succeeded()


class TestInvokeFailed:
    def test_gives_the_user_any_text(self, emitter):
        assert emitter.invoke_failed(content="Sorry").content.text == "Sorry"

    def test_leaves_out_content_not_given(self, emitter):
        assert "content" not in emitter.invoke_failed().model_dump()


# Every event method checks the invocation has started and not ended, so
# each is listed.
EVENTS_OF_A_STARTED_INVOCATION = {
    "invoke_succeeded": lambda emitter: emitter.invoke_succeeded(),
    "invoke_failed": lambda emitter: emitter.invoke_failed(),
    "text_block": lambda emitter: emitter.text_block("Hello"),
    "text_block_started": lambda emitter: emitter.text_block_started(),
    "text_block_delta": lambda emitter: emitter.text_block_delta("Hello"),
    "text_block_ended": lambda emitter: emitter.text_block_ended(),
    "component_block": lambda emitter: emitter.component_block(
        emitter.component_blocks.guardrail_notice("Hi")
    ),
    "component_block_started": lambda emitter: emitter.component_block_started(
        "guardrailNotice"
    ),
    "component_block_snapshot": lambda emitter: emitter.component_block_snapshot(
        uuid4(), {}
    ),
    "component_block_ended": lambda emitter: emitter.component_block_ended(
        uuid4(), emitter.component_blocks.guardrail_notice("Hi")
    ),
}


@pytest.mark.parametrize(
    "event",
    EVENTS_OF_A_STARTED_INVOCATION.values(),
    ids=EVENTS_OF_A_STARTED_INVOCATION.keys(),
)
class TestEventsOfAStartedInvocation:
    def test_raise_before_the_invocation_has_started(self, new_emitter, event):
        with pytest.raises(RuntimeError, match="not started or has ended"):
            event(new_emitter)

    @pytest.mark.parametrize(
        "end",
        [
            lambda emitter: emitter.invoke_succeeded(),
            lambda emitter: emitter.invoke_failed(),
        ],
        ids=["succeeded", "failed"],
    )
    def test_raise_once_the_invocation_has_ended(self, emitter, event, end):
        end(emitter)

        with pytest.raises(RuntimeError, match="not started or has ended"):
            event(emitter)


class TestTextBlock:
    def test_wraps_the_text_in_a_block(self, emitter):
        event = emitter.text_block("Hello", "plain")

        assert event.block.content.text == "Hello"
        assert event.block.content.format == "plain"


class TestTextBlockStarted:
    def test_raises_while_one_is_in_progress(self, emitter):
        emitter.text_block_started()

        with pytest.raises(RuntimeError, match="already in progress"):
            emitter.text_block_started()


class TestTextBlockDelta:
    def test_shares_the_text_blocks_id(self, emitter):
        started = emitter.text_block_started()

        assert emitter.text_block_delta("Hello").block_id == started.block_id

    def test_raises_without_a_text_block_in_progress(self, emitter):
        with pytest.raises(RuntimeError, match="No text block"):
            emitter.text_block_delta("Hello")


class TestTextBlockEnded:
    def test_shares_the_text_blocks_id(self, emitter):
        started = emitter.text_block_started()

        assert emitter.text_block_ended().block_id == started.block_id

    def test_lets_another_start(self, emitter):
        first = emitter.text_block_started()
        emitter.text_block_ended()

        assert not emitter.text_block_in_progress
        assert emitter.text_block_started().block_id != first.block_id

    def test_raises_without_a_text_block_in_progress(self, emitter):
        with pytest.raises(RuntimeError, match="No text block"):
            emitter.text_block_ended()


class TestComponentBlock:
    def test_wraps_the_block_in_an_event(self, emitter):
        block = emitter.component_blocks.guardrail_notice("Hi")

        assert emitter.component_block(block).block == block


class TestComponentBlockStarted:
    def test_uses_a_block_id_given(self, emitter):
        block_id = uuid4()

        started = emitter.component_block_started("guardrailNotice", block_id=block_id)

        assert started.block_id == block_id

    def test_raises_for_a_block_id_already_in_progress(self, emitter):
        block_id = emitter.component_block_started("guardrailNotice").block_id

        with pytest.raises(RuntimeError, match="already in progress"):
            emitter.component_block_started("sourcesSummary", block_id=block_id)

    def test_lets_several_be_in_progress_at_once(self, emitter):
        notice = emitter.component_block_started("guardrailNotice").block_id
        emitter.component_block_started("sourcesSummary")

        snapshot = emitter.component_block_snapshot(notice, {"content": {}})
        ended = emitter.component_block_ended(
            notice, emitter.component_blocks.guardrail_notice("Hi")
        )

        assert snapshot.block_id == ended.block_id == ended.block.id == notice
        with pytest.raises(RuntimeError, match="still in progress"):
            emitter.invoke_succeeded()


class TestComponentBlockSnapshot:
    def test_raises_for_a_component_block_not_in_progress(self, emitter):
        with pytest.raises(RuntimeError, match="No component block"):
            emitter.component_block_snapshot(uuid4(), {})


class TestComponentBlockEnded:
    def test_raises_for_a_component_block_not_in_progress(self, emitter):
        with pytest.raises(RuntimeError, match="No component block"):
            emitter.component_block_ended(
                uuid4(), emitter.component_blocks.guardrail_notice("Hi")
            )

    def test_raises_for_a_different_kind_of_block(self, emitter):
        block_id = emitter.component_block_started("guardrailNotice").block_id

        with pytest.raises(RuntimeError, match="sourcesSummary"):
            emitter.component_block_ended(
                block_id, emitter.component_blocks.sources_summary(SOURCES)
            )


class TestComponentBlocks:
    @pytest.mark.parametrize("notice", ["guardrail_notice", "out_of_scope_notice"])
    def test_notices_hold_their_content(self, new_emitter, notice):
        block = getattr(new_emitter.component_blocks, notice)("Hi", "plain")

        assert block.data.content == new_emitter.models.TextContent(
            text="Hi", format="plain"
        )

    def test_sources_summary_makes_a_model_of_each_source(self, new_emitter):
        block = new_emitter.component_blocks.sources_summary(SOURCES)

        assert block.model_dump(mode="json")["data"]["sources"] == [
            {
                "url": "https://www.gov.uk/statutory-sick-pay",
                "title": "Statutory Sick Pay",
            }
        ]


# Catches a version adding a value the emitter's hand-written Literals lack.
@pytest.mark.parametrize(
    ("hand_written", "model", "field"),
    [
        (TextContentFormat, "TextContent", "format"),
        (ComponentBlockType, "ComponentBlockStartedEvent", "component_block_type"),
        (GuardrailTriggeredSource, "GuardrailTriggeredUpdateEvent", "source"),
    ],
    ids=["TextContentFormat", "ComponentBlockType", "GuardrailTriggeredSource"],
)
def test_hand_written_literals_match_the_generated_ones(
    new_emitter, hand_written, model, field
):
    generated = getattr(new_emitter.models, model).model_fields[field].annotation

    assert set(get_args(hand_written.__value__)) == set(get_args(generated))
