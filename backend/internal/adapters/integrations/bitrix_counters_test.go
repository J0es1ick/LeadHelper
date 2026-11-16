package integrations

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"
)

func TestBitrixCountersUseMessengerTotalAcrossAllDialogs(t *testing.T) {
	response := `{"result":{"TYPE":{"ALL":99,"NOTIFY":87,"MESSENGER":12},"CHAT":{"42":5},"CHAT_MUTED":{"77":50},"DIALOG":{"9":3},"LINES":{"43":4},"CHAT_UNREAD":[80]}}`
	calls := 0
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		if r.Method != "POST" || !strings.HasSuffix(r.URL.Path, "/im.counters.get.json") {
			t.Error("wrong counter request", r.URL.Path)
		}
		fmt.Fprint(w, response)
	}))
	defer srv.Close()
	b := &Bitrix{Webhook: srv.URL + "/rest/7/test/", Client: srv.Client()}
	got, e := b.ChatCounters(context.Background())
	if e != nil || got.AccountID != b.AccountID() || got.Unread != 12 || !reflect.DeepEqual(got.Dialogs, map[string]int{"chat42": 5, "9": 3, "chat43": 4}) || calls != 1 {
		t.Fatal(got, calls, e)
	}
	response = `{"result":{"TYPE":{"MESSENGER":0},"CHAT":[],"DIALOG":[],"LINES":[]}}`
	got, e = b.ChatCounters(context.Background())
	if e != nil || got.Unread != 0 || len(got.Dialogs) != 0 {
		t.Fatal("empty Bitrix arrays rejected", got, e)
	}
	for _, bad := range []string{`{"result":{}}`, `{"result":{"TYPE":{"MESSENGER":-1}}}`, `{"result":{"TYPE":{"MESSENGER":"oops"}}}`, `{"error":"ACCESS_DENIED"}`} {
		response = bad
		if _, e := b.ChatCounters(context.Background()); e == nil {
			t.Fatal("invalid counter treated as read", bad)
		}
	}
}
