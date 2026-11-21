package storage

import (
	"context"
	"fmt"
	"leadhelper/internal/domain"
	"testing"
	"time"
)

func TestExpiredSnoozeCountsAndDemoIsolation(t *testing.T) {
	r := sqlFixture(t, nil)
	ctx := context.Background()
	past := time.Now().Add(-time.Second)
	future := time.Now().Add(time.Hour)
	for _, v := range []domain.ActionItem{{ID: "past", Title: "Вернуться", Status: "snoozed", RemindAt: &past}, {ID: "future", Title: "Позже", Status: "snoozed", RemindAt: &future}} {
		if _, e := r.SaveAction(ctx, false, v); e != nil {
			t.Fatal(e)
		}
	}
	page, e := r.ActionPage(ctx, false, domain.ActionQuery{Status: "open", Page: 1, Limit: 25})
	if e != nil || page.Total != 1 || page.Items[0].ID != "past" || page.Items[0].Status != "open" || page.Counts["snoozed"] != 1 {
		t.Fatal(page, e)
	}
	if e = r.DeleteAction(ctx, true, "past", 1); e == nil {
		t.Fatal("cross-demo deletion")
	}
}

func TestReminderBatchesDoNotStarveOlderActionsOrAcknowledgeChangedSchedule(t *testing.T) {
	r := sqlFixture(t, nil)
	ctx := context.Background()
	past := time.Now().UTC().Add(-time.Hour)
	for i := 0; i < 105; i++ {
		v := domain.ActionItem{ID: fmt.Sprintf("action-%03d", i), Title: "Follow up", Status: "waiting", RemindAt: &past}
		if _, e := r.SaveAction(ctx, false, v); e != nil {
			t.Fatal(e)
		}
	}
	batch, e := r.ActionReminders(ctx, false)
	if e != nil || len(batch) != 100 {
		t.Fatal(len(batch), e)
	}
	receipts := []domain.ActionReminderReceipt{}
	for _, v := range batch {
		receipts = append(receipts, domain.ActionReminderReceipt{ID: v.ID, RemindAt: *v.RemindAt})
	}
	if e = r.AcknowledgeActionReminders(ctx, true, receipts); e != nil {
		t.Fatal(e)
	}
	unchanged, e := r.ActionReminders(ctx, false)
	if e != nil || len(unchanged) != 100 {
		t.Fatal("ack crossed demo boundary", len(unchanged), e)
	}
	if e = r.AcknowledgeActionReminders(ctx, false, receipts); e != nil {
		t.Fatal(e)
	}
	next, e := r.ActionReminders(ctx, false)
	if e != nil || len(next) != 5 {
		t.Fatal("remaining reminders starved", len(next), e)
	}
	v, e := r.Action(ctx, false, batch[0].ID)
	if e != nil || v.Status != "waiting" || v.Version != 1 {
		t.Fatal("ack changed action", v, e)
	}
	changed := past.Add(time.Minute)
	v.RemindAt = &changed
	if _, e = r.SaveAction(ctx, false, v); e != nil {
		t.Fatal(e)
	}
	if e = r.AcknowledgeActionReminders(ctx, false, receipts[:1]); e != nil {
		t.Fatal(e)
	}
	next, e = r.ActionReminders(ctx, false)
	if e != nil || len(next) != 6 {
		t.Fatal("late ack hid new schedule", len(next), e)
	}
}
