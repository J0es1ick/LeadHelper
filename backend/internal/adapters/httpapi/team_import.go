package httpapi

import (
	"encoding/base64"
	"leadhelper/internal/adapters/filepreview"
	"leadhelper/internal/domain"
	"net/http"
	"path/filepath"
	"strings"
)

func (a *API) teamImportRoutes(m *http.ServeMux) {
	m.HandleFunc("POST /api/team/import/parse", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Name string `json:"name"`
			Data string `json:"data"`
		}
		if !decode(w, r, &in) {
			return
		}
		ext := strings.ToLower(filepath.Ext(in.Name))
		raw, e := base64.StdEncoding.DecodeString(in.Data)
		if e != nil || len(raw) > 5<<20 || (ext != ".xlsx" && ext != ".csv" && ext != ".tsv") {
			send(w, 400, map[string]string{"error": "Выберите XLSX, CSV или TSV до 5 МБ"})
			return
		}
		p := filepreview.ImportSpreadsheet(in.Name, raw)
		if message := filepreview.ImportError(p); message != "" {
			send(w, 400, map[string]string{"error": message})
			return
		}
		send(w, 200, p)
	})
	m.HandleFunc("POST /api/team/import", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Rows    []domain.Member `json:"rows"`
			Preview bool            `json:"preview"`
		}
		if !decode(w, r, &in) {
			return
		}
		v, e := a.s.ImportTeam(r.Context(), in.Rows, in.Preview)
		respond(w, v, e)
	})
}
