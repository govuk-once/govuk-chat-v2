from agentic_answers_agent.stream_events import InvokeFailedEvent, InvokeStartedEvent


class TestToJson:
    def test_names_fields_in_camel_case(self):
        assert InvokeStartedEvent(invoke_id="invoke-1").to_json() == {
            "type": "invokeStartedEvent",
            "invokeId": "invoke-1",
        }

    def test_leaves_out_fields_with_no_value(self):
        assert InvokeFailedEvent().to_json() == {"type": "invokeFailedEvent"}
