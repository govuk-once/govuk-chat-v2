# AGENTS.md

Guidance for AI coding agents (and their human colleagues) on how to work with
this repository.

## What this repo contains

### The product

Read the [README.md](./README.md) for an overview of the product's purpose.

### Terminology

A conversation in Chat V2 is made of user messages and assistant messages.
Questions and answers are Chat V1's legacy terms for them: a user message may
be a question and an assistant message an answer, but the terms don't
distinguish them, as an assistant message can be a question back to the user.
Where you find the legacy terms in the codebase, flag them and suggest the
replacement.

The exceptions, where the terms are branding rather than domain modelling, are:

- user-facing copy, which is about communicating with users. It's fine to
  invite a user to start a conversation with a question, hoping for an answer.
- Agentic Answers, from the subtitle of Chat V2's first release, "GOV.UK Chat:
  Agentic Answers", as in `agentic-answers-agent`.

### The codebase

A monorepo for the GOV.UK Chat V2 orchestrator: the core services that run it
(the orchestrator agents, the API, the management interface) plus the tooling to
develop and evaluate them.

Out of scope — don't add these here:

- the supporting services of GOV.UK Chat V2 (owned by their respective teams)
- tools shared across teams (MCP servers, agents)

### Directory structure

- `services/` — production service components, one per sub-directory
- `utilities/` — standalone dev tooling that isn't part of production, one per
  sub-directory
- `libs/` — shared libraries, split by language (e.g. `libs/python`)
- `cdk/` — AWS CDK infrastructure as code
- `cloud-tests/` — tests of the whole system against a deployed environment
- `scripts/` — repo-wide helper scripts; `scripts/shared` holds scripts meant to
  be symlinked into individual packages

## Conventions

### Organisational

