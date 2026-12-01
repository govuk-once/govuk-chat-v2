from typing import Any, Literal

from ag_ui.core import (
    BaseEvent,
    CustomEvent,
    EventType,
    RawEvent,
    RunFinishedEvent,
    TextMessageContentEvent,
    TextMessageStartEvent,
    ToolCallResultEvent,
)

# Shown in place of a blocked answer. With async checking, Bedrock streams
# the guardrail's own blocked output message straight onto the end of the
# cut-off answer, so this replaces both, with the same wording.
BLOCKED_ANSWER_MESSAGE = (
    "The generated response did not meet our quality standards, "
    "please rephrase and ask again."
)

type BlockedRole = Literal["user", "assistant"]


class GuardrailEvents:
    """Replaces ag-ui-strands' AgentStopped event, when the guardrail stops
    the agent, with a guardrailTriggered event just before RUN_FINISHED."""

    def __init__(self) -> None:
        self._last_trace: dict[str, Any] | None = None
        self._has_tool_result = False
        self._message_ids: list[str] = []
        self._streamed_text: list[str] = []
        self._blocked: BlockedRole | None = None

    def process(self, event: BaseEvent) -> list[BaseEvent]:
        match event:
            case RawEvent(
                event={"event": {"metadata": {"trace": {"guardrail": dict(trace)}}}}
            ):
                self._last_trace = trace
            case ToolCallResultEvent():
                self._has_tool_result = True
            case TextMessageStartEvent(message_id=message_id):
                self._message_ids.append(message_id)
            case TextMessageContentEvent(delta=delta):
                self._streamed_text.append(delta)
            case CustomEvent(
                name="AgentStopped", value={"stop_reason": "guardrail_intervened"}
            ):
                self._blocked = self._blocked_role()
                return []
            case RunFinishedEvent() if self._blocked:
                return [self._guardrail_triggered(self._blocked), event]
        return [event]

    def _blocked_role(self) -> BlockedRole:
        # Once a tool has returned, the guardrail checks its result as the
        # latest message, so a block on the input after that isn't the
        # user's message. Without a trace, it's treated as a blocked answer,
        # so the streamed answer is never kept.
        if (
            not self._has_tool_result
            and self._last_trace
            and _has_blocked_policy(self._last_trace.get("inputAssessment"))
        ):
            return "user"
        return "assistant"

    def _guardrail_triggered(self, blocked: BlockedRole) -> CustomEvent:
        content = (
            "".join(self._streamed_text)
            if blocked == "user"
            else BLOCKED_ANSWER_MESSAGE
        )
        return CustomEvent(
            type=EventType.CUSTOM,
            name="guardrailTriggered",
            value={
                "blocked": blocked,
                "messageIds": self._message_ids,
                "content": content,
            },
        )


# The same rule as Strands' own _find_detected_and_blocked_policy: any
# policy, however deeply nested, that was detected and blocked.
# https://github.com/strands-agents/harness-sdk/blob/python/v1.65.0/strands-py/src/strands/models/bedrock.py#L1905-L1926
def _has_blocked_policy(assessment: object) -> bool:
    match assessment:
        case {"action": "BLOCKED", "detected": True}:
            return True
        case dict():
            return any(_has_blocked_policy(value) for value in assessment.values())
        case list():
            return any(_has_blocked_policy(item) for item in assessment)
    return False
