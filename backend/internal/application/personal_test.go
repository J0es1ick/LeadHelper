package application

import (
	"context"
	"errors"
	"fmt"
	"leadhelper/internal/adapters/storage"
	"leadhelper/internal/domain"
	"path/filepath"
	"testing"
	"time"
)

func personalFixture(t *testing.T) (*Service, *storage.SQLiteRepository) {
	t.Helper()
	st := Seed(time.Now())
	st.Settings.Demo = false
	st.Settings.Access.Role = "lead"
	r, e := storage.OpenSQLite(filepath.Join(t.TempDir(), "personal.sqlite"), "", st)
	if e != nil {
		t.Fatal(e)
	}
	t.Cleanup(func() { r.Close() })
	return New(r, nil, nil), r
}
func TestPersonalActionsPersistencePagingAndConversion(t *testing.T) {
	s, r := personalFixture(t)
	ctx := context.Background()
	v, e := s.SaveAction(ctx, "", domain.ActionItem{Title: "Ответить Анне", Body: "Проверить решение", RequestID: "capture-1", Source: &domain.ResourceRef{Kind: "mail", Provider: "mail", ExternalID: "message-1"}})
	if e != nil {
		t.Fatal(e)
	}
	again, e := s.SaveAction(ctx, "", domain.ActionItem{Title: v.Title, Body: v.Body, RequestID: v.RequestID, Source: v.Source})
	if e != nil || again.ID != v.ID {
		t.Fatal("capture retry duplicated", again, e)
	}
	for i := 0; i < 30; i++ {
		if _, e = s.SaveAction(ctx, "", domain.ActionItem{Title: fmt.Sprintf("Действие %d", i)}); e != nil {
			t.Fatal(e)
		}
	}
	p, e := s.ActionPage(ctx, domain.ActionQuery{Status: "all", Page: 2, Limit: 25})
	if e != nil || p.Total != 31 || len(p.Items) != 6 {
		t.Fatal(p, e)
	}
	v.Status = "waiting"
	updated, e := s.SaveAction(ctx, v.ID, v)
	if e != nil {
		t.Fatal(e)
	}
	if _, e = s.SaveAction(ctx, v.ID, v); !errors.Is(e, domain.ErrRevision) {
		t.Fatal("lost update accepted", e)
	}
	task, e := s.ActionTask(ctx, v.ID)
	if e != nil {
		t.Fatal(e)
	}
	againTask, e := s.ActionTask(ctx, v.ID)
	if e != nil || againTask.ID != task.ID {
		t.Fatal("retry duplicated task", e)
	}
	persisted, e := r.Action(ctx, false, v.ID)
	if e != nil || persisted.Status != "waiting" || persisted.TaskID != task.ID || !task.Personal {
		t.Fatal("conversion completed obligation", persisted, task, e)
	}
	if e = s.DeleteAction(ctx, v.ID, updated.Version); !errors.Is(e, domain.ErrRevision) {
		t.Fatal("stale delete accepted", e)
	}
	if e = r.Update(ctx, func(st *domain.State) error { st.Settings.Demo = true; return nil }); e != nil {
		t.Fatal(e)
	}
	p, e = s.ActionPage(ctx, domain.ActionQuery{})
	if e != nil || p.Total != 0 {
		t.Fatal("demo leaked actions", p, e)
	}
}
func TestProjectContextSurvivesProjectUpdates(t *testing.T) {
	s, _ := personalFixture(t)
	ctx := context.Background()
	if e := s.SaveProject(ctx, domain.Project{Name: "Site", State: "active"}); e != nil {
		t.Fatal(e)
	}
	p, e := s.Projects(ctx, domain.ProjectQuery{})
	if e != nil || p.Total != 1 {
		t.Fatal(p, e)
	}
	project := p.Items[0]
	v, e := s.SaveContext(ctx, project.ID, "", domain.ContextItem{Kind: "decision", Title: "Согласовано", Body: "Личное решение"})
	if e != nil {
		t.Fatal(e)
	}
	project.Status = "На проверке"
	if e = s.SaveProject(ctx, project); e != nil {
		t.Fatal(e)
	}
	page, e := s.ContextPage(ctx, project.ID, 1, 25)
	if e != nil || len(page.Items) != 1 || page.Items[0].Body != v.Body {
		t.Fatal(page, e)
	}
	if _, e = s.SaveContext(ctx, project.ID, v.ID, domain.ContextItem{Kind: "note", Title: "Stale", Version: 2}); !errors.Is(e, domain.ErrRevision) {
		t.Fatal(e)
	}
	if _, e = s.SaveAction(ctx, "", domain.ActionItem{Title: "unsafe", Source: &domain.ResourceRef{Kind: "link", URL: "javascript:alert(1)"}}); e == nil {
		t.Fatal("unsafe source accepted")
	}
}

func TestPersonalActionRemainsUsableWhenProjectsAreHidden(t *testing.T) {
	for _, hide := range []string{"module", "profile"} {
		t.Run(hide, func(t *testing.T) {
			s, r := personalFixture(t)
			ctx := context.Background()
			if e := s.SaveProject(ctx, domain.Project{Name: "Site", State: "active"}); e != nil {
				t.Fatal(e)
			}
			p, e := s.Projects(ctx, domain.ProjectQuery{})
			if e != nil || len(p.Items) != 1 {
				t.Fatal(p, e)
			}
			v, e := s.SaveAction(ctx, "", domain.ActionItem{Title: "Follow up", ProjectID: p.Items[0].ID})
			if e != nil {
				t.Fatal(e)
			}
			if e = r.Update(ctx, func(st *domain.State) error {
				if hide == "module" {
					st.Settings.Modules["projects"] = false
				} else {
					st.Settings.Access.Custom = &domain.PersonalCapabilities{Projects: false}
				}
				return nil
			}); e != nil {
				t.Fatal(e)
			}
			v.Status = "waiting"
			v, e = s.SaveAction(ctx, v.ID, v)
			if e != nil {
				t.Fatal("cannot edit existing action", e)
			}
			task, e := s.ActionTask(ctx, v.ID)
			if e != nil || task.Project != "" {
				t.Fatal("cannot plan existing action", task, e)
			}
			v, e = r.Action(ctx, false, v.ID)
			if e != nil {
				t.Fatal(e)
			}
			v.Status = "done"
			if _, e = s.SaveAction(ctx, v.ID, v); e != nil {
				t.Fatal("cannot finish action", e)
			}
			if _, e = s.SaveAction(ctx, "", domain.ActionItem{Title: "New", ProjectID: p.Items[0].ID}); e == nil {
				t.Fatal("new project link ignored hidden-project setting")
			}
		})
	}
}
