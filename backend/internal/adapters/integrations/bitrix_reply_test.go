package integrations

import (
	"context"
	"encoding/json"
	"fmt"
	"leadhelper/internal/domain"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestBitrixNativeReplyAndConfirmation(t *testing.T) {
	var calls int
	var args map[string]any
	response := `{"result":1234}`
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		if !strings.HasSuffix(r.URL.Path, "/im.message.add.json") {
			t.Error(r.URL.Path)
		}
		args = nil
		_ = json.NewDecoder(r.Body).Decode(&args)
		fmt.Fprint(w, response)
	}))
	defer srv.Close()
	b := &Bitrix{Webhook: srv.URL + "/rest/7/test/", Client: srv.Client()}
	message := domain.ChatMessage{Text: "Ответ\nНовая строка", ReplyToID: "81", AccountID: b.AccountID()}
	if err := b.SendChatMessage(context.Background(), "chat42", message); err != nil {
		t.Fatal(err)
	}
	if args["REPLY_ID"] != float64(81) || args["MESSAGE"] != message.Text || args["DIALOG_ID"] != "chat42" || calls != 1 {
		t.Fatal(args, calls)
	}
	if err := b.SendChat(context.Background(), "9", "Обычное сообщение"); err != nil {
		t.Fatal(err)
	}
	if _, ok := args["REPLY_ID"]; ok {
		t.Fatal("reply leaked into ordinary send")
	}
	for _, id := range []string{"0", "-1", "1.5", "chat12", "01", "+1", "9007199254740992"} {
		message.ReplyToID = id
		if b.SendChatMessage(context.Background(), "chat42", message) == nil {
			t.Fatal("invalid reply accepted", id)
		}
	}
	message.ReplyToID = "81"
	message.AccountID = "another-account"
	if b.SendChatMessage(context.Background(), "chat42", message) == nil || calls != 2 {
		t.Fatal("invalid request contacted provider", calls)
	}
	message.AccountID = b.AccountID()
	for _, result := range []string{`{"result":false}`, `{"error":"ACCESS_ERROR"}`} {
		response = result
		before := calls
		if b.SendChatMessage(context.Background(), "chat42", message) == nil || calls != before+1 {
			t.Fatal("failed send accepted or retried", calls)
		}
	}
}

func TestBitrixReplyReferencesFromMessageParameters(t *testing.T) {
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprint(w, `{"result":{"messages":[{"id":82,"author_id":7,"text":"Ответ","params":{"REPLY_ID":["81"]}},{"id":83,"author_id":7,"text":"Ещё ответ","params":{"REPLY_ID":81}},{"id":84,"text":"Неверная ссылка","params":{"REPLY_ID":"javascript:1"}}],"users":[{"id":7,"name":"Тест"}]}}`)
	}))
	defer srv.Close()
	b := &Bitrix{Webhook: srv.URL + "/rest/7/test/", Client: srv.Client()}
	page, err := b.Browse(context.Background(), domain.RemoteQuery{Kind: "messages", ID: "chat42"})
	if err != nil {
		t.Fatal(err)
	}
	for _, message := range page.Items {
		if message.ID == "84" {
			if message.ReplyTo != nil {
				t.Fatal("bad reply reference")
			}
			continue
		}
		if message.ReplyTo == nil || message.ReplyTo.MessageID != "81" || message.ReplyTo.DialogID != "chat42" || !strings.Contains(message.ReplyTo.URL, "IM_MESSAGE=81") {
			t.Fatal(message)
		}
	}
}
