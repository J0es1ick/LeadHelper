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

func TestJiraServerAllProjectsPagination(t *testing.T) {
	calls := 0
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		if r.URL.Path != "/rest/api/2/search" || r.Header.Get("Authorization") != "Bearer secret" {
			t.Error("wrong Jira Server request")
		}
		var q map[string]any
		json.NewDecoder(r.Body).Decode(&q)
		if strings.Contains(q["jql"].(string), "project") {
			t.Error("projects unexpectedly restricted")
		}
		if calls == 1 {
			fmt.Fprint(w, `{"total":2,"issues":[{"key":"ONE-1","fields":{"summary":"First","assignee":{"key":"user1","displayName":"Name"}}}]}`)
		} else {
			if q["startAt"] != float64(1) {
				t.Error("server page cursor missing")
			}
			fmt.Fprint(w, `{"total":2,"issues":[{"key":"TWO-1","fields":{"summary":"Second"}}]}`)
		}
	}))
	defer srv.Close()
	j := &Jira{URL: srv.URL, Mode: "server", Scope: "jql", JQL: "assignee is not EMPTY", Token: "secret", Client: srv.Client()}
	tasks, members, e := j.FetchTasks(context.Background())
	if e != nil || len(tasks) != 2 || len(members) != 1 || members[0].ID != "jira-user1" {
		t.Fatal("Server pagination/mapping failed", e)
	}
}
func TestBitrixCalendarTimezoneRepeatsAndDeclined(t *testing.T) {
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case strings.Contains(r.URL.Path, "profile"):
			fmt.Fprint(w, `{"result":{"ID":"7","TIME_ZONE":"Europe/Moscow"}}`)
		case strings.Contains(r.URL.Path, "accessibility"):
			fmt.Fprint(w, `{"result":{"7":[{"ID":"1","NAME":"Meeting","DATE_FROM":"07.11.2026 10:00:00","DATE_TO":"07.11.2026 11:00:00","TZ_FROM":"Europe/Moscow","TZ_TO":"Europe/Moscow","DATE_FROM_TS_UTC":"1","ACCESSIBILITY":"busy"},{"ID":"1","NAME":"Meeting repeated","DATE_FROM":"08.11.2026 10:00:00","DATE_TO":"08.11.2026 11:00:00","ACCESSIBILITY":"busy"},{"ID":"2","NAME":"Declined","DATE_FROM":"07.11.2026 12:00:00","DATE_TO":"07.11.2026 13:00:00"},{"ID":"3","NAME":"Day off","DATE_FROM":"11/07/2026 12:00:00 am","DATE_TO":"11/07/2026 11:59:59 pm","DT_SKIP_TIME":"Y","ACCESSIBILITY":"absent"}]}}`)
		case strings.Contains(r.URL.Path, "event.get"):
			fmt.Fprint(w, `{"result":[{"ID":"1","LOCATION":"Room","MEETING_STATUS":"Y"},{"ID":"2","MEETING_STATUS":"N"}]}`)
		default:
			t.Error("unexpected method")
		}
	}))
	defer srv.Close()
	b := &Bitrix{Webhook: srv.URL + "/rest/7/secret/", Client: srv.Client()}
	page, e := b.Calendar(context.Background(), "2026-11-07", "2026-11-09")
	if e != nil {
		t.Fatal(e)
	}
	if len(page.Events) != 3 {
		t.Fatalf("expected repeats and all day, got %d", len(page.Events))
	}
	var meeting, allDay domain.CalendarEvent
	for _, v := range page.Events {
		if v.AllDay {
			allDay = v
		} else if v.Title == "Meeting" {
			meeting = v
		}
	}
	if meeting.Start.UTC().Hour() != 7 || meeting.Location != "Room" || allDay.End.Sub(allDay.Start).Hours() != 24 {
		t.Fatal("timezone/all-day mapping is incorrect")
	}
}
func TestConfluenceSearchEscapingAndPagination(t *testing.T) {
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer secret" {
			t.Error("missing PAT")
		}
		q := r.URL.Query()
		if q.Get("start") != "25" || q.Get("limit") != "25" || !strings.Contains(q.Get("cql"), `text~"quote\" OR type=attachment"`) {
			t.Error("CQL not escaped or page missing")
		}
		fmt.Fprint(w, `{"results":[{"id":"42","title":"Doc","space":{"name":"Team"},"_links":{"webui":"/pages/viewpage.action?pageId=42"}}],"_links":{"next":"https://evil.example/secret"}}`)
	}))
	defer srv.Close()
	c := &Confluence{URL: srv.URL, Token: "secret", Client: srv.Client()}
	p, e := c.Browse(context.Background(), domain.RemoteQuery{Kind: "pages", Cursor: "25", Search: `quote" OR type=attachment`})
	if e != nil || len(p.Items) != 1 || p.Next != "26" || !strings.HasPrefix(p.Items[0].URL, srv.URL) {
		t.Fatal("invalid Confluence paging", e)
	}
}

