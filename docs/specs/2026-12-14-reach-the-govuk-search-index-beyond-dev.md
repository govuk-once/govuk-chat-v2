# Reach the GOV.UK search index from int, stag and prod

**Date:** 2026-12-14

**Status:** accepted

**Ticket:** [CHAT-1256](https://gdsgovukagents.atlassian.net/jira/software/c/projects/CHAT/boards/668?selectedIssue=CHAT-1256)

**3-minute read, 3 decisions.** The [build sheet](#build-sheet) is for
whoever implements it; you don't need it to review.

## In one sentence

The agent in int, stag and prod searches GOV.UK's index through a private
endpoint in its own account, with read-only credentials kept there.

## Before and after

| Today                                          | After                                                    |
| ---------------------------------------------- | -------------------------------------------------------- |
| Only dev searches, on V1's public test cluster | int, stag and prod search GOV.UK's matching domains      |
| The secret's name, URL and index are fixed     | The stack passes them; the secret holds only credentials |
| A new password breaks search until a deploy    | The agent reads the secret again when it's rejected      |

## What you'll experience

Your dev stack still searches V1's public test cluster.

A new environment's first deploy creates its endpoint and an empty secret,
and the agent fails to start. You put the read-only user's credentials in the
secret and deploy again.

When we change a domain's password, you update our secret too. The next
search fails once, then the agent reads the secret again, with no deploy.

## Decide

### 1. How does each environment reach the index?

**Recommended:** an OpenSearch-managed VPC endpoint
([AWS PrivateLink](https://docs.aws.amazon.com/opensearch-service/latest/developerguide/vpc-interface-endpoints.html))
in each of our int, stag and prod accounts, to GOV.UK's integration, staging
and production domains respectively. The agent's runtime moves into a VPC.

GOV.UK's domains are only reachable inside GOV.UK's VPC, in the `alphagov`
organisation's accounts. Ours are in `govuk-once`, with a different platform
team. The domain authorises our account ID, so the two organisations'
networks never join. int and stag use prod's route, so they test it first.

It costs us a VPC, which we dropped for demo-ui as too heavy, a change to
GOV.UK's Terraform, and hourly endpoint charges.

- **Alternative:** VPC peering or a Transit Gateway between our VPCs and
  GOV.UK's. That joins the two organisations' networks, needs both platform
  teams and IP ranges that don't overlap, and trusts far more than one
  endpoint for the same result.
- A search API in GOV.UK's accounts, or making the domains public, would add
  a service in another organisation or put the live index on the internet.

### 2. How do credentials reach each environment?

**Recommended:** CDK creates an empty secret in each account, and we fill it
in once with a read-only OpenSearch user's username and password.

We control the clusters, so a copy only changes when we change it. The URL
comes from our endpoint and the index from config.

- **Alternative:** share GOV.UK's secret with our accounts through a KMS key
  and a resource policy. There's no copy, but our IAM roles go into another
  organisation's accounts for a password we manage, and GOV.UK's secrets
  hold only the master user.

### 3. NAT gateway or VPC endpoints for the runtime's AWS traffic?

**Recommended:** VPC endpoints, with no NAT gateway, unless `govuk-once`'s
platform team's VPCs already provide one.

In a VPC, the runtime has no internet, so it needs another way to reach
Bedrock, AgentCore Memory, S3, Secrets Manager and CloudWatch. It needs
nothing outside AWS, so endpoints keep it off the internet, and AWS recommend
them even with NAT
([AgentCore VPC docs](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/agentcore-vpc.html)).
Endpoints are charged per hour in each availability zone, so several may cost
more than one NAT gateway.

- **Alternative:** a NAT gateway: fewer resources, but it gives the agent
  open internet access it doesn't need.

## Know

- **A read-only user** on each domain, like V1's `chat-heroku-user`, not the
  master user.
- **Reading the secret again:** the agent caches its connection per process.
  On an authentication failure it clears the cache and reads the secret once
  more, as promised on #488.
- **Deploy order:** the endpoint and filled secret come before the agent. A
  missing secret fails the runtime update and the previous version stays
  live, as the private config spike showed.
- **Dev and PR environments are unchanged,** on the test cluster.
- **An ADR** after review, as the route is a new link between the
  organisations.

## Following precedent

Names use `getResourceNamePrefix()`, stag and prod resources use `RETAIN`, the
secret is made like demo-ui's session secret, and dev follows V1's ADR 5.

## Not in this change

- Creating the `govuk-once` int, stag and prod accounts and pipeline.
- Our own ingestion pipeline into a cluster we control in `govuk-once`. Down
  the line, that could replace this route altogether.
- Automatic password rotation.

## Waiting on

- **`govuk-once`'s platform team,** for the int, stag and prod account IDs,
  their VPCs and subnets, and whether those have NAT.
- **GOV.UK's platform team,** to review our change to
  `alphagov/govuk-infrastructure` that authorises our accounts.
- **A spike,** which can start now, from the dev account to integration.

## What could bite us

- **Hostname and TLS:** AWS don't say which hostname a client uses through the
  endpoint, and the domains use custom `govuk-internal` certificates that
  might not match it. The spike will show this.
- **No CloudFormation support:** CDK needs a custom resource to create the
  endpoint and wait 2–5 minutes for it to become active.
- **A replaced domain:** if GOV.UK's Terraform replaces a domain, our endpoint
  keeps pointing at the old one.

## Delivery

1. **Agent configuration:** the stack passes the secret's name, URL and index,
   and the agent re-reads the secret after a rejection. This can land first.
2. **`alphagov/govuk-infrastructure`:** authorise our accounts and create the
   read-only users.
3. **The network and secret** for non-ephemeral environments, with the
   runtime in VPC mode.

---

## Build sheet

### Steps

1. Agent configuration:
   - `opensearch_connection.py`: read `OPENSEARCH_SECRET_NAME`,
     `OPENSEARCH_URL` and `OPENSEARCH_INDEX` from env vars, and only the
     username and password from the secret.
   - Retry a search once on an authentication error from OpenSearch, after
     `chunked_content_retriever.cache_clear()`.
   - Ephemeral environments: `grantRead` stays on the shared
     `govuk-chat-v2-opensearch` secret. Where the test cluster's URL and
     index come from is an open question.
2. `govuk-infrastructure`, `terraform/deployments/chat-opensearch`:
   - authorise each account on its domain (`AuthorizeVpcEndpointAccess`)
   - create a read-only user and role on each domain, scoped to the index
3. CDK, for non-ephemeral environments only:
   - a new stack that the agent's stack depends on, containing:
     - an `AwsCustomResource` that calls `CreateVpcEndpoint` with the domain's
       ARN, and waits until the endpoint is `ACTIVE`
     - a security group on the endpoint allowing 443 from the runtime's
       security group only
     - interface endpoints for Bedrock runtime, AgentCore, Secrets Manager
       and CloudWatch Logs, and an S3 gateway endpoint
     - a secret named `<prefix>-opensearch`, with `RETAIN`
   - the runtime uses `RuntimeNetworkConfiguration.usingVpc` with the
     platform's private subnets
   - per-environment config maps the domain ARN and index for int, stag
     and prod

### Edge cases

- If the environment is ephemeral, then there's no VPC and the runtime stays
  PUBLIC, on the test cluster.
- If the secret is missing or empty, then the agent fails to start, and the
  runtime update fails.
- If OpenSearch rejects the credentials twice in a row, then the search
  raises the error.
- If the endpoint isn't `ACTIVE`, then the custom resource fails the deploy.

### Checks

- Unit tests for the env-var config and the retry after an authentication
  failure.
- CDK tests: an ephemeral environment has no VPC config, a non-ephemeral one
  has the VPC config, the endpoint resource and a retained secret.
- Manual, in int:
  1. A search returns results.
  2. After changing the password on both sides, one search fails, and the
     next succeeds with no deploy.
  3. A deploy with an empty secret fails, and the previous version still
     answers.

### Open questions

- Which hostname, and which TLS settings, does the client use through the
  endpoint? (Spike)
- Do Bedrock and AgentCore Memory have interface endpoints in `eu-west-1`
  that the runtime can use? (Spike)
- What are the index names on staging and production, and do they change
  when we reindex? (Our team)
- Can the test cluster's public URL go in this public repo as dev config, or
  should dev keep reading it from the shared secret? (Team)
- Do we create the read-only users by hand in OpenSearch Dashboards, as V1
  did, or through Terraform? (Our team)
