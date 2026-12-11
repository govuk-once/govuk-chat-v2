# Architecture decision records

This directory records the architecture decisions made for GOV.UK Chat V2, in
the format described by the
[GDS Way](https://gds-way.digital.cabinet-office.gov.uk/standards/architecture-decisions.html).

## Index

### GOV.UK Chat V2

- [ADR-0001: Use Amazon Strands as the agentic framework SDK](0001-use-amazon-strands-as-the-agentic-framework-sdk.md)
- [ADR-0002: Use Python for AI and data science, TypeScript elsewhere](0002-use-python-for-ai-and-typescript-elsewhere.md)
- [ADR-0003: Use DynamoDB via ElectroDB for Chat API persistence](0003-use-dynamodb-via-electrodb-for-chat-api-persistence.md)
- [ADR-0004: Transform and filter AG-UI events in the agent](0004-transform-and-filter-ag-ui-events-in-the-agent.md)

### Technical Advisory Group (TAG)

Decisions made by the Technical Advisory Group, recorded outside this
repository, that shape this codebase.

- [TAG ADR 006: CDK as IaC tool](https://gdsgovukagents.atlassian.net/wiki/spaces/TAG/pages/48463873/006+-+CDK+as+IaC+Tool)
- [TAG ADR 010: High-level operating model for agentic GOV.UK Chat](https://gdsgovukagents.atlassian.net/wiki/spaces/TAG/pages/83329025/010+-+Architecture+Decision+Record+ADR+High+level+operating+model+for+agentic+GOV.UK+Chat)
- [TAG ADR 011: Use Python as the default language for AI projects](https://gdsgovukagents.atlassian.net/wiki/spaces/TAG/pages/159318076/011+-+Use+Python+as+the+default+language+for+AI+Projects)
- [TAG ADR 013: AWS resource tagging standards](https://gdsgovukagents.atlassian.net/wiki/spaces/TAG/pages/205291567/013+-+AWS+Resource+Tagging+Standards)
- [TAG ADR 014: Adopt AG-UI for GOV.UK Chat V2](https://gdsgovukagents.atlassian.net/wiki/spaces/TAG/pages/263782515/014+-+Adopt+AG-UI+for+GOV.UK+Chat+V2+-+ADR)
- [TAG ADR 015: Use AWS Dublin as the default AWS region for AI teams](https://gdsgovukagents.atlassian.net/wiki/spaces/TAG/pages/263979136/015+-+Use+AWS+Dublin+as+default+AWS+region+for+AI+teams+-+ADR)
- [TAG ADR 018: Agent orchestration approach](https://gdsgovukagents.atlassian.net/wiki/spaces/TAG/pages/340099513/018+-+Agent+Orchestration+approach)

## When to write one

Write an ADR when a decision affects the architecture of the service and a
future reader would otherwise have to guess why things are the way they are —
choosing a framework, a language, a storage technology, a protocol, or
deliberately rejecting one.

Routine decisions don't need an ADR. Git history is our primary documentation
(see [AGENTS.md](../../AGENTS.md)), so if a good commit message covers the
reasoning, that is enough.

## Naming

Files are named `NNNN-title-in-kebab-case.md`, where `NNNN` is the next number
in the sequence, zero-padded to four digits. The title describes the decision,
not the problem — "Use Amazon Strands as the agentic framework SDK", not
"Choosing an agentic framework".

Numbers are permanent identifiers. Never renumber an existing ADR, and never
reuse a number, even if an ADR is superseded.

If an ADR needs supporting files such as diagrams, put them in a directory
named after its number (e.g. `0001/`).

## Status

An ADR is written with the status **accepted**. The pull request review is
where it actually gets accepted, so merging it to `main` is the acceptance. We
don't use a **proposed** status, as it's easy to forget to change it at the end
of the review.

When a decision in a later ADR replaces an earlier one, the earlier ADR's status
becomes **superseded**. Don't edit an accepted ADR to change its decision.
Write a new one and mark the old as
`superseded by [ADR-NNNN](NNNN-title-in-kebab-case.md)`, so the record of what
we thought at the time survives.

Correcting a typo or a broken link in an accepted ADR is fine.

## Template

```markdown
# N. Title of the decision

**Date:** YYYY-MM-DD

## Context

The facts behind the need to make this decision. What forces are at play —
technical, organisational, product? Write neutrally; this section should read
as true regardless of what was decided.

## Decision

What we have decided to do, in the active voice: "We will…".

## Status

**accepted**

## Consequences

What follows from the decision, both positive and negative. Include the risks
we are knowingly accepting and anything a future reader would need to revisit
if those risks materialise.
```
