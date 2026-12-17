import os

from bedrock_agentcore.memory.integrations.strands.config import AgentCoreMemoryConfig
from bedrock_agentcore.memory.integrations.strands.session_manager import (
    AgentCoreMemorySessionManager,
)
from govuk_chat_v2_private import load_prompts
from strands import Agent
from strands.agent.conversation_manager import SlidingWindowConversationManager
from strands.models import BedrockModel

from agentic_answers_agent.tools.out_of_scope import out_of_scope
from agentic_answers_agent.tools.search_govuk import (
    chunked_content_retriever,
    search_govuk_content,
)

MODEL_ID = "eu.anthropic.claude-sonnet-5-5"
MAX_TOKENS = 16_000
THINKING_EFFORT = "low"

# The number of messages sent to the model each turn. AgentCore Memory keeps
# the whole conversation.
CONVERSATION_WINDOW_SIZE = 40

system_prompt = load_prompts()["agentic_answers_agent"]["system_prompt"]

# Read the OpenSearch connection details now, so the agent fails to start without them.
chunked_content_retriever()

model = BedrockModel(
    model_id=MODEL_ID,
    max_tokens=MAX_TOKENS,
    additional_request_fields={
        "thinking": {"type": "adaptive"},
        "output_config": {"effort": THINKING_EFFORT},
    },
    guardrail_id=os.environ["GUARDRAIL_ID"],
    guardrail_version=os.environ["GUARDRAIL_VERSION"],
    guardrail_stream_processing_mode="async",
    guardrail_redact_output=True,
    guardrail_latest_message=True,
)


def get_memory_session_manager(
    session_id: str, actor_id: str
) -> AgentCoreMemorySessionManager:
    memory_config = AgentCoreMemoryConfig(
        memory_id=os.environ["BEDROCK_AGENTCORE_MEMORY_ID"],
        session_id=session_id,
        actor_id=actor_id,
    )

    return AgentCoreMemorySessionManager(
        memory_config,
        "eu-west-1",
    )


def build_agent(session_manager: AgentCoreMemorySessionManager | None = None) -> Agent:
    return Agent(
        model=model,
        system_prompt=system_prompt,
        tools=[search_govuk_content, out_of_scope],
        conversation_manager=SlidingWindowConversationManager(
            window_size=CONVERSATION_WINDOW_SIZE
        ),
        session_manager=session_manager,
        callback_handler=None,  # disable Strands' default callback handler which prints all events to stdout
    )
