package application

import (
	"context"
	"leadhelper/internal/domain"
)

func (s *Service) RulesContext(ctx context.Context) (context.Context, error) {
	st, e := s.taskShell(ctx)
	if e != nil {
		return ctx, e
	}
	return domain.WithWorkRules(ctx, st.Settings.Rules()), nil
}
