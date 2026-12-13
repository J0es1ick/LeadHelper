package application

import (
	"bytes"
	"encoding/json"
	"fmt"
	"leadhelper/internal/domain"
	"slices"
	"strings"
	"time"
	"unicode/utf8"
)

// Normal consumption and receipts are still derived from documents. Only
// non-standard charges and returns are independent inventory transactions.
func adjustStock(b *domain.ProductionBoard, c ProductionChange) (domain.ProductionEvent, error) {
	var event domain.ProductionEvent
	var data struct {
		Amount  int64  `json:"amount"`
		Reason  string `json:"reason"`
		OrderID string `json:"orderId"`
	}
	decoder := json.NewDecoder(bytes.NewReader(c.Data))
	decoder.DisallowUnknownFields()
	index := slices.IndexFunc(b.Parts, func(p domain.Part) bool { return p.ID == c.ID })
	if index < 0 || c.Remove || len(c.Uploads) > 0 || decoder.Decode(&data) != nil {
		return event, invalid("Проверьте позицию и данные складской операции")
	}
	p := b.Parts[index]
	data.Reason = strings.TrimSpace(data.Reason)
	if data.Amount == 0 || (!validAmount(data.Amount, p.Unit) && !validAmount(-data.Amount, p.Unit)) ||
		data.Reason == "" || utf8.RuneCountInString(data.Reason) > 500 {
		return event, invalid("Укажите количество в единицах склада и причину операции")
	}
	if data.OrderID != "" && !slices.ContainsFunc(b.Orders, func(o domain.ProductionOrder) bool {
		return o.ID == data.OrderID && o.Snapshot != nil && o.Status != "cancelled"
	}) {
		return event, invalid("Выберите запущенную или собранную партию")
	}
	b.Movements = append(b.Movements, domain.ProductionMovement{
		Kind: "adjustments", ID: p.ID, Name: p.Name, Reason: data.Reason, OrderID: data.OrderID,
		Lines: []domain.MaterialLine{{PartID: p.ID, Amount: data.Amount}},
	})
	return domain.ProductionEvent{Kind: "parts", ID: p.ID, Name: p.Name, Action: "edit",
		Detail: fmt.Sprintf("%+g %s · %s", float64(data.Amount)/1000, p.Unit, data.Reason)}, nil
}

func applyAdjustments(movements []domain.ProductionMovement, stock map[string]int64, orders map[string]domain.ProductionOrder) error {
	type pair struct{ order, part string }
	net := map[pair]int64{}
	for _, m := range movements {
		if m.Kind != "adjustments" {
			continue
		}
		if _, exists := stock[m.ID]; !exists {
			return invalid("Позиция уже использована в складских операциях")
		}
		delta := m.Lines[0].Amount
		stock[m.ID] += delta
		if m.OrderID != "" {
			net[pair{m.OrderID, m.ID}] += delta
		}
	}
	for k, delta := range net {
		o, ok := orders[k.order]
		if !ok || o.Snapshot == nil || (o.Status == "cancelled" && delta != 0) {
			return invalid("Проверьте операции с материалами по партии. Перед отменой верните списанные материалы")
		}
		if delta <= 0 {
			continue
		}
		var consumed int64
		for _, line := range o.Snapshot.Lines {
			if line.PartID == k.part {
				consumed = line.Amount * o.Completed
				break
			}
		}
		if delta > consumed {
			return invalid("Нельзя вернуть больше, чем списано на партию «" + o.Name + "»")
		}
	}
	return nil
}

func stockEffect(row any) domain.ProductionMovement {
	var m domain.ProductionMovement
	switch v := row.(type) {
	case domain.Part:
		if v.Opening != 0 {
			m.Kind, m.ID, m.Name = "parts", v.ID, v.Name
			m.Lines = []domain.MaterialLine{{PartID: v.ID, Amount: v.Opening}}
		}
	case domain.Receipt:
		if v.Status == "received" {
			m.Kind, m.ID, m.Name = "receipts", v.ID, v.Name
			m.Lines = v.Lines
		}
	case domain.ProductionOrder:
		if v.Completed != 0 && v.Snapshot != nil {
			m.Kind, m.ID, m.Name = "orders", v.ID, v.Name
			m.DeviceID, m.Quantity = v.DeviceID, v.Completed
			for _, line := range v.Snapshot.Lines {
				m.Lines = append(m.Lines, domain.MaterialLine{PartID: line.PartID, Amount: -line.Amount * v.Completed})
			}
		}
	}
	return m
}

func initialMovements(b *domain.ProductionBoard) {
	b.Movements = []domain.ProductionMovement{}
	add := func(row any) {
		if m := stockEffect(row); m.Kind != "" {
			b.Movements = append(b.Movements, m)
		}
	}
	for _, part := range b.Parts {
		add(part)
	}
	for _, receipt := range b.Receipts {
		add(receipt)
	}
	for _, order := range b.Orders {
		add(order)
	}
}

func documentEffect(b *domain.ProductionBoard, kind, id string) domain.ProductionMovement {
	if id != "" {
		switch kind {
		case "parts":
			for _, p := range b.Parts {
				if p.ID == id {
					return stockEffect(p)
				}
			}
		case "receipts":
			for _, r := range b.Receipts {
				if r.ID == id {
					return stockEffect(r)
				}
			}
		case "orders":
			for _, o := range b.Orders {
				if o.ID == id {
					return stockEffect(o)
				}
			}
		}
	}
	return domain.ProductionMovement{}
}

// Keep corrections and deletions as reversals, independently of the shorter
// activity feed. Both the document and its movement share one revision.
func recordMovement(b *domain.ProductionBoard, before domain.ProductionMovement, e domain.ProductionEvent, kind string) {
	if kind != "adjustments" {
		after := documentEffect(b, kind, e.ID)
		if before.Kind == "" && after.Kind == "" {
			return
		}
		m := domain.ProductionMovement{Kind: kind, ID: e.ID, Name: e.Name, DeviceID: after.DeviceID, Quantity: after.Quantity - before.Quantity}
		if m.DeviceID == "" {
			m.DeviceID = before.DeviceID
		}
		diff := map[string]int64{}
		for _, l := range before.Lines {
			diff[l.PartID] -= l.Amount
		}
		for _, l := range after.Lines {
			diff[l.PartID] += l.Amount
		}
		for _, lines := range [][]domain.MaterialLine{after.Lines, before.Lines} {
			for _, l := range lines {
				if qty := diff[l.PartID]; qty != 0 {
					m.Lines = append(m.Lines, domain.MaterialLine{PartID: l.PartID, Amount: qty})
					delete(diff, l.PartID)
				}
			}
		}
		if len(m.Lines) == 0 && m.Quantity == 0 {
			return
		}
		b.Movements = append(b.Movements, m)
	}
	m := &b.Movements[len(b.Movements)-1]
	m.Author, m.At = e.Author, e.At.Format(time.RFC3339Nano)
}
