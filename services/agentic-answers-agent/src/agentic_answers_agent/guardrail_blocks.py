from typing import Any, Literal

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
def blocked_role(guardrail_trace: dict[str, Any] | None) -> BlockedRole:
    if guardrail_trace and _has_blocked_policy(guardrail_trace.get("inputAssessment")):
        return "user"
    return "assistant"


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
