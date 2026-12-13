package application

import (
	"context"
	"fmt"
	"leadhelper/internal/domain"
	"leadhelper/internal/ports"
	"net/mail"
	"net/url"
	"slices"
	"strings"
	"time"
	"unicode/utf8"
)

var productionLines = []string{"Резка", "Гибка", "Сварка", "Покраска", "Сборка"}

func prepareTask(old, next *domain.LineTask) (string, error) {
	// Reopening from the status control may echo the previous full count.
	if old != nil && old.Status == "finished" && next.Status != "finished" && next.Completed == old.Quantity {
		next.Completed = 0
	}
	if next.Completed < 0 || next.Completed > next.Quantity {
		return "", invalid("Выполненное количество не может быть больше объёма задачи или меньше нуля")
	}
	switch next.Status {
	case "finished":
		next.Completed = next.Quantity
	case "active", "paused", "planned":
		if next.Completed == next.Quantity {
			next.Status = "finished"
		} else if next.Status == "planned" && next.Completed > 0 {
			next.Status = "active"
		}
	}
	// A legacy editor only sends owner. Preserve the rest of the crew on status changes.
	names := next.Assignees
	if names == nil {
		if old != nil && next.Owner == old.Owner && len(old.Assignees) > 0 {
			names = old.Assignees
		} else if owner := strings.TrimSpace(next.Owner); owner != "" {
			names = []string{owner}
		}
	}
	next.Owner = ""
	next.Assignees = nil
	seen := map[string]bool{}
	for _, name := range names {
		name = strings.TrimSpace(name)
		if name == "" || utf8.RuneCountInString(name) > 120 || strings.ContainsAny(name, "\r\n\x00") {
			return "", invalid("Проверьте имена исполнителей задачи")
		}
		if !duplicate(seen, name) {
			next.Assignees = append(next.Assignees, name)
		}
	}
	if len(next.Assignees) > 0 {
		next.Owner = next.Assignees[0]
	}
	now := time.Now().UTC().Format(time.RFC3339)
	next.CreatedAt, next.StartedAt, next.FinishedAt = now, "", ""
	if old != nil {
		next.CreatedAt, next.StartedAt, next.FinishedAt = old.CreatedAt, old.StartedAt, old.FinishedAt
	}
	if next.Status == "planned" {
		next.StartedAt = ""
	}
	if next.StartedAt == "" && (next.Status == "active" || next.Status == "paused" || next.Status == "finished") {
		next.StartedAt = now
	}
	if next.Status != "finished" {
		next.FinishedAt = ""
	} else if next.FinishedAt == "" {
		next.FinishedAt = now
	}
	return fmt.Sprintf("%s · %s · %d из %d шт.", next.Line, productionStatus[next.Status], next.Completed, next.Quantity), nil
}

// Order and selected work tickets are committed under one board revision.
func generateTasks(b *domain.ProductionBoard, event *domain.ProductionEvent, lines []string, assignments map[string][]string) error {
	idx := slices.IndexFunc(b.Orders, func(o domain.ProductionOrder) bool { return o.ID == event.ID })
	if idx < 0 || len(lines) > len(productionLines) {
		return invalid("Проверьте партию и линии")
	}
	order := b.Orders[idx]
	if order.Status != "planned" && order.Status != "active" {
		return invalid("Для формирования задач выберите открытую партию")
	}
	for line, names := range assignments {
		if !slices.Contains(lines, line) || names == nil {
			return invalid("Проверьте выбранные линии и имена исполнителей")
		}
	}
	count := 0
	for _, line := range lines {
		if !slices.Contains(productionLines, line) {
			return invalid("Неизвестная производственная линия")
		}
		if slices.ContainsFunc(b.Tasks, func(t domain.LineTask) bool {
			return t.OrderID == order.ID && t.Line == line && t.Status != "cancelled"
		}) {
			continue
		}
		// A missing key inherits the order owner. [] explicitly leaves the job unassigned.
		task := domain.LineTask{
			ProductionRow: domain.ProductionRow{ID: ID("tasks-"), Name: line + " · " + order.Name},
			Owner:         order.Owner, Assignees: assignments[line],
			OrderID: order.ID, DeviceID: order.DeviceID,
			Line: line, Quantity: order.Quantity, Date: order.Date, Status: "planned",
		}
		if _, err := prepareTask(nil, &task); err != nil {
			return err
		}
		b.Tasks = append(b.Tasks, task)
		count++
	}
	event.Detail += fmt.Sprintf(" · Задач создано: %d", count)
	return nil
}

