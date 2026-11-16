package application

import (
	"context"
	"leadhelper/internal/domain"
	"leadhelper/internal/ports"
)

func (s *Service) ForwardChatMessages(ctx context.Context, dialog string, forward domain.ChatForward) (domain.ChatForwardResult, error) {
	s.workspaceMu.Lock()
	defer s.workspaceMu.Unlock()
	out := domain.ChatForwardResult{}
	if e := s.workspaceEnabled(ctx, "bitrix"); e != nil {
		return out, e
	}
	if e := forward.Validate(); e != nil {
		return out, invalid(e.Error())
	}
	if s.bitrix == nil || forward.AccountID != s.bitrix.AccountID() {
		return out, invalid("Подключение Битрикса изменилось. Откройте чат заново")
	}
	sender, ok := s.bitrix.(ports.WorkspaceMessageForwarder)
	if !ok {
		return out, invalid("Подключение не поддерживает пересылку сообщений")
	}
	out, e := sender.ForwardChatMessages(ctx, dialog, forward)
	if e != nil {
		return out, invalid(e.Error())
	}
	return out, nil
}
