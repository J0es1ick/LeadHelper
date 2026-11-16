package application

import (
	"context"
	"errors"
	"leadhelper/internal/domain"
	"testing"
)

type counterWorkspace struct {
	readableWorkspace
	counters   domain.ChatCounters
	counterErr error
}

func (p *counterWorkspace) ChatCounters(context.Context) (domain.ChatCounters, error) {
	return p.counters, p.counterErr
}

func TestChatCounterSyncAndConfirmedReads(t *testing.T) {
	s, r := fixture(t)
	ctx := context.Background()
	_ = r.Update(ctx, func(st *domain.State) error { st.Settings.Demo = false; return nil })
	p := &counterWorkspace{counters: domain.ChatCounters{AccountID: "bitrix-test", Unread: 14, Dialogs: map[string]int{"chat1": 4, "chat99": 10}}}
	p.page = domain.RemotePage{AccountID: "bitrix-test", Items: []domain.RemoteItem{{ID: "chat1", MessageID: "100", Unread: 4}}}
	s.bitrix = p
	check := func(want int) domain.State {
		t.Helper()
		st, e := s.WorkspaceState(ctx)
		if e != nil || st.BitrixCounters == nil || st.BitrixCounters.Unread != want || len(st.BitrixCounters.Dialogs) != 0 {
			t.Fatalf("counter want %d, got %+v, error %v", want, st.BitrixCounters, e)
		}
		return st
	}
	if _, e := s.Sync(ctx, "bitrix"); e != nil {
		t.Fatal(e)
	}
	if len(check(14).Notifications) != 0 {
		t.Fatal("baseline sent historical notifications")
	}
	// Three messages may arrive between polls: one popup must not mean one unread.
	p.page.Items[0].MessageID = "103"
	p.page.Items[0].Unread = 7
	p.counters.Unread = 17
	p.counters.Dialogs["chat1"] = 7
	if _, e := s.Sync(ctx, "bitrix"); e != nil {
		t.Fatal(e)
	}
	if len(check(17).Notifications) != 1 {
		t.Fatal("new notification missing")
	}
	if e := s.ReadNotifications(ctx, "all"); e != nil {
		t.Fatal(e)
	}
	check(17) // Dismissing an alert does not read its messages.
	p.readErr = errors.New("offline")
	if _, e := s.ReadChat(ctx, "chat1", "102", "bitrix-test"); e == nil {
		t.Fatal("failed read accepted")
	}
	check(17)
	p.readErr = nil
	if _, e := s.ReadChat(ctx, "chat1", "102", "bitrix-test"); e != nil {
		t.Fatal(e)
	}
	check(11) // Read acknowledgement leaves one unread in this dialog.
	if _, e := s.ReadChat(ctx, "chat1", "102", "bitrix-test"); e != nil {
		t.Fatal(e)
	}
	check(11) // A repeated acknowledgement cannot subtract twice.
	p.counterErr = errors.New("counter temporarily unavailable")
	p.page.Items[0].MessageID = "104"
	if _, e := s.Sync(ctx, "bitrix"); e != nil {
		t.Fatal(e)
	}
	if len(check(11).Notifications) != 2 {
		t.Fatal("counter failure suppressed a notification")
	}
	p.counterErr = nil
	p.counters.Unread = 0
	p.counters.Dialogs = map[string]int{}
	p.page.Items[0].Unread = 0
	if _, e := s.Sync(ctx, "bitrix"); e != nil {
		t.Fatal(e)
	}
	check(0) // Reading in Bitrix itself is reflected outside the chat view.
}

func TestChatCounterVisibilityIsAccountAndModeScoped(t *testing.T) {
	s, r := fixture(t)
	s.bitrix = &workspaceFixture{}
	ctx := context.Background()
	for _, scenario := range []string{"demo", "disabled", "old-account", "disconnected"} {
		t.Run(scenario, func(t *testing.T) {
			s.bitrix = &workspaceFixture{}
			if scenario == "disconnected" {
				s.bitrix = nil
			}
			_ = r.Update(ctx, func(st *domain.State) error {
				st.Settings.Demo = scenario == "demo"
				st.Settings.Modules["bitrix"] = scenario != "disabled"
				account := "bitrix-test"
				if scenario == "old-account" {
					account = "old"
				}
				st.BitrixCounters = &domain.ChatCounters{AccountID: account, Unread: 5}
				return nil
			})
			st, e := s.WorkspaceState(ctx)
			if e != nil || st.BitrixCounters != nil {
				t.Fatal(st.BitrixCounters, e)
			}
		})
	}
}
