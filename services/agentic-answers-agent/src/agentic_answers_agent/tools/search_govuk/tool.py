import logging
from dataclasses import dataclass
from functools import cache

from strands import tool
from strands.types.tools import ToolContext

from agentic_answers_agent.tools.search_govuk.chunked_content_retriever import (
    ChunkedContentRetriever,
)
from agentic_answers_agent.tools.search_govuk.models import GovukContentChunk
from agentic_answers_agent.tools.search_govuk.opensearch_connection import (
    read_opensearch_connection,
)
from agentic_answers_agent.tools.search_govuk.rerank import rerank

RETRIEVED_FROM_INDEX = 80
MAX_RESULTS = 20
MINIMUM_SCORE = 0.75

# The key the run's SearchFailure is under in its invocation state.
SEARCH_FAILURE_STATE_KEY = "search_failure"

# The model doesn't see this until the user's next message. It ends the turn
# with an assistant message, so the conversation doesn't go straight from the
# failed search's result to the next user message.
UNANSWERED_MESSAGE = "I could not search GOV.UK, so I did not answer this question."

logger = logging.getLogger(__name__)


# Strands passes a failed tool's error text to the model, and keeps it in the
# conversation. The cause can include the OpenSearch host, so this error's
# text is fixed and the cause only goes to the log.
class GovukSearchFailedError(Exception):
    def __init__(self) -> None:
        super().__init__("GOV.UK search failed")


# Marked when the run's search fails, so the agent can end the run with an
# error rather than RUN_FINISHED.
@dataclass
class SearchFailure:
    happened: bool = False


@cache
def chunked_content_retriever() -> ChunkedContentRetriever:
    return ChunkedContentRetriever.from_connection(read_opensearch_connection())


@tool(context=True)
def search_govuk_content(
    query: str, tool_context: ToolContext
) -> list[GovukContentChunk]:
    """Search GOV.UK and return relevant government guidance content.

    Use this tool to find information from GOV.UK about UK government
    services, benefits, tax, housing, and other public services.

    Args:
        query: Search query to find relevant GOV.UK content.

    Returns:
        The GOV.UK content found, most relevant first.
    """
    try:
        candidates = chunked_content_retriever().retrieve(
            query, top_k=RETRIEVED_FROM_INDEX
        )
    except Exception as error:
        logger.exception("GOV.UK search failed")
        # Without GOV.UK content the model would answer from its own training,
        # so this ends the run before the model is called again. Any other
        # searches it asked for in the same turn still finish first.
        tool_context.agent.cancel(message=UNANSWERED_MESSAGE, after_current_tools=True)
        tool_context.invocation_state[SEARCH_FAILURE_STATE_KEY].happened = True
        raise GovukSearchFailedError() from error
    ranked = rerank(
        search_results=candidates,
        max_results=MAX_RESULTS,
        threshold=MINIMUM_SCORE,
    )
    return [result.as_content_chunk() for result in ranked]