func validateWork(b domain.ProductionBoard, devices map[string]domain.Device, orders map[string]domain.ProductionOrder) error {
	for _, o := range orders {
		if o.ProjectURL != "" {
			u, err := url.Parse(o.ProjectURL)
			if err != nil || u.Scheme != "https" || u.Hostname() == "" || u.User != nil {
				return invalid("Укажите ссылку HTTPS на документацию проекта")
			}
		}
	}
	tasks := map[string]domain.LineTask{}
	for _, t := range b.Tasks {
		if !slices.Contains(productionLines, t.Line) || !slices.Contains([]string{"planned", "active", "paused", "finished", "cancelled"}, t.Status) || t.Quantity < 1 || t.Quantity > 100000 || !validDate(t.Date) || t.Date == "" {
			return invalid("Проверьте линию, срок, количество и статус задачи")
		}
		if _, ok := devices[t.DeviceID]; t.DeviceID != "" && !ok {
			return invalid("Устройство связано с задачей производственной линии")
		}
		if t.OrderID != "" {
			order, ok := orders[t.OrderID]
			if !ok || order.DeviceID != t.DeviceID {
				return invalid("У задачи и партии должна быть одна модель. Сначала измените привязку задачи")
			}
			if (order.Status == "done" || order.Status == "cancelled") && t.Status != "finished" && t.Status != "cancelled" {
				return invalid("Сначала завершите или отмените задачу «" + t.Name + "»")
			}
		}
		tasks[t.ID] = t
	}
	for _, s := range b.Shipments {
		if s.TaskID != "" {
			task, ok := tasks[s.TaskID]
			if !ok || task.OrderID != s.OrderID || (s.Status != "cancelled" && task.Status == "cancelled") {
				return invalid("Выберите действующую задачу из партии отгрузки")
			}
		}
		if s.Email != "" {
			if addr, err := mail.ParseAddress(s.Email); err != nil || addr.Address != s.Email {
				return invalid("Проверьте электронную почту получателя")
			}
		}
		if !validDate(s.SentDate) || !validDate(s.ETA) || !validDate(s.DeliveredDate) ||
			(s.ETA != "" && s.ETA < s.Date) || (s.DeliveredDate != "" && (s.SentDate == "" || s.DeliveredDate < s.SentDate)) ||
			(s.SentDate != "" && s.Status != "sent" && s.Status != "delivered") || (s.DeliveredDate != "" && s.Status != "delivered") {
			return invalid("Проверьте статус и даты. Доставка должна быть не раньше отправки")
		}
	}
	return nil
}

func attachProductionFiles(c ProductionChange, row *domain.ProductionRow, previous []domain.ProductionFile) error {
	// An omitted field from an older client must never silently discard photos.
	if row.Files == nil {
		row.Files = previous
	}
	if len(row.Files)+len(c.Uploads) > 10 {
		return invalid("Допускается до 10 вложений")
	}
	if len(row.Files)+len(c.Uploads) > 0 && !slices.Contains([]string{"devices", "orders", "tasks", "shipments"}, c.Kind) {
		return invalid("Этот раздел не поддерживает вложения")
	}
	keep := map[string]bool{}
	for _, file := range row.Files {
		if keep[file.ID] || !slices.Contains(previous, file) {
			return invalid("Вложение изменилось. Обновите карточку")
		}
		keep[file.ID] = true
	}
	for _, file := range previous {
		if !keep[file.ID] && c.removed != nil {
			*c.removed = append(*c.removed, file.ID)
		}
	}
	for _, up := range c.Uploads {
		row.Files = append(row.Files, up.ProductionFile)
	}
	return nil
}

func (s *Service) ProductionFile(ctx context.Context, demo bool, id string) (domain.ProductionUpload, error) {
	repo, ok := s.repo.(ports.ProductionRepository)
	if !ok || !strings.HasPrefix(id, "media-") {
		return domain.ProductionUpload{}, ErrNotFound
	}
	file, err := repo.ProductionFile(ctx, demo, id)
	if err == nil && file.ID == "" {
		err = ErrNotFound
	}
	return file, err
}
