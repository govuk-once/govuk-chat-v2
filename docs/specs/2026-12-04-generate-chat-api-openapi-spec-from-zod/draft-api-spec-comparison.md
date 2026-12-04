# The draft API spec against what we built

This compares each endpoint in the
[draft API spec](https://github.com/govuk-once/govuk-chat-v2/blob/3771432e642ee7f84af04623548ce1f947ba01bd/services/chat-api-fastapi/api-spec.md)
with the Chat API on `main` on 2026-12-04. The OpenAPI spec replaces the draft.

## Built

| Draft                               | What we built                                               | How it differs                                                                                                                                                                                                                                    |
| ----------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /conversations`               | `POST /v1/threads/invoke`                                   | Conversations are threads. The client mints the `threadId`, and the body is an AG-UI `RunAgentInput`. The response streams AG-UI events rather than our own start, delta and stop events. Threads have no name, so nothing generates one.         |
| `POST /conversations/{id}/messages` | `POST /v1/threads/invoke`                                   | One endpoint starts a thread and adds to it. A thread runs one message at a time, and a second run returns `409`.                                                                                                                                 |
| `GET /conversations/{id}/messages`  | `GET /v1/threads/{threadId}/messages`                       | Paginated with an opaque `cursor`, and `earlierMessagesUrl` and `laterMessagesUrl` for the pages either side. Assistant messages carry `feedback` or `feedbackUrl`. The [turns spec](../2026-11-04-store-thread-messages-as-turns.md) removes it. |
| `GET /conversations/{id}/messages`  | `GET /v1/threads/{threadId}/turns`                          | Replaces `/messages`. Each page holds whole runs, as a user turn and an assistant turn.                                                                                                                                                           |
| _not in the draft_                  | `POST /v1/threads/{threadId}/messages/{messageId}/feedback` | The draft left feedback as an open question. The turns spec moves feedback onto the assistant turn.                                                                                                                                               |

The draft's global considerations were also settled:

- **Authentication:** Cognito client credentials, checked by API Gateway.
- **End user:** the `end-user-id` header, a UUID, on every request.
- **Version prefix:** `/v1`.
- **Rate limits:** per stage and per end user, at API Gateway and WAF.

## Decided not to build

| Draft                              | What it was for                    |
| ---------------------------------- | ---------------------------------- |
| `PATCH /conversations/{id}`        | Renaming a conversation            |
| `DELETE /conversation-stream/{id}` | Stopping a stream part way through |

## Not built yet, may add later

| Draft                                               | What it was for                                    |
| --------------------------------------------------- | -------------------------------------------------- |
| `GET /conversations`                                | Listing an end user's conversations                |
| `GET /conversations/{id}`                           | Loading one conversation                           |
| `DELETE /conversations/{id}`                        | Deleting a conversation                            |
| `PATCH /conversations/{id}/messages/{id}`           | Editing a user message, branching the conversation |
| `POST /conversations/{id}/messages/{id}/regenerate` | Regenerating an answer, branching the conversation |

Nothing built so far branches a conversation, so a thread is a single list
of runs.
