# CDK Infrastructure as Code

This is to contain the [CDK stacks](https://docs.aws.amazon.com/cdk/v2/guide/stacks.html) to deploy the infrastructure and to use as part of a cloud native developer workflow.

## Running

Individual projects that are deployed via CDK have a `scripts/cdk-deploy.sh`.

You can run other aspects of CDK with `pnpm exec cdk` from this directory.

## Private config

`bin/app.ts` reads the agent guardrail's denied topics from the environment's
private config bucket while it builds the templates, for the private commit
`private-config-version` pins. They're private, so:

- never run `cdk diff` in CI, or anywhere its output is public, as it prints
  them. `cdk.out`, which holds them too, is ignored by git.
- `scripts/cdk-synth.sh` and destroying an environment use placeholder topics
  from `PRIVATE_CONFIG_TOPICS_FILE` instead, as they deploy nothing that reads
  the topics.

## Development

```
./scripts/dev-checks.sh
```

Will perform linting, formatting, type checking and execute tests.
