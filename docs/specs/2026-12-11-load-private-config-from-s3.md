# Load private config from S3, pinned to a private repo commit

**Date:** 2026-12-11

**Status:** accepted

**Ticket:** [CHAT-1256](https://gdsgovukagents.atlassian.net/jira/software/c/projects/CHAT/boards/668?selectedIssue=CHAT-1256)

**3-minute read, 3 decisions.** The [build sheet](#build-sheet) is for
whoever implements it; you don't need it to review.

## In one sentence

The private repo uploads prompts and guardrail topics to S3 under its commit
SHA, and this repo pins the SHA it deploys, so we stop installing the private
repo as a package and need no GitHub token to build.

## Before and after

| Today                                                     | After                                              |
| --------------------------------------------------------- | -------------------------------------------------- |
| `uv.lock` pins the private repo, and the agents import it | `private-config-version` pins a private commit SHA |
| Bundling, CI and Dependabot need a GitHub token           | Only the PR environment workflow does              |
| The guardrail has public filters only                     | CDK adds the private topics too                    |

## What you'll experience

When data science (DS) merge a private change, a bot opens a one-line bump PR
here. Your deploy first uploads the pinned commit from your clone of the
private repo to your own bucket. The new prompt and guardrail go live
together, and reverting the bump rolls both back.

To try a private branch, you deploy with `PRIVATE_CONFIG_VERSION=<sha>`.
Nobody else's stack changes.

## Decide

### 1. Pin the private commit here, or read a "latest" pointer?

**Recommended:** pin it in a committed `private-config-version` file.

Any deploy can be rebuilt from git, rollback is a `git revert`, and any dev
stack, PR environment or DS branch can pick its own SHA. It costs us the bump
PR.

On the spike, a pointer had two problems. A deploy with no change here created
a new guardrail version, because the pointer had moved. And moving it didn't
change the running agent. AgentCore runs the agent's startup code once per
deploy, then starts each session from a snapshot
([AWS blog](https://aws.amazon.com/blogs/machine-learning/architecture-patterns-for-fast-session-startup-on-amazon-bedrock-agentcore-runtime/)),
so a prompt change needs a deploy either way.

- **Alternative:** a Parameter Store pointer that the private upload moves,
  closer to UDP, who don't version between repos. It drops the bump PR, but
  git no longer says what a deploy contains, and each developer needs their
  own pointer.

### 2. Store guardrail topics in S3 or Parameter Store?

**Recommended:** S3, with one `topics.json` for each commit SHA, beside the
prompts.

The ticket proposed Parameter Store, as other teams use. The spike labelled
one parameter per topic with the SHA. Pinning and rollback worked, but its
limits break it in normal use:

- **10 labels per version:** the 11th upload that leaves a topic unchanged
  fails.
- **100 versions per parameter:** writing a new version every time fails at
  100 instead, because the oldest version still has a label.

S3 has neither limit, and an object is written whole or not at all, so it
also shows an upload finished. Prompts need S3 anyway: the agent's is 29.5 KB,
and a parameter holds 8 KB.

- **Alternative:** the SHA in each parameter's name instead of a label. It
  works, but adds parameters on every upload against the account's quota, so
  needs clean-up.

### 3. A bucket per environment, or one shared bucket?

**Recommended:** try a bucket per environment first (each developer, PR
environment, stag and prod), each in its own small stack named with
`getResourceNamePrefix()`.

This follows AGENTS.md's naming rule, and an ephemeral bucket is deleted with
its environment. The cost is that each environment uploads its pinned SHA
before deploying. Your deploy script does it from your local clone, with your
usual AWS credentials. The PR environment workflow checks out the private repo
with the GitHub App, as it does today, so the token stays there only.

We'll switch to a shared bucket if uploading before each deploy gets in the
way, or if the token can't stay in that one workflow.

- **Alternative:** one bucket per AWS account, which the private repo's CI
  uploads to on every push. Nobody uploads before deploying, and the token
  leaves CI entirely. But it breaks the naming rule, and someone must deploy
  its stack into each account first.

## Know

- **Synth reads topics with the AWS SDK, not `valueFromLookup`,** which
  would cache them in our committed `cdk.context.json`.
- **`cdk diff` prints topics in full, and deploys don't.** No CI job runs
  it, and none should.
- **An upload never overwrites a SHA,** and writes `topics.json` last.
- **The agent's role can read only its pinned SHA's prompts.**
- **Secrets stay out of both repos:** they're created by hand, and the stack
  passes their names in. A missing one fails the deploy, which rolls back; the
  cause is in the runtime's `build-logs` in CloudWatch.

## Following precedent

Uploads use the credentials each deploy already has: yours from the GDS CLI,
or the PR environment's GitHub App and deploy role. The guardrail keeps its
config-hash versioning.

## Not in this change

- Refreshing secrets while the agent runs (story 7), and how DS work day to
  day (story 8).
- A stag or prod deploy pipeline, which doesn't exist yet.
- Whether module-level AWS clients keep the snapshot's credentials, as AWS
  warns. We'll raise it separately.

## Waiting on

- Views from Flex, UDP and perhaps the Platform team. We still need to show
  them this spec.
- TAG's view, before this merges.
- A decision on `agui-agent`, which still imports the package, so the token
  stays in builds until it moves or is retired.

## What could bite us

- **Someone adds `cdk diff` to CI**, putting topics in public logs. The CDK
  README will warn against it.

## Delivery

One pull request per layer, each needing the one before it:

1. The private repo's upload script, and the bump PR changing
   `private-config-version`.
2. The bucket stack, with deploys uploading to it, and the agent loading from
   it (story 6).
3. Removing the package and the GitHub token from builds.
4. Secrets beyond dev (story 7).

---

## Build sheet

Reference for the implementer. Terse by design: it records agreed facts, not
arguments.

### Steps

1. Private repo
   - `scripts/upload-private-config.sh <bucket> <sha>`: read files at `<sha>`
     with `git show`, so it needn't be checked out; skip if
     `<sha>/guardrail/topics.json` already exists; otherwise upload
     `<sha>/prompts/*.yaml`, then `<sha>/guardrail/topics.json` (`jq -s` of
     `guardrail/topics/*.json`, one file per topic).
   - `create_govuk_chat_v2_pr.yml` writes `private-config-version` instead of
     running `uv lock`.
   - A test that each topic is within Bedrock's limits.
2. Bucket and agent (story 6)
   - `cdk/src/stacks/private-config-stack.ts`: S3 bucket named
     `<prefix>-private-config` (S3's limit is 63 characters), versioned,
     S3-managed encryption, public access blocked, SSL enforced. `DESTROY` and
     `autoDeleteObjects` when ephemeral, `RETAIN` otherwise.
   - `scripts/dev-cdk-deploy.sh`: deploy `PrivateConfigStack`, run the private
     repo's upload script from `GOVUK_CHAT_V2_PRIVATE_DIR` (default: the
     sibling `govuk-chat-v2-private`), then the agent stack.
   - `cloud-tests-pr-environment.yaml`: check out the private repo with the
     GitHub App, and upload the same way before deploying the agent.
   - `cdk/bin/app.ts`: read `PRIVATE_CONFIG_VERSION`, else
     `private-config-version`; fetch `<sha>/guardrail/topics.json` with
     `@aws-sdk/client-s3`; pass a `privateConfig` prop (bucket, version,
     guardrail topics) to `AgenticAnswersAgentStack`.
   - Stack: merge topics into `basicGuardrailConfig`. Runtime env
     `PRIVATE_CONFIG_BUCKET`, `PRIVATE_CONFIG_VERSION`. `s3:GetObject` on
     `<bucket>/<sha>/prompts/*` only.
   - Agent: read `<sha>/prompts/agentic_answers_agent.yaml` at import with
     boto3, then parse it with `pyyaml`. Replace the `govuk-chat-v2-private`
     dependency with `pyyaml`.
   - CDK README: never run `cdk diff` in CI.
3. Package removal
   - Move `agui-agent`'s prompt to S3, or retire `agui-agent`.
   - Remove `CDK_GITHUB_TOKEN` from `cdk.json`, `bin/app.ts` and
     `bundling/python.ts`.
   - Remove the app token from `setup-python-uv-env` and every workflow but
     the PR environment's, and the PAT from `dependabot.yaml`.
   - Remove the token check from `scripts/dev-prepare.sh`.
4. Secrets (story 7)
   - Pass `OPENSEARCH_SECRET_NAME` as a runtime env var and scope
     `grantRead` to it.
   - Read the secret in the handler through the Secrets Manager caching
     library.

### Edge cases

- If the pinned SHA has no `topics.json` (never uploaded, or the upload
  didn't finish), synth fails with `NoSuchKey`. Say which SHA and bucket in
  the message.
- If `topics.json` is an empty list, synth fails.
- If the OpenSearch secret is missing, the runtime update fails
  (`NotStabilized`) and the stack rolls back.
- CloudFormation's stored template shows `£` as `?`, so `cdk diff` reports
  false changes to topics with non-ASCII characters. Bedrock stores them
  correctly.
- A guardrail name over 50 characters fails CloudFormation's validation.
- If your clone of the private repo doesn't have the pinned SHA, the upload
  fails; fetch and deploy again.

### Checks

- CDK tests: the guardrail has a topic policy; the runtime has both env vars;
  `s3:GetObject` is scoped to the pinned SHA. All with dummy props.
- Agent tests: the loader is patched in `tests/conftest.py`, as the
  OpenSearch secret is.
- Manual, on a dev stack: deploy pinned to a private branch SHA, and see a
  marker in the prompt reach a reply. Revert the pin and see the previous
  guardrail version's hash return.

### Open questions

- Where does the `cdk-synth` CI job get topics, with no environment bucket? A
  fixture file, as the stack tests use, is the simplest.
- Do stag and prod have their own accounts, and Platform's deployment role?
  (Platform)
- Is `agui-agent` still needed? (Tech lead)
