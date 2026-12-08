# 4. Transform and filter AG-UI events in the agent

**Date:** 2026-12-02

## Context

GOV.UK Chat uses the AG-UI protocol for communicating user and assistant
interactions to a user interface [1]. In this process, activity produced
by the agent is communicated to a client device via the API HTTP application
(chat-api [2]). The data sent to the client is a series of events that
the client needs to understand in order to render a user interface.

Our adoption of AG-UI Strands [3] gives us a default set of automatically
generated events based on the agent process. It includes events that we
would not want rendered in the user interface and some that we would want
transformed or supplemented, for example:

- we don't necessarily want to show users that we're making a tool call,
  such as a search, nor provide the full details of a tool call
- we want extra events added for the UI to explain when a guardrail has
  triggered
- we don't want the client to try to show metadata, which could be sensitive,
  to a user

We therefore need to filter and transform these default events and make
a decision as to where this will occur.

[1]: https://gdsgovukagents.atlassian.net/wiki/spaces/TAG/pages/263782515/014+-+Adopt+AG-UI+for+GOV.UK+Chat+V2+-+ADR
[2]: https://github.com/govuk-once/govuk-chat-v2/tree/main/services/chat-api
[3]: https://strandsagents.com/docs/integrations/integrations/ag-ui/

## Decision

We will filter and transform AG-UI events within the agent.

Using the client for this task was not a realistic option as a)
there are multiple clients, so the logic would be duplicated, and b) there
is a risk of exposing sensitive data.

We chose to go with the agent over the API for a number of reasons:

- the transforming and filtering process is coupled to the data structures
  AG-UI Strands emits, so keeping this logic within the same service
  provides higher cohesion and encapsulates this coupling
- communication with the user already begins in the agent, so handling parts
  of it in the API would fragment it
- we expect it will be easier to manage changes that affect the UI, as
  they'll be contained within a single tested unit (an agent)

We recognised, however, that there were also trade-offs to having the agent
manage this:

- if there is a need for the agent to return private information related to
  an event, such as a security warning, then the agent's and the API's event
  output will have to differ - we could mitigate this by having a way to share
  metadata (custom object or metadata attribute) that the API knows how to
  use, then discard
- we'll inevitably need to validate events in both the agent and the API,
  whereas doing this process in the API would mean validating them only
  there - this could be mitigated by sharing validation between services
- testing the agent directly (via the AgentCore CLI) would only show the
  filtered events, so we'd lose sight of the full default AG-UI events when
  debugging - this could be mitigated by an environment variable to change
  behaviour
- if we introduce a new agent to replace our AgenticAnswersAgent [4], we will
  need to include this behaviour in that agent as well - this could be
  mitigated by having the transformation and filtering process in a library
  that can be shared between agents

[4]: https://github.com/govuk-once/govuk-chat-v2/tree/main/services/agentic-answers-agent

## Status

**accepted**

## Consequences

- we won't merge the exploratory code that transformed guardrail events in
  the API [5]
- we will produce code that wraps AG-UI Strands to filter and
  transform events (started in [6])
- interacting with the agent directly will now produce the filtered and
  transformed set of events rather than the default AG-UI Strands events
- we will need to establish how we can document the range of events a client
  can receive via a specification
- we will identify how we can assert that the agent, the API and the
  specification agree on the set of events that a client can consume
- we accept we'll need workarounds if an agent needs to include private
  information in events for the API to use
- we accept that events will be validated in both the agent and the API
- we accept that debugging the agent directly won't show the default AG-UI
  events unless we add a way to turn off filtering
- we accept that any new agent will need this behaviour too

[5]: https://github.com/govuk-once/govuk-chat-v2/pull/529
[6]: https://github.com/govuk-once/govuk-chat-v2/pull/534
