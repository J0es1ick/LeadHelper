package application

import "context"

func (s *Service) ReadChatMentions(ctx context.Context, dialog, account string, messages []string) error {
	s.workspaceMu.Lock()
	defer s.workspaceMu.Unlock()
	if err := s.workspaceEnabled(ctx, "bitrix"); err != nil {
		return err
	}
	if s.bitrix == nil || !s.bitrix.Configured() || account == "" || account != s.bitrix.AccountID() {
		return invalid("Подключение Битрикс24 изменилось. Обновите диалог")
	}
	source, ok := s.bitrix.(interface {
		ReadChatMentions(context.Context, string, []string) error
	})
	if !ok {
		return invalid("Прочтение упоминаний недоступно")
	}
	if err := source.ReadChatMentions(ctx, dialog, messages); err != nil {
		return invalid(err.Error())
	}
	return nil
}
