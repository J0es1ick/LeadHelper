package application

import (
	"context"
	"leadhelper/internal/domain"
	"testing"
)

func TestTeamImportIsAtomicAndKeepsDirectoryMatches(t *testing.T) {
	s, r := personalFixture(t)
	ctx := context.Background()
	if e := r.Update(ctx, func(st *domain.State) error {
		st.Members = append(st.Members, domain.Member{ID: "directory-person", Source: "bitrix", Email: "anna@example.test", Name: "Directory Anna", Capacity: 35})
		return nil
	}); e != nil {
		t.Fatal(e)
	}
	rows := []domain.Member{{Name: "Anna", Email: "ANNA@example.test", Capacity: 40}, {Name: "Boris", Email: "boris@example.test", Capacity: 30, Groups: []string{"Project"}}}
	preview, e := s.ImportTeam(ctx, rows, true)
	if e != nil || preview.Existing != 1 || len(preview.Added) != 1 {
		t.Fatal(preview, e)
	}
	st, _ := r.View(ctx)
	before := len(st.Members)
	bad := append(append([]domain.Member{}, rows...), domain.Member{Name: "Invalid", Email: "not-an-email"})
	if _, e = s.ImportTeam(ctx, bad, false); e == nil {
		t.Fatal("invalid import accepted")
	}
	st, _ = r.View(ctx)
	if len(st.Members) != before {
		t.Fatal("partial commit")
	}
	out, e := s.ImportTeam(ctx, rows, false)
	if e != nil || len(out.Added) != 1 {
		t.Fatal(out, e)
	}
	again, e := s.ImportTeam(ctx, rows, false)
	if e != nil || again.Existing != 2 || len(again.Added) != 0 {
		t.Fatal("retry duplicated", again, e)
	}
	st, _ = r.View(ctx)
	for _, m := range st.Members {
		if m.ID == "directory-person" && (m.Name != "Directory Anna" || m.Capacity != 35 || m.Source != "bitrix") {
			t.Fatal("directory connection overwritten", m)
		}
	}
}
