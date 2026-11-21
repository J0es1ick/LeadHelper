package application

import (
	"context"
	"database/sql"
	"errors"
	"leadhelper/internal/domain"
	"leadhelper/internal/ports"
	"net/url"
	"slices"
	"strings"
	"time"
)

func (s *Service) personalRepo(ctx context.Context) (ports.PersonalRepository, domain.State, error) {
	st, e := s.taskShell(ctx)
	if e != nil {
		return nil, st, e
	}
	r, ok := s.repo.(ports.PersonalRepository)
	if !ok {
		return nil, st, invalid("Личные входящие недоступны в этом хранилище")
	}
	return r, st, nil
}

func (s *Service) ActionReminders(ctx context.Context) ([]domain.ActionItem, error) {
	r, st, e := s.personalRepo(ctx)
	if e != nil {
		return nil, e
	}
	return r.ActionReminders(ctx, st.Settings.Demo)
}
func (s *Service) AcknowledgeActionReminders(ctx context.Context, receipts []domain.ActionReminderReceipt) error {
	if len(receipts) > 100 {
		return invalid("Слишком много напоминаний")
	}
	for _, v := range receipts {
		if v.ID == "" || len(v.ID) > 120 || v.RemindAt.IsZero() {
			return invalid("Некорректное напоминание")
		}
	}
	r, st, e := s.personalRepo(ctx)
	if e != nil {
		return e
	}
	return r.AcknowledgeActionReminders(ctx, st.Settings.Demo, receipts)
}
func personalPage(page, limit int) (int, int, error) {
	if page == 0 {
		page = 1
	}
	if limit == 0 {
		limit = 25
	}
	if page < 1 || page > 100000 || limit < 1 || limit > 100 {
		return 0, 0, invalid("Некорректная страница")
	}
	return page, limit, nil
}
func cleanResource(v *domain.ResourceRef) error {
	if v == nil {
		return nil
	}
	if len(v.Kind) > 40 || len(v.Provider) > 80 || len(v.ConnectionID) > 120 || len(v.ExternalID) > 1000 || len(v.URL) > 2000 {
		return invalid("Слишком длинная ссылка на источник")
	}
	if v.URL != "" {
		u, e := url.Parse(v.URL)
		if e != nil || u.Host == "" || u.User != nil || (u.Scheme != "https" && u.Scheme != "http") {
			return invalid("Укажите ссылку http:// или https:// без пароля")
		}
	}
	return nil
}
func (s *Service) ActionPage(ctx context.Context, q domain.ActionQuery) (domain.ActionPage, error) {
	r, st, e := s.personalRepo(ctx)
	if e != nil {
		return domain.ActionPage{}, e
	}
	q.Page, q.Limit, e = personalPage(q.Page, q.Limit)
	if e != nil {
		return domain.ActionPage{}, e
	}
	if q.Status == "" {
		q.Status = "open"
	}
	q.Search = strings.TrimSpace(q.Search)
	if !slices.Contains([]string{"open", "waiting", "snoozed", "done", "all"}, q.Status) || len(q.Search) > 300 || len(q.ProjectID) > 120 {
		return domain.ActionPage{}, invalid("Некорректный фильтр входящих")
	}
	return r.ActionPage(ctx, st.Settings.Demo, q)
}
func (s *Service) SaveAction(ctx context.Context, id string, v domain.ActionItem) (domain.ActionItem, error) {
	r, st, e := s.personalRepo(ctx)
	if e != nil {
		return v, e
	}
	v.Title = strings.TrimSpace(v.Title)
	if v.Status == "" {
		v.Status = "open"
	}
	if v.Title == "" || len(v.Title) > 300 || len(v.Body) > 30000 || len(v.RequestID) > 120 || len(v.ProjectID) > 120 || v.Version < 0 || !validDate(v.DueDate) || !slices.Contains([]string{"open", "waiting", "snoozed", "done"}, v.Status) {
		return v, invalid("Проверьте название, сроки и состояние входящего")
	}
	if e = cleanResource(v.Source); e != nil {
		return v, e
	}
	if v.Status == "snoozed" && (v.RemindAt == nil || !v.RemindAt.After(time.Now())) {
		return v, invalid("Укажите будущее время возвращения во входящие")
	}
	projectChanged := id == ""
	if id == "" {
		if v.Version != 0 {
			return v, invalid("У новой записи не может быть версии")
		}
		v.ID = ID("action-")
		v.TaskID = ""
		v.CreatedAt = time.Time{}
	} else {
		old, err := r.Action(ctx, st.Settings.Demo, id)
		if errors.Is(err, sql.ErrNoRows) {
			return v, ErrNotFound
		}
		if err != nil {
			return v, err
		}
		if old.Version != v.Version {
			return v, domain.ErrRevision
		}
		v.ID = id
		v.TaskID = old.TaskID
		v.RequestID = old.RequestID
		v.CreatedAt = old.CreatedAt
		projectChanged = old.ProjectID != v.ProjectID
	}
	// Hiding projects must not block work on an existing personal action.
	if projectChanged && v.ProjectID != "" {
		if _, e = s.ProjectDetail(ctx, v.ProjectID); e != nil {
			return v, e
		}
	}
	return r.SaveAction(ctx, st.Settings.Demo, v)
}
func (s *Service) DeleteAction(ctx context.Context, id string, version int) error {
	r, st, e := s.personalRepo(ctx)
	if e != nil {
		return e
	}
	if version < 1 {
		return invalid("Нужна версия записи")
	}
	return r.DeleteAction(ctx, st.Settings.Demo, id, version)
}

