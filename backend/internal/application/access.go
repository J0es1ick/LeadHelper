package application

import (
	"context"
	"errors"
	"leadhelper/internal/domain"
	"leadhelper/internal/ports"
	"slices"
	"strings"
)

var ErrForbidden = errors.New("Это действие недоступно в текущей роли")

func profession(position string) string {
	p := strings.ToLower(position)
	for _, rule := range []struct {
		id    string
		words []string
	}{
		{"analyst", []string{"аналитик", "analyst"}},
		{"qa", []string{"тестиров", "quality", "qa", "tester"}},
		{"devops", []string{"devops", "sre", "администратор", "инфраструктур"}},
		{"design", []string{"дизайн", "design", "ux", "ui/"}},
		{"data", []string{"data", "данных", "machine learning", "ml engineer"}},
		{"security", []string{"security", "безопасност"}},
		{"architect", []string{"архитект", "architect"}},
		{"product", []string{"product", "продукт"}},
		{"project", []string{"project", "проект"}},
		{"support", []string{"поддержк", "support"}},
		{"developer", []string{"разработ", "программист", "developer", "software", "frontend", "backend"}},
	} {
		for _, word := range rule.words {
			if strings.Contains(p, word) {
				return rule.id
			}
		}
	}
	return "other"
}

func accessFor(st domain.State) domain.WorkspaceAccess {
	c := st.Settings.Access
	a := domain.WorkspaceAccess{Role: "contributor", Profession: c.Profession, Source: "auto"}
	self := st.Self
	if st.Settings.Demo {
		self = nil
		for _, m := range st.Members {
			if m.Demo && m.ID == "me" {
				value := m
				value.IsLead = true
				value.IsSelf = true
				self = &value
				break
			}
		}
	}
	if self != nil && self.Demo == st.Settings.Demo {
		a.SelfID = self.ID
		if self.IsLead {
			a.Role = "lead"
			a.Source = "bitrix"
		}
		if a.Profession == "" || a.Profession == "auto" {
			a.Profession = profession(self.Role)
		}
	}
	// Existing local installations retain their previous layout until their
	// first complete identity snapshot. New workspaces explicitly use auto.
	if c.Role == "" && self == nil {
		a.Role = "lead"
		a.Source = "legacy"
	}
	if c.Role == "lead" || c.Role == "contributor" {
		a.Role = c.Role
		a.Source = "manual"
	}
	if a.Profession == "" || a.Profession == "auto" {
		a.Profession = "other"
	}
	a.TeamManage = a.Role == "lead"
	a.TeamRead = a.TeamManage || (a.Profession == "analyst" && c.TeamAnalysis)
	a.Projects = a.TeamManage || a.Profession == "analyst"
	a.ExcludeLeads = a.TeamRead && !a.TeamManage
	if custom := c.Custom; custom != nil {
		a.TeamManage = custom.TeamManage
		a.TeamRead = custom.TeamRead || custom.TeamManage
		a.Projects = custom.Projects
		a.ExcludeLeads = custom.ExcludeLeads
		a.Source = "manual"
	}
	return a
}

func knownLead(m domain.Member) bool {
	if m.IsLead {
		return true
	}
	p := strings.ToLower(m.Role)
	for _, word := range []string{"руководител", "начальник", "директор", "team lead", "teamlead", "тимлид", "head of", "cto", "tech lead"} {
		if strings.Contains(p, word) {
			return true
		}
	}
	return false
}

func allMembers(st domain.State) []domain.Member {
	out := append([]domain.Member{}, st.Members...)
	if st.Self != nil && st.Self.Demo == st.Settings.Demo && !slices.ContainsFunc(out, func(m domain.Member) bool { return m.ID == st.Self.ID }) {
		out = append(out, *st.Self)
	}
	return out
}

func memberVisible(st domain.State, id string) bool {
	a := accessFor(st)
	if id != "" && id == a.SelfID {
		return true
	}
	if !a.TeamRead {
		return false
	}
	if custom := st.Settings.Access.Custom; custom != nil && len(custom.MemberIDs) > 0 && !slices.Contains(custom.MemberIDs, id) {
		return false
	}
	if a.ExcludeLeads && slices.ContainsFunc(st.Members, func(m domain.Member) bool { return m.ID == id && knownLead(m) }) {
		return false
	}
	if a.TeamManage {
		return true
	}
	return slices.ContainsFunc(st.Members, func(m domain.Member) bool {
		return m.ID == id && m.Demo == st.Settings.Demo && !m.Inactive && (!a.ExcludeLeads || !knownLead(m)) && teamMemberKnown(st, m)
	})
}

