package application

import (
	"context"
	"leadhelper/internal/domain"
	"math"
	"net/mail"
	"strings"
)

type TeamImportResult struct {
	Added    []domain.Member `json:"added"`
	Existing int             `json:"existing"`
}

func (s *Service) ImportTeam(ctx context.Context, rows []domain.Member, preview bool) (TeamImportResult, error) {
	out := TeamImportResult{Added: []domain.Member{}}
	if len(rows) == 0 || len(rows) > 1000 {
		return out, invalid("Выберите от 1 до 1000 участников")
	}
	apply := func(st *domain.State) error {
		if !accessFor(*st).TeamManage {
			return ErrForbidden
		}
		if e := enabled(st, "team"); e != nil {
			return e
		}
		emails := map[string]bool{}
		for _, m := range allMembers(*st) {
			if m.Demo == st.Settings.Demo && m.Email != "" {
				emails[strings.ToLower(m.Email)] = true
			}
		}
		batch := map[string]bool{}
		for _, m := range rows {
			m.Name = strings.TrimSpace(m.Name)
			m.Email = strings.TrimSpace(m.Email)
			key := strings.ToLower(m.Email)
			address, e := mail.ParseAddress(m.Email)
			if e != nil || address.Address != m.Email || m.Name == "" || len(m.Name) > 120 || len(m.Role) > 200 || math.IsNaN(m.Capacity) || m.Capacity < 0 || m.Capacity > 80 || len(m.Groups) > 30 {
				return invalid("У каждой строки нужны имя, email и часы от 0 до 80")
			}
			if batch[key] {
				return invalid("В таблице повторяется email: " + m.Email)
			}
			batch[key] = true
			groups := []string{}
			for _, g := range m.Groups {
				g = strings.TrimSpace(g)
				if len(g) > 120 {
					return invalid("Название группы слишком длинное")
				}
				if g != "" {
					groups = append(groups, g)
				}
			}
			if emails[key] {
				out.Existing++
				continue
			}
			person := domain.Member{ID: ID("member-"), Name: m.Name, Email: m.Email, Role: m.Role, Groups: groups, Capacity: m.Capacity, Color: "#497968", Demo: st.Settings.Demo, Selected: true}
			out.Added = append(out.Added, person)
		}
		if !preview {
			st.Members = append(st.Members, out.Added...)
		}
		return nil
	}
	if preview {
		st, e := s.taskShell(ctx)
		if e != nil {
			return out, e
		}
		e = apply(&st)
		return out, e
	}
	e := s.updateCore(ctx, apply)
	return out, e
}
