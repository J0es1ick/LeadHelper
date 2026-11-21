package httpapi

import (
	"io"
	"leadhelper/internal/adapters/storage"
	"leadhelper/internal/application"
	"net/http"
	"os"
	"path/filepath"
	"time"
)

func (a *API) backup(w http.ResponseWriter, r *http.Request) {
	f, e := os.CreateTemp("", "leadhelper-export-*.zip")
	if e != nil {
		respond(w, nil, e)
		return
	}
	defer os.Remove(f.Name())
	defer f.Close()
	if e = a.s.Backup(r.Context(), f); e != nil {
		respond(w, nil, e)
		return
	}
	if _, e = f.Seek(0, 0); e != nil {
		respond(w, nil, e)
		return
	}
	w.Header().Set("Content-Type", "application/zip")
	w.Header().Set("Content-Disposition", `attachment; filename="leadhelper-backup.zip"`)
	http.ServeContent(w, r, "leadhelper-backup.zip", time.Now(), f)
}
func (p *PersonalContexts) restore(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, 512<<20)
	f, e := os.CreateTemp("", "leadhelper-restore-*.zip")
	if e != nil {
		respond(w, nil, e)
		return
	}
	defer os.Remove(f.Name())
	_, e = io.Copy(f, r.Body)
	ce := f.Close()
	if e == nil {
		e = ce
	}
	if e != nil {
		send(w, 400, map[string]string{"error": "Не удалось получить архив (максимум 512 МБ)"})
		return
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	if len(p.entries) >= 20 {
		send(w, 400, map[string]string{"error": "Достигнут лимит личных контекстов"})
		return
	}
	entry := PersonalContext{ID: application.ID("personal-"), Name: "Восстановлено · " + time.Now().Format("2006-01-02")}
	dir := filepath.Join(p.root, "contexts", entry.ID)
	if e = storage.ExtractBackup(f.Name(), dir); e != nil {
		send(w, 400, map[string]string{"error": "Архив повреждён, несовместим или превышает лимиты"})
		return
	}
	runtime, e := p.factory(p.ctx, entry.ID, entry.Name, dir)
	if e != nil {
		send(w, 400, map[string]string{"error": "База из архива не открывается. Текущие данные сохранены."})
		return
	}
	next := append(append([]PersonalContext{}, p.entries...), entry)
	if e = p.store(next); e != nil {
		runtime.Close()
		respond(w, nil, e)
		return
	}
	p.entries = next
	p.runtimes[entry.ID] = runtime
	send(w, 200, entry)
}
