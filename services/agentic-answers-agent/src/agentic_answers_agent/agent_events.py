from pathlib import Path
from typing import Any, Literal

from ag_ui.core import BaseEvent, CustomEvent, EventType, RawEvent
from pydantic import BaseModel, TypeAdapter

# Each has the same wording as the guardrail's own message, in
# cdk/src/bedrock-guardrail-configs/basic-guardrail.ts, which Bedrock streams
# first. With async checking, it streams the blocked output message straight
# onto the end of the cut-off assistant message, so the client replaces both.
#
# TODO: These are placeholders that content designers haven't reviewed. We
# could pass them to the agent as parameters from the guardrail's config, so
# there's only one copy.
BLOCKED_INPUT_MESSAGE = "The message you sent contained banned content."
BLOCKED_OUTPUT_MESSAGE = (
    "The generated response did not meet our quality standards, "
    "please rephrase and ask again."
)

type BlockedRole = Literal["user", "assistant"]

type BroadcastEvent = tuple[EventType, frozenset[tuple[str, str]]]


def _broadcast_event(event_type: EventType, **attributes: str) -> BroadcastEvent:
    return event_type, frozenset(attributes.items())


class _BroadcastEventEntry(BaseModel):
    type: EventType
    name: str | None = None


def _load_broadcast_events() -> frozenset[BroadcastEvent]:
    entries = TypeAdapter(list[_BroadcastEventEntry]).validate_json(
        Path(__file__).with_name("broadcast_events.json").read_text()
    )
    return frozenset(
        _broadcast_event(entry.type)
        if entry.name is None
        else _broadcast_event(entry.type, name=entry.name)
        for entry in entries
    )


# The Chat API relays the same list, from the same file, and drops anything
# else.
BROADCAST_EVENTS = _load_broadcast_events()

class AgentEvents:
    def __init__(self) -> None:
        self._last_guardrail_trace: dict[str, Any] | None = None

    def handle(self, strands_event: BaseEvent) -> list[BaseEvent]:
        event = self._transform(strands_event)
        return [event] if self._is_broadcast(event) else []

    def _transform(self, strands_event: BaseEvent) -> BaseEvent:
        match strands_event:
            case RawEvent(
                event={"event": {"metadata": {"trace": {"guardrail": dict(trace)}}}}
            ):
                self._last_guardrail_trace = trace
            case CustomEvent(
                name="AgentStopped", value={"stop_reason": "guardrail_intervened"}
            ):
                return self._guardrail_triggered(self._blocked_role())
        return strands_event

    def _is_broadcast(self, event: BaseEvent) -> bool:
        return any(
            event.type == event_type
            and all(getattr(event, name, None) == value for name, value in attributes)
            for event_type, attributes in BROADCAST_EVENTS
        )

    # Bedrock can stop the agent with guardrail_intervened without sending a
    # trace, if tracing is turned off or the metadata chunk that carries it
    # never arrives. Strands' own safety net redacts memory in that case, and
    # we do the same: it counts as a blocked assistant message, so what
    # streamed is never kept.
    # https://github.com/strands-agents/harness-sdk/blob/python/v1.65.0/strands-py/src/strands/models/bedrock.py#L1736-L1739
    #
    # TODO: Look into blocks after a tool has returned. The guardrail then
    # checks the tool's result as the latest message, so a block on the input
    # may be because of the tool's result, not the user's message. For now we
    # still count it as a blocked user message, so the user is told their
    # message contained banned content when it might not have.
    def _blocked_role(self) -> BlockedRole:
        if self._last_guardrail_trace and self._has_blocked_policy(
            self._last_guardrail_trace.get("inputAssessment")
        ):
            return "user"
        return "assistant"

    def _guardrail_triggered(self, blocked: BlockedRole) -> CustomEvent:
        content = BLOCKED_INPUT_MESSAGE if blocked == "user" else BLOCKED_OUTPUT_MESSAGE
        return CustomEvent(
            type=EventType.CUSTOM,
            name="guardrailTriggered",
            value={"blocked": blocked, "content": content},
        )

    # The same rule as Strands' own _find_detected_and_blocked_policy: any
    # policy, however deeply nested, that was detected and blocked.
    # https://github.com/strands-agents/harness-sdk/blob/python/v1.65.0/strands-py/src/strands/models/bedrock.py#L1905-L1926
    def _has_blocked_policy(self, assessment: object) -> bool:
        match assessment:
            case {"action": "BLOCKED", "detected": True}:
                return True
            case dict():
                return any(
                    self._has_blocked_policy(value) for value in assessment.values()
                )
            case list():
                return any(self._has_blocked_policy(item) for item in assessment)
        return False
