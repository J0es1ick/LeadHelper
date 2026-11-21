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

func TestCalendarDetailsAndVerifiedResponse(t *testing.T) {
	for _, test := range []struct {
		name, initial           string
		noChange, statusFailure bool
		wantError               bool
		wantWrites              int
	}{
		{name: "accept", initial: "Q", wantWrites: 1},
		{name: "already accepted", initial: "Y"},
		{name: "organizer", initial: "H", wantError: true},
		{name: "not participant", initial: "", wantError: true},
		{name: "provider silently ignores change", initial: "Q", noChange: true, wantError: true, wantWrites: 1},
		{name: "status check fails", initial: "Q", statusFailure: true, wantError: true, wantWrites: 1},
	} {
		t.Run(test.name, func(t *testing.T) {
			status, writes := test.initial, 0
			srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				var args map[string]any
				if err := json.NewDecoder(r.Body).Decode(&args); err != nil {
					t.Error(err)
				}
				switch {
				case strings.Contains(r.URL.Path, "event.getbyid"):
					if args["id"] != "123" {
						t.Errorf("wrong event: %#v", args)
					}
					fmt.Fprint(w, `{"result":{"ID":"123","NAME":"Weekly call","DATE_FROM":"19.11.2026 10:00:00","DATE_TO":"19.11.2026 11:00:00","TZ_FROM":"Europe/Moscow","IS_MEETING":true,"MEETING_STATUS":"H","MEETING_HOST":"9","RRULE":{"FREQ":"WEEKLY"},"DESCRIPTION":"Join https://example.test/call","ATTENDEE_LIST":[{"id":7,"status":"Q"},{"id":9,"status":"H"}]}}`)
				case strings.Contains(r.URL.Path, "profile"):
					fmt.Fprint(w, `{"result":{"ID":"7"}}`)
				case strings.Contains(r.URL.Path, "user.get"):
					fmt.Fprint(w, `{"result":[{"ID":"7","NAME":"User"},{"ID":"9","NAME":"Organizer"}]}`)
				case strings.Contains(r.URL.Path, "status.set"):
					if args["eventId"] != "123" || args["status"] != "Y" || len(args) != 2 {
						t.Errorf("wrong RSVP payload: %#v", args)
					}
					writes++
					if !test.noChange {
						status = "Y"
					}
					fmt.Fprint(w, `{"result":true}`)
				case strings.Contains(r.URL.Path, "status.get"):
					if args["eventId"] != "123" {
						t.Error("missing status event ID")
					}
					if test.statusFailure && writes > 0 {
						fmt.Fprint(w, `{"error":"ACCESS_DENIED"}`)
						return
					}
					if status == "" {
						fmt.Fprint(w, `{"result":null}`)
					} else {
						json.NewEncoder(w).Encode(map[string]any{"result": status})
					}
				default:
					t.Error("unexpected request", r.URL.Path)
				}
			}))
			defer srv.Close()
			b := &Bitrix{Webhook: srv.URL + "/rest/7/secret/", Client: srv.Client()}
			detail, err := b.CalendarDetail(context.Background(), "123")
			if err == nil && detail.URL != srv.URL+"/company/personal/user/7/calendar/?EVENT_ID=123" {
				t.Fatalf("incorrect portal event URL %q", detail.URL)
			}
			if err != nil || detail.Title != "Weekly call" || detail.Start.UTC().Hour() != 7 || !detail.Recurring || detail.Organizer != "Organizer" || len(detail.Attendees) != 2 || detail.Attendees[0].Name != "Вы" || detail.MeetingStatus != test.initial {
				t.Fatalf("bad detail: %+v %v", detail, err)
			}
			detail, err = b.RespondCalendar(context.Background(), "123", "Y")
			if (err != nil) != test.wantError {
				t.Fatalf("error=%v wantError=%v", err, test.wantError)
			}
			if writes != test.wantWrites {
				t.Fatalf("writes=%d want %d", writes, test.wantWrites)
			}
			if err == nil && (detail.MeetingStatus != "Y" || detail.Attendees[0].Status != "Y") {
				t.Fatal("confirmation not reflected", detail)
			}
		})
	}
}
