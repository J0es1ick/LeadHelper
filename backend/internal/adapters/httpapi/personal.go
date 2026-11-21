package httpapi

import (
	"leadhelper/internal/domain"
	"net/http"
	"strconv"
)

func (a *API) personalRoutes(m *http.ServeMux) {
	m.HandleFunc("GET /api/capabilities", func(w http.ResponseWriter, r *http.Request) { send(w, 200, a.s.Capabilities()) })
	m.HandleFunc("GET /api/actions/reminders", func(w http.ResponseWriter, r *http.Request) {
		v, e := a.s.ActionReminders(r.Context())
		respond(w, v, e)
	})
	m.HandleFunc("POST /api/actions/reminders/ack", func(w http.ResponseWriter, r *http.Request) {
		var receipts []domain.ActionReminderReceipt
		if !decode(w, r, &receipts) {
			return
		}
		respond(w, map[string]bool{"ok": true}, a.s.AcknowledgeActionReminders(r.Context(), receipts))
	})
	m.HandleFunc("GET /api/personal/roster", func(w http.ResponseWriter, r *http.Request) {
		v, e := a.s.PersonalRoster(r.Context())
		respond(w, v, e)
	})
	m.HandleFunc("GET /api/actions", func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		page, _ := strconv.Atoi(q.Get("page"))
		limit, _ := strconv.Atoi(q.Get("limit"))
		v, e := a.s.ActionPage(r.Context(), domain.ActionQuery{Page: page, Limit: limit, Status: q.Get("status"), Search: q.Get("search"), ProjectID: q.Get("project")})
		respond(w, v, e)
	})
	save := func(w http.ResponseWriter, r *http.Request) {
		var v domain.ActionItem
		if !decode(w, r, &v) {
			return
		}
		v, e := a.s.SaveAction(r.Context(), r.PathValue("id"), v)
		respond(w, v, e)
	}
	m.HandleFunc("POST /api/actions", save)
	m.HandleFunc("PUT /api/actions/{id}", save)
	m.HandleFunc("DELETE /api/actions/{id}", func(w http.ResponseWriter, r *http.Request) {
		version, _ := strconv.Atoi(r.URL.Query().Get("version"))
		respond(w, map[string]bool{"ok": true}, a.s.DeleteAction(r.Context(), r.PathValue("id"), version))
	})
	m.HandleFunc("POST /api/actions/{id}/task", func(w http.ResponseWriter, r *http.Request) {
		v, e := a.s.ActionTask(r.Context(), r.PathValue("id"))
		respond(w, v, e)
	})
	m.HandleFunc("GET /api/projects/{id}/context", func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		page, _ := strconv.Atoi(q.Get("page"))
		limit, _ := strconv.Atoi(q.Get("limit"))
		v, e := a.s.ContextPage(r.Context(), r.PathValue("id"), page, limit)
		respond(w, v, e)
	})
	saveContext := func(w http.ResponseWriter, r *http.Request) {
		var v domain.ContextItem
		if !decode(w, r, &v) {
			return
		}
		v, e := a.s.SaveContext(r.Context(), r.PathValue("project"), r.PathValue("id"), v)
		respond(w, v, e)
	}
	m.HandleFunc("POST /api/projects/{project}/context", saveContext)
	m.HandleFunc("PUT /api/projects/{project}/context/{id}", saveContext)
	m.HandleFunc("DELETE /api/project-context/{id}", func(w http.ResponseWriter, r *http.Request) {
		version, _ := strconv.Atoi(r.URL.Query().Get("version"))
		respond(w, map[string]bool{"ok": true}, a.s.DeleteContext(r.Context(), r.PathValue("id"), version))
	})
}
