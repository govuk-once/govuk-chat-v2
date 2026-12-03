from typing import get_args

from agentic_answers_agent.tools.out_of_scope import (
    RESPONSES,
    OutOfScopeCategory,
    out_of_scope,
)


def test_out_of_scope_ends_the_turn_with_the_categorys_response(mocker):
    tool_context = mocker.Mock()

    response = out_of_scope(category="non_english", tool_context=tool_context)

    assert response == RESPONSES["non_english"]
    tool_context.agent.cancel.assert_called_once_with(
        message=response, after_current_tools=True
    )


def test_responses_cover_every_category():
    assert set(RESPONSES) == set(get_args(OutOfScopeCategory))
