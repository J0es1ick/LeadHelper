package integrations

import (
	"context"
	"encoding/json"
	"fmt"
	"leadhelper/internal/domain"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"
)

func TestBitrixMentionsAndExactAcknowledgement(t *testing.T) {
	const anchors = `{"result":{"anchors":[{"chatId":42,"messageId":100,"type":"mention"},{"chatId":42,"messageId":101,"type":"reaction"},{"chatId":43,"messageId":102,"type":"mention"},{"chatId":42,"messageId":103,"type":"mention"},{"chatId":42,"messageId":100,"type":"mention"},{"chatId":42,"messageId":"bad","type":"mention"}]}}`
	var read []int64
	calls := 0
	fail := false
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		switch {
		case strings.HasSuffix(r.URL.Path, "/im.v2.Anchor.list.json"):
			fmt.Fprint(w, anchors)
		case strings.HasSuffix(r.URL.Path, "/im.dialog.get.json"):
			fmt.Fprint(w, `{"result":{"id":42}}`)
		case strings.HasSuffix(r.URL.Path, "/im.v2.Anchor.read.json"):
			var body struct {
				MessageIDs []int64 `json:"messageIds"`
			}
			if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
				t.Error(err)
			}
			read = body.MessageIDs
			fmt.Fprintf(w, `{"result":%t}`, !fail)
		default:
			t.Errorf("unexpected call %s", r.URL.Path)
		}
	}))
	defer srv.Close()
	b := &Bitrix{Webhook: srv.URL + "/rest/7/test/", Client: srv.Client()}
	ctx := context.Background()
	page, err := b.Browse(ctx, domain.RemoteQuery{Kind: "chat-mentions"})
	if err != nil || len(page.Items) != 3 || page.Items[0].ChatID != "42" || page.Items[0].MessageID != "100" || page.AccountID != b.AccountID() {
		t.Fatal(page, err)
	}
	// Only visible mentions in this dialog; reactions and other chats stay intact.
	if err = b.ReadChatMentions(ctx, "chat42", []string{"100", "101", "102", "100"}); err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(read, []int64{100}) {
		t.Fatal(read)
	}
	read = nil
	if err = b.ReadChatMentions(ctx, "9", []string{"103"}); err != nil || !reflect.DeepEqual(read, []int64{103}) {
		t.Fatal(read, err)
	}
	before := calls
	if err = b.ReadChatMentions(ctx, "chat42", []string{"-1"}); err == nil || calls != before {
		t.Fatal("invalid ID reached provider")
	}
	if err = b.ReadChatMentions(ctx, "chat42", make([]string, 101)); err == nil || calls != before {
		t.Fatal("unbounded acknowledgement")
	}
	fail = true
	if err = b.ReadChatMentions(ctx, "chat42", []string{"100"}); err == nil {
		t.Fatal("unconfirmed acknowledgement")
	}
}

func TestRecentMentionsArePersonalUnreadAndNotQuoted(t *testing.T) {
	for _, tt := range []struct {
		text, author string
		unread       int
		want         bool
	}{
		{"[USER=7]Me[/USER] привет", "8", 1, true},
		{"[USER=7 REPLACE]Me[/USER] привет", "8", 1, true},
		{"[USER=all]Все[/USER]", "8", 1, true},
		{"[USER=70]Другой[/USER]", "8", 1, false},
		{"[USER=7]Me[/USER]", "8", 0, false},
		{"[USER=7]Me[/USER]", "7", 1, false},
		{"[USER=7]Me[/USER] добавлен в чат", "0", 1, false},
		{"[QUOTE][USER=7]Me[/USER][/QUOTE] ответ", "8", 1, false},
		{"[CODE][USER=7]Me[/USER][/CODE]", "8", 1, false},
	} {
		row := map[string]any{"counter": float64(tt.unread), "last_id": float64(99), "message": map[string]any{"id": float64(100), "author_id": tt.author, "text": tt.text}}
		if got := len(recentMentions(row, "7")) > 0; got != tt.want {
			t.Errorf("%q: %v", tt.text, got)
		}
		row["last_id"] = float64(100)
		if len(recentMentions(row, "7")) != 0 {
			t.Error("read mention still marked")
		}
	}
}
