package httpapi

import (
	"bytes"
	"context"
	"crypto/subtle"
	"crypto/tls"
	"encoding/json"
	"errors"
	"io"
	"leadhelper/internal/application"
	"leadhelper/internal/domain"
	"log/slog"
	"mime"
	"net"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"
)

// The team listener has its own mux. It never routes requests to the personal
// workspace, its backup, credentials, or even its static files.
type ProductionSharing struct {
	Listen      string           `json:"listen"`
	Certificate string           `json:"certificate"`
	Key         string           `json:"key"`
	Users       []productionUser `json:"users"`
	URL         string           `json:"url"`
	Token       string           `json:"token"`
	failed      bool
}

type productionUser struct {
	Name     string `json:"name"`
	Token    string `json:"token"`
	ReadOnly bool   `json:"readOnly"`
}

type productionResponse struct {
	Board    *domain.ProductionBoard `json:"board,omitempty"`
	Shared   bool                    `json:"shared"`
	ReadOnly bool                    `json:"readOnly"`
	Demo     bool                    `json:"demo"`
}

func LoadProductionSharing(path string) *ProductionSharing {
	raw, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	var cfg ProductionSharing
	d := json.NewDecoder(bytes.NewReader(raw))
	d.DisallowUnknownFields()
	if err != nil || d.Decode(&cfg) != nil || d.Decode(new(any)) != io.EOF || !cfg.valid() {
		slog.Error("Check production-sharing.json. Team access is unavailable")
		return &ProductionSharing{failed: true}
	}
	return &cfg
}

func (cfg *ProductionSharing) valid() bool {
	if cfg.URL != "" {
		u, err := url.Parse(cfg.URL)
		return cfg.Listen == "" && len(cfg.Users) == 0 && len(cfg.Token) >= 32 && err == nil &&
			u.User == nil && u.Hostname() != "" && u.RawQuery == "" && u.Fragment == "" &&
			(u.Scheme == "https" || (u.Scheme == "http" && net.ParseIP(u.Hostname()).IsLoopback()))
	}
	host, _, err := net.SplitHostPort(cfg.Listen)
	if err != nil || len(cfg.Users) == 0 || cfg.Token != "" {
		return false
	}
	if cfg.Certificate == "" && cfg.Key == "" {
		if !net.ParseIP(host).IsLoopback() {
			return false
		}
	} else if cfg.Certificate == "" || cfg.Key == "" {
		return false
	}
	tokens := map[string]bool{}
	for _, user := range cfg.Users {
		if len(user.Token) < 32 || tokens[user.Token] || strings.TrimSpace(user.Name) == "" {
			return false
		}
		tokens[user.Token] = true
	}
	return true
}

func (cfg *ProductionSharing) Start(ctx context.Context, service *application.Service) *http.Server {
	if cfg == nil || cfg.failed || cfg.Listen == "" {
		return nil
	}
	listener, err := net.Listen("tcp", cfg.Listen)
	if err != nil {
		cfg.failed = true
		slog.Error("Cannot open production listener", "error", err)
		return nil
	}
	if cfg.Certificate != "" {
		pair, err := tls.LoadX509KeyPair(cfg.Certificate, cfg.Key)
		if err != nil {
			listener.Close()
			cfg.failed = true
			slog.Error("Cannot load production TLS certificate")
			return nil
		}
		listener = tls.NewListener(listener, &tls.Config{Certificates: []tls.Certificate{pair}, MinVersion: tls.VersionTLS12})
	}
	srv := &http.Server{Handler: cfg.handler(service), ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 90 * time.Second, WriteTimeout: 100 * time.Second, IdleTimeout: 60 * time.Second}
	go func() {
		if err := srv.Serve(listener); err != nil && !errors.Is(err, http.ErrServerClosed) {
			slog.Error("Production listener stopped", "error", err)
		}
	}()
	go func() {
		<-ctx.Done()
		deadline, cancel := context.WithTimeout(context.Background(), 8*time.Second)
		defer cancel()
		_ = srv.Shutdown(deadline)
	}()
	return srv
}

func (cfg *ProductionSharing) handler(s *application.Service) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("/api/production", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		for _, user := range cfg.Users {
			if subtle.ConstantTimeCompare([]byte(r.Header.Get("Authorization")), []byte("Bearer "+user.Token)) == 1 {
				if _, err := s.ProductionProfile(r.Context()); err != nil {
					respond(w, nil, err)
					return
				}
				productionRequest(w, r, s, user, false, true)
				return
			}
		}
		send(w, 401, map[string]string{"error": "Проверьте ключ доступа к производству"})
	})
	return mux
}

