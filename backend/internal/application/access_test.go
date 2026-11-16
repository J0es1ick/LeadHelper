package application

import (
	"context"
	"errors"
	"leadhelper/internal/domain"
	"leadhelper/internal/ports"
	"testing"
	"time"
)

func TestRoleScopesApplyToPagesMetricsDetailsAndWrites(t *testing.T) {
	s, repo, _ := pagedFixture(t, 0)
	ctx := context.Background()
	if e := repo.UpdateCore(ctx, func(st *domain.State) error {
		st.Settings.Access = domain.AccessSettings{Role: "contributor", Profession: "developer"}
		st.Self = &domain.Member{ID: "self", Name: "Owner", IsSelf: true, JiraSite: "site", JiraUserID: "owner", JiraLogin: "owner", Capacity: 40}
		st.Tasks = append(st.Tasks, domain.Task{ID: "own", Source: "jira", Status: "progress", AssigneeID: "self", Title: "My assigned issue", Priority: "medium"})
		return nil
	}); e != nil {
		t.Fatal(e)
	}
	q := domain.TaskQuery{Personal: "false", Assignee: "all", Limit: 25}
	page, e := s.TaskPage(ctx, q)
	if e != nil || page.Total != 1 || page.Items[0].ID != "own" {
		t.Fatal(page, e)
	}
	q.Assignee = "bob"
	page, e = s.TaskPage(ctx, q)
	if e != nil || page.Total != 0 {
		t.Fatal("explicit assignee bypass", page, e)
	}
	q.Assignee = "me"
	page, e = s.TaskPage(ctx, q)
	if e != nil || page.Total != 1 || page.Items[0].ID != "own" {
		t.Fatal("self filter", page, e)
	}
	if _, e = s.Task(ctx, "other"); !errors.Is(e, ErrNotFound) {
		t.Fatal("foreign detail", e)
	}
	if e = s.TaskStatus(ctx, "other", "done"); !errors.Is(e, ErrNotFound) {
		t.Fatal("foreign status", e)
	}
	if _, e = s.SaveTask(ctx, "other", domain.Task{Title: "Disguise foreign task as personal", Personal: true, Status: "todo", Priority: "medium"}); !errors.Is(e, ErrForbidden) {
		t.Fatal("personal flag bypass", e)
	}
	if e = s.Delete(ctx, "tasks", "other"); !errors.Is(e, ErrForbidden) {
		t.Fatal("foreign delete", e)
	}
	if _, e = s.SaveMember(ctx, "bob", domain.Member{Name: "Changed"}); !errors.Is(e, ErrForbidden) {
		t.Fatal("foreign capacity", e)
	}
	st, e := s.WorkspaceState(ctx)
	if e != nil || st.TaskMetrics.Statuses["todo"] != 0 || st.TaskMetrics.Statuses["progress"] != 1 || len(st.Members) != 1 || st.Access.TeamRead {
		t.Fatal("state scope", st.TaskMetrics, st.Members, e)
	}
	if _, e = s.Projects(ctx, domain.ProjectQuery{}); !errors.Is(e, ErrForbidden) {
		t.Fatal("projects bypass", e)
	}
	if e = repo.UpdateCore(ctx, func(st *domain.State) error { st.Settings.Access.Role = "lead"; return nil }); e != nil {
		t.Fatal(e)
	}
	q.Assignee = "all"
	page, e = s.TaskPage(ctx, q)
	if e != nil || page.Total != 5 {
		t.Fatal("lead lost team", page, e)
	}
}

func TestAnalystHoursExcludeLeadsInCacheDayAndExport(t *testing.T) {
	s, repo, _ := pagedFixture(t, 0)
	ctx := context.Background()
	day := "2026-11-16"
	p := &jiraFeatureFake{rows: []domain.Worklog{
		{ID: "a", MemberID: "alice", Date: day, Seconds: 3600, IssueKey: "APP-1"},
		{ID: "b", MemberID: "bob", Date: day, Seconds: 7200, IssueKey: "APP-2"},
		{ID: "s", MemberID: "self", Date: day, Seconds: 1800, IssueKey: "APP-3"},
	}}
	s.sources = map[string]ports.TaskSource{"jira": p}
	if e := repo.UpdateCore(ctx, func(st *domain.State) error {
		st.Settings.Access = domain.AccessSettings{Role: "contributor", Profession: "analyst", TeamAnalysis: true}
		st.Self = &domain.Member{ID: "self", Name: "Analyst", IsSelf: true, JiraSite: "site", JiraUserID: "self", JiraLogin: "self"}
		for i := range st.Members {
			m := &st.Members[i]
			m.JiraSite = "site"
			m.JiraUserID = m.ID
			m.JiraLogin = m.ID
		}
		st.Members[1].IsLead = true
		return nil
	}); e != nil {
		t.Fatal(e)
	}
	week, e := s.SyncJiraWorklogs(ctx, day, day, true)
	if e != nil || len(week.Cells) != 2 {
		t.Fatal(week, e)
	}
	for _, c := range week.Cells {
		if c.MemberID == "bob" {
			t.Fatal("lead worklog leaked")
		}
	}
	if _, e = s.JiraWorklogDay(ctx, "bob", day, 1, 25); !errors.Is(e, ErrForbidden) {
		t.Fatal("lead day exposed", e)
	}
	if _, _, _, _, e = s.exportRoster(ctx, []string{"bob"}); e == nil {
		t.Fatal("lead export exposed")
	}
	if _, _, _, _, e = s.exportRoster(ctx, []string{"alice"}); e != nil {
		t.Fatal("allowed export denied", e)
	}
	if e = s.TaskStatus(ctx, "progress", "done"); !errors.Is(e, ErrForbidden) {
		t.Fatal("analyst edited colleague", e)
	}
	s.exportJobs = map[string]*worklogExportJob{"old": {created: time.Now(), memberIDs: []string{"bob"}, status: domain.WorklogExportStatus{State: "ready"}}}
	if _, _, e = s.WorklogExport("old"); !errors.Is(e, ErrForbidden) {
		t.Fatal("old export bypass", e)
	}
	if e = repo.UpdateCore(ctx, func(st *domain.State) error { st.Settings.Access.TeamAnalysis = false; return nil }); e != nil {
		t.Fatal(e)
	}
	week, e = s.JiraWorklogWeek(ctx, day, day)
	if e != nil || len(week.Cells) != 0 {
		t.Fatal("old team cache exposed after revocation", week, e)
	}
}

