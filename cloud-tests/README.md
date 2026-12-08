# Cloud tests

Tests of the whole system against a deployed environment. Unit tests in each
package mock out AWS; these check that the deployed stacks work together,
including their wiring, IAM permissions and authentication.

The suite is deliberately small. It checks the protocol and persistence around
the agent's answers, not what the agent says, so differences between LLM runs
don't make it flaky.

## When to add a cloud test

Cloud tests are a form of
[system testing](https://en.wikipedia.org/wiki/System_testing), testing, from
the perspective of a user interacting with the system, that the system can
operate as expected. They are slow to setup, slow to run, hard to debug why
they fail and they have real infrastructure costs; however they provide an
insight that unit tests alone don't cover: the integration of services with
real AWS components.

Due to this we should add them sparingly and carefully, they should:

- test numerous integrations at once, ideally following a user happy path,
  covering all the services/components in a key user journey
- test functionality that couldn't be tested in other ways
- cover critical user journeys that affect multiple services

Don't add one:

- for logic a unit test could cover, such as branches, validation and error
  handling — test it in its package
- to test that an AWS service works as documented — test how our code
  integrates with it
- to assert on non-deterministic AI output, since responses vary between runs
- for a variation on a journey that's already covered, such as more input
  permutations - unit tests' role is to explore each path of code
- if it depends on data or configuration the environment doesn't set up for
  itself

Cloud tests failing without an associated unit test may indicate a missing unit
test, consider adding them before additional cloud test checks.

## Organising the tests

Tests are split by test runner: `src/api/` holds the API tests, run by
Vitest, and `src/ui/` the UI tests, run by Playwright.

Name each test file after the service its journey starts at, followed by the
journey, such as `api/chat-api-thread-journey.test.ts` or
`ui/demo-ui-sign-in.test.ts`. A journey can go on to use other services.

Name helpers, setup and the environment variables they set after the service
they're for too, such as `demo-ui-global-setup.ts` and
`CLOUD_TEST_DEMO_UI_USERNAME`, so another API or UI can be added beside them.
Playwright takes a list of global setup and teardown files, so each UI adds
its own to `playwright.config.ts`.

## Running the tests

The tests run against whatever is already deployed; they don't deploy
anything. To test a change, deploy it to your own stacks first with the
services' `scripts/cdk-deploy.sh`, as you would to try it by hand.

The UI tests use Playwright's Chromium, which `scripts/install-dependencies.sh`
installs.

With AWS credentials from `source scripts/refresh-dev-aws-credentials.sh`:

```
cloud-tests/scripts/test.sh                          # your own $USER stacks
ENVIRONMENT=test-pr-123 cloud-tests/scripts/test.sh  # another environment
cloud-tests/scripts/test-ui.sh --headed              # watch the browser
```

`--headed` doesn't work in a Docker SBX sandbox, which has no display.

The tests find the environment's stacks by the `Environment` and
`ServiceName` tags CDK gives them (see
[`cdk/src/constants/environment.ts`](../cdk/src/constants/environment.ts)),
and read the URLs and Cognito IDs they need from the stacks' outputs.

`scripts/test-api.sh` runs only the API tests, with Vitest, and
`scripts/test-ui.sh` only the UI tests, with Playwright. Each passes its
arguments to its test runner, for example a test name filter with `-t` for
Vitest or `-g` for Playwright. `test.sh` runs both, and takes no runner
arguments.

The UI tests sign in as a `cloud-test-` user they create for the run and
delete afterwards. Playwright writes a report to `playwright-report/`, and a
screenshot and trace of any failed test to `test-results/`. CI records no
traces, as they capture a session cookie that outlives the test user.

### Testing in a separate environment

To keep your own stacks for work in progress, deploy all the stacks to a
separate environment, test it, and destroy it afterwards. CI uses the same
scripts to deploy an environment for each pull request.

```
ENVIRONMENT=$USER-cloud cloud-tests/scripts/deploy.sh
ENVIRONMENT=$USER-cloud cloud-tests/scripts/test.sh
ENVIRONMENT=$USER-cloud cloud-tests/scripts/destroy.sh
```

`scripts/list-environment-stacks.sh` lists an environment's stacks, and
`destroy.sh` succeeds without doing anything if there are none.

## Development

Run the checks CI runs with:

```
./scripts/dev-checks.sh
```

These don't run the tests, as every test here needs AWS.