func (a *API) production(w http.ResponseWriter, r *http.Request) {
	profile, err := a.s.ProductionProfile(r.Context())
	if err != nil {
		respond(w, nil, err)
		return
	}
	cfg := a.productionSharing
	shared := cfg != nil && !profile.Demo
	if shared && cfg.failed {
		send(w, 503, map[string]string{"error": "Проверьте настройки общего доступа к производству и перезапустите сервер"})
		return
	}
	if shared && cfg.URL != "" {
		if err := cfg.forward(w, r); err != nil {
			send(w, 502, map[string]string{"error": "Сервер производства недоступен. Проверьте подключение"})
		}
		return
	}
	productionRequest(w, r, a.s, productionUser{Name: profile.Name}, profile.Demo, shared)
}

func productionRequest(w http.ResponseWriter, r *http.Request, s *application.Service, user productionUser, demo, shared bool) {
	var change *application.ProductionChange
	switch r.Method {
	case "GET":
		if id := r.URL.Query().Get("file"); id != "" {
			file, err := s.ProductionFile(r.Context(), demo, id)
			if err != nil {
				respond(w, nil, err)
				return
			}
			w.Header().Set("Content-Type", file.Type)
			w.Header().Set("X-Content-Type-Options", "nosniff")
			w.Header().Set("Content-Disposition", mime.FormatMediaType("inline", map[string]string{"filename": file.Name}))
			http.ServeContent(w, r, file.Name, time.Time{}, bytes.NewReader(file.Content))
			return
		}
	case "POST":
		if user.ReadOnly {
			send(w, 403, map[string]string{"error": "Доступно только чтение"})
			return
		}
		change = &application.ProductionChange{}
		if strings.HasPrefix(r.Header.Get("Content-Type"), "multipart/form-data") {
			if !productionMultipart(w, r, change) {
				return
			}
		} else if !decode(w, r, change) {
			return
		}
	default:
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	board, err := s.Production(r.Context(), demo, user.Name, change)
	if errors.Is(err, application.ErrConflict) || errors.Is(err, domain.ErrRevision) {
		send(w, 409, map[string]string{"error": "Производство обновилось. Проверьте изменения перед повторным сохранением"})
		return
	}
	if err != nil {
		respond(w, nil, err)
		return
	}
	result := productionResponse{Board: &board, Shared: shared, ReadOnly: user.ReadOnly, Demo: demo}
	if change == nil && board.Revision != "" && r.URL.Query().Get("revision") == board.Revision {
		result.Board = nil
	}
	send(w, 200, result)
}

var productionHTTP = &http.Client{Timeout: 90 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}

func (cfg *ProductionSharing) forward(w http.ResponseWriter, r *http.Request) error {
	target := strings.TrimRight(cfg.URL, "/") + "/api/production"
	file := r.URL.Query().Get("file")
	if file != "" && r.Method == "GET" {
		target += "?file=" + url.QueryEscape(file)
	} else if rev := r.URL.Query().Get("revision"); rev != "" {
		target += "?revision=" + url.QueryEscape(rev)
	}
	req, err := http.NewRequestWithContext(r.Context(), r.Method, target, http.MaxBytesReader(w, r.Body, productionBodyLimit))
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+cfg.Token)
	req.Header.Set("Content-Type", r.Header.Get("Content-Type"))
	if file != "" && r.Method == "GET" {
		req.Header.Set("Range", r.Header.Get("Range"))
	}
	res, err := productionHTTP.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if file != "" && r.Method == "GET" && (res.StatusCode == 200 || res.StatusCode == 206) && productionMediaType(res.Header.Get("Content-Type")) {
		for _, k := range []string{"Content-Type", "Content-Disposition", "Content-Length", "Accept-Ranges", "Content-Range"} {
			if v := res.Header.Get(k); v != "" {
				w.Header().Set(k, v)
			}
		}
		w.WriteHeader(res.StatusCode)
		_, _ = io.Copy(w, res.Body)
		return nil
	}
	if !strings.HasPrefix(res.Header.Get("Content-Type"), "application/json") || res.StatusCode >= 300 && res.StatusCode < 400 {
		return errors.New("invalid production response")
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(res.StatusCode)
	_, _ = io.Copy(w, res.Body)
	return nil
}