func taskAccess(st domain.State, t domain.Task) bool {
	return t.Personal || memberVisible(st, t.AssigneeID)
}
func taskWritable(st domain.State, t domain.Task) bool {
	return accessFor(st).TeamManage || t.Personal || (t.AssigneeID != "" && t.AssigneeID == accessFor(st).SelfID)
}
func restrictTaskQuery(st domain.State, q domain.TaskQuery) domain.TaskQuery {
	a := accessFor(st)
	if q.Assignee == "me" {
		q.Assignee = a.SelfID
		if q.Assignee == "" {
			q.Assignee = "__unresolved_self__"
		}
	}
	if !a.TeamManage || (st.Settings.Access.Custom != nil && (len(st.Settings.Access.Custom.MemberIDs) > 0 || st.Settings.Access.Custom.ExcludeLeads)) {
		q.Restricted = true
		q.AllowedAssignees = []string{}
		for _, m := range allMembers(st) {
			if memberVisible(st, m.ID) {
				q.AllowedAssignees = append(q.AllowedAssignees, m.ID)
			}
		}
	}
	return q
}

func validateAccess(c domain.AccessSettings) error {
	if c.Custom != nil && len(c.Custom.MemberIDs) > 1000 {
		return invalid("В личной выборке может быть до 1000 участников")
	}
	if !slices.Contains([]string{"", "auto", "lead", "contributor"}, c.Role) || !slices.Contains([]string{"", "auto", "developer", "analyst", "qa", "devops", "design", "data", "security", "architect", "product", "project", "support", "other"}, c.Profession) {
		return invalid("Неизвестная роль или специализация")
	}
	return nil
}

// The authenticated Jira account is the source of self identity; a display
// name or editable email can never select another person's tasks/worklogs.
func (s *Service) refreshJiraSelf(ctx context.Context) error {
	p, ok := s.sources["jira"].(ports.JiraIdentitySource)
	if !ok || !s.sources["jira"].Configured() {
		return nil
	}
	u, e := p.CurrentUser(ctx)
	if e != nil {
		return invalid("Не удалось определить ваш аккаунт Jira: " + e.Error())
	}
	if u.ID == "" || u.Login == "" {
		return invalid("Jira не вернула идентификатор вашего аккаунта")
	}
	site := p.SiteID()
	return s.updateCore(ctx, func(st *domain.State) error {
		if st.Settings.Demo || !st.Settings.Modules["jira"] || p.SiteID() != site {
			return ErrConflict
		}
		self := domain.Member{ID: "self-" + site + "-" + u.ID, Name: u.Name, Email: u.Email, Source: "jira", IsSelf: true, Capacity: st.Settings.Rules().HoursPerDay * float64(len(st.Settings.Rules().WorkDays)), Color: "#497968"}
		if st.Self != nil && st.Self.Source == "bitrix" {
			self = *st.Self
		}
		if st.Self != nil && st.Self.Source == "jira" && st.Self.JiraSite == site && st.Self.JiraUserID == u.ID {
			self = *st.Self
		}
		self.JiraSite, self.JiraUserID, self.JiraLogin, self.JiraName = site, u.ID, u.Login, u.Name
		if old := st.Self; old != nil && old.JiraUserID != "" && (old.JiraSite != site || old.JiraUserID != u.ID) {
			// Cached tasks belong to the previous connection; never show them as
			// the new account's own issues while its first sync is pending.
			st.Tasks = slices.DeleteFunc(st.Tasks, func(t domain.Task) bool { return !t.Demo && t.Source == "jira" })
		}
		self.IsSelf = true
		st.Self = &self
		// An earlier import may have represented the connected user as a colleague.
		aliases := map[string]bool{"jira-" + u.ID: true, "jira-" + u.Login: true}
		for _, m := range st.Members {
			if m.JiraSite == site && m.JiraUserID == u.ID {
				aliases[m.ID] = true
			}
		}
		for i := range st.Tasks {
			if !st.Tasks[i].Demo && aliases[st.Tasks[i].AssigneeID] {
				st.Tasks[i].AssigneeID = self.ID
			}
		}
		for i := range st.TeamPlan {
			if !st.TeamPlan[i].Demo && aliases[st.TeamPlan[i].MemberID] {
				st.TeamPlan[i].MemberID = self.ID
			}
		}
		st.Members = slices.DeleteFunc(st.Members, func(m domain.Member) bool { return !m.Demo && aliases[m.ID] })
		return nil
	})
}

func (s *Service) RefreshProfile(ctx context.Context) (domain.WorkspaceAccess, error) {
	st, e := s.taskShell(ctx)
	if e != nil {
		return domain.WorkspaceAccess{}, e
	}
	if st.Settings.Demo {
		return accessFor(st), nil
	}
	var failures []error
	if st.Settings.Modules["bitrix"] && s.bitrix != nil && s.bitrix.Configured() {
		if _, e = s.SyncTeam(ctx, false); e != nil {
			failures = append(failures, e)
		}
	}
	if st.Settings.Modules["jira"] {
		s.syncMu.Lock()
		e = s.refreshJiraSelf(ctx)
		s.syncMu.Unlock()
		if e != nil {
			failures = append(failures, e)
		}
	}
	st, e = s.taskShell(ctx)
	if e != nil {
		return accessFor(st), e
	}
	if len(failures) > 0 {
		return accessFor(st), invalid(errors.Join(failures...).Error())
	}
	return accessFor(st), nil
}
