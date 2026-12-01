import json

from ag_ui.core import RunAgentInput
from ag_ui_strands import StrandsAgent
from fastapi.testclient import TestClient

from agentic_answers_agent.main import (
    agentic_answers_agent,
    app,
    session_manager_provider,
)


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
    async def fake_run(_input_data):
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
    # it and stream its output back correctly.
    mocker.patch.object(agentic_answers_agent, "run", side_effect=fake_run)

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


def test_invocations_endpoint_sends_guardrail_triggered_and_drops_unrelayed_events(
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

    assert [(event["type"], event.get("name")) for event in events] == [
        ("RUN_STARTED", None),
        ("CUSTOM", "guardrailTriggered"),
        ("RUN_FINISHED", None),
    ]
