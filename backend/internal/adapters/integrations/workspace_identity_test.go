package integrations

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestEmployeeTeamScopeKeepsDepartmentHeads(t *testing.T) {
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var q map[string]any
		_ = json.NewDecoder(r.Body).Decode(&q)
		switch {
		case strings.Contains(r.URL.Path, "profile"):
			fmt.Fprint(w, `{"result":{"ID":"12","NAME":"Analyst"}}`)
		case strings.Contains(r.URL.Path, "department.get"):
			fmt.Fprint(w, `{"result":[{"ID":"1","NAME":"Company","UF_HEAD":"1"},{"ID":"2","NAME":"Analysis","PARENT":"1","UF_HEAD":"7"},{"ID":"3","NAME":"Systems","PARENT":"2","UF_HEAD":"8"},{"ID":"4","NAME":"Other","PARENT":"1","UF_HEAD":"9"}]}`)
		case strings.Contains(r.URL.Path, "user.get"):
			if str(obj(q["FILTER"])["ID"]) == "12" {
				fmt.Fprint(w, `{"result":[{"ID":"12","NAME":"Analyst","EMAIL":"analyst@example.test","WORK_POSITION":"Системный аналитик","ACTIVE":true,"UF_DEPARTMENT":[2]}]}`)
			} else if obj(q["FILTER"])["UF_DEPARTMENT"] != nil {
				fmt.Fprint(w, `{"result":[{"ID":"7","NAME":"Lead","ACTIVE":true,"UF_DEPARTMENT":[2]},{"ID":"8","NAME":"Nested lead","ACTIVE":true,"UF_DEPARTMENT":[3]},{"ID":"12","NAME":"Self","ACTIVE":true,"UF_DEPARTMENT":[2]},{"ID":"13","NAME":"Employee","ACTIVE":true,"UF_DEPARTMENT":[3]},{"ID":"14","NAME":"Outside","ACTIVE":true,"UF_DEPARTMENT":[4]}]}`)
			} else {
				fmt.Fprint(w, `{"result":[]}`)
			}
		default:
			t.Error("unexpected method", r.URL.Path)
		}
	}))
	defer srv.Close()
	b := &Bitrix{Webhook: srv.URL + "/rest/12/secret/", Client: srv.Client()}
	snapshot, e := b.FetchTeam(context.Background())
	if e != nil || snapshot.Self == nil || snapshot.Self.IsLead || snapshot.Self.Role != "Системный аналитик" || len(snapshot.Roots) != 1 || snapshot.Roots[0].HeadID != "7" || len(snapshot.Departments) != 2 || len(snapshot.Members) != 3 {
		t.Fatal(snapshot, e)
	}
	heads := 0
	for _, m := range snapshot.Members {
		if m.IsLead {
			heads++
		}
		if m.ID == "12" || m.ID == "14" {
			t.Fatal("incorrect member", m)
		}
	}
	if heads != 2 {
		t.Fatal("nested leaders not marked", heads)
	}
}

func TestJiraCurrentUserServerAndCloud(t *testing.T) {
	for _, cloud := range []bool{false, true} {
		srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if cloud {
				if r.URL.Path != "/rest/api/3/myself" {
					t.Error(r.URL.Path)
				}
				fmt.Fprint(w, `{"accountId":"cloud-id","displayName":"Owner","active":true,"accountType":"atlassian"}`)
			} else {
				if r.URL.Path != "/rest/api/2/myself" {
					t.Error(r.URL.Path)
				}
				fmt.Fprint(w, `{"key":"server-key","name":"owner","displayName":"Owner","active":true}`)
			}
		}))
		j := &Jira{URL: srv.URL, Token: "fixture", Client: srv.Client()}
		if cloud {
			j.Email = "owner@example.test"
			j.Mode = "cloud"
		}
		u, e := j.CurrentUser(context.Background())
		if e != nil || u.Name != "Owner" || u.ID == "" || u.Login == "" {
			t.Fatal(u, e)
		}
		srv.Close()
	}
}
