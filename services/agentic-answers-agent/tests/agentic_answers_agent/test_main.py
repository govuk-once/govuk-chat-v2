import asyncio
import gc
import json

import pytest
from ag_ui.core import RunAgentInput
from ag_ui_strands import StrandsAgent
from fastapi.testclient import TestClient
from opentelemetry import trace

from agentic_answers_agent.main import (
    agentic_answers_agent,
    app,
    session_manager_provider,
)
from agentic_answers_agent.tools.search_govuk import SEARCH_FAILURE_STATE_KEY


def input_data():
    return {
        "threadId": "session-123",
        "runId": "run-456",
        "state": {},
        "messages": [{"role": "user", "content": "Tell me a joke", "id": "msg-1"}],
        "tools": [],
        "context": [],
        "forwardedProps": {
            "endUserId": "user-123",
        },
    }


def run_agent_input(**overrides):
    data = input_data()
    data.update(overrides)
    return RunAgentInput.model_validate(data)


def test_invocations_endpoint_streams_agui_events(mocker):
    async def fake_run(_self, _input_data, *, invocation_state=None):
        from ag_ui.core import (
            RunFinishedEvent,
            RunStartedEvent,
            TextMessageContentEvent,
            TextMessageEndEvent,
            TextMessageStartEvent,
        )

        yield RunStartedEvent(thread_id="session-123", run_id="run-456")
        yield TextMessageStartEvent(message_id="msg-1", role="assistant")
        yield TextMessageContentEvent(message_id="msg-1", delta="Knock knock")
        yield TextMessageContentEvent(message_id="msg-1", delta="Who's there?")
        yield TextMessageEndEvent(message_id="msg-1")
        yield RunFinishedEvent(thread_id="session-123", run_id="run-456")

    # StrandsAgent.run() is the library's own concern (already tested
    # upstream) - we only need to prove our FastAPI app is wired up to call
    # it, through our override, and stream its output back correctly.
    mocker.patch.object(StrandsAgent, "run", fake_run)

    client = TestClient(app)
    response = client.post("/invocations", json=input_data())

    assert response.status_code == 200

    events = [
        json.loads(line[len("data: ") :])
        for line in response.text.splitlines()
        if line.startswith("data: ")
    ]

    assert [event["type"] for event in events] == [
        "RUN_STARTED",
        "TEXT_MESSAGE_START",
        "TEXT_MESSAGE_CONTENT",
        "TEXT_MESSAGE_CONTENT",
        "TEXT_MESSAGE_END",
        "RUN_FINISHED",
    ]
    assert events[2]["delta"] == "Knock knock"
    assert events[3]["delta"] == "Who's there?"


def test_session_manager_provider_defaults_actor_id_when_missing(mocker):
    mock_get_memory_session_manager = mocker.patch(
        "agentic_answers_agent.main.get_memory_session_manager"
    )

    agent_input = run_agent_input(forwardedProps={})
    result = session_manager_provider(agent_input)

    mock_get_memory_session_manager.assert_called_once_with(
        "session-123", "default-user"
    )
    assert result == mock_get_memory_session_manager.return_value


def test_invocations_endpoint_sends_guardrail_triggered_and_drops_other_events(
    mocker,
):
    async def fake_run(_self, _input_data, *, invocation_state=None):
        from ag_ui.core import CustomEvent, RawEvent, RunFinishedEvent, RunStartedEvent

        yield RunStartedEvent(thread_id="session-123", run_id="run-456")
        yield RawEvent(event={"event": {"redactContent": {}}}, source="strands")
        yield CustomEvent(
            name="AgentStopped", value={"stop_reason": "guardrail_intervened"}
        )
        yield RunFinishedEvent(thread_id="session-123", run_id="run-456")

    mocker.patch.object(StrandsAgent, "run", fake_run)

    client = TestClient(app)
    response = client.post("/invocations", json=input_data())

    events = [
        json.loads(line[len("data: ") :])
        for line in response.text.splitlines()
        if line.startswith("data: ")
    ]

    assert [(event["type"], event.get("activityType")) for event in events] == [
        ("RUN_STARTED", None),
        ("ACTIVITY_SNAPSHOT", "guardrailTriggered"),
        ("RUN_FINISHED", None),
    ]


@pytest.mark.asyncio
async def test_run_closes_ag_ui_strands_stream_in_its_own_task(mocker, caplog):
    # Strands holds spans open across its yields, as this does. If its stream
    # were left for the garbage collector to close, that would happen in
    # another task, and OpenTelemetry would fail to detach the span.
    async def fake_run(_self, _input_data, *, invocation_state=None):
        from ag_ui.core import RunStartedEvent, TextMessageContentEvent

        with trace.use_span(trace.INVALID_SPAN):
            yield RunStartedEvent(thread_id="session-123", run_id="run-456")
            yield TextMessageContentEvent(message_id="msg-1", delta="Knock knock")

    mocker.patch.object(StrandsAgent, "run", fake_run)

    events = agentic_answers_agent.run(run_agent_input())
    await anext(events)
    await events.aclose()
    gc.collect()
    for _ in range(3):
        await asyncio.sleep(0)

    assert "Failed to detach context" not in caplog.text


@pytest.mark.asyncio
async def test_run_passes_its_arguments_on_to_ag_ui_strands(mocker):
    received = {}

    async def fake_run(_self, input_data, **kwargs):
        from ag_ui.core import RunStartedEvent

        received.update(input_data=input_data, **kwargs)
        yield RunStartedEvent(thread_id="session-123", run_id="run-456")

    mocker.patch.object(StrandsAgent, "run", fake_run)
    agent_input = run_agent_input()

    [
        _
        async for _ in agentic_answers_agent.run(
            agent_input, invocation_state={"caller": "state"}, trusted_guidance=True
        )
    ]

    assert received["input_data"] == agent_input
    assert received["trusted_guidance"] is True
    assert received["invocation_state"]["caller"] == "state"


@pytest.mark.asyncio
async def test_run_gives_the_search_tool_somewhere_to_mark_a_failed_search(mocker):
    async def fake_run(_self, _input_data, *, invocation_state):
        from ag_ui.core import RunFinishedEvent

        invocation_state[SEARCH_FAILURE_STATE_KEY].happened = True
        yield RunFinishedEvent(thread_id="session-123", run_id="run-456")

    mocker.patch.object(StrandsAgent, "run", fake_run)

    events = [_ async for _ in agentic_answers_agent.run(run_agent_input())]

    assert [event.type for event in events] == ["RUN_ERROR"]


@pytest.mark.asyncio
async def test_run_raises_if_ag_ui_strands_stops_returning_an_async_generator(
    mocker,
):
    class EmptyAsyncIterator:
        def __aiter__(self):
            return self

        async def __anext__(self):
            raise StopAsyncIteration

    mocker.patch.object(StrandsAgent, "run", return_value=EmptyAsyncIterator())

    with pytest.raises(TypeError):
        await anext(agentic_answers_agent.run(run_agent_input()))
