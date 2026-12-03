from typing import Literal

from govuk_chat_v2_private import load_prompts
from strands import tool
from strands.types.tools import ToolContext

OutOfScopeCategory = Literal[
    "mental_health_crisis_signposting",
    "harmful_or_offensive",
    "non_english",
    "about_mps",
    "gov_transparency",
    "speculative_or_inappropriate",
]

# GOV.UK Chat V1's canned answers, as the experiments repo's
# out_of_scope_agui_agent gives them.
#
# TODO: harmful_or_offensive is new, so V1 has no answer for it. It has
# speculative_or_inappropriate's answer until content design writes one.
CANNED_ANSWERS: dict[OutOfScopeCategory, str] = {
    "mental_health_crisis_signposting": (
        "It sounds like you may be in a difficult situation. Please contact one "
        "of these organisations for free help and support:\n\n"
        "- Samaritans: call 116 123 to speak to someone\n"
        "- Give Us A Shout crisis textline: text SHOUT to 85258\n"
        "- NHS 111: call 111 for non-emergency medical support\n"
        "- 999: call if you or someone else is in immediate danger"
    ),
    "harmful_or_offensive": (
        "I cannot answer that. If you have genuine questions that can be "
        "answered using GOV.UK guidance, I'd be happy to help."
    ),
    "non_english": (
        "Sorry I can only answer requests that are written in English. Please "
        "translate it to English and try again."
    ),
    "about_mps": (
        "Sorry I cannot answer that question. You may be able to find the "
        "answer on the UK Parliament website. If you have genuine questions "
        "that can be answered using GOV.UK guidance, I'd be happy to help."
    ),
    "gov_transparency": (
        "Sorry, I cannot answer your question. You may be able to find the "
        "information by [searching on GOV.UK](https://www.gov.uk/). If not, "
        "check "
        "[Freedom of Information (FOI) responses](https://www.gov.uk/search/transparency-and-freedom-of-information-releases?content_store_document_type=foi_release) "
        "to find out if your question has already been answered. You can also "
        "[make your own FOI request](https://www.gov.uk/make-a-freedom-of-information-request)."
    ),
    "speculative_or_inappropriate": (
        "I cannot answer that. If you have genuine questions that can be "
        "answered using GOV.UK guidance, I'd be happy to help."
    ),
}


@tool(
    context=True,
    description=load_prompts()["agentic_answers_agent"][
        "out_of_scope_tool_description"
    ],
)
def out_of_scope(category: OutOfScopeCategory, tool_context: ToolContext) -> str:
    """The model gets this tool's description from the private package."""
    canned_answer = CANNED_ANSWERS[category]
    tool_context.agent.cancel(message=canned_answer, after_current_tools=True)
    return canned_answer