func TestConfluenceConnectAndBrowseDataCenter(t *testing.T) {
	ctx := context.Background()
	const contentID = "9007199254740993"
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer test-pat" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/wiki/rest/api/space":
			if limit := r.URL.Query().Get("limit"); limit != "1" && limit != "25" {
				t.Errorf("unexpected space limit %q", limit)
			}
			fmt.Fprint(w, `{"results":[{"id":786433,"key":"TEAM","name":"Team"}]}`)
		case "/wiki/rest/api/content/search":
			fmt.Fprint(w, `{"results":[{"id":9007199254740993,"title":"Notes"}]}`)
		case "/wiki/rest/api/content/" + contentID:
			fmt.Fprint(w, `{"id":"9007199254740993","title":"Notes","body":{"view":{"value":"<p>Details</p>"}}}`)
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()
	saved := false
	h, _ := NewHub(nil, nil, func([]byte) error { saved = true; return nil })
	h.Client = srv.Client()
	config := domain.IntegrationConfig{URL: srv.URL + "/wiki", Token: "test-pat"}
	if err := h.Configure(ctx, "confluence", config); err != nil || !saved {
		t.Fatalf("connect with numeric space ID: %v", err)
	}
	for _, tc := range []struct{ kind, queryID, wantID string }{
		{"spaces", "", "TEAM"}, {"pages", "TEAM", contentID}, {"page", contentID, contentID},
	} {
		p, err := h.confluence().Browse(ctx, domain.RemoteQuery{Kind: tc.kind, ID: tc.queryID})
		if err != nil || len(p.Items) != 1 || p.Items[0].ID != tc.wantID {
			t.Fatalf("%s: unexpected page %+v, error %v", tc.kind, p, err)
		}
	}
}

func TestConfluenceRejectsUnexpectedConnectionResponse(t *testing.T) {
	for _, tc := range []struct{ kind, content, want string }{
		{"text/html", "<html>Sign in</html>", "веб-страницу"},
		{"application/json", `{"error":"access denied"}`, "без списка результатов"},
		{"application/json", `{"results":[{"id":{}}]}`, "Формат ответа"},
	} {
		t.Run(tc.want, func(t *testing.T) {
			srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.Header().Set("Content-Type", tc.kind)
				fmt.Fprint(w, tc.content)
			}))
			defer srv.Close()
			h, _ := NewHub(nil, nil, func([]byte) error { t.Fatal("unexpected save"); return nil })
			h.Client = srv.Client()
			err := h.Configure(context.Background(), "confluence", domain.IntegrationConfig{URL: srv.URL, Token: "test-pat"})
			if err == nil || !strings.Contains(err.Error(), tc.want) {
				t.Fatalf("unexpected diagnostic: %v", err)
			}
		})
	}
}

func TestConfluenceSpaceTreeAndArticle(t *testing.T) {
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/wiki/rest/api/space/TEAM":
			fmt.Fprint(w, `{"key":"TEAM","name":"Team","homepage":{"id":123}}`)
		case "/wiki/rest/api/content/123/child/page":
			if r.URL.Query().Get("start") != "5" {
				t.Error("missing children cursor")
			}
			fmt.Fprint(w, `{"results":[{"id":"456","title":"Guide","childTypes":{"page":{"value":false}}}],"_links":{"next":"/next"}}`)
		case "/wiki/rest/api/content/456":
			fmt.Fprint(w, `{"id":"456","title":"Guide","space":{"key":"TEAM","name":"Team"},"ancestors":[{"id":123,"title":"Home"}],"_links":{"webui":"/display/TEAM/Guide"},"body":{"view":{"value":"<div class='columnLayout two-equal'><div class='cell'><a data-linked-resource-id='789' data-linked-resource-type='page' href='/wiki/display/TEAM/Related'>Related</a></div></div>"}}}`)
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()
	c := Confluence{URL: srv.URL + "/wiki", Token: "test", Client: srv.Client()}
	get := func(kind, id, cursor string) domain.RemotePage {
		t.Helper()
		p, err := c.Browse(context.Background(), domain.RemoteQuery{Kind: kind, ID: id, Cursor: cursor})
		if err != nil || len(p.Items) != 1 {
			t.Fatalf("%s: unexpected result: %v", kind, err)
		}
		return p
	}
	if get("space", "TEAM", "").Items[0].HomepageID != "123" {
		t.Fatal("lost homepage")
	}
	child := get("children", "123", "5")
	if child.Next != "6" || child.Items[0].ID != "456" || child.Items[0].HasChildren == nil || *child.Items[0].HasChildren {
		t.Fatal("lost child metadata")
	}
	doc := get("page", "456", "").Items[0]
	if len(doc.Ancestors) != 1 || doc.Ancestors[0].ID != "123" || doc.Parent != "TEAM" || doc.URL != srv.URL+"/wiki/display/TEAM/Guide" || !strings.Contains(doc.HTML, `data-wiki-page="789"`) || !strings.Contains(doc.HTML, `wiki-columnLayout wiki-two-equal`) {
		t.Fatal("lost article structure")
	}
}
func TestHubDoesNotExposeOrForwardSavedSecretsToNewOrigin(t *testing.T) {
	saved := false
	h, _ := NewHub(map[string]domain.IntegrationConfig{"jira": {URL: "https://pm.example.test", Token: "private-token"}, "bitrix": {URL: "https://portal.example.test/rest/7/private-key/"}}, nil, func([]byte) error { saved = true; return nil })
	if c := h.PublicConfig("jira"); c.Token != "" {
		t.Fatal("token exposed")
	}
	if c := h.PublicConfig("bitrix"); strings.Contains(c.URL, "private-key") || strings.Contains(c.URL, "/rest/") {
		t.Fatal("webhook exposed")
	}
	if e := h.Configure(context.Background(), "jira", domain.IntegrationConfig{URL: "https://other.example.test"}); e == nil || saved {
		t.Fatal("retained token forwarded to new origin")
	}
}
