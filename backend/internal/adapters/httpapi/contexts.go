package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"leadhelper/internal/application"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
)

type PersonalContext struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}
type ContextRuntime struct {
	Handler http.Handler
	Close   func()
}
type ContextFactory func(context.Context, string, string, string) (ContextRuntime, error)

// Contexts belong to one local person. Each URL selects its own database and
// credentials; tabs cannot silently redirect each other's in-flight writes.
type PersonalContexts struct {
	mu       sync.Mutex
	root     string
	entries  []PersonalContext
	runtimes map[string]ContextRuntime
	factory  ContextFactory
	ctx      context.Context
}

func NewPersonalContexts(ctx context.Context, root string, base http.Handler, factory ContextFactory) (*PersonalContexts, error) {
	out := &PersonalContexts{root: root, ctx: ctx, factory: factory, runtimes: map[string]ContextRuntime{"default": {Handler: base, Close: func() {}}}, entries: []PersonalContext{{ID: "default", Name: "Основное"}}}
	raw, e := os.ReadFile(filepath.Join(root, "personal-contexts.json"))
	if e == nil {
		if e = json.Unmarshal(raw, &out.entries); e != nil {
			return nil, e
		}
	} else if !errors.Is(e, os.ErrNotExist) {
		return nil, e
	}
	seen := map[string]bool{}
	for _, v := range out.entries {
		if !contextID(v.ID) || seen[v.ID] {
			return nil, errors.New("invalid personal context registry")
		}
		seen[v.ID] = true
	}
	if !seen["default"] {
		return nil, errors.New("default context missing")
	}
	return out, nil
}
func contextID(id string) bool {
	if id == "default" {
		return true
	}
	if len(id) != 25 || !strings.HasPrefix(id, "personal-") {
		return false
	}
	for _, r := range id[9:] {
		if !strings.ContainsRune("0123456789abcdef", r) {
			return false
		}
	}
	return true
}
func (p *PersonalContexts) store(entries []PersonalContext) error {
	raw, e := json.Marshal(entries)
	if e != nil {
		return e
	}
	if e = os.MkdirAll(p.root, 0700); e != nil {
		return e
	}
	f, e := os.CreateTemp(p.root, ".contexts-")
	if e != nil {
		return e
	}
	tmp := f.Name()
	defer os.Remove(tmp)
	if e = f.Chmod(0600); e == nil {
		_, e = f.Write(raw)
	}
	if e == nil {
		e = f.Sync()
	}
	ce := f.Close()
	if e == nil {
		e = ce
	}
	if e == nil {
		e = os.Rename(tmp, filepath.Join(p.root, "personal-contexts.json"))
	}
	return e
}
func (p *PersonalContexts) runtime(id string) (ContextRuntime, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if v, ok := p.runtimes[id]; ok {
		return v, nil
	}
	for _, v := range p.entries {
		if v.ID == id {
			runtime, e := p.factory(p.ctx, id, v.Name, filepath.Join(p.root, "contexts", id))
			if e != nil {
				return ContextRuntime{}, e
			}
			p.runtimes[id] = runtime
			return runtime, nil
		}
	}
	return ContextRuntime{}, application.ErrNotFound
}
func (p *PersonalContexts) Close() {
	p.mu.Lock()
	defer p.mu.Unlock()
	for _, r := range p.runtimes {
		r.Close()
	}
}
func (p *PersonalContexts) Handler() http.Handler {
	m := http.NewServeMux()
	m.HandleFunc("POST /api/personal-contexts/restore", p.restore)
	m.HandleFunc("GET /api/personal-contexts", func(w http.ResponseWriter, r *http.Request) {
		p.mu.Lock()
		defer p.mu.Unlock()
		send(w, 200, p.entries)
	})
	m.HandleFunc("POST /api/personal-contexts", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Name string `json:"name"`
		}
		if !decode(w, r, &in) {
			return
		}
		in.Name = strings.TrimSpace(in.Name)
		if in.Name == "" || len(in.Name) > 120 {
			send(w, 400, map[string]string{"error": "Название: от 1 до 120 символов"})
			return
		}
		p.mu.Lock()
		defer p.mu.Unlock()
		if len(p.entries) >= 20 {
			send(w, 400, map[string]string{"error": "Можно создать до 20 личных контекстов"})
			return
		}
		entry := PersonalContext{ID: application.ID("personal-"), Name: in.Name}
		runtime, e := p.factory(p.ctx, entry.ID, entry.Name, filepath.Join(p.root, "contexts", entry.ID))
		if e != nil {
			respond(w, nil, e)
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
	})
	m.HandleFunc("/w/", func(w http.ResponseWriter, r *http.Request) {
		rest := strings.TrimPrefix(r.URL.Path, "/w/")
		id, path, ok := strings.Cut(rest, "/")
		if !ok || !contextID(id) {
			send(w, 404, map[string]string{"error": "Личное пространство не найдено"})
			return
		}
		runtime, e := p.runtime(id)
		if e != nil {
			respond(w, nil, e)
			return
		}
		copy := r.Clone(r.Context())
		u := *r.URL
		copy.URL = &u
		copy.URL.Path = "/" + path
		copy.URL.RawPath = ""
		runtime.Handler.ServeHTTP(w, copy)
	})
	m.Handle("/", p.runtimes["default"].Handler)
	return (&API{}).protect(m)
}
