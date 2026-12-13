package httpapi

import (
	"encoding/json"
	"leadhelper/internal/application"
	"leadhelper/internal/domain"
	"testing"
)

func TestProductionMovements(t *testing.T) {
	h := New(productionService(t), t.TempDir())
	board := productionCall(t, h, nil, 200).Board
	save := func(kind, id string, data any, status int) {
		t.Helper()
		buf, err := json.Marshal(data)
		if err != nil {
			t.Fatal(err)
		}
		result := productionCall(t, h, &application.ProductionChange{Revision: board.Revision, Kind: kind, ID: id, Data: buf, Remove: data == nil}, status)
		if status == 200 {
			board = result.Board
			return
		}
		if productionCall(t, h, nil, 200).Board.Revision != board.Revision {
			t.Fatal("failed operation changed inventory")
		}
	}
	check := func(expected int64, output int64, count int) {
		t.Helper()
		reloaded := productionCall(t, h, nil, 200).Board
		var stock, made int64
		for _, m := range reloaded.Movements {
			if m.At == "" {
				t.Fatal("missing timestamp")
			}
			made += m.Quantity
			for _, line := range m.Lines {
				stock += line.Amount
			}
		}
		if stock != expected || made != output || len(reloaded.Movements) != count {
			t.Fatalf("stock=%d output=%d movements=%d", stock, made, len(reloaded.Movements))
		}
	}
	save("parts", "", map[string]any{"name": "Шуруп", "unit": "шт", "opening": 10000}, 200)
	id := board.Parts[0].ID
	line := func(n int64) []domain.MaterialLine { return []domain.MaterialLine{{PartID: id, Amount: n * 1000}} }
	save("devices", "", map[string]any{"name": "Сканер", "lines": line(4)}, 200)
	o := domain.ProductionOrder{ProductionRow: domain.ProductionRow{Name: "П-1"}, DeviceID: board.Devices[0].ID, Quantity: 3, Completed: 1, Status: "active", Date: "2026-12-24"}
	save("orders", "", o, 200)
	batch := board.Orders[0].ID
	check(6000, 1, 2)
	edit := func(amount int64, reason string, want int) {
		t.Helper()
		save("adjustments", id, map[string]any{"amount": amount, "orderId": batch, "reason": reason}, want)
	}
	edit(-1000, "сорвана резьба", 200)
	edit(-500, "половина", 400)
	edit(-1000, " ", 400)
	edit(-6000, "недостаточно", 400)
	edit(6000, "слишком много", 400)
	check(5000, 1, 3)
	o.Completed = 2
	save("orders", batch, o, 200)
	save("orders", batch, o, 200)
	check(1000, 2, 4)
	o.Completed = 1
	save("orders", batch, o, 200)
	edit(1000, "возврат", 200)
	check(6000, 1, 6)
	r := domain.Receipt{ProductionRow: domain.ProductionRow{Name: "Поставка"}, Date: o.Date, Lines: line(8), Status: "received"}
	save("receipts", "", r, 200)
	r.Lines = line(6)
	save("receipts", board.Receipts[0].ID, r, 200)
	check(12000, 1, 8)
	save("receipts", board.Receipts[0].ID, nil, 200)
	check(6000, 1, 9)
	save("orders", batch, nil, 400)
	save("adjustments", id, map[string]any{"amount": -6000, "reason": "инвентаризация"}, 200)
	check(0, 1, 10)
	save("orders", batch, nil, 400)
	edit(-1000, "списание", 400)
}
