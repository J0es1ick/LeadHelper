package application

import (
	"context"
	"leadhelper/internal/domain"
)

// Settings need the complete locally selected roster so a hidden person can be reselected.
// This changes personal filtering, never provider authorization.
func (s *Service) PersonalRoster(ctx context.Context) ([]domain.Member, error) {
	st, e := s.taskShell(ctx)
	if e != nil {
		return nil, e
	}
	out := []domain.Member{}
	for _, m := range st.Members {
		if m.Demo == st.Settings.Demo && teamMemberKnown(st, m) {
			out = append(out, m)
		}
	}
	return out, nil
}
