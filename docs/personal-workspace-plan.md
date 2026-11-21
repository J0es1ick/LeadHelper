# Personal workspace implementation

Scope: one person's local workspace. Connected accounts keep their provider permissions; local work profiles only configure personal views. No company login, centrally assigned roles, shared tenants or employee monitoring.

Existing connections, imported data and local plans must remain compatible. New external writes require an explicit user action in the interface. Provider features must be advertised accurately.

## Delivery checklist

- [x] Independent people and teams, editable personal viewing capabilities, Jira account links and table imports; Bitrix remains an optional automatic directory.
- [x] Configurable timezone, working week, availability and distinct plan / calendar / actual time.
- [x] Project actions with waiting, snooze, completion and local task conversion; no standalone inbox or capture buttons in mail/chat. Existing personal actions remain accessible through search.
- [x] Project context connecting actions, tasks, discussions, documents and decisions.
- [x] Capability-oriented navigation, setup guide and local cross-module search.
- [x] Multiple personal contexts with isolated credentials and URL-bound routing (one account per provider per context; no aggregate view).
- [x] Connection capability catalogue and documented compiled extension contracts.
- [x] Backup / restore into a new context, portable credential storage and contributor documentation.
- [x] Migration, regression, browser and production-build verification.

## Verification

The Go suite passes, including existing SQLite migration and mail regressions, manual-team Jira linking, personal filtering, action revisions, reminder batches, context isolation and backup round trips. All 55 frontend tests and TypeScript checks pass. Production frontend and Windows server builds succeed; the server also cross-compiles for Linux amd64 (Linux execution has not been tested here).

Isolated browser runs cover project action creation/editing/task conversion, project decisions, CSV team import, settings, separate contexts, light/dark/mobile rendering and backup restoration without replacing existing data. Removing the standalone inbox additionally verifies the old URL redirect, editing existing actions through global search, preservation of the mail inbox and absence of the navigation entry. No real external messages, tasks or spreadsheets are written by these checks.

New providers and aggregate views across contexts remain outside this implementation; see the user guide for the supported boundaries.
