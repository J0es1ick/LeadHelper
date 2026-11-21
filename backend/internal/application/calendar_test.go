package application

import (
	"context"
	"leadhelper/internal/domain"
	"leadhelper/internal/ports"
	"testing"
)

type calendarFixture struct {
	ports.WorkspaceSource
	writes int
}

func (p *calendarFixture) Configured() bool  { return true }
func (p *calendarFixture) AccountID() string { return "account" }
func (p *calendarFixture) CalendarDetail(context.Context, string) (domain.CalendarDetail, error) {
	return domain.CalendarDetail{}, nil
}
func (p *calendarFixture) RespondCalendar(context.Context, string, string) (domain.CalendarDetail, error) {
	p.writes++
	return domain.CalendarDetail{}, nil
}
func TestCalendarResponseGuards(t *testing.T) {
	s, r := personalFixture(t)
	provider := &calendarFixture{}
	s.bitrix = provider
	ctx := context.Background()
	for _, tc := range []struct{ id, account, status string }{
		{"7", "old-account", "Y"}, {"7", "", "Y"}, {"chat7", "account", "Y"}, {"7", "account", "H"},
	} {
		if _, err := s.RespondCalendar(ctx, tc.id, domain.CalendarResponse{AccountID: tc.account, Status: tc.status}); err == nil {
			t.Fatal("unsafe response accepted", tc)
		}
	}
	if provider.writes != 0 {
		t.Fatal("invalid requests reached provider")
	}
	if _, err := s.RespondCalendar(ctx, "7", domain.CalendarResponse{AccountID: "account", Status: "Y"}); err != nil {
		t.Fatal(err)
	}
	if provider.writes != 1 {
		t.Fatal("valid response not forwarded")
	}
	if err := r.UpdateCore(ctx, func(st *domain.State) error { st.Settings.Demo = true; return nil }); err != nil {
		t.Fatal(err)
	}
	if _, err := s.RespondCalendar(ctx, "7", domain.CalendarResponse{AccountID: "account", Status: "N"}); err == nil {
		t.Fatal("demo sent RSVP")
	}
	if provider.writes != 1 {
		t.Fatal("demo reached provider")
	}
}
