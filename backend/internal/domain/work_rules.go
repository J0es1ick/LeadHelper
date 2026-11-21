package domain

import (
	"context"
	"fmt"
	"slices"
	"time"
	_ "time/tzdata"
)

type WorkRules struct {
	Timezone    string   `json:"timezone"`
	WeekStart   int      `json:"weekStart"`
	WorkDays    []int    `json:"workDays"`
	HoursPerDay float64  `json:"hoursPerDay"`
	Holidays    []string `json:"holidays"`
}
type Absence struct {
	From   string `json:"from"`
	To     string `json:"to"`
	Reason string `json:"reason"`
}

func DefaultWorkRules() WorkRules {
	return WorkRules{Timezone: "Europe/Moscow", WeekStart: 1, WorkDays: []int{1, 2, 3, 4, 5}, HoursPerDay: 8, Holidays: []string{}}
}
func (s Settings) Rules() WorkRules {
	if s.WorkRules == nil {
		return DefaultWorkRules()
	}
	return *s.WorkRules
}
func (r WorkRules) Validate() error {
	if _, e := time.LoadLocation(r.Timezone); e != nil || r.Timezone == "" {
		return fmt.Errorf("Выберите действительный часовой пояс IANA")
	}
	if r.WeekStart < 0 || r.WeekStart > 6 || len(r.WorkDays) == 0 || len(r.WorkDays) > 7 || r.HoursPerDay <= 0 || r.HoursPerDay > 16 || r.HoursPerDay*float64(len(r.WorkDays)) > 80 || len(r.Holidays) > 1000 {
		return fmt.Errorf("Проверьте рабочую неделю, часы и исключения календаря")
	}
	seen := map[int]bool{}
	for _, d := range r.WorkDays {
		if d < 0 || d > 6 || seen[d] {
			return fmt.Errorf("Некорректные рабочие дни")
		}
		seen[d] = true
	}
	for _, d := range r.Holidays {
		if _, e := time.Parse("2006-01-02", d); e != nil {
			return fmt.Errorf("Некорректная дата выходного")
		}
	}
	return nil
}
func (r WorkRules) Location() *time.Location {
	l, e := time.LoadLocation(r.Timezone)
	if e != nil {
		return time.UTC
	}
	return l
}
func (r WorkRules) Week(now time.Time) (string, string, string) {
	now = now.In(r.Location())
	day := time.Date(now.Year(), now.Month(), now.Day(), 12, 0, 0, 0, r.Location())
	first := day.AddDate(0, 0, -(int(day.Weekday())-r.WeekStart+7)%7)
	return day.Format("2006-01-02"), first.Format("2006-01-02"), first.AddDate(0, 0, 6).Format("2006-01-02")
}
func (r WorkRules) WorkingDay(day string) bool {
	d, e := time.Parse("2006-01-02", day)
	return e == nil && slices.Contains(r.WorkDays, int(d.Weekday())) && !slices.Contains(r.Holidays, day)
}
func (r WorkRules) Available(m Member, from, to string) float64 {
	first, e := time.Parse("2006-01-02", from)
	last, f := time.Parse("2006-01-02", to)
	if e != nil || f != nil || last.Before(first) || last.Sub(first) > 366*24*time.Hour || len(r.WorkDays) == 0 {
		return 0
	}
	days := 0
	for d := first; !d.After(last); d = d.AddDate(0, 0, 1) {
		date := d.Format("2006-01-02")
		if !r.WorkingDay(date) || slices.ContainsFunc(m.Absences, func(a Absence) bool { return a.From <= date && a.To >= date }) {
			continue
		}
		days++
	}
	return m.Capacity * float64(days) / float64(len(r.WorkDays))
}

type rulesContextKey struct{}

func WithWorkRules(ctx context.Context, r WorkRules) context.Context {
	return context.WithValue(ctx, rulesContextKey{}, r)
}
func RulesFromContext(ctx context.Context) WorkRules {
	if r, ok := ctx.Value(rulesContextKey{}).(WorkRules); ok {
		return r
	}
	return DefaultWorkRules()
}
