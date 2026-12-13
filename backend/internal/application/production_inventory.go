package application

import (
	"fmt"
	"leadhelper/internal/domain"
	"net/url"
	"slices"
	"strings"
)

// All movements are derived from the current documents, so correcting or
// voiding a document reverses its previous effect exactly once.
func validateProduction(b domain.ProductionBoard) error {
	parts := make(map[string]domain.Part)
	stock := make(map[string]int64)
	devices := make(map[string]domain.Device)
	orders := make(map[string]domain.ProductionOrder)
	codes := map[string]bool{}
	for _, p := range b.Parts {
		if strings.TrimSpace(p.Unit) == "" || len(p.Unit) > 32 || !validAmount(p.Opening, p.Unit) {
			return invalid("Проверьте единицу и начальный остаток. Штучные детали учитываются целиком")
		}
		if duplicate(codes, p.Code) {
			return invalid("Деталь с таким артикулом уже существует")
		}
		parts[p.ID], stock[p.ID] = p, p.Opening
	}
	checkLines := func(lines []domain.MaterialLine) error {
		seen := map[string]bool{}
		for _, line := range lines {
			part, ok := parts[line.PartID]
			if !ok {
				return invalid("Деталь не найдена или ещё используется в спецификации, партии либо поставке")
			}
			if seen[part.ID] {
				return invalid("Объедините повторяющиеся позиции в одну строку")
			}
			if line.Amount <= 0 || !validAmount(line.Amount, part.Unit) {
				return invalid("Некорректное количество для позиции «" + part.Name + "»")
			}
			seen[part.ID] = true
		}
		return nil
	}
	codes = map[string]bool{}
	for _, device := range b.Devices {
		if duplicate(codes, device.Code) {
			return invalid("Устройство с таким кодом уже существует")
		}
		if err := checkLines(device.Lines); err != nil {
			return err
		}
		devices[device.ID] = device
	}
	for _, receipt := range b.Receipts {
		if receipt.Date == "" || !validDate(receipt.Date) || !slices.Contains([]string{"expected", "received", "cancelled"}, receipt.Status) || len(receipt.Lines) == 0 {
			return invalid("Проверьте дату, статус и состав поставки")
		}
		if err := checkLines(receipt.Lines); err != nil {
			return err
		}
		if receipt.Status == "received" {
			for _, line := range receipt.Lines {
				stock[line.PartID] += line.Amount
			}
		}
	}
	codes = map[string]bool{}
	for _, order := range b.Orders {
		if _, ok := devices[order.DeviceID]; !ok {
			return invalid("Выберите устройство. Модель из производственного плана удалить нельзя")
		}
		if duplicate(codes, order.Name) {
			return invalid("Партия с таким номером уже существует")
		}
		if order.Date == "" || !validDate(order.Date) || !validDate(order.Start) || order.Start > order.Date {
			return invalid("Проверьте сроки производства")
		}
		if order.Quantity < 1 || order.Quantity > 100000 || order.Completed < 0 || order.Completed > order.Quantity {
			return invalid("Проверьте размер партии и количество собранных устройств")
		}
		switch order.Status {
		case "planned", "cancelled":
			if order.Completed != 0 {
				return invalid("Для готовых устройств выберите статус «В работе» или «Собрано»")
			}
		case "active":
			if order.Completed == order.Quantity {
				return invalid("Для полностью собранной партии выберите «Собрано»")
			}
		case "done":
			if order.Completed != order.Quantity {
				return invalid("Для завершения соберите всю партию")
			}
		default:
			return invalid("Неизвестный статус партии")
		}
		if len(order.Checks) > 0 && (order.Snapshot == nil || order.Status == "cancelled") {
			return invalid("Отметить этап можно только после запуска партии")
		}
		if order.Snapshot != nil {
			checked := make(map[int]bool)
			for _, step := range order.Checks {
				if step < 0 || step >= len(order.Snapshot.Steps) || checked[step] {
					return invalid("Проверьте этапы сборки партии")
				}
				checked[step] = true
			}
			if order.Status == "done" && len(checked) != len(order.Snapshot.Steps) {
				return invalid("Отметьте выполнение всех этапов перед закрытием партии")
			}
			if err := checkLines(order.Snapshot.Lines); err != nil {
				return err
			}
			for _, line := range order.Snapshot.Lines {
				stock[line.PartID] -= line.Amount * order.Completed
			}
		}
		orders[order.ID] = order
	}
	if err := applyAdjustments(b.Movements, stock, orders); err != nil {
		return err
	}
	for _, p := range b.Parts {
		if stock[p.ID] < 0 {
			return invalid(fmt.Sprintf("Недостаточно на складе: %s. Не хватает %g %s", p.Name, float64(-stock[p.ID])/1000, p.Unit))
		}
	}
	if err := validateWork(b, devices, orders); err != nil {
		return err
	}
	shipped := map[string]int64{}
	allocated := map[string]int64{}
	serials := map[string]bool{}
	for _, shipment := range b.Shipments {
		order, ok := orders[shipment.OrderID]
		if !ok {
			return invalid("Выберите партию. Партию с отгрузками удалить нельзя")
		}
		if shipment.Date == "" || !validDate(shipment.Date) || shipment.Quantity < 1 || shipment.Quantity > 100000 || !slices.Contains([]string{"planned", "sent", "delivered", "cancelled"}, shipment.Status) {
			return invalid("Проверьте дату, количество и статус отгрузки")
		}
		if shipment.Status == "cancelled" {
			continue
		}
		values := strings.FieldsFunc(shipment.Serials, func(r rune) bool { return r == ',' || r == '\n' || r == ';' })
		var count int64
		for _, serial := range values {
			if strings.TrimSpace(serial) == "" {
				continue
			}
			count++
			if duplicate(serials, serial) {
				return invalid("Серийный номер уже указан в отгрузке: " + serial)
			}
		}
		if count > 0 && count != shipment.Quantity {
			return invalid("Укажите по одному серийному номеру на устройство или оставьте поле пустым")
		}
		allocated[order.ID] += shipment.Quantity
		if order.Status == "cancelled" || allocated[order.ID] > order.Quantity {
			return invalid("План отгрузок превышает размер доступной партии «" + order.Name + "»")
		}
		if shipment.Status != "planned" {
			shipped[order.ID] += shipment.Quantity
			if shipped[order.ID] > order.Completed {
				return invalid("Для отгрузки не хватает собранных устройств в партии «" + order.Name + "»")
			}
		}
	}
	for _, guide := range b.Guides {
		if _, ok := devices[guide.DeviceID]; guide.DeviceID != "" && !ok {
			return invalid("Устройство связано с инструкцией. Проверьте привязку модели")
		}
		if strings.TrimSpace(guide.Body) == "" && guide.Link == "" {
			return invalid("Добавьте текст или ссылку на инструкцию")
		}
		if guide.Link != "" {
			u, err := url.Parse(guide.Link)
			if err != nil || u.Hostname() == "" || (u.Scheme != "https" && u.Scheme != "http") || u.User != nil {
				return invalid("Проверьте ссылку на инструкцию")
			}
		}
	}
	return nil
}

func validAmount(qty int64, unit string) bool {
	whole := strings.ToLower(strings.TrimSuffix(strings.TrimSpace(unit), "."))
	return qty >= 0 && qty <= 1_000_000_000 && (whole != "шт" && whole != "компл" || qty%1000 == 0)
}

func duplicate(seen map[string]bool, key string) bool {
	key = strings.ToLower(strings.TrimSpace(key))
	if key == "" {
		return false
	}
	if seen[key] {
		return true
	}
	seen[key] = true
	return false
}
