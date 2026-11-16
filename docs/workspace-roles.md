# Workspace roles and personal Jira

LeadHelper remains a personal, locally hosted workspace with one set of service
connections. Roles configure its data scope and available actions. They do not
add shared-server authentication or centrally administered permissions: the
owner of a local installation can change its role in Settings. Team members
should use separate installations with their own connections. A shared deployment
would additionally require login, isolated storage and credentials, and an
administrator-controlled permission model.

## Profiles

Management and profession are independent. Development, analysis, QA, operations,
design, data/ML, security, architecture, product, projects, support and other
specialties can all have either a lead or contributor profile.

| Profile | Tasks | Worklogs | Projects | Team changes |
| --- | --- | --- | --- | --- |
| Lead | Existing team scope and own issues | Team and own time | Available | Available |
| Contributor | Own assigned issues and personal plans | Own authored entries | Hidden | Own tasks only |
| Analyst with team analysis | Department scope and own issues | Department and subdepartments, excluding leaders | Available | Own tasks only |
| Analyst without team analysis | Own issues and personal plans | Own entries | Available | Own tasks only |

The analyst capability is explicitly enabled in Settings. Company structure
identifies heads of nested departments; job-title hints also exclude known
leaders from analyst time reports. The connected user's own time remains visible
to that user. A read-only team view does not permit changing colleagues' tasks,
capacity or day plans. Email and chat continue to use the connected accounts'
native permissions.

## Identity and synchronization

Bitrix department `UF_HEAD` relationships determine automatic lead status, rather
than job-title substring matching. Other employees use their department subtree.
The profession is suggested from the position and can be adjusted separately.
Refresh Profile updates identity and structure on demand; enabled team sync keeps
the snapshot current in the background.

Jira `/myself` identifies the authenticated user in Cloud and Server/Data Center.
An editable profile email or display name cannot select somebody else's personal
tasks or hours. The owner is included in team-scoped Jira synchronization and
represented separately from colleagues in the team view. Identity enrichment
preserves existing task and plan bindings.

Contributor queries stay assignee-scoped even when a custom JQL is configured.
Visibility filters apply before SQLite pagination and aggregate metrics. Task
details, changes, reports, plans, worklog details and exports apply the same
profile rules. Worklog cache scopes include eligible people, so changing roles
does not reuse a broader cached report. Existing export downloads are rechecked.

## Personal view

My Plan includes paginated personal Jira issues, status filters, weekly and daily
actual time, a day selector and per-issue totals. Detailed worklogs are paginated.
Hours are attributed to the worklog author and recorded day, including time spent
on issues assigned to somebody else. Dates use the workspace's existing Moscow
time convention. Logged time is historical fact, separate from the manual plan.

New workspaces use automatic role detection. Existing installations retain their
previous lead layout until identity is confirmed or a role is selected. No
company names, department IDs or personal accounts are built into this model.