func TestRoleAndProfessionAreIndependent(t *testing.T) {
	for _, position := range []string{"Системный аналитик", "QA engineer", "DevOps engineer", "Product designer", "Backend developer"} {
		st := domain.State{Settings: domain.Settings{Access: domain.AccessSettings{Role: "auto"}}, Self: &domain.Member{ID: "self", IsLead: true, Role: position}}
		if a := accessFor(st); !a.TeamManage || !a.TeamRead || a.Role != "lead" {
			t.Fatal(position, a)
		}
		st.Self.IsLead = false
		if a := accessFor(st); a.TeamManage || a.TeamRead {
			t.Fatal("job title granted team access", position, a)
		}
	}
}

func TestContributorCannotCreateForAnotherJiraIdentity(t *testing.T) {
	s, repo, _ := pagedFixture(t, 0)
	ctx := context.Background()
	p := &jiraFeatureFake{}
	s.sources = map[string]ports.TaskSource{"jira": p}
	if e := repo.UpdateCore(ctx, func(st *domain.State) error {
		st.Settings.Access.Role = "contributor"
		st.Self = &domain.Member{ID: "self", IsSelf: true, JiraSite: "site", JiraUserID: "owner-id", JiraLogin: "owner"}
		return nil
	}); e != nil {
		t.Fatal(e)
	}
	for _, assignee := range []map[string]any{{"name": "colleague"}, {"name": "colleague", "accountId": "owner-id"}, {"key": "other", "name": "owner"}} {
		_, e := s.CreateJiraIssue(ctx, domain.JiraCreateInput{RequestID: "request-1234567890", Project: "100", IssueType: "1", Fields: map[string]any{"summary": "Issue", "assignee": assignee}})
		if !errors.Is(e, ErrForbidden) || p.creates != 0 {
			t.Fatal("created for another user", e, p.creates)
		}
	}
	out, e := s.CreateJiraIssue(ctx, domain.JiraCreateInput{RequestID: "request-1234567890", Project: "100", IssueType: "1", Fields: map[string]any{"summary": "Issue", "assignee": map[string]any{"name": "owner"}}})
	if e != nil || p.creates != 1 || out.Task.AssigneeID != "self" {
		t.Fatal(out, e)
	}
}

type identityFake struct {
	jiraFeatureFake
	user domain.JiraUser
}

func (p *identityFake) CurrentUser(context.Context) (domain.JiraUser, error) { return p.user, nil }

func TestOwnIdentityUsesAuthenticatedJiraAndSurvivesBitrixEnrichment(t *testing.T) {
	s, repo, _ := pagedFixture(t, 0)
	ctx := context.Background()
	p := &identityFake{user: domain.JiraUser{ID: "owner-key", Login: "owner", Name: "Connected user", Email: "owner@example.test"}}
	s.sources = map[string]ports.TaskSource{"jira": p}
	if e := s.refreshJiraSelf(ctx); e != nil {
		t.Fatal(e)
	}
	st, _ := repo.ViewCore(ctx)
	old := st.Self.ID
	if st.Self.JiraUserID != "owner-key" || st.Self.Name != "Connected user" {
		t.Fatal(st.Self)
	}
	if e := repo.UpdateCore(ctx, func(st *domain.State) error {
		st.Tasks = append(st.Tasks, domain.Task{ID: "own", AssigneeID: old, Source: "jira"})
		return nil
	}); e != nil {
		t.Fatal(e)
	}
	b := teamProvider()
	b.snapshot.Self = &domain.TeamPerson{ID: "7", Name: "Owner", IsLead: true, Role: "QA engineer"}
	s.WithWorkspace(b, nil, nil)
	if _, e := s.SyncTeam(ctx, false); e != nil {
		t.Fatal(e)
	}
	st, _ = repo.ViewCore(ctx)
	if !accessFor(st).TeamManage || st.Self.JiraUserID != "owner-key" || st.Self.ID == old {
		t.Fatal(st.Self)
	}
	for _, task := range st.Tasks {
		if task.ID == "own" && task.AssigneeID != st.Self.ID {
			t.Fatal("own issue orphaned")
		}
	}
	if e := s.refreshJiraSelf(ctx); e != nil {
		t.Fatal(e)
	}
	st, _ = repo.ViewCore(ctx)
	if !accessFor(st).TeamManage {
		t.Fatal("Jira refresh removed Bitrix role")
	}
}
