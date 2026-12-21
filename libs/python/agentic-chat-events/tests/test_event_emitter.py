from uuid import uuid4

import pytest

from agentic_chat_events.event_emitter import EventEmitter
from agentic_chat_events.events.metadata import SUPPORTED_API_VERSIONS

SOURCES = [("https://www.gov.uk/statutory-sick-pay", "Statutory Sick Pay")]


# Every test runs against each API version, so a version whose models the
# emitter no longer fits fails here.
@pytest.fixture(params=SUPPORTED_API_VERSIONS, ids=lambda version: f"v{version}")
def emitter(request: pytest.FixtureRequest) -> EventEmitter:
    return EventEmitter(request.param, invoke_id="invoke-1")


class TestEventEmitter:
    def test_invoke_started_gives_the_invocations_id(self, emitter):
        assert emitter.invoke_started().invoke_id == "invoke-1"

    def test_invoke_succeeded_once_every_block_has_ended(self, emitter):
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
    def test_invoke_succeeded_raises_while_a_block_is_in_progress(self, emitter, start):
        start(emitter)

        with pytest.raises(RuntimeError, match="still in progress"):
            emitter.invoke_succeeded()

    def test_text_block_wraps_the_text_in_a_block(self, emitter):
        event = emitter.text_block("Hello", "plain")

        assert event.block.content.text == "Hello"
        assert event.block.content.format == "plain"

    def test_a_text_blocks_events_share_its_id(self, emitter):
        started = emitter.text_block_started()
        delta = emitter.text_block_delta("Hello")

        assert started.block_id == delta.block_id == emitter.text_block_ended().block_id

    def test_text_block_ended_lets_another_start(self, emitter):
        first = emitter.text_block_started()
        emitter.text_block_ended()

        assert not emitter.text_block_in_progress
        assert emitter.text_block_started().block_id != first.block_id

    def test_text_block_started_raises_while_one_is_in_progress(self, emitter):
        emitter.text_block_started()

        with pytest.raises(RuntimeError, match="already in progress"):
            emitter.text_block_started()

    @pytest.mark.parametrize(
        "call",
        [
            lambda emitter: emitter.text_block_delta("Hello"),
            lambda emitter: emitter.text_block_ended(),
        ],
        ids=["text_block_delta", "text_block_ended"],
    )
    def test_raises_without_a_text_block_in_progress(self, emitter, call):
        with pytest.raises(RuntimeError, match="No text block"):
            call(emitter)

    def test_component_block_wraps_the_block_in_an_event(self, emitter):
        block = emitter.component_blocks.guardrail_notice("Hi")

        assert emitter.component_block(block).block == block

    def test_component_blocks_can_be_in_progress_at_once(self, emitter):
        notice = emitter.component_block_started("guardrailNotice").block_id
        sources = emitter.component_block_started("sourcesSummary").block_id

        snapshot = emitter.component_block_snapshot(notice, {"content": {}})
        ended = emitter.component_block_ended(
            notice, emitter.component_blocks.guardrail_notice("Hi")
        )

        assert snapshot.block_id == ended.block_id == ended.block.id == notice
        assert set(emitter.component_blocks_in_progress) == {sources}

    @pytest.mark.parametrize(
        "call",
        [
            lambda emitter: emitter.component_block_snapshot(uuid4(), {}),
            lambda emitter: emitter.component_block_ended(
                uuid4(), emitter.component_blocks.guardrail_notice("Hi")
            ),
        ],
        ids=["component_block_snapshot", "component_block_ended"],
    )
    def test_raises_for_a_component_block_not_in_progress(self, emitter, call):
        with pytest.raises(RuntimeError, match="No component block"):
            call(emitter)

    def test_component_block_ended_raises_for_a_different_kind_of_block(self, emitter):
        block_id = emitter.component_block_started("guardrailNotice").block_id

        with pytest.raises(RuntimeError, match="sourcesSummary"):
            emitter.component_block_ended(
                block_id, emitter.component_blocks.sources_summary(SOURCES)
            )

    def test_sources_summary_takes_url_and_title_pairs(self, emitter):
        block = emitter.component_blocks.sources_summary(SOURCES)

        assert block.model_dump(mode="json")["data"]["sources"] == [
            {
                "url": "https://www.gov.uk/statutory-sick-pay",
                "title": "Statutory Sick Pay",
            }
        ]
