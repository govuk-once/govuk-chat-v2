#!/usr/bin/env bash

# If this script is running slow for you, it may be because you have a lot
# of files in your `cdk.out` directory and a CloudFormationValidation step
# is hashing them. Run this script with --validation=false to disable that step

set -e

cd "$(dirname "${BASH_SOURCE[0]}")/.."

# The synth check deploys nothing, so it needn't read the private guardrail
# topics from an environment's bucket
PRIVATE_CONFIG_TOPICS_FILE=src/private-config/placeholder-guardrail-topics.json \
  pnpm exec cdk synth --quiet "$@"
