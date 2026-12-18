# Demo UI

A Next.js web app for trying out GOV.UK Chat in a browser. It's a client of
the [Chat API](../chat-api/README.md), and the easiest way to see the whole
system working.

On its one page, you can:

- send a message and watch the reply stream in
- refresh the page and carry on the same conversation, as the conversation
  is kept in a cookie
- start a new conversation with the "New conversation" button
- give 👍 or 👎 feedback on each finished reply, once
- see a notice when the agent's guardrail blocks a message, which takes the
  place of a blocked reply, or when a message is out of scope

It's a client of the
[agentic chat API](../../libs/typescript/agentic-chat-api-spec/README.md), so
it needs the agent version that emits that API's events.

The browser never calls the Chat API directly. The page goes through the
app's own server-side routes under `/api/chat`, which call the Chat API.

## Usage

### Run on AWS

To deploy the stack, run:

```
./scripts/cdk-deploy.sh
```

This also deploys the stacks it depends on, such as the Chat API and the
agent.

The app requires Cognito sign-in, and self sign-up is off. On your first
deploy, you'll need to create a user to sign in with:

```
./scripts/create-dev-user.sh
```

The username defaults to `$USER`; pass one as an argument to choose
another. You can run it again if you forget your password.

Then get the app's URL and open it in your browser:

```
./scripts/fetch-cdk-output.sh DemoUiStack EndpointUrl
```

### Run locally

Running locally still uses your deployed stacks: it calls your Chat API and
signs you in through Cognito. So deploy and create a user as above first.

Then export these environment variables:

```
export CHAT_API_URL=$(scripts/fetch-cdk-output.sh ChatApiStack GatewayUrl)
export COGNITO_TOKEN_ENDPOINT=$(scripts/fetch-cdk-output.sh ChatApiStack TokenEndpoint)
export COGNITO_USER_POOL_ID=$(scripts/fetch-cdk-output.sh ChatApiStack UserPoolId)
export COGNITO_APP_CLIENT_ID=$(scripts/fetch-cdk-output.sh ChatApiStack AppClientId)

export COGNITO_SIGN_IN_CLIENT_ID=$(scripts/fetch-cdk-output.sh DemoUiStack SignInClientId)
export SESSION_SECRET=$(openssl rand -base64 32)
```

Then run:

```
./scripts/dev.sh
```

The page is at http://localhost:3000. Arguments are passed to `next dev`,
but keep the default port, as sign-in only works locally on port 3000.

In a Docker SBX sandbox, publish the port to your host first, by running
`sbx port publish <sandbox-name> 3000:3000` on your host.
