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

func TestBitrixNativeForwardPreservesUUIDsAndPartialOutcomes(t *testing.T) {
	const first = "11111111-1111-4111-8111-111111111111"
	const second = "22222222-2222-4222-8222-222222222222"
	var calls int
	response := fmt.Sprintf(`{"result":{"id":null,"uuidMap":{"%s":900},"failureMap":{"%s":"ACCESS_DENIED"}}}`, first, second)
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		if !strings.HasSuffix(r.URL.Path, "/im.v2.Chat.Message.send.json") {
			t.Error(r.URL.Path)
		}
		var body map[string]any
		if e := json.NewDecoder(r.Body).Decode(&body); e != nil {
			t.Fatal(e)
		}
		ids := obj(obj(body["fields"])["forwardIds"])
		if body["dialogId"] != "chat42" || ids[first] != float64(81) || ids[second] != float64(82) || len(body) != 2 {
			t.Error(body)
		}
		fmt.Fprint(w, response)
	}))
	defer srv.Close()
	b := &Bitrix{Webhook: srv.URL + "/rest/7/test/", Client: srv.Client()}
	f := domain.ChatForward{AccountID: b.AccountID(), Messages: []domain.ChatForwardMessage{{MessageID: "81", RequestID: first}, {MessageID: "82", RequestID: second}}}
	for i := 0; i < 2; i++ {
		result, e := b.ForwardChatMessages(context.Background(), "chat42", f)
		if e != nil || len(result.Items) != 2 || result.Items[0].NewMessageID != "900" || result.Items[1].Error == "" || result.Items[1].NewMessageID != "" {
			t.Fatal(result, e)
		}
	}
	response = `{"result":{"uuidMap":[],"failureMap":[]}}`
	result, e := b.ForwardChatMessages(context.Background(), "chat42", f)
	if e != nil || !result.Items[0].Uncertain || !result.Items[1].Uncertain {
		t.Fatal(result, e)
	}
	response = `{"error":"ERROR_METHOD_NOT_FOUND"}`
	if _, e = b.ForwardChatMessages(context.Background(), "chat42", f); e == nil {
		t.Fatal("unsupported native forwarding silently accepted")
	}
	if calls != 4 {
		t.Fatal("mutation retried automatically", calls)
	}
	f.AccountID = "other"
	if _, e = b.ForwardChatMessages(context.Background(), "chat42", f); e == nil || calls != 4 {
		t.Fatal("changed account accepted")
	}
}

func TestBitrixForwardTargetsArePagedAndReceiptsExcludeSelf(t *testing.T) {
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var body map[string]any
		_ = json.NewDecoder(r.Body).Decode(&body)
		switch {
		case strings.HasSuffix(r.URL.Path, "/im.search.chat.list.json"):
			if body["LIMIT"] != float64(25) || body["OFFSET"] != float64(25) || body["FIND"] != "Команда" {
				t.Error(body)
			}
			fmt.Fprint(w, `{"result":[{"id":42,"name":"Команда"}],"next":50}`)
		case strings.HasSuffix(r.URL.Path, "/im.search.user.list.json"):
			fmt.Fprint(w, `{"result":[{"id":9,"name":"Анна"}]}`)
		case strings.HasSuffix(r.URL.Path, "/im.dialog.get.json"):
			fmt.Fprint(w, `{"result":{"last_id":999,"readed_list":[{"user_id":7,"message_id":999},{"user_id":9,"user_name":"Анна","message_id":82},{"user_id":0,"message_id":99},{"user_id":10,"message_id":"invalid"}]}}`)
		default:
			t.Error(r.URL.Path)
		}
	}))
	defer srv.Close()
	b := &Bitrix{Webhook: srv.URL + "/rest/7/test/", Client: srv.Client()}
	page, e := b.Browse(context.Background(), domain.RemoteQuery{Kind: "chat-targets", Search: "Команда", Cursor: "25"})
	if e != nil || len(page.Items) != 2 || page.Items[0].ID != "chat42" || page.Items[1].ID != "9" || page.Next != "50" {
		t.Fatal(page, e)
	}
	page, e = b.Browse(context.Background(), domain.RemoteQuery{Kind: "chat-receipts", ID: "chat42"})
	if e != nil || len(page.Items) != 1 || page.Items[0].ID != "9" || page.Items[0].MessageID != "82" {
		t.Fatal(page, e)
	}
}

func TestBitrixPortalSearchAcceptsKeyedAndWrappedUsers(t *testing.T) {
	for _, result := range []string{
		`[{"id":900,"name":"Outside recent chats","work_position":"Developer"}]`,
		`{"900":{"id":900,"name":"Outside recent chats","work_position":"Developer"}}`,
		`{"users":{"900":{"name":"Outside recent chats","work_position":"Developer"}}}`,
	} {
		t.Run(result[:min(15, len(result))], func(t *testing.T) {
			calls := 0
			srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				calls++
				var args map[string]any
				_ = json.NewDecoder(r.Body).Decode(&args)
				if args["FIND"] != "Developer" || args["OFFSET"] != float64(0) {
					t.Error(args)
				}
				switch {
				case strings.Contains(r.URL.Path, "im.search.chat.list"):
					fmt.Fprint(w, `{"result":[{"id":42,"name":"Project group"}]}`)
				case strings.Contains(r.URL.Path, "im.search.user.list"):
					fmt.Fprintf(w, `{"result":%s}`, result)
				default:
					t.Error("search fell back to recent chats", r.URL.Path)
				}
			}))
			defer srv.Close()
			b := &Bitrix{Webhook: srv.URL + "/rest/7/test/", Client: srv.Client()}
			page, err := b.Browse(context.Background(), domain.RemoteQuery{Kind: "chat-targets", Search: "Developer"})
			if err != nil || calls != 2 || len(page.Items) != 2 || page.Items[1].ID != "900" || page.Items[1].Text != "Developer" || !strings.Contains(page.Items[1].URL, "IM_DIALOG=900") {
				t.Fatal(page, err, calls)
			}
		})
	}
	for _, raw := range []string{`false`, `{"unexpected":"value"}`, `{"900":false}`} {
		if _, err := bitrixSearchRows(json.RawMessage(raw), 0); err == nil {
			t.Fatal("malformed search accepted", raw)
		}
	}
}
