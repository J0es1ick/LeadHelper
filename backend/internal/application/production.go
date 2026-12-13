package application

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"leadhelper/internal/domain"
	"leadhelper/internal/ports"
	"slices"
	"strings"
	"time"
)

type ProductionChange struct {
	Generate      []string                  `json:"generate,omitempty"`
	LineAssignees map[string][]string       `json:"lineAssignees,omitempty"`
	Uploads       []domain.ProductionUpload `json:"-"`
	removed       *[]string
	Revision      string          `json:"revision"`
	Demo          bool            `json:"demo"`
	Kind          string          `json:"kind"`
	ID            string          `json:"id"`
	Remove        bool            `json:"remove"`
	Data          json.RawMessage `json:"data"`
}

func (s *Service) ProductionProfile(ctx context.Context) (domain.Settings, error) {
	st, err := s.taskShell(ctx)
	if err != nil {
		return domain.Settings{}, err
	}
	// Existing workspaces predate this optional module.
	if on, present := st.Settings.Modules["production"]; present && !on {
		return domain.Settings{}, ErrDisabled
	}
	return st.Settings, nil
}

func (s *Service) Production(ctx context.Context, demo bool, author string, change *ProductionChange) (domain.ProductionBoard, error) {
	repo, ok := s.repo.(ports.ProductionRepository)
	if !ok {
		return domain.ProductionBoard{}, invalid("Хранилище производства недоступно")
	}
	board, err := repo.Production(ctx, demo)
	if err != nil {
		return board, err
	}
	if board.Revision == "" {
		board = emptyProduction()
		if demo {
			board = demoProduction(time.Now())
		}
	}
	if board.Tasks == nil {
		board.Tasks = []domain.LineTask{}
	}
	for i := range board.Tasks {
		if board.Tasks[i].Status == "finished" {
			board.Tasks[i].Completed = board.Tasks[i].Quantity
		}
	}
	if board.Movements == nil {
		initialMovements(&board)
	}
	if change == nil {
		return board, nil
	}
	if change.Demo != demo || change.Revision != board.Revision {
		return board, ErrConflict
	}
	var removed []string
	request := *change
	request.removed = &removed
	if (len(change.Generate) > 0 || len(change.LineAssignees) > 0) && (change.Kind != "orders" || change.Remove) {
		return board, invalid("Выберите партию для формирования задач")
	}
	if len(change.Generate) == 0 && len(change.LineAssignees) > 0 {
		return board, invalid("Выберите линии для назначения исполнителей")
	}
	before := documentEffect(&board, change.Kind, change.ID)
	event, err := applyProductionChange(&board, request)
	if err != nil {
		return board, err
	}
	if len(change.Generate) > 0 {
		if err = generateTasks(&board, &event, change.Generate, change.LineAssignees); err != nil {
			return board, err
		}
	}
	if err = validateProduction(board); err != nil {
		return board, err
	}
	event.Author = author
	event.At = time.Now().UTC()
	recordMovement(&board, before, event, change.Kind)
	board.Activity = append([]domain.ProductionEvent{event}, board.Activity[:min(len(board.Activity), 199)]...)
	board.Revision = ID("production-")
	err = repo.SaveProduction(ctx, demo, change.Revision, board, change.Uploads, removed)
	return board, err
}

func emptyProduction() domain.ProductionBoard {
	return domain.ProductionBoard{
		Tasks: []domain.LineTask{}, Parts: []domain.Part{}, Devices: []domain.Device{}, Orders: []domain.ProductionOrder{},
		Receipts: []domain.Receipt{}, Shipments: []domain.Shipment{}, Guides: []domain.ProductionGuide{},
		Activity: []domain.ProductionEvent{},
	}
}