// The deterministic task identity makes conversion safe to retry after a lost response.
// It only creates a local plan entry; an external write is a separate explicit action.
func (s *Service) ActionTask(ctx context.Context, id string) (domain.Task, error) {
	r, st, e := s.personalRepo(ctx)
	var out domain.Task
	if e != nil {
		return out, e
	}
	v, e := r.Action(ctx, st.Settings.Demo, id)
	if errors.Is(e, sql.ErrNoRows) {
		return out, ErrNotFound
	}
	if e != nil {
		return out, e
	}
	project := ""
	if v.ProjectID != "" && st.Settings.Modules["projects"] && accessFor(st).Projects {
		p, err := s.ProjectDetail(ctx, v.ProjectID)
		if err != nil {
			return out, err
		}
		project = p.Name
	}
	e = s.updateCore(ctx, func(current *domain.State) error {
		if current.Settings.Demo != st.Settings.Demo {
			return domain.ErrRevision
		}
		if err := enabled(current, "planner"); err != nil {
			return err
		}
		taskID := "action-task-" + v.ID
		for _, t := range current.Tasks {
			if t.ID == taskID && t.Demo == st.Settings.Demo {
				out = t
				return nil
			}
		}
		now := time.Now().UTC()
		out = domain.Task{ID: taskID, Title: v.Title, Description: v.Body, Status: "todo", Priority: "medium", Source: "local", Personal: true, Project: project, DueDate: v.DueDate, Tags: []string{}, CreatedAt: now, UpdatedAt: now, Demo: st.Settings.Demo, AssigneeID: accessFor(*current).SelfID}
		if v.Source != nil {
			out.URL = v.Source.URL
		}
		current.Tasks = append(current.Tasks, out)
		return nil
	})
	if e != nil {
		return out, e
	}
	if v.TaskID != out.ID {
		v.TaskID = out.ID
		_, e = r.SaveAction(ctx, st.Settings.Demo, v)
	}
	return out, e
}
func (s *Service) ContextPage(ctx context.Context, project string, page, limit int) (domain.ContextPage, error) {
	r, st, e := s.personalRepo(ctx)
	if e != nil {
		return domain.ContextPage{}, e
	}
	if _, e = s.ProjectDetail(ctx, project); e != nil {
		return domain.ContextPage{}, e
	}
	page, limit, e = personalPage(page, limit)
	if e != nil {
		return domain.ContextPage{}, e
	}
	return r.ContextPage(ctx, st.Settings.Demo, project, page, limit)
}
func (s *Service) SaveContext(ctx context.Context, project, id string, v domain.ContextItem) (domain.ContextItem, error) {
	r, st, e := s.personalRepo(ctx)
	if e != nil {
		return v, e
	}
	if _, e = s.ProjectDetail(ctx, project); e != nil {
		return v, e
	}
	v.Title = strings.TrimSpace(v.Title)
	if v.Title == "" || len(v.Title) > 300 || len(v.Body) > 30000 || v.Version < 0 || !slices.Contains([]string{"task", "discussion", "document", "meeting", "decision", "note"}, v.Kind) {
		return v, invalid("Проверьте название и тип материала")
	}
	if e = cleanResource(v.Resource); e != nil {
		return v, e
	}
	v.ProjectID = project
	v.ID = id
	if id == "" {
		if v.Version != 0 {
			return v, invalid("У новой записи не может быть версии")
		}
		v.ID = ID("context-")
	} else if v.Version == 0 {
		return v, invalid("Нужна версия записи")
	}
	return r.SaveContext(ctx, st.Settings.Demo, v)
}
func (s *Service) DeleteContext(ctx context.Context, id string, version int) error {
	r, st, e := s.personalRepo(ctx)
	if e != nil {
		return e
	}
	if !accessFor(st).Projects {
		return ErrForbidden
	}
	if version < 1 {
		return invalid("Нужна версия записи")
	}
	return r.DeleteContext(ctx, st.Settings.Demo, id, version)
}

// Settings need the complete locally selected roster so a hidden person can be reselected.
// This changes personal filtering, never provider authorization.
func (s *Service) PersonalRoster(ctx context.Context) ([]domain.Member, error) {
	st, e := s.taskShell(ctx)
	if e != nil {
		return nil, e
	}
	out := []domain.Member{}
	for _, m := range st.Members {
		if m.Demo == st.Settings.Demo && teamMemberKnown(st, m) {
			out = append(out, m)
		}
	}
	return out, nil
}
