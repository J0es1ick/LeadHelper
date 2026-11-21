package application

import (
	"context"
	"leadhelper/internal/domain"
	"regexp"
)

type calendarMeetings interface {
	CalendarDetail(context.Context, string) (domain.CalendarDetail, error)
	RespondCalendar(context.Context, string, string) (domain.CalendarDetail, error)
}

var calendarID = regexp.MustCompile(`^[1-9][0-9]{0,17}$`)

func (s *Service) CalendarDetail(ctx context.Context, id string) (domain.CalendarDetail, error) {
	s.workspaceMu.Lock()
	defer s.workspaceMu.Unlock()
	if err := s.workspaceEnabled(ctx, "bitrix"); err != nil {
		return domain.CalendarDetail{}, err
	}
	if !calendarID.MatchString(id) {
		return domain.CalendarDetail{}, invalid("Некорректное событие")
	}
	provider, ok := s.bitrix.(calendarMeetings)
	if !ok || !s.bitrix.Configured() {
		return domain.CalendarDetail{}, invalid("Подключите календарь Битрикс24")
	}
	detail, err := provider.CalendarDetail(ctx, id)
	if err != nil {
		return detail, invalid(err.Error())
	}
	return detail, nil
}
func (s *Service) RespondCalendar(ctx context.Context, id string, response domain.CalendarResponse) (domain.CalendarDetail, error) {
	s.workspaceMu.Lock()
	defer s.workspaceMu.Unlock()
	if err := s.workspaceEnabled(ctx, "bitrix"); err != nil {
		return domain.CalendarDetail{}, err
	}
	if !calendarID.MatchString(id) || (response.Status != "Y" && response.Status != "N") {
		return domain.CalendarDetail{}, invalid("Выберите принять или отклонить приглашение")
	}
	provider, ok := s.bitrix.(calendarMeetings)
	if !ok || !s.bitrix.Configured() {
		return domain.CalendarDetail{}, invalid("Подключите календарь Битрикс24")
	}
	if response.AccountID == "" || response.AccountID != s.bitrix.AccountID() {
		return domain.CalendarDetail{}, invalid("Подключение изменилось. Откройте встречу заново")
	}
	detail, err := provider.RespondCalendar(ctx, id, response.Status)
	if err != nil {
		return detail, invalid(err.Error())
	}
	return detail, nil
}
