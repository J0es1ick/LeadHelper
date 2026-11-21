package integrations

import (
	"context"
	"errors"
	"leadhelper/internal/domain"
	"regexp"
	"strings"
	"time"
)

var calendarEventID = regexp.MustCompile(`^[1-9][0-9]{0,17}$`)

func (b *Bitrix) calendarEventURL(user, id string) string {
	if !bitrixFileID.MatchString(user) || !calendarEventID.MatchString(id) {
		return ""
	}
	return b.base() + "/company/personal/user/" + user + "/calendar/?EVENT_ID=" + id
}

func (b *Bitrix) CalendarDetail(ctx context.Context, id string) (domain.CalendarDetail, error) {
	out := domain.CalendarDetail{Attendees: []domain.CalendarAttendee{}}
	if !calendarEventID.MatchString(id) {
		return out, errors.New("Некорректное событие")
	}
	var row map[string]any
	if _, err := b.call(ctx, "calendar.event.getbyid", map[string]any{"id": id}, &row); err != nil {
		return out, err
	}
	if str(row["ID"]) == "" || str(row["DELETED"]) == "Y" {
		return out, errors.New("Событие удалено или недоступно")
	}
	profile, err := b.identity(ctx)
	if err != nil {
		return out, err
	}
	user := str(profile["ID"])
	zone := str(row["TZ_FROM"])
	if zone == "" {
		zone = str(profile["TIME_ZONE"])
	}
	start, err := bitrixDate(str(row["DATE_FROM"]), zone)
	if err != nil {
		return out, err
	}
	endZone := str(row["TZ_TO"])
	if endZone == "" {
		endZone = zone
	}
	end, err := bitrixDate(str(row["DATE_TO"]), endZone)
	if err != nil {
		return out, err
	}
	allDay := str(row["DT_SKIP_TIME"]) == "Y"
	if allDay {
		start = time.Date(start.Year(), start.Month(), start.Day(), 0, 0, 0, 0, start.Location())
		end = time.Date(end.Year(), end.Month(), end.Day()+1, 0, 0, 0, 0, end.Location())
	}
	description := str(row["~DESCRIPTION"])
	if description == "" {
		description = str(row["DESCRIPTION"])
	}
	out.CalendarEvent = domain.CalendarEvent{ID: id, EventID: id, AccountID: b.AccountID(), Title: str(row["NAME"]), Start: start, End: end, AllDay: allDay, Busy: str(row["ACCESSIBILITY"]) != "free", Location: str(row["LOCATION"]), Description: description}
	out.URL = b.calendarEventURL(user, id)
	out.Recurring = str(obj(row["RRULE"])["FREQ"]) != "" && str(obj(row["RRULE"])["FREQ"]) != "NONE"
	host := str(row["MEETING_HOST"])
	ids := []string{}
	if host != "" {
		ids = append(ids, host)
	}
	attendees, _ := row["ATTENDEE_LIST"].([]any)
	out.AttendeeCount = len(attendees)
	for _, raw := range attendees[:min(len(attendees), 200)] {
		a := obj(raw)
		aid := str(a["id"])
		if aid == "" {
			continue
		}
		ids = append(ids, aid)
		out.Attendees = append(out.Attendees, domain.CalendarAttendee{ID: aid, Status: str(a["status"]), Self: aid == user})
	}
	// Status from an organizer's event copy is not necessarily the current user's.
	meeting := row["IS_MEETING"] == true || str(row["IS_MEETING"]) == "Y"
	if meeting {
		if _, err = b.call(ctx, "calendar.meeting.status.get", map[string]any{"eventId": id}, &out.MeetingStatus); err != nil {
			out.Warning = "Не удалось проверить ваш ответ на приглашение. Обновите карточку перед подтверждением."
		}
	}
	out.CanRespond = meeting && (out.MeetingStatus == "Y" || out.MeetingStatus == "N" || out.MeetingStatus == "Q")
	out.Tentative = out.MeetingStatus == "Q"
	names, _ := b.userNames(ctx, ids)
	out.Organizer = names[host]
	if out.Organizer == "" {
		out.Organizer = str(obj(row["MEETING"])["HOST_NAME"])
	}
	for i := range out.Attendees {
		a := &out.Attendees[i]
		a.Name = names[a.ID]
		if a.Name == "" {
			a.Name = "Участник встречи"
		}
		if a.Self {
			a.Name = "Вы"
			if out.MeetingStatus != "" {
				a.Status = out.MeetingStatus
			}
		}
	}
	// Legacy room identifiers are not meaningful locations in the UI.
	if strings.HasPrefix(out.Location, "calendar_") || strings.HasPrefix(out.Location, "ECMR_") {
		out.Location = "Переговорная"
	}
	return out, nil
}

func (b *Bitrix) RespondCalendar(ctx context.Context, id, status string) (domain.CalendarDetail, error) {
	if status != "Y" && status != "N" {
		return domain.CalendarDetail{}, errors.New("Некорректный ответ на приглашение")
	}
	detail, err := b.CalendarDetail(ctx, id)
	if err != nil {
		return detail, err
	}
	if !detail.CanRespond {
		return detail, errors.New("Ответить можно только на приглашение, в котором вы участник")
	}
	if detail.MeetingStatus == status {
		return detail, nil
	}
	var accepted bool
	if _, err = b.call(ctx, "calendar.meeting.status.set", map[string]any{"eventId": id, "status": status}, &accepted); err != nil {
		return detail, err
	}
	var actual string
	if _, err = b.call(ctx, "calendar.meeting.status.get", map[string]any{"eventId": id}, &actual); err != nil {
		return detail, errors.New("Ответ отправлен, но проверить его не удалось. Обновите карточку встречи")
	}
	if !accepted || actual != status {
		return detail, errors.New("Битрикс24 не подтвердил изменение участия. Обновите карточку встречи")
	}
	detail.MeetingStatus, detail.Tentative = actual, actual == "Q"
	for i := range detail.Attendees {
		if detail.Attendees[i].Self {
			detail.Attendees[i].Status = actual
		}
	}
	return detail, nil
}
