#!/usr/bin/env bash

# Exports AWS credentials into the current shell, so it has to be sourced
# rather than run. Developers source it from their own shell, so it must work
# in both bash and zsh, and it avoids `set -euo pipefail` because that would
# change the options of the developer's shell.

if [ -n "${BASH_VERSION:-}" ] && [ "${BASH_SOURCE[0]}" = "$0" ]; then
    echo "Error: This script must be sourced, not executed" >&2
    echo "Use: source ${BASH_SOURCE[0]}" >&2
    exit 1
fi

# A function so its variables can be local, rather than left behind in the
# developer's shell
refresh_dev_aws_credentials() {
    local aws_role="${AWS_ROLE:-once-chat-development-admin}"
    # We only expect people to be deploying to testing this on eu-west-1, if we
    # have reasons to deploy elsewhere we could change this to allow an env var
    # override
    local aws_region=eu-west-1
    local env_vars

    # Docker SBX sandboxes don't have the GDS CLI, so their credentials are
    # set up from the host instead
    if [ -n "${IS_SBX:-}" ]; then
        echo "Error: This script can't run in a Docker SBX sandbox" >&2
        echo "Run scripts/setup-aws-credentials.sh from the" \
             "govuk-chat-v2-sbx-env repo on your host instead" >&2
        return 1
    fi

    echo "== Exporting AWS credentials for role: $aws_role on region: $aws_region =="

    if ! env_vars=$(gds aws "$aws_role" -r "$aws_region" -e); then
        echo "Error: gds-cli failed to get credentials for role: $aws_role" >&2
        return 1
    fi

    eval "$env_vars"

    echo "== Checking AWS credentials work =="
    aws sts get-caller-identity --no-cli-pager
}

if ! refresh_dev_aws_credentials; then
    unset -f refresh_dev_aws_credentials
    return 1
fi
unset -f refresh_dev_aws_credentials
