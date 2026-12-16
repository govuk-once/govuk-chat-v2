from agentic_answers_agent.guardrail_blocks import blocked_role


def blocked_policy() -> dict[str, object]:
    return {"action": "BLOCKED", "detected": True}


class TestBlockedRole:
    def test_is_user_when_a_policy_on_the_input_blocked_it(self):
        trace = {
            "inputAssessment": {
                "guardrail-id": {"contentPolicy": {"filters": [blocked_policy()]}}
            }
        }

        assert blocked_role(trace) == "user"

    def test_is_assistant_when_only_a_policy_on_the_output_blocked_it(self):
        trace = {
            "inputAssessment": {"guardrail-id": {}},
            "outputAssessments": {
                "guardrail-id": [{"topicPolicy": {"topics": [blocked_policy()]}}]
            },
        }

        assert blocked_role(trace) == "assistant"

    def test_is_assistant_without_a_trace(self):
        assert blocked_role(None) == "assistant"
