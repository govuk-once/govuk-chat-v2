import pytest

from agentic_answers_agent.tools.search_govuk.models import SearchResult
from agentic_answers_agent.tools.search_govuk.tool import (
    SEARCH_FAILURE_STATE_KEY,
    UNANSWERED_MESSAGE,
    GovukSearchFailedError,
    SearchFailure,
    chunked_content_retriever,
    search_govuk_content,
)

TOOL_MODULE = "agentic_answers_agent.tools.search_govuk.tool"


@pytest.fixture(autouse=True)
def clear_cached_retriever():
    chunked_content_retriever.cache_clear()
    yield
    chunked_content_retriever.cache_clear()


@pytest.fixture
def tool_context(mocker):
    return mocker.Mock(invocation_state={SEARCH_FAILURE_STATE_KEY: SearchFailure()})


@pytest.fixture
def read_connection(mocker):
    return mocker.patch(f"{TOOL_MODULE}.read_opensearch_connection")


@pytest.fixture
def retriever(mocker, read_connection):
    retriever = mocker.patch(
        f"{TOOL_MODULE}.ChunkedContentRetriever"
    ).from_connection.return_value
    retriever.retrieve.return_value = []
    return retriever


def test_search_govuk_content_reads_the_connection_details_once(
    read_connection, retriever, tool_context
):
    search_govuk_content(query="renew a passport", tool_context=tool_context)
    search_govuk_content(query="apply for a driving licence", tool_context=tool_context)

    read_connection.assert_called_once()
    assert retriever.retrieve.call_count == 2


def test_search_govuk_content_returns_the_ranked_results_formatted_for_the_model(
    retriever, tool_context
):
    retriever.retrieve.return_value = [
        SearchResult(
            score=0.8,
            exact_path="/renew-passport",
            title="Renew your passport",
            html_content="<p>Apply online.</p>",
        ),
        SearchResult(
            score=0.5,
            exact_path="/too-far",
            title="Below the minimum score",
            html_content="<p>Not relevant.</p>",
        ),
    ]

    assert search_govuk_content(
        query="renew a passport", tool_context=tool_context
    ) == [
        {
            "page_url": "/renew-passport",
            "page_title": "Renew your passport",
            "context_headings": [],
            "context_content": "<p>Apply online.</p>",
        }
    ]
    tool_context.agent.cancel.assert_not_called()


def test_search_govuk_content_logs_a_failed_search_and_hides_its_cause(
    retriever, tool_context, caplog
):
    retriever.retrieve.side_effect = ConnectionError("opensearch.example.com")

    with pytest.raises(GovukSearchFailedError) as raised:
        search_govuk_content(query="renew a passport", tool_context=tool_context)

    assert "opensearch.example.com" not in str(raised.value)
    assert "opensearch.example.com" in caplog.text


def test_search_govuk_content_ends_the_run_and_marks_it_failed_when_the_search_fails(
    retriever, tool_context
):
    retriever.retrieve.side_effect = ConnectionError()

    with pytest.raises(GovukSearchFailedError):
        search_govuk_content(query="renew a passport", tool_context=tool_context)

    tool_context.agent.cancel.assert_called_once_with(
        message=UNANSWERED_MESSAGE, after_current_tools=True
    )
    assert tool_context.invocation_state[SEARCH_FAILURE_STATE_KEY].happened
