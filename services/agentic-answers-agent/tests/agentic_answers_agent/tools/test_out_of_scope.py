from typing import get_args

from agentic_answers_agent.tools.out_of_scope import (
    CANNED_ANSWERS,
    OutOfScopeCategory,
    out_of_scope,
)


def test_out_of_scope_ends_the_turn_with_the_categorys_canned_answer(mocker):
    tool_context = mocker.Mock()

    answer = out_of_scope(category="non_english", tool_context=tool_context)

    assert answer == CANNED_ANSWERS["non_english"]
    tool_context.agent.cancel.assert_called_once_with(
        message=answer, after_current_tools=True
    )


def test_canned_answers_cover_every_category():
    assert set(CANNED_ANSWERS) == set(get_args(OutOfScopeCategory))
