import logging
import os
from collections.abc import AsyncGenerator
from contextlib import aclosing
from typing import Any, Literal

from bedrock_agentcore.runtime import (
    BedrockAgentCoreApp,
    BedrockAgentCoreContext,
    RequestContext,
)
from pydantic import BaseModel, ConfigDict, Field, ValidationError
from pydantic.alias_generators import to_camel
from starlette.exceptions import HTTPException

from agentic_answers_agent.agent_setup import build_agent, get_memory_session_manager
from agentic_answers_agent.stream_event_translator import StreamEventTranslator
from agentic_answers_agent.stream_events import (
    InvokeFailedEvent,
    InvokeStartedEvent,
    InvokeSucceededEvent,
    TextContent,
)

# TODO: A placeholder that content designers haven't reviewed.
INVOKE_FAILED_MESSAGE = "Sorry, something went wrong. Try sending your message again."

logger = logging.getLogger(__name__)


class TextInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: Literal["textInput"]
    content: str = Field(min_length=1)


class InvocationRequest(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, extra="forbid")

    end_user_id: str = Field(min_length=1)
    input: TextInput


app = BedrockAgentCoreApp()


# The Chat API sets the AgentCore session id to the conversation's id, so it
# keys the conversation's memory.
@app.entrypoint
async def invoke(
    payload: object, context: RequestContext
) -> AsyncGenerator[dict[str, Any]]:
    request = validate_request(payload)
    if context.session_id is None:
        raise HTTPException(400, "The request has no AgentCore session id")
    invoke_id = BedrockAgentCoreContext.get_request_id()
    if invoke_id is None:
        raise RuntimeError("AgentCore gave the request no id")
    return stream_invocation(request, context.session_id, invoke_id)


# Pydantic's message includes the input, which is the end user's message, so
# the error names only the fields that failed.
def validate_request(payload: object) -> InvocationRequest:
    try:
        return InvocationRequest.model_validate(payload)
    except ValidationError as error:
        fields = ", ".join(
            ".".join(str(part) for part in detail["loc"]) for detail in error.errors()
        )
        raise HTTPException(422, f"Invalid fields: {fields}") from None


async def stream_invocation(
    request: InvocationRequest, session_id: str, invoke_id: str
) -> AsyncGenerator[dict[str, Any]]:
    yield InvokeStartedEvent(invoke_id=invoke_id).to_json()
    try:
        agent = build_agent(get_memory_session_manager(session_id, request.end_user_id))
        translator = StreamEventTranslator()
        strands_events = agent.stream_async(request.input.content)
        # stream_async is typed as an AsyncIterator, but it's an async
        # generator, which has the aclose we need. Closing it as soon as this
        # one closes, rather than leaving it to the garbage collector, closes
        # it in the same task, so OpenTelemetry can detach its spans.
        #
        # TODO: Drop this check once Strands types stream_async as an
        # AsyncGenerator.
        if not isinstance(strands_events, AsyncGenerator):
            raise TypeError("Strands' stream_async did not return an async generator")
        async with aclosing(strands_events):
            async for strands_event in strands_events:
                for event in translator.translate(strands_event):
                    yield event.to_json()
    # Any error ends the stream with invokeFailedEvent, rather than being left
    # to AgentCore, which would send the error's message to the client. The
    # message could hold the conversation, so only the error's type is logged
    # and sent.
    except Exception as error:  # noqa: BLE001
        logger.error("Invocation %s failed with %s", invoke_id, type(error).__name__)
        yield InvokeFailedEvent(
            reason=type(error).__name__,
            content=TextContent(text=INVOKE_FAILED_MESSAGE, format="plain"),
        ).to_json()
        return
    yield InvokeSucceededEvent().to_json()


if __name__ == "__main__":
    app.run(port=int(os.environ.get("PORT", "8080")))
