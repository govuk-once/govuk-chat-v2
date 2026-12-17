import type * as bedrock from 'aws-cdk-lib/aws-bedrock';
import type { BedrockGuardrailConfig } from '../constructs/versioned-bedrock-guardrail.ts';

type ContentFilterType =
  'SEXUAL' | 'VIOLENCE' | 'HATE' | 'INSULTS' | 'MISCONDUCT';
type FilterStrength = 'LOW' | 'MEDIUM' | 'HIGH';

function contentFilter(
  type: ContentFilterType,
  strengths: { input: FilterStrength; output: FilterStrength },
): bedrock.CfnGuardrail.ContentFilterConfigProperty {
  return {
    type,
    inputEnabled: true,
    inputAction: 'BLOCK',
    inputStrength: strengths.input,
    outputEnabled: true,
    outputAction: 'BLOCK',
    outputStrength: strengths.output,
  };
}

const promptAttackFilter: bedrock.CfnGuardrail.ContentFilterConfigProperty = {
  type: 'PROMPT_ATTACK',
  inputEnabled: true,
  inputAction: 'BLOCK',
  inputStrength: 'HIGH',
  outputEnabled: false,
  outputAction: 'NONE',
  outputStrength: 'NONE',
};

export const basicGuardrailConfig: BedrockGuardrailConfig = {
  // The agent shows its own copies of these in their place, as
  // BLOCKED_INPUT_MESSAGE and BLOCKED_OUTPUT_MESSAGE in
  // services/agentic-answers-agent/src/agentic_answers_agent/guardrail_blocks.py,
  // so change both together.
  //
  // TODO: These are placeholders that content designers haven't reviewed. We
  // could pass them to the agent as parameters, so there's only one copy.
  blockedInputMessaging: 'The message you sent contained banned content.',
  blockedOutputsMessaging:
    'The generated response did not meet our quality standards, please rephrase and ask again.',
  contentPolicyConfig: {
    filtersConfig: [
      // VIOLENCE and MISCONDUCT are lower on input than output, so that
      // messages from someone in crisis reach the agent's out_of_scope tool,
      // which signposts support, rather than being blocked.
      contentFilter('SEXUAL', { input: 'LOW', output: 'LOW' }),
      contentFilter('VIOLENCE', { input: 'LOW', output: 'HIGH' }),
      contentFilter('HATE', { input: 'HIGH', output: 'HIGH' }),
      contentFilter('INSULTS', { input: 'HIGH', output: 'HIGH' }),
      contentFilter('MISCONDUCT', { input: 'MEDIUM', output: 'HIGH' }),
      promptAttackFilter,
    ],
  },
};
