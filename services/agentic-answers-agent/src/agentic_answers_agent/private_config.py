import os
from typing import Any

import boto3
import yaml


def read_agent_prompts() -> dict[str, Any]:
    bucket = os.environ["PRIVATE_CONFIG_BUCKET"]
    version = os.environ["PRIVATE_CONFIG_VERSION"]

    response = boto3.client("s3").get_object(
        Bucket=bucket, Key=f"{version}/prompts/agentic_answers_agent.yaml"
    )
    return yaml.safe_load(response["Body"].read())
