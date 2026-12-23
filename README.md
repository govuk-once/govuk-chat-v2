# GOV.UK Chat V2

GOV.UK Chat V2 which is an API product to provide an AI powered chatbot for UK
government guidance and services. It is a successor to [GOV.UK Chat](https://github.com/alphagov/govuk-chat) (V1) and intended to be a foundational tool that acts a gateway and
orchestrator for a conversational interface to government.

The three main factors that differentiate it from GOV.UK Chat V1 are:

- Agentic: LLM communication is done via an agentic loop which is intended as
  a foundation for an extensible conversational experience
- Streaming: LLM activity is communicated to an end user via web streaming
  protocols
- Cloud native: Purpose built to embrace AWS managed cloud services for
  reduced infrastructure management and maintenance.

Additionally, it differs from the GOV.UK Chat V1 by being:

- Developed as an API first product, GOV.UK Chat V1 began as a
  monolithic web application and was modified to have an API and thus the web
  experience does not use the API
- Change in software technologies, GOV.UK Chat V1 was built with Ruby-on-Rails,
  GOV.UK Chat V2 is built with TypeScript and Python to reflect the technology
  conventions of the App & AI part of GDS

Clients talk to Chat through the Agentic Chat API, which is described in the
[API reference](https://govuk-once.github.io/govuk-chat-v2/).

## Working with this repository

There's an [AGENTS.md](AGENTS.md) that is just as useful for humans as agents.

The Claude Code skills for this repository are listed in
[.claude/skills](.claude/skills/README.md).

## Technical documentation

### Prerequisites

- To install the dependencies of this repository, you'll need access to
  [govuk-chat-v2-private](https://github.com/govuk-once/govuk-chat-v2-private)
- To run the agentic-answers-agent on an AWS account other than
  `once-chat-development`, you'll need the OpenSearch credentials in that
  account's [AWS Secrets Manager](https://aws.amazon.com/secrets-manager). Ask a
  developer on the Chat team for help.

### Working on your local machine

This project uses Python and Node.js, which are installed with
[mise](https://mise.jdx.dev/getting-started.html).

To set up your environment run `scripts/dev-prepare.sh`.

To authenticate with AWS for dev deployments you'll need
[GDS CLI](https://github.com/alphagov/gds-cli) and an AWS role to assume. You
can authenticate with `source scripts/refresh-dev-aws-credentials.sh`.

If you need to use a different AWS role than the default
(`once-chat-development-admin`) you can export this as a variable
`export AWS_ROLE=your-aws-role`.

### Working in a Docker SBX sandbox

There is a
[Docker SBX environment](https://docs.docker.com/ai/sandboxes/configuration/environment-files/)
for using [Claude Code](https://claude.com/product/claude-code) with this
project, in
[govuk-chat-v2-sbx-env](https://github.com/govuk-once/govuk-chat-v2-sbx-env).

A sandbox using it already has the tools this project needs, so there's no
need to run `scripts/dev-prepare.sh`. It differs from your own machine in a
few ways:

- AWS credentials come from that repo's `scripts/setup-aws-credentials.sh`,
  run on your host, rather than from
  `scripts/refresh-dev-aws-credentials.sh`, as the sandbox has no GDS CLI.
- `$USER` is your username with a `-sbx` suffix, so the sandbox deploys and
  tests its own environment, separate from your own machine's.
- A service you run in the sandbox, such as the Demo UI, is only reachable
  from your host once you publish its port, by running
  `sbx port publish <sandbox-name> <port>:<port>` on your host.

### Using Chat

This project has several deployed services, each in its own directory in
[services](services). You can run each one on its own, and each has its own
README.

If you want to try Chat, use [demo-ui](services/demo-ui/README.md). It's a web
interface for Chat that talks to the [chat-api](services/chat-api/README.md),
which calls the
[agentic-answers-agent](services/agentic-answers-agent/README.md).

## Decisions

Architecture decisions are recorded as ADRs in [docs/adr](docs/adr/README.md).

## Licence

[MIT License](LICENCE)
