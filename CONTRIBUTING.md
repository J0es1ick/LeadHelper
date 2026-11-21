# Contributing

LeadHelper is a local personal workspace. Changes should remain useful without a company directory or any particular service. Bitrix team import is one supported option alongside a manual team and table imports. Avoid organization-specific hosts, IDs, employee names or secrets in code, examples and fixtures.

## Local checks

```sh
cd backend
go test ./...
go build -buildvcs=false ./cmd/server
cd ../frontend
npm ci
npm run typecheck
npm test
npm run build
```

Use an isolated `DATA_FILE` and a free `HTTP_ADDR` when testing. Never point automated write tests at a real Jira, mailbox, chat or spreadsheet. Keep `data/`, `.env`, credentials, generated binaries and screenshots out of commits.

Describe the problem, resulting behaviour and relevant verification in a change request. Preserve existing accounts, local planning, source IDs and database compatibility. Document a new adapter's actual capabilities and limitations in the catalogue; see [connector contracts](docs/connector-contracts.md).

Personal profiles configure views, not company permissions. Features that would make this a shared organizational server require separate design and authorization. Public release licensing remains a repository-owner decision; contributing instructions do not grant a license to the project.
