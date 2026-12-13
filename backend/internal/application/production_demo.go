package application

import (
	"leadhelper/internal/domain"
	"time"
)

// Examples are only returned for a fresh demo board. They never enter live stock.
func demoProduction(now time.Time) domain.ProductionBoard {
	board := emptyProduction()
	day := func(offset int) string { return now.AddDate(0, 0, offset).Format("2006-01-02") }
	row := func(id, name string) domain.ProductionRow { return domain.ProductionRow{ID: id, Name: name} }
	board.Parts = []domain.Part{
		{ProductionRow: row("frame", "Рама алюминиевая"), Code: "РМ-01", Unit: "шт", Category: "Корпус", Location: "А-01", Opening: 8000},
		{ProductionRow: row("screw", "Винт М4 × 12"), Code: "М4-12", Unit: "шт", Category: "Метизы", Location: "Б-02", Opening: 82000},
		{ProductionRow: row("board", "Контроллер"), Code: "К-12", Unit: "шт", Category: "Электроника", Location: "В-01", Opening: 12000},
		{ProductionRow: row("wire", "Кабель питания"), Code: "КБ-05", Unit: "м", Category: "Электрика", Location: "В-02", Opening: 18000},
		{ProductionRow: row("case", "Корпус терминала"), Code: "КР-10", Unit: "шт", Category: "Корпус", Location: "А-03", Opening: 10000},
	}
	board.Devices = []domain.Device{
		{ProductionRow: row("station", "Измерительная станция"), Code: "ИС-02", Version: "2.1", Lines: []domain.MaterialLine{{PartID: "frame", Amount: 1000}, {PartID: "screw", Amount: 12000}, {PartID: "board", Amount: 1000}, {PartID: "wire", Amount: 1500}}},
		{ProductionRow: row("terminal", "Терминал регистрации"), Code: "ТР-01", Version: "1.0", Lines: []domain.MaterialLine{{PartID: "case", Amount: 1000}, {PartID: "screw", Amount: 4000}, {PartID: "board", Amount: 1000}}},
	}
	board.Devices[0].Steps = []string{"Подготовка комплектов", "Сборка и подключение", "Проверка и упаковка"}
	station, terminal := board.Devices[0], board.Devices[1]
	board.Orders = []domain.ProductionOrder{
		{ProductionRow: row("o1", "П-001"), DeviceID: "station", Quantity: 6, Completed: 3, Start: day(-3), Date: day(2), Owner: "Участок сборки", Status: "active", Snapshot: &station},
		{ProductionRow: row("o2", "П-002"), DeviceID: "terminal", Quantity: 4, Start: day(1), Date: day(5), Owner: "Мастер смены", Status: "planned"},
		{ProductionRow: row("o3", "П-003"), DeviceID: "station", Quantity: 3, Start: day(3), Date: day(8), Status: "planned"},
		{ProductionRow: row("o4", "П-004"), DeviceID: "terminal", Quantity: 2, Completed: 2, Start: day(-5), Date: day(-1), Owner: "Мастер смены", Status: "done", Snapshot: &terminal},
	}
	board.Orders[0].Checks = []int{0}
	for i, line := range productionLines {
		task := domain.LineTask{ProductionRow: row("task-"+line, line+" · "+station.Name), Line: line, OrderID: "o1", DeviceID: station.ID, Quantity: 6, Status: "planned", Date: day(i - 1), CreatedAt: now.Add(-40 * time.Hour).UTC().Format(time.RFC3339)}
		if i < 3 {
			task.Status = "active"
			task.StartedAt = now.Add(-6 * time.Hour).UTC().Format(time.RFC3339)
			task.Owner = "Мастер смены"
		}
		if i == 0 {
			task.Status = "finished"
			task.Completed = task.Quantity
			task.FinishedAt = now.UTC().Format(time.RFC3339)
		}
		if i == 2 {
			task.Status = "paused"
			task.Notes = "Ожидаем согласования чертежа."
		}
		if i == 1 {
			task.Completed = 4
			task.Assignees = []string{task.Owner, "Андрей Иванов"}
		}
		board.Tasks = append(board.Tasks, task)
	}
	board.Receipts = []domain.Receipt{
		{ProductionRow: row("r1", "Комплектующие"), Date: day(1), Status: "expected", Code: "ПС-12", Lines: []domain.MaterialLine{{PartID: "screw", Amount: 50000}, {PartID: "frame", Amount: 2000}}},
	}
	board.Shipments = []domain.Shipment{
		{ProductionRow: row("s1", "Склад заказчика"), OrderID: "o4", Date: day(2), Status: "planned", Quantity: 2},
	}
	board.Guides = []domain.ProductionGuide{
		{ProductionRow: row("g1", "Комплектация станции"), DeviceID: "station", Version: "2.1", Body: "1. Сверьте номер партии и ревизию спецификации.\n2. Подготовьте комплект по ведомости материалов.\n3. Передайте комплект ответственному за сборку."},
	}
	return board
}
