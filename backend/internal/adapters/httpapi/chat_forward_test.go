package httpapi

import (
	"context"
	"leadhelper/internal/adapters/storage"
	"leadhelper/internal/application"
	"leadhelper/internal/domain"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

type forwardSource struct {
	httpUploadSource
	calls int
}

func (s *forwardSource) ForwardChatMessages(_ context.Context, id string, f domain.ChatForward) (domain.ChatForwardResult, error) {
	s.calls++
	return domain.ChatForwardResult{Items: []domain.ChatForwardOutcome{{MessageID: f.Messages[0].MessageID, NewMessageID: "99"}}}, nil
}
func TestChatForwardRouteValidatesBeforeSending(t *testing.T) {
	seed := application.Seed(time.Now())
	seed.Settings.Demo = false
	seed.Settings.Modules["bitrix"] = true
	repo, e := storage.Open(filepath.Join(t.TempDir(), "db.json"), seed)
	if e != nil {
		t.Fatal(e)
	}
	source := &forwardSource{}
	handler := New(application.New(repo, nil, nil).WithWorkspace(source, nil, nil), t.TempDir())
	message := `{"messageId":"81","requestId":"11111111-1111-4111-8111-111111111111"}`
	valid := `{"accountId":"qa-account","messages":[` + message + `]}`
	for _, tc := range []struct {
		body string
		code int
	}{
		{valid, 200},
		{strings.Replace(valid, "qa-account", "other", 1), 400},
		{strings.Replace(valid, `"81"`, `"0"`, 1), 400},
		{strings.Replace(valid, `"81"`, `"9007199254740992"`, 1), 400},
		{strings.Replace(valid, "11111111-1111-4111-8111-111111111111", "bad", 1), 400},
		{`{"accountId":"qa-account","messages":[]}`, 400},
		{`{"accountId":"qa-account","messages":[` + message + `,` + message + `]}`, 400},
	} {
		r := httptest.NewRequest("POST", "http://localhost:8090/api/bitrix/chats/chat42/forward", strings.NewReader(tc.body))
		r.Header.Set("Content-Type", "application/json")
		r.Header.Set("X-LeadHelper", "1")
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, r)
		if w.Code != tc.code {
			t.Fatalf("%d want %d: %s", w.Code, tc.code, w.Body.String())
		}
	}
	if source.calls != 1 {
		t.Fatal(source.calls)
	}
}
