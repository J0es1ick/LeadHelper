package application

import (
	"context"
	"leadhelper/internal/domain"
	"leadhelper/internal/ports"
	"testing"
)

func TestManualTeamLinksJiraWithoutDirectory(t *testing.T) {
	s, repo := fixture(t)
	ctx := context.Background()
	if err := repo.Update(ctx, func(st *domain.State) error {
		st.Settings.Demo = false
		st.Settings.Access.Role = "lead"
		st.Members = nil
		return nil
	}); err != nil {
		t.Fatal(err)
	}
	p := &jiraTeamFixture{users: []domain.JiraUser{{ID: "u1", Login: "anna", Name: "Anna", Email: "anna@example.test"}}}
	s.sources = map[string]ports.TaskSource{"jira": p}
	m, err := s.SaveMember(ctx, "", domain.Member{Name: "Anna", Email: "anna@example.test", Capacity: 30, Groups: []string{"Project A"}})
	if err != nil {
		t.Fatal(err)
	}
	if _, err = s.LinkJiraMember(ctx, m.ID, "u1"); err != nil {
		t.Fatal(err)
	}
	log, err := s.Sync(ctx, "jira")
	if err != nil || !log.Success {
		t.Fatal(log, err)
	}
	st, err := repo.View(ctx)
	if err != nil || len(st.Members) != 1 || st.Members[0].Email != m.Email || st.Members[0].Capacity != 30 || st.Members[0].JiraUserID != "u1" {
		t.Fatal(st.Members, err)
	}
	if len(st.Tasks) == 0 || st.Tasks[len(st.Tasks)-1].AssigneeID != m.ID {
		t.Fatal(st.Tasks)
	}
}

func TestPersonalCapabilitiesAreIndependentOfProfession(t *testing.T) {
	st := domain.State{Settings: domain.Settings{Access: domain.AccessSettings{Role: "contributor", Profession: "design", Custom: &domain.PersonalCapabilities{Projects: true, TeamRead: true, ExcludeLeads: true, MemberIDs: []string{"a", "lead"}}}}, Members: []domain.Member{{ID: "a", Name: "A"}, {ID: "b", Name: "B"}, {ID: "lead", Name: "Lead", IsLead: true}}}
	a := accessFor(st)
	if !a.Projects || !a.TeamRead || a.TeamManage || !memberVisible(st, "a") || memberVisible(st, "b") || memberVisible(st, "lead") {
		t.Fatal(a)
	}
	st.Settings.Access.Custom.ExcludeLeads = false
	if !memberVisible(st, "lead") {
		t.Fatal("explicit personal view cannot include leads")
	}
}
