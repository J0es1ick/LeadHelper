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

type replySource struct {
	httpUploadSource
	message domain.ChatMessage
	dialog  string
	sends   int
}

func (s *replySource) SendChatMessage(_ context.Context, dialog string, message domain.ChatMessage) error {
	s.message = message
	s.dialog = dialog
	s.sends++
	return nil
}
func TestChatReplyRoutePreservesTargetAndChecksAccount(t *testing.T) {
	seed := application.Seed(time.Now())
	seed.Settings.Demo = false
	seed.Settings.Modules["bitrix"] = true
	repo, e := storage.Open(filepath.Join(t.TempDir(), "db.json"), seed)
	if e != nil {
		t.Fatal(e)
	}
	source := &replySource{}
	service := application.New(repo, nil, nil).WithWorkspace(source, nil, nil)
	handler := New(service, t.TempDir())
	for _, tc := range []struct {
		body string
		code int
	}{
		{`{"text":"Ответ\nНовая строка","replyToId":"81","accountId":"qa-account"}`, 200},
		{`{"text":"Ответ","replyToId":"0","accountId":"qa-account"}`, 400},
		{`{"text":"Ответ","replyToId":"81","accountId":"changed"}`, 400},
		{`{"text":" ","replyToId":"81"}`, 400},
		{`{"text":"Ответ","replyToId":81}`, 400},
	} {
		r := httptest.NewRequest("POST", "http://localhost:8090/api/bitrix/chats/chat42/messages", strings.NewReader(tc.body))
		r.Header.Set("Content-Type", "application/json")
		r.Header.Set("X-LeadHelper", "1")
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, r)
		if w.Code != tc.code {
			t.Fatalf("code %d want %d: %s", w.Code, tc.code, w.Body.String())
		}
	}
	if source.sends != 1 || source.message.ReplyToID != "81" || source.message.Text != "Ответ\nНовая строка" || source.dialog != "chat42" {
		t.Fatal(source)
	}
	legacy := application.New(repo, nil, nil).WithWorkspace(&httpUploadSource{}, nil, nil)
	if legacy.SendChatMessage(context.Background(), "chat42", domain.ChatMessage{Text: "Ответ", ReplyToID: "81"}) == nil {
		t.Fatal("reply silently lost on legacy provider")
	}
}
