# Chat AG-UI

Defines the [AG-UI](https://docs.ag-ui.com) events and messages the Chat API
uses, as [Zod](https://zod.dev) schemas, with functions to validate them. It
can also be used by frontend clients, such as rendering apps.

The Python agents use the same definitions through
[libs/python/chat-agui](../../python/chat-agui).

## Usage

```ts
import {
  assertValidInvokeEvent,
  DEFAULT_AGUI_VERSION,
} from '@govuk-chat-v2/chat-agui';

assertValidInvokeEvent(DEFAULT_AGUI_VERSION, event);
```

This throws an `UnknownInvokeEventError` if the event's type isn't one we
define, or a `ZodError` if it's malformed. There are equivalent functions for
user and assistant messages.

## Creating, updating and removing an event or message

We expect to support clients that use different versions of the API, and want
to avoid sending them objects they can't process.

Creating an event or message, or changing one in a way that isn't backwards
compatible, requires a new version that clients can request. To add one:

1. Choose a name for the new version, which is a date such as `2026-12-08`.
2. Add it to `CHAT_AGUI_VERSIONS` in `src/versions.ts`.
3. Add the new schema with a name that isn't already used, and set its
   `versions` option to the new version. Without that option it's used in
   every version.
4. If it replaces a schema, set that schema's `versions` to the older versions.
   You can also rename it.
5. [Sync the Python package](#syncing-the-python-package).

Removing an event or message that no client relies on, or making a
backwards-compatible change to one, doesn't require a new version. You still
need to [sync the Python package](#syncing-the-python-package) afterwards.

## Syncing the Python package

[libs/python/chat-agui](../../python/chat-agui) has files generated from this
package. After changing an invoke event or a version, regenerate them and
commit the result:

```
./scripts/sync-python-package.sh
```

CI fails if they're out of date.

## Development

Run the checks CI runs with:

```
./scripts/dev-checks.sh
```