func applyProductionChange(b *domain.ProductionBoard, c ProductionChange) (domain.ProductionEvent, error) {
	switch c.Kind {
	case "adjustments":
		return adjustStock(b, c)
	case "tasks":
		return editProductionRow(&b.Tasks, c, prepareTask)
	case "parts":
		return editProductionRow(&b.Parts, c, func(old, next *domain.Part) (string, error) {
			if old != nil && old.Unit != next.Unit && (old.Opening != 0 || partUsed(*b, old.ID)) {
				return "", invalid("Единицу учёта используемой детали менять нельзя. Создайте другую позицию")
			}
			return next.Code, nil
		})
	case "devices":
		return editProductionRow(&b.Devices, c, func(_, next *domain.Device) (string, error) {
			if next.Lines == nil {
				next.Lines = []domain.MaterialLine{}
			}
			for i, step := range next.Steps {
				next.Steps[i] = strings.TrimSpace(step)
				if next.Steps[i] == "" || len(step) > 2000 {
					return "", invalid("Укажите краткое название каждого этапа сборки")
				}
			}
			return strings.TrimSpace(next.Code + " " + next.Version), nil
		})
	case "orders":
		return editProductionRow(&b.Orders, c, func(old, next *domain.ProductionOrder) (string, error) {
			next.Snapshot = nil
			if old != nil && old.Snapshot != nil {
				if old.DeviceID != next.DeviceID || next.Status == "planned" {
					return "", invalid("Партия уже запущена. Для другой спецификации создайте новую партию")
				}
				next.Snapshot = old.Snapshot
			}
			if next.Snapshot == nil && (next.Status == "active" || next.Status == "done") {
				index := slices.IndexFunc(b.Devices, func(d domain.Device) bool { return d.ID == next.DeviceID })
				if index == -1 || len(b.Devices[index].Lines) == 0 {
					return "", invalid("Перед запуском заполните состав устройства")
				}
				model := b.Devices[index]
				model.Files = nil
				next.Snapshot = &model
			}
			return fmt.Sprintf("%s · %d из %d", productionStatus[next.Status], next.Completed, next.Quantity), nil
		})
	case "receipts":
		return editProductionRow(&b.Receipts, c, func(_, next *domain.Receipt) (string, error) {
			return strings.TrimSpace(next.Code + " " + productionStatus[next.Status]), nil
		})
	case "shipments":
		return editProductionRow(&b.Shipments, c, func(_, next *domain.Shipment) (string, error) {
			return fmt.Sprintf("%s · %d шт.", productionStatus[next.Status], next.Quantity), nil
		})
	case "guides":
		return editProductionRow(&b.Guides, c, func(_, next *domain.ProductionGuide) (string, error) { return next.Version, nil })
	}
	return domain.ProductionEvent{}, invalid("Неизвестный раздел производства")
}

var productionStatus = map[string]string{
	"paused": "На паузе", "finished": "Выполнено", "planned": "Запланировано", "active": "В работе", "done": "Собрано", "cancelled": "Отменено",
	"expected": "Ожидается", "received": "Принято", "sent": "Отправлено", "delivered": "Доставлено",
}

func editProductionRow[T any, P interface {
	*T
	Row() *domain.ProductionRow
}](
	rows *[]T, change ProductionChange, prepare func(old, next *T) (string, error),
) (domain.ProductionEvent, error) {
	event := domain.ProductionEvent{Kind: change.Kind, ID: change.ID}
	var old *T
	index := -1
	if change.ID != "" {
		for i := range *rows {
			if P(&(*rows)[i]).Row().ID == change.ID {
				index, old = i, &(*rows)[i]
				break
			}
		}
		if old == nil {
			return event, ErrNotFound
		}
	}
	if change.Remove {
		if old == nil {
			return event, ErrNotFound
		}
		if len(change.Uploads) > 0 {
			return event, invalid("Нельзя добавлять файлы при удалении")
		}
		if change.removed != nil {
			for _, f := range P(old).Row().Files {
				*change.removed = append(*change.removed, f.ID)
			}
		}
		event.Action, event.Name = "remove", P(old).Row().Name
		*rows = slices.Delete(*rows, index, index+1)
		return event, nil
	}
	var next T
	decoder := json.NewDecoder(bytes.NewReader(change.Data))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&next); err != nil {
		return event, invalid("Проверьте поля и целые значения количества")
	}
	row := P(&next).Row()
	row.Name = strings.TrimSpace(row.Name)
	if row.Name == "" || len(row.Name) > 500 || len(row.Notes) > 30000 || len(change.Data) > 1<<20 {
		return event, invalid("Укажите название и проверьте длину полей")
	}
	if old == nil {
		event.Action, event.ID = "create", ID(change.Kind+"-")
	} else {
		event.Action = "edit"
	}
	event.Name, row.ID = row.Name, event.ID
	var previous []domain.ProductionFile
	if old != nil {
		previous = P(old).Row().Files
	}
	if err := attachProductionFiles(change, row, previous); err != nil {
		return event, err
	}
	detail, err := prepare(old, &next)
	if err != nil {
		return event, err
	}
	event.Detail = detail
	if old == nil {
		*rows = append(*rows, next)
	} else {
		(*rows)[index] = next
	}
	return event, nil
}

func partUsed(board domain.ProductionBoard, id string) bool {
	matches := func(line domain.MaterialLine) bool { return line.PartID == id }
	for _, m := range board.Movements {
		if slices.ContainsFunc(m.Lines, matches) {
			return true
		}
	}
	for _, device := range board.Devices {
		if slices.ContainsFunc(device.Lines, matches) {
			return true
		}
	}
	for _, order := range board.Orders {
		if order.Snapshot != nil && slices.ContainsFunc(order.Snapshot.Lines, matches) {
			return true
		}
	}
	for _, receipt := range board.Receipts {
		if slices.ContainsFunc(receipt.Lines, matches) {
			return true
		}
	}
	return false
}
