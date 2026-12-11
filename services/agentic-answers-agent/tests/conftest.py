import io
import os
from unittest import mock

from agentic_answers_agent.tools.search_govuk.opensearch_connection import (
    OpenSearchConnection,
)

# main.py reads these when it's imported. The agent's runtime gets the
# guardrail's from its CDK stack, and its prompts and the OpenSearch
# connection details from S3 and a secret, so the tests give it placeholders.
os.environ.setdefault("GUARDRAIL_ID", "test-guardrail")
os.environ.setdefault("GUARDRAIL_VERSION", "1")
os.environ.setdefault("PRIVATE_CONFIG_BUCKET", "test-private-config")
os.environ.setdefault("PRIVATE_CONFIG_VERSION", "test-version")

private_config_s3 = (
    mock.patch("agentic_answers_agent.private_config.boto3").start().client()
)
private_config_s3.get_object.return_value = {
    "Body": io.BytesIO(b"system_prompt: A system prompt for tests\n")
}

mock.patch(
    "agentic_answers_agent.tools.search_govuk.tool.read_opensearch_connection",
    return_value=OpenSearchConnection(
        url="https://opensearch.example.com",
        index="chunks",
        username="test",
        password="test",
    ),
).start()
