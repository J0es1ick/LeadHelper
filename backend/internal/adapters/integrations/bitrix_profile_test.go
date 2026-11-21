package integrations

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"

	"leadhelper/internal/domain"
)

func TestBitrixProfileReadsOneUserAndLabelsPortalFields(t *testing.T) {
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var args map[string]any
		if err := json.NewDecoder(r.Body).Decode(&args); err != nil {
			t.Error(err)
		}
		switch r.URL.Path {
		case "/rest/7/secret/user.get.json":
			if str(obj(args["filter"])["ID"]) != "23" || !reflect.DeepEqual(args["select"], []any{"*", "UF_*"}) {
				t.Errorf("unexpected filter: %#v", args)
			}
			fmt.Fprint(w, `{"result":[{"ID":"23","NAME":"Анна","SECOND_NAME":"Ивановна","LAST_NAME":"Соколова","WORK_POSITION":"Аналитик","UF_DEPARTMENT":[3],"UF_SKILLS":["SQL","BPMN"],"UF_CUSTOM_EXPERTISE":["Проекты","Чаты"],"EMAIL":"qa@example.test","IS_ONLINE":false,"XML_ID":"private-sync-id","PERSONAL_WWW":false}]}`)
		case "/rest/7/secret/department.get.json":
			if args["ID"] != "3" {
				t.Error("wrong department")
			}
			fmt.Fprint(w, `{"result":[{"ID":"3","NAME":"Аналитика"}]}`)
		case "/rest/7/secret/user.fields.json":
			fmt.Fprint(w, `{"result":{"UF_CUSTOM_EXPERTISE":"Специализация"}}`)
		default:
			t.Error("unexpected request", r.URL.Path)
		}
	}))
	defer srv.Close()
	b := &Bitrix{Webhook: srv.URL + "/rest/7/secret/", Client: srv.Client()}
	p, err := b.UserProfile(context.Background(), "23")
	if err != nil || p.ID != "23" || p.Name != "Анна Ивановна Соколова" || p.Position != "Аналитик" || p.URL != srv.URL+"/company/personal/user/23/" || p.AccountID != b.AccountID() {
		t.Fatal(p, err)
	}
	fields := map[string][]string{}
	for _, f := range p.Fields {
		fields[f.Label] = f.Values
	}
	want := map[string][]string{"Подразделения": {"Аналитика"}, "Навыки": {"SQL", "BPMN"}, "Специализация": {"Проекты", "Чаты"}, "Почта": {"qa@example.test"}, "Сейчас в сети": {"Нет"}}
	if !reflect.DeepEqual(fields, want) {
		t.Fatal(fields)
	}
	if _, err := b.UserProfile(context.Background(), "chat23"); err == nil {
		t.Fatal("group treated as employee")
	}
}

func TestProfileIdentityIsIndependentOfMessageIdentity(t *testing.T) {
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !strings.HasSuffix(r.URL.Path, "/im.dialog.messages.get.json") {
			t.Error(r.URL.Path)
		}
		fmt.Fprint(w, `{"result":{"messages":[{"id":734,"author_id":23,"text":"Hello"},{"id":733,"author_id":0,"text":"System"}],"users":[{"id":23,"name":"Member"}]}}`)
	}))
	defer srv.Close()
	b := &Bitrix{Webhook: srv.URL + "/rest/7/secret/", Client: srv.Client()}
	p, err := b.Browse(context.Background(), domain.RemoteQuery{Kind: "messages", ID: "chat18"})
	if err != nil || len(p.Items) != 2 || p.Items[0].AuthorID != "23" || p.Items[1].AuthorID != "" {
		t.Fatal(p, err)
	}
}
