package integrations

import (
	"context"
	"encoding/json"
	"fmt"
	"leadhelper/internal/domain"
	"net/http"
	"net/http/httptest"
	"strconv"
	"testing"
)

func TestBitrixHistoryFollowsIDsThroughShortPagesAndUnreadOverflow(t *testing.T) {
	const base, total = 20000000, 137
	calls := 0
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		var args map[string]any
		_ = json.NewDecoder(r.Body).Decode(&args)
		if args["LIMIT"] != float64(50) {
			t.Error("unexpected page size", args["LIMIT"])
		}
		before := base + total + 1
		if value, ok := args["LAST_ID"].(float64); ok {
			before = int(value)
		}
		from := base + 1
		if calls > 1 && before-from > 7 {
			from = before - 7 // Short responses are not proof of exhausted history.
		}
		rows := []map[string]any{}
		for id := from; id < before; id++ {
			// Deliberately skew timestamps and reverse provider order. IDs must
			// define both the truncated window and its continuation boundary.
			rows = append(rows, map[string]any{"id": id, "date": fmt.Sprintf("2026-11-%02dT12:00:00Z", 1+(id%20)), "text": "Message", "author_id": 7})
		}
		if len(rows) > 0 {
			rows = append(rows, rows[0])
			if calls > 1 {
				rows = append(rows, map[string]any{"id": before, "text": "Repeated boundary"})
			}
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"result": map[string]any{"messages": rows}})
	}))
	defer srv.Close()
	b := &Bitrix{Webhook: srv.URL + "/rest/7/test/", Client: srv.Client()}
	cursor := ""
	seen := map[string]bool{}
	for pageNumber := 0; pageNumber < 30; pageNumber++ {
		page, err := b.Browse(context.Background(), domain.RemoteQuery{Kind: "messages", ID: "chat42", Cursor: cursor})
		if err != nil {
			t.Fatal(err)
		}
		if len(page.Items) > 50 {
			t.Fatal("unbounded page", len(page.Items))
		}
		previous := base + total + 1
		if cursor != "" {
			previous, _ = strconv.Atoi(cursor)
		}
		for _, message := range page.Items {
			id, _ := strconv.Atoi(message.ID)
			if id >= previous || seen[message.ID] {
				t.Fatal("repeated or skipped boundary", id, previous)
			}
			previous = id
			seen[message.ID] = true
		}
		if len(page.Items) == 0 {
			if page.Next != "" {
				t.Fatal("empty history has a continuation")
			}
			break
		}
		if page.Next != page.Items[len(page.Items)-1].ID {
			t.Fatal("missing continuation for short page", page.Next)
		}
		cursor = page.Next
	}
	if len(seen) != total || calls < 3 {
		t.Fatal("history incomplete", len(seen), calls)
	}
}

func TestBitrixHistoryRejectsNonProgressingAndInvalidBoundaries(t *testing.T) {
	calls := 0
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		fmt.Fprint(w, `{"result":{"messages":[{"id":20000001,"text":"Repeated"}]}}`)
	}))
	defer srv.Close()
	b := &Bitrix{Webhook: srv.URL + "/rest/7/test/", Client: srv.Client()}
	for _, cursor := range []string{"0", "-1", "01", "1.5", "9007199254740992", "invalid"} {
		if _, err := b.Browse(context.Background(), domain.RemoteQuery{Kind: "messages", ID: "chat42", Cursor: cursor}); err == nil {
			t.Fatal("invalid boundary accepted", cursor)
		}
	}
	if calls != 0 {
		t.Fatal("invalid cursors reached provider")
	}
	if _, err := b.Browse(context.Background(), domain.RemoteQuery{Kind: "messages", ID: "chat42", Cursor: "20000001"}); err == nil {
		t.Fatal("repeated page accepted as the end of history")
	}
}
