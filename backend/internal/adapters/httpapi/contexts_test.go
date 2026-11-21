package httpapi

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
)

func TestPersonalContextsRouteTabsAndPersist(t *testing.T) {
	var opened atomic.Int32
	factory := func(_ context.Context, id, name, dir string) (ContextRuntime, error) {
		opened.Add(1)
		return ContextRuntime{Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			send(w, 200, map[string]string{"id": id, "path": r.URL.Path})
		}), Close: func() {}}, nil
	}
	base := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		send(w, 200, map[string]string{"id": "default", "path": r.URL.Path})
	})
	root := t.TempDir()
	p, e := NewPersonalContexts(context.Background(), root, base, factory)
	if e != nil {
		t.Fatal(e)
	}
	defer p.Close()
	h := p.Handler()
	request := func(method, path, body string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, "http://localhost"+path, strings.NewReader(body))
		r.Header.Set("X-LeadHelper", "1")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}
	w := request("POST", "/api/personal-contexts", `{"name":"Client A"}`)
	if w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	var entry PersonalContext
	if e = json.Unmarshal(w.Body.Bytes(), &entry); e != nil {
		t.Fatal(e)
	}
	for _, path := range []string{"/api/state", "/w/" + entry.ID + "/api/state", "/w/" + entry.ID + "/api/mail/file"} {
		w = request("POST", path, "")
		var v map[string]string
		json.Unmarshal(w.Body.Bytes(), &v)
		expected := "default"
		if strings.HasPrefix(path, "/w/") {
			expected = entry.ID
		}
		if w.Code != 200 || v["id"] != expected {
			t.Fatal(path, w.Code, v)
		}
	}
	w = request("GET", "/w/personal-aaaaaaaaaaaaaaaa/api/state", "")
	if w.Code != 404 {
		t.Fatal("unknown context fell back to default", w.Code)
	}
	p2, e := NewPersonalContexts(context.Background(), root, base, factory)
	if e != nil {
		t.Fatal(e)
	}
	defer p2.Close()
	h = p2.Handler()
	w = request("GET", "/w/"+entry.ID+"/api/state", "")
	if w.Code != 200 || opened.Load() != 2 {
		t.Fatal(w.Code, opened.Load())
	}
	r := httptest.NewRequest("POST", "http://localhost/api/personal-contexts", strings.NewReader(`{"name":"cross-origin"}`))
	r.Header.Set("X-LeadHelper", "1")
	r.Header.Set("Origin", "https://other.example")
	w = httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != 403 {
		t.Fatal("origin check missing")
	}
}
