import asyncio
import gc
import json
from collections.abc import AsyncIterator, Iterable
from typing import Any

import pytest
from opentelemetry import trace
from starlette.testclient import TestClient

from agentic_answers_agent.agentic_chat_api_main import (
    InvocationRequest,
    app,
    stream_invocation,
)

SESSION_ID = "session-0000000000000000000000000000000001"
REQUEST_ID = "request-1"


def request_body() -> dict[str, Any]:
    return {
        "endUserId": "user-123",
        "input": {"type": "textInput", "content": "Tell me a joke"},
    }


class FakeAgent:
    def __init__(
        self, events: Iterable[dict[str, Any]], error: Exception | None = None
    ):
        self.events = events
        self.error = error

    async def stream_async(self, _prompt: str) -> AsyncIterator[dict[str, Any]]:
        for event in self.events:
            yield event
        if self.error:
            raise self.error


@pytest.fixture
def get_memory_session_manager(mocker):
    return mocker.patch(
        "agentic_answers_agent.agentic_chat_api_main.get_memory_session_manager"
    )


def invoke(
    body: dict[str, Any], headers: dict[str, str] | None = None
) -> tuple[int, list[dict[str, Any]]]:
    response = TestClient(app).post(
        "/invocations",
        json=body,
        headers={
            "X-Amzn-Bedrock-AgentCore-Runtime-Session-Id": SESSION_ID,
            "X-Amzn-Bedrock-AgentCore-Runtime-Request-Id": REQUEST_ID,
        }
        if headers is None
        else headers,
    )
    events = [
        json.loads(line.removeprefix("data: "))
        for line in response.text.splitlines()
        if line.startswith("data: ")
    ]
    return response.status_code, events


def test_invoke_streams_the_agents_events_between_started_and_succeeded(
    mocker, get_memory_session_manager
):
    mocker.patch(
        "agentic_answers_agent.agentic_chat_api_main.build_agent",
        return_value=FakeAgent(
            [
                {"data": "Knock knock"},
                {"event": {"contentBlockStop": {}}},
            ]
        ),
    )

    status, events = invoke(request_body())

    assert status == 200
    assert [event["type"] for event in events] == [
        "invokeStartedEvent",
        "textBlockStartedEvent",
        "textBlockDeltaEvent",
        "textBlockEndedEvent",
        "invokeSucceededEvent",
    ]
    assert events[0]["invokeId"] == REQUEST_ID
    get_memory_session_manager.assert_called_once_with(SESSION_ID, "user-123")


def test_invoke_ends_with_invoke_failed_and_no_error_message_on_an_error(
    mocker, get_memory_session_manager
):
    mocker.patch(
        "agentic_answers_agent.agentic_chat_api_main.build_agent",
        return_value=FakeAgent([], error=RuntimeError("Tell me a joke")),
    )

    _status, events = invoke(request_body())

    assert events[-1]["type"] == "invokeFailedEvent"
    assert events[-1]["reason"] == "RuntimeError"
    assert "Tell me a joke" not in json.dumps(events)


def test_invoke_rejects_an_invalid_request_without_repeating_it():
    body = request_body()
    body["input"] = "Tell me a joke"

    response = TestClient(app).post(
        "/invocations",
        json=body,
        headers={"X-Amzn-Bedrock-AgentCore-Runtime-Session-Id": SESSION_ID},
    )

    assert response.status_code == 422
    assert "Tell me a joke" not in response.text


def test_invoke_rejects_a_request_without_a_session_id():
    status, _events = invoke(request_body(), headers={})

    assert status == 400


@pytest.mark.asyncio
async def test_stream_invocation_closes_strands_stream_in_its_own_task(
    mocker, get_memory_session_manager, caplog
):
    # Strands holds spans open across its yields, as this does. If its stream
    # were left for the garbage collector to close, that would happen in
    # another task, and OpenTelemetry would fail to detach the span.
    class SpanHoldingAgent:
        async def stream_async(self, _prompt: str) -> AsyncIterator[dict[str, Any]]:
            with trace.use_span(trace.INVALID_SPAN):
                yield {"data": "Knock knock"}
                yield {"data": "Who's there?"}

    mocker.patch(
        "agentic_answers_agent.agentic_chat_api_main.build_agent",
        return_value=SpanHoldingAgent(),
    )

    events = stream_invocation(
        InvocationRequest.model_validate(request_body()), SESSION_ID, REQUEST_ID
    )
    await anext(events)
    await anext(events)
    await events.aclose()
    gc.collect()
    for _ in range(3):
        await asyncio.sleep(0)

    assert "Failed to detach context" not in caplog.text


@pytest.mark.asyncio
async def test_stream_invocation_fails_if_strands_stops_returning_an_async_generator(
    mocker, get_memory_session_manager
):
    class EmptyAsyncIterator:
        def __aiter__(self):
            return self

        async def __anext__(self):
            raise StopAsyncIteration

    agent = mocker.Mock()
    agent.stream_async.return_value = EmptyAsyncIterator()
    mocker.patch(
        "agentic_answers_agent.agentic_chat_api_main.build_agent", return_value=agent
    )

    events = [
        event
        async for event in stream_invocation(
            InvocationRequest.model_validate(request_body()), SESSION_ID, REQUEST_ID
        )
    ]

    assert events[-1]["type"] == "invokeFailedEvent"
    assert events[-1]["reason"] == "TypeError"
