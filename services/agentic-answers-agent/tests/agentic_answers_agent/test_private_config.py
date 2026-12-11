import io

from agentic_answers_agent.private_config import read_agent_prompts


def test_read_agent_prompts_reads_the_pinned_version(mocker, monkeypatch):
    monkeypatch.setenv("PRIVATE_CONFIG_BUCKET", "private-config")
    monkeypatch.setenv("PRIVATE_CONFIG_VERSION", "abc123")
    client = mocker.patch(
        "agentic_answers_agent.private_config.boto3.client"
    ).return_value
    client.get_object.return_value = {
        "Body": io.BytesIO(b"system_prompt: A system prompt\n")
    }

    prompts = read_agent_prompts()

    client.get_object.assert_called_once_with(
        Bucket="private-config", Key="abc123/prompts/agentic_answers_agent.yaml"
    )
    assert prompts == {"system_prompt": "A system prompt"}
