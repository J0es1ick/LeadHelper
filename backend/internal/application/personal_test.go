package application

import (
	"leadhelper/internal/adapters/storage"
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
