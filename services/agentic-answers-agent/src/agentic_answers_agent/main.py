import os
from collections.abc import AsyncGenerator
from contextlib import aclosing
from typing import Any

from ag_ui.core import BaseEvent, RunAgentInput
from ag_ui_strands import (
    StrandsAgent,
    StrandsAgentConfig,
    ToolBehavior,
    create_strands_app,
)

from agentic_answers_agent.agent_events import AgentEvents, out_of_scope_response
from agentic_answers_agent.agent_setup import build_agent, get_memory_session_manager
from agentic_answers_agent.tools.out_of_scope import out_of_scope


def session_manager_provider(input_data):
    # TODO: remove this "default-user" fallback once we figure out a way
    # to populate the forwarded props when running in development with
    # AgentCore CLI.
    actor_id = input_data.forwarded_props.get("endUserId", "default-user")

    return get_memory_session_manager(input_data.thread_id, actor_id)


agent_config = StrandsAgentConfig(
    session_manager_provider=session_manager_provider,
    # By default StrandsAgentConfig emits MESSAGES_SNAPSHOT events, which
    # assistant-ui renders as a single assistant message. It'll then render
    # the actual messages from the stream as they arrive too.
    # https://github.com/ag-ui-protocol/ag-ui/blob/11f03fa65c4fa22a8637d3f6e06e77d8c1b9ae78/integrations/aws-strands/python/src/ag_ui_strands/config.py#L112-L121
    emit_messages_snapshot=False,
    tool_behaviors={
        out_of_scope.tool_name: ToolBehavior(
            custom_result_handler=out_of_scope_response
        ),
    },
)

agent = build_agent()


class AgenticAnswersStrandsAgent(StrandsAgent):
    # Passes any other arguments straight on, such as the trusted_guidance
    # that ag-ui-strands 1.1.0 adds, so an upgrade doesn't break the override.
    async def run(
        self, input_data: RunAgentInput, **kwargs: Any
    ) -> AsyncGenerator[BaseEvent]:
        agent_events = AgentEvents()
        strands_events = super().run(input_data, **kwargs)
        # run is typed as an AsyncIterator, but it's an async generator, which
        # has the aclose we need. Closing it as soon as this one closes, rather
        # than leaving it to the garbage collector, frees the thread for its
        # next run straight away.
        #
        # TODO: Drop this check once ag-ui-strands types run as an
        # AsyncGenerator.
        # https://github.com/ag-ui-protocol/ag-ui/issues/3526
        if not isinstance(strands_events, AsyncGenerator):
            raise TypeError(
                "ag-ui-strands' run did not return the expected async generator"
            )
        async with aclosing(strands_events):
            async for strands_event in strands_events:
                for event in agent_events.handle(strands_event):
                    yield event


agentic_answers_agent = AgenticAnswersStrandsAgent(
    agent=agent,
    name="agentic-answers-agent",
    description="A helpful assistant",
    config=agent_config,
)
app = create_strands_app(agentic_answers_agent, path="/invocations", ping_path="/ping")

if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=int(os.environ.get("PORT", "8080")))
