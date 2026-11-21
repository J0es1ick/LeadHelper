package httpapi

import "net/http"

func (a *API) personalRoutes(m *http.ServeMux) {
	m.HandleFunc("GET /api/personal/roster", func(w http.ResponseWriter, r *http.Request) {
		v, e := a.s.PersonalRoster(r.Context())
		respond(w, v, e)
	})
}
