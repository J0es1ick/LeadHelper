# Connector contracts

Adapters live in `backend/internal/adapters/integrations`; interfaces are declared in `internal/ports`. The application layer owns local filtering, validation, merging and explicit write use cases. The capability catalogue is returned by `Service.Capabilities` and must describe implemented behaviour, including limits.

| Data / action | Existing contract |
| --- | --- |
| Tasks | `TaskSource`; scoped Jira adapter additionally implements `TeamTaskSource` |
| Directory / team | `TeamSource` returns a complete `TeamSnapshot` |
| Chat, calendar, remote lists | `WorkspaceSource` with optional read, counter, file, message and forward interfaces |
| Knowledge | `KnowledgeSource` |
| Mail | `MailProvider`; incremental providers implement `IncrementalMailProvider` |
| Project sheet sync | `ProjectSheetSource` |
| Local actions / project context | `PersonalRepository` |

The Jira creation/worklog interfaces and some remote workspace DTOs still reflect their original provider. A future provider should use a dedicated adapter and capability entry rather than masquerade as Jira or Bitrix. These are compiled Go extension points, not a runtime plugin protocol.

## Required adapter behaviour

- Scope every identity, cache, cursor and outgoing action to a connection/account. Separate personal contexts already provide isolated repositories and credentials.
- Fetch bounded pages, preserve cursors, retry safe reads and expose partial-failure state. Do not replace a complete directory with a partial or failed response.
- Merge remote fields while preserving local planning, grouping, availability, action state and project context.
- Keep provider identities separate from display names. Match email only when unambiguous; expose manual confirmation of account links.
- Make external writes explicit in the UI. Never send test messages or create test issues on connecting. An ambiguous delivery result must not trigger an automatic resend.
- Keep tokens out of public config, API errors and logs. Validate provider URLs and prevent credentials from being forwarded to redirected hosts.
- Use `domain.RulesFromContext` for worklog dates; retain absolute event timestamps and distinguish calendar all-day dates from timed events.
- Respect cancellation and bound concurrency. Background workers must stop before their repository closes.

## Validation

Use provider fixtures and local HTTP/TLS servers. Cover pagination boundaries, duplicate IDs, reconnection, permission errors, missing capabilities, retries, stale revisions, and preservation of local fields. Browser tests must use isolated data directories and no production credentials. Existing account configuration and default context paths must remain backward compatible.