This product is built by the Government Digital Service (GDS), part of the UK
government. Follow the [GDS Way](https://gds-way.digital.cabinet-office.gov.uk/).
Where this document is more specific than the GDS Way, this document takes
precedence.

We code in the open — everything here will become public. Only commit what is
safe to share publicly; **never commit secrets** (e.g. API keys). Treat LLM
prompts as sensitive, as they can advance jailbreaks: **don't write or commit
production prompts** — only dummy prompts that don't represent the production
system.

Keep LLM prompts and conversation content out of logs and error messages. Check
what a library puts in its errors too, as they can end up in logs.

Prefer consistency with the existing codebase over individual preference. Before
any routine development decision, check the codebase for precedent and follow
it. If you think the precedent is a poor choice, flag it to a human rather than
silently diverging.

We work in GDS App & AI, which favours AWS serverless. When proposing technology
to solve a problem, choose idiomatic AWS serverless offerings.

### Project wide

#### Development

The app depends on AWS managed services, so it only runs accurately on AWS.
Prefer development tooling that runs against real AWS over cloud emulators.

Local machines must be able to run the standard CI tasks (automated testing,
linting, static analysis) simply and easily. Any test that needs cloud
infrastructure must be tagged separately from the other tests for that package.
Tests of the system as a whole, which need a deployed environment, belong in
`cloud-tests/`.

Put the logic for a CI check in a script that can be run locally, not in the
workflow file.

`scripts/install-dependencies.sh` installs the project's dependencies; keep
it up to date when installation needs a new command. `scripts/dev-prepare.sh`
checks a developer has the CLI tools we expect, then runs
`install-dependencies.sh`; add any new required CLI tool there.

Language versions and lockfiles are shared by the whole project, so don't add
per-package ones. `mise` installs the Node version in the root `.nvmrc`, and the
Python version in the root `.python-version`.

Generate lockfiles with their tool, never by hand: `pnpm install`, `uv lock`,
and `gh actions-lock` for `.github/workflows/actions.lock`. If the tool isn't
available, stop and ask rather than writing the entry yourself.

When writing development shell scripts:

- Write them in bash (`#!/usr/bin/env bash`). A script that must be sourced to
  change the developer's shell must also work when sourced from zsh.
- Make them work on both MacOS and Linux; never worry about Windows. MacOS
  ships bash 3.2 and BSD versions of tools like `sed`, so avoid features only
  newer bash or GNU tools have.
- Authenticate to AWS via the GDS CLI to assume a role, then use the regular
  `aws` CLI. **Don't authenticate any other way.**
- Guard scripts that require AWS auth with
  `scripts/check-dev-aws-credentials.sh`.
- **Never write AWS credentials to `.env` files**; use env vars, set via
  `source scripts/refresh-dev-aws-credentials.sh`.

#### Packages

Code in `services/`, `utilities/` and `libs/` is organised into packages, which
stay consistent across the project:

- each has a README.md describing its purpose and how to develop with it
- each has a `scripts/` directory exposing common dev/CI tasks (formatting,
  linting, testing) the same way regardless of the package's language
  - prefer reusable scripts symlinked from `scripts/shared` over writing new
    ones. The exception is `dev-checks.sh`: it composes a package's own checks
    and is expected to vary per package (e.g. cdk adds a synth step), so each
    package keeps its own copy.
- avoid package-specific dotfiles; use global ones, and only add a local one
  where a global one causes a conflict
- share code between packages through `libs/typescript` or `libs/python`, rather
  than reaching across package boundaries
- each has a GitHub Actions workflow named after it with a `-ci` suffix, such as
  `chat-api-ci.yaml` for `chat-api`. If packages in different languages share a
  name, add the language before the suffix.

After changing code in a package, run its `scripts/dev-checks.sh` (format, lint,
type-check, test) before pushing — this is what CI runs per package. The
exception is `cloud-tests`: every test there needs AWS, so its `dev-checks.sh`
and CI workflow don't run them.

Before handing over a change, review it yourself as [Code review](#code-review)
describes. Fix what you find, and ask the human about anything you'd ask the
author.

#### Formatting

Code should be readable and consistent, so that code review doesn't get spent on
preferences:

- use formatters (e.g. prettier / ruff) to apply industry conventions; don't
  tweak their config for individual taste
- for rules not covered by a formatter, follow existing precedent in the
  codebase, then fall back to the most common industry convention
- where no rule enforces line length, aim for 80-character columns while still
  readable; only exceed 120 where wrapping would hinder readability

To keep diffs free of editor-dependent noise: end every text file with a
newline, and don't leave trailing whitespace (except where a syntax like
markdown makes it meaningful).

#### Code design

Keep code as simple as the problem allows, so it stays easy to read and change:

- Keep functions, classes and modules small and focused, and split them as they
  grow. High cyclomatic complexity in a function, such as deep nesting or long
  chains of branches, is a sign it needs splitting.
- Keep the flow visible when you split. A reader should be able to see what a
  function does from its body, so prefer composing small, named steps in one
  place over a chain where each function calls the next.
- Follow the SOLID principles where appropriate, single responsibility above
  all: each function, class or module should have one reason to change.
- Keep a type and the definitions made from it, such as a list of schemas, in
  one file, and the functions that work over them in another. Don't give each
  small piece its own file.
- Keep a `handlers` directory for lambda entry points only. Put what handlers
  share, such as a response builder, in a module outside it (e.g. `http/`), so
  the directory doesn't become a home for anything a handler needs.
- Export only what another module uses, or what's part of a package's public
  API. Exporting a function just so a test can reach it is a sign the unit
  under test is wrong; test it through the function that uses it instead.
- Name things for what they are or do. Module, file, function, class and
  variable names should explain their purpose where they're used, not only
  where they're defined, and shouldn't imply more than they do — the wider the
  scope, the more specific the name. Use the domain's terms, as set out in
  [Terminology](#terminology).
- Avoid file names that differ by only one character, such as `message.ts`
  and `messages.ts`, as it's hard to spot the difference. If separate files
  are needed, prefer a noun for the plural, such as `message-collection.ts`.
- Share code rather than write a third copy. Before writing a helper, type or
  test fixture, search the codebase for others that do the same job. Two copies
  are fine while the shared shape is still unclear.
- Build for what's needed now. Anything you add, such as an option, a dependency
  or handling for a case, should be needed by something in the branch, or by
  something a human has told you is coming. If unsure, ask. Only guard against
  something that can happen and would break something.
- Check library behaviour you code around against the installed version, not
  memory. Handling for what an older version did is dead code with a
  misleading comment.
- Prefer restrictive type signatures over documentation. A precise type tells a
  developer (and their IDE) how to use a function far more reliably than prose
  describing parameters. Check what callers have, and accept that, rather than
  leaving each of them to convert it.

#### Testing

We unit test so we can be confident our logic still behaves as intended —
most valuably when something underneath us changes, such as a dependency
upgrade. That confidence depends on the suite staying readable, so we aim
for tests that are necessary and sufficient to test our logic paths.

- Cover the logic paths through the unit — branches, boundaries, error
  handling. Don't assert incidental detail: exact wording, field-by-field
  shapes, values with no branch behind them. Tests aren't here to catch typos.
- Only test edge cases the code actually handles. If there's no code for a
  case, there's nothing to test — write the code first or leave it. The
  exception is a regression test: if a bug reached us once, a test pinning that
  scenario earns its place. Say so in the test name or the commit.
- Stay inside the unit under test. Don't re-test collaborators, libraries or
  framework behaviour through it.
- Don't tie tests to data that's expected to change, such as a list of schemas,
  unless that data is what's being tested. Give them their own small examples,
  so that only a change in behaviour breaks them.
- Keep existing tests in scope — when behaviour changes, update or delete
  the tests that covered it rather than leaving them in place and adding
  more alongside. When code moves to another module, move its tests too: a
  function exported from a module is tested in that module's test file, not
  only through its callers elsewhere.
- Follow existing test patterns; ask before introducing a new framework,
  harness or fixture style.
- LLMs tend to over-generate tests. Before adding one, name the logic path it
  covers. Once it's written, confirm it fails when that logic is broken.

We use cloud tests for system testing and are opinionated on when we add
them - see:
[When to add a cloud test](cloud-tests/README.md#when-to-add-a-cloud-test).
Name them after the service they start at - see
[Organising the tests](cloud-tests/README.md#organising-the-tests).

#### Documentation

Documentation is valuable but it easily goes stale, so we keep it lean and put
the effort where it stays accurate. In order of what we rely on most:

- Git history is our primary documentation — see [Git](#git).
- Architectural decisions are documented at the point in time they are made,
  as ADRs in [docs/adr](docs/adr) — see
  [docs/adr/README.md](docs/adr/README.md) for the format, naming and when a
  decision warrants an ADR at all. Don't restate that guidance here; it lives in
  one place so it can't drift.

  Three things an agent writing an ADR tends to get wrong:

  - **Don't invent content.** An ADR records what a human decided, including
    the reasoning they actually gave. If the rationale is thin, leave it thin
    and ask — don't pad it with plausible-sounding justification.
  - **Don't edit accepted ADRs to reflect new thinking.** Supersede them with a
    new one. The value of the record is that it preserves what we believed at
    the time, mistakes included.
  - **Ask before writing one.** Whether a decision is significant enough to
    warrant an ADR is a judgement for the team, not a side effect of a task.

  Keep the index in [docs/adr/README.md](docs/adr/README.md) up to date in
  the same pull request as the change: list a new ADR there, note it when one
  supersedes another, and list any Technical Advisory Group (TAG) ADR that the
  change follows.

- Larger pieces of work are planned as specs in [docs/specs](docs/specs) and
  reviewed before implementation starts — see
  [docs/specs/README.md](docs/specs/README.md). Like ADRs, specs are a
  point-in-time record; the `/spec` skill drafts one.

- Guides for developers (getting started, how things work) live in the relevant
  README.md files. Keep these succinct — the more detail a guide carries the
  faster it drifts out of date, so cover what a developer needs to orient
  themselves and no more. If a README grows bloated, move longer or more
  specific documentation into a package `docs/` directory.

For code itself:

- Prefer self-documenting code over comments, including docstrings. Clear names
  and structure don't go out of date the way comments do. Use a comment only
  where code is genuinely cryptic, to explain an unobvious decision that the
  code can't express on its own, or to tell a caller something that the name,
  type or default values don't.
- When a comment explains a decision, say why the code does what it does, not
  only what prompted it. For example, where several schemas are combined: not
  "an event can match several schemas", but "combined so that one parse checks
  them all".
- When code has to match how a library behaves, say so in a comment with a
  link to the library's source, pinned to the version we use.
- Mark temporary code with a `TODO:` comment saying what it's waiting on and
  what removes it, such as a copy that replaces something being deleted,
  placeholder content, or a workaround for an upstream bug. Without one, a
  reader takes it for the intended design.

#### Pull requests

A human writes a short introduction to each pull request, since a human voice
makes it more welcoming to review. Agent-written detail goes beneath it,
collapsed.

When an agent opens or edits a pull request, it should:

- Put everything it writes, attribution line included, in one `<details>`
  element with a `<summary>` saying Claude wrote it. Leave a blank line after
  `</summary>` and before `</details>`, or GitHub won't render the markdown.
- Before opening, ask the human for their introduction (a sentence or two on
  what the change is and why) and put it above the `<details>` element. If
  they decline, open without one and say so. When editing, leave any existing
  introduction in place.
- Write nothing else outside that element.

The exception is when a human asks for small corrections to a description they
wrote. Edit it in place, without a `<details>` element.

### Technology specific

#### TypeScript

- `pnpm` for dependency management, in workspace mode. A new package must be
  registered in `pnpm-workspace.yaml`.
- No build step. We run TypeScript directly and use `tsc` only for type checking
  (`--noEmit`) — **don't introduce a compile/bundle step or emit JavaScript**.
  Bundling at deploy time by CDK or Docker is fine, as nothing built is
  committed.
- `src/` layout. Package code lives in a `src/` directory.
- Tests sit next to the code they cover, using a `.test.ts` extension (e.g.
  `thing.ts` and `thing.test.ts`), and run with `vitest`.
- `prettier` formats, `eslint` lints — see the [Formatting](#formatting)
  guidance; don't hand-format or disable rules for taste.
- Write comments with `//`, on one line where you can. Use `/** */` only for
  what a caller needs to see when hovering over a name; eslint's unicorn rules
  will strip its `*` line prefixes, which is expected.
- Don't duplicate script commands in `package.json`. Where a `package.json`
  script runs the same task as a file in the package's `scripts/` directory,
  reference the script file rather than repeating the command inline.

#### Python

- Python 3.14+. Modern syntax and standard-library features are available; use
  them.
- `src/` layout. Package code lives in a `src/` directory, with the
  `pyproject.toml` configured (`setuptools` build backend,
  `[tool.setuptools.packages.find]`) so that layout resolves.
- Unit tests go in a `tests/` directory, run with `pytest`.
- `uv` for dependency management, in workspace mode. A new package must be
  registered in `[tool.uv.workspace].members` in the root `pyproject.toml`.
- `pyright` for type checking, `ruff` for formatting and linting — see the
  [Formatting](#formatting) guidance. Both run on default config; don't add
  per-package tool overrides.
- We use `prettier` for non-Python file formatting in Python services.
- All Python code except tests is typed, with proper type hints.
- Make the unit under test identifiable in pytest tests, by naming them
  `test_<function_name>_<behaviour_tested>`. If that is too verbose, group a
  function's tests under a class of `Test<FunctionName>` and leave its name out
  of theirs.

#### CDK

CDK is TypeScript, so the [TypeScript](#typescript) conventions apply. In
addition:

- Stacks live in `cdk/src/stacks/` and are instantiated in `cdk/bin/app.ts`. Shared
  helpers and constants (naming, environment detection, metadata) live in
  `cdk/src/constants/` — reuse them rather than reinventing. Other shared helper
  files should have appropriate directories in `cdk/src`.
- Namespace every named resource. We share a single dev AWS account, so
  unprefixed resource names cause one developer's deploy to collide with — or
  block — another's. Derive names from `getResourceNamePrefix()` (which is
  per-environment, defaulting to the developer's `$USER`); **never hardcode a
  resource name**.
- Tag resources conventionally. Apply the standard tags (`ServiceName`,
  `TeamName`, `RepositoryUrl`, `Environment`) to every stack via
  `cdk.Tags.of(this)`, sourced from `serviceMetadata` — don't invent ad-hoc
  tags.
- Keep dev resources disposable. Use `isEphemeralEnvironment()` to distinguish
  throwaway developer/test environments from `stag`/`prod`, and make ephemeral
  resources tear down cleanly (e.g. `RemovalPolicy.DESTROY`).
- Keep tests lean (see [Testing](#testing)). CDK tests exist for coverage
  and light confidence that a stack has the intended side effect — assert
  presence with `Template.fromStack`
  (`hasResource`, `hasOutput`, `Tags.hasValues`). Don't get bogged down
  asserting full CloudFormation output.

#### Git

Git history is our primary documentation (see [Documentation](#documentation)),
so we care a lot about it. A `git blame` on any line should lead to a commit
that explains that change.

- Write [Tim Pope style](https://tbaggery.com/2008/04/19/a-note-about-git-commit-messages.html)
  commit messages: a capitalised, imperative-mood subject of roughly 50
  characters ("Rename common/scripts to scripts/shared"), a blank line, then a
  body wrapped at ~72 characters.
- Explain the _why_, not the _what_: the reasoning and context the diff can't
  show. If you're an agent and don't know why a change is being made, ask the
  human rather than guessing. Check each reason you give holds for the code
  as written; a plausible-sounding benefit that isn't real misleads the
  reader more than no reason at all. Leave out how the change was made,
  such as the tools an agent had or lacked; that is the branch's journey,
  not main's.
- Keep the body in proportion to the change. Open with the problem the commit
  solves, in plain sentences that a reader without the branch's context can
  follow. Then record only what a future reader would question, such as a
  decision that looks surprising or an alternative that was rejected. Explain
  how code works in code comments instead. Where a body has several points to
  cover, list them as bullets rather than long paragraphs.
- Aim for atomic commits — one small, focused change per commit. Plan the
  sequence of commits before writing the code, as a change is hard to split
  once it's written. Put refactors, renames and scaffolding (such as a new
  package's setup) in their own commits, ahead of the change that needs them,
  so they don't hide the changes that need review. A body that explains
  several separate parts of the diff is a sign the commit should be split.
  Scaffolding shouldn't include dependencies, exports or docs for code that
  isn't there yet.
- Where a commit has to be large, such as one adding several new files or
  many tests, start the body with where to begin reviewing it, then explain
  the change. For example: "Start with finishRun in runs.ts; the entities in
  service.ts follow from it."
- Curate history so it only reflects what landed on main. We don't want the
  back-and-forth of a branch's journey (PR open → review → approval) in the
  history; amend and rebase your commits so that, once merged, they read as the
  changes that actually affected main.
- **Rebase, don't merge**, to bring a branch up to date with its base.
- When revising a branch commit by commit, change only the commit being worked
  on, and keep a backup branch of where you started. If rebasing the later
  commits conflicts, change only what's needed to keep them working.
- Only verified (signed) commits can be merged to main. If you're an agent,
  check every commit you create or rewrite is signed before pushing:
  `git log --format=%G? origin/main..HEAD` should print only `G`. `git commit`
  and `git rebase` sign when the developer's Git config asks them to, but tools
  that write commits directly, such as `git filter-branch`, don't. Re-sign a
  branch with `git rebase --force-rebase --gpg-sign origin/main`.
- One `.gitignore` for the whole project, ignoring artefacts produced by this
  codebase and the development tooling the team commonly uses with it (e.g.
  virtual environments, coding agents). Personal or device-specific ignores,
  such as editor or OS files, belong in the developer's global gitignore, not
  here.
- Mark files a script generates, which are committed but never edited by
  hand, as `linguist-generated` in the root `.gitattributes`, so GitHub
  collapses them in pull request diffs.

## Code review

Raise a few findings that are right rather than many that might be — a review
that cries wolf trains people to ignore it.

### Scope

- Review what the change introduces, and any existing problem it makes worse.
  Leave other problems in the surrounding code for a separate change.
- Read the changed files in full, and the code the change relies on, not just
  the diff.
- Search the codebase for code the change duplicates. A copy of an existing
  helper, type or fixture won't show in the diff or in the code it relies on.
- Read each commit's message and diff, not only the combined diff. The
  commits are what land on main, so they're reviewed too.
- Review lockfiles through the manifest change that caused them, not line by
  line. Do call out anything peculiar in them, such as a significant dependency
  being downgraded, or mass changes that suggest a different tool, or a
  different version of it, generated the file.
- Check the change against the spec in [docs/specs](docs/specs) it implements,
  if any.
- Check the change against the ADRs in [docs/adr](docs/adr) that touch the area.
  A change that contradicts an accepted ADR needs a superseding ADR, not a
  silent divergence.

### What to look for

In priority order:

1. **Secrets and production prompts.** Either committed is critical — see
   [Organisational](#organisational).
2. **Correctness.** Logic that is wrong for realistic input, unhandled errors,
   errors swallowed or hidden behind a fallback.
3. **Security.** Apply general industry best practice (e.g. the OWASP Top 10).
   Look especially for:
   - missing authentication or authorisation on an entry point
   - untrusted input reaching a query, shell command, template or file path
   - overly broad IAM permissions, or public exposure of a resource
   - sensitive data or conversation content written to logs
   - LLM input and output treated as trusted, and agent tools with more
     permission than their task needs
   - dependencies added without a clear need
4. **Conventions.** Violations of this document, and tech choices that aren't
   idiomatic, such as reimplementing something the language, its standard
   library or an AWS service already provides. Only flag a violation if you can
   quote the part of this document it breaks; for an idiom, name what should
   have been used.
5. **New patterns and design decisions.** A change that introduces a way of
   doing something the codebase doesn't already do (a new library, structure,
   abstraction or integration approach), or makes a consequential design
   decision that would be costly to reverse, should be discussed with
   colleagues before it lands. Call it out for discussion, don't judge it:
   say what is new, what the precedent was, and whether it may warrant an ADR
   (see [Documentation](#documentation)). Whether it does is the team's call.
6. **Tests.** Judge them by [Testing](#testing), not coverage numbers. A missing
   test for risky logic is a finding; so is over-testing (incidental
   assertions, re-testing collaborators, tests added beside outdated ones).
7. **Design.** Code that breaks [Code design](#code-design), such as a chain of
   calls that hides the flow, names that don't explain themselves where
   they're used, code copied a third time, handling for cases that don't
   happen yet, or temporary code with no `TODO:`. Suggest how it could be
   improved to better follow it.
8. **Documentation and git history.** Per [Documentation](#documentation) and
   [Git](#git): stale or redundant comments, READMEs the change has made
   wrong, commit messages that don't explain why or that restate the diff,
   commits that do several separable things or mix scaffolding with
   behaviour, and large commits that don't say where to start reviewing.

### Before raising a finding

Check it is real. Re-read the code and its callers, and confirm that nothing
else already handles it and that the change introduced it or made it worse.
For a bug or security problem, you should be able to say what input or state
triggers it; for anything else, which rule it breaks. Drop anything that fails.

Ask the author, rather than suggesting a fix, if you can't confirm that:

- the triggering input or state happens, such as whether an external service
  ever sends it
- something isn't needed, as there may be a need coming that isn't in the code
  yet

Don't raise:

- anything the formatter, linter or type checker enforces — CI covers it
- subjective preferences, or "could be cleaner" with no rule behind it
- speculative problems that need unlikely input
- lines carrying a deliberate lint-ignore with a stated reason

### Raising a finding

Locate the problem as `path:line` in the new version of the file (the old
version, for code the change deletes), say what it is — the scenario that
triggers it, or the rule it breaks — and what to do about it. Give it a
severity, so the author knows what has to be fixed before merging:

- **critical**: must be fixed — a secret or production prompt committed, a
  security hole, data loss, or a bug on the main path through the change
- **important**: should be fixed — a bug on a realistic but less common path,
  a clear convention violation, a missing test for risky logic, or a
  contradiction of an ADR or spec
- **nit**: worth fixing but fine to merge, such as a stale comment or a
  commit message that doesn't explain why

Give it a confidence too: **high** if you have confirmed it, **medium** if it
hinges on something you couldn't check, such as intent or runtime behaviour.
Drop anything less certain.

Raise new patterns and design decisions separately, as **for discussion**
rather than with a severity: they are questions for the team, not defects.

If nothing survives, say so and what you checked; an empty review is a valid
result.
