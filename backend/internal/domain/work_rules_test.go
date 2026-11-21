package domain

import (
	"testing"
	"time"
)

func TestWorkingRulesAvailabilityAndWeek(t *testing.T) {
	r := DefaultWorkRules()
	r.Timezone = "America/New_York"
	r.WeekStart = 0
	r.Holidays = []string{"2026-11-17"}
	if e := r.Validate(); e != nil {
		t.Fatal(e)
	}
	m := Member{Capacity: 40, Absences: []Absence{{From: "2026-11-18", To: "2026-11-19", Reason: "Vacation"}}}
	if h := r.Available(m, "2026-11-16", "2026-11-22"); h != 16 {
		t.Fatal(h)
	}
	day, from, to := r.Week(time.Date(2026, 11, 16, 1, 0, 0, 0, time.UTC))
	if day != "2026-11-15" || from != "2026-11-15" || to != "2026-11-21" {
		t.Fatal(day, from, to)
	}
	r.WorkDays = []int{1, 1}
	if r.Validate() == nil {
		t.Fatal("duplicate weekdays accepted")
	}
}
