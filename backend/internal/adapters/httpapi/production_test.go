package httpapi

import (
	"bytes"
	"context"
	"encoding/json"
	"leadhelper/internal/adapters/storage"
	"leadhelper/internal/application"
	"leadhelper/internal/domain"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func productionService(t *testing.T) *application.Service {
	t.Helper()
	seed := application.Seed(time.Now())
	seed.Settings.Demo = false
	repo, err := storage.OpenSQLite(filepath.Join(t.TempDir(), "mes.sqlite"), "", seed)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { repo.Close() })
	return application.New(repo, nil, nil)
}

func productionCall(t *testing.T, h http.Handler, change *application.ProductionChange, want int) productionResponse {
	t.Helper()
	method := "GET"
	if change != nil {
		method = "POST"
	}
	raw, err := json.Marshal(change)
	if err != nil {
		t.Fatal(err)
	}
	r := httptest.NewRequest(method, "http://localhost/api/production", bytes.NewReader(raw))
	r.Header.Set("X-LeadHelper", "1")
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != want {
		t.Fatalf("expected %d, got %d: %s", want, w.Code, w.Body.String())
	}
	var result productionResponse
	if want == 200 {
		if err := json.Unmarshal(w.Body.Bytes(), &result); err != nil || result.Board == nil {
			t.Fatalf("invalid board %v", err)
		}
	}
	return result
}

func TestProductionInventoryAndOrderSnapshot(t *testing.T) {
	s := productionService(t)
	h := New(s, t.TempDir())
	board := productionCall(t, h, nil, 200).Board
	write := func(kind, id string, value any, code int) {
		t.Helper()
		data, err := json.Marshal(value)
		if err != nil {
			t.Fatal(err)
		}
		res := productionCall(t, h, &application.ProductionChange{Revision: board.Revision, Kind: kind, ID: id, Data: data, Remove: value == nil}, code)
		if code == 200 {
			board = res.Board
		} else if productionCall(t, h, nil, 200).Board.Revision != board.Revision {
			t.Fatal("failed write changed board")
		}
	}
	write("parts", "", map[string]any{"name": "Винт", "unit": "шт", "opening": 1500}, 400)
	write("parts", "", map[string]any{"name": "Винт", "unit": "шт", "opening": 2000}, 200)
	p := board.Parts[0].ID
	line := domain.MaterialLine{PartID: p, Amount: 4000}
	write("devices", "", map[string]any{"name": "Узел", "lines": []domain.MaterialLine{line, line}}, 400)
	write("devices", "", map[string]any{"name": "Узел", "lines": []domain.MaterialLine{line}}, 200)
	device := board.Devices[0]
	device.Steps = []string{"Сборка", "Проверка"}
	write("devices", device.ID, device, 200)
	write("parts", p, nil, 400)
	order := domain.ProductionOrder{ProductionRow: domain.ProductionRow{Name: "П-1"}, DeviceID: device.ID, Quantity: 2, Status: "planned", Date: "2026-12-20"}
	write("orders", "", order, 200)
	id := board.Orders[0].ID
	order.Status = "active"
	order.Completed = 1
	order.Snapshot = &domain.Device{}
	write("orders", id, order, 400)
	receipt := domain.Receipt{ProductionRow: domain.ProductionRow{Name: "Склад"}, Lines: []domain.MaterialLine{{PartID: p, Amount: 6000}}, Status: "expected", Date: "2026-12-17"}
	write("receipts", "", receipt, 200)
	write("orders", id, order, 400)
	receipt.Status = "received"
	write("receipts", board.Receipts[0].ID, receipt, 200)
	write("orders", id, order, 200)
	if board.Orders[0].Snapshot.Lines[0].Amount != 4000 {
		t.Fatal("trusted client snapshot")
	}
	device.Lines[0].Amount = 20000
	device.Steps = []string{"Другой маршрут"}
	write("devices", device.ID, device, 200)
	write("receipts", board.Receipts[0].ID, nil, 400)
	shipment := domain.Shipment{ProductionRow: domain.ProductionRow{Name: "Получатель"}, OrderID: id, Quantity: 2, Status: "sent", Date: "2026-12-19"}
	write("shipments", "", shipment, 400)
	shipment.Quantity = 1
	shipment.Serials = "SN-1"
	write("shipments", "", shipment, 200)
	order.Completed = 2
	order.Status = "done"
	write("orders", id, order, 400)
	order.Checks = []int{0, 1}
	write("orders", id, order, 200)
	if board.Orders[0].Snapshot.Lines[0].Amount != 4000 {
		t.Fatal("BOM changed after release")
	}
	write("shipments", "", shipment, 400)
	shipment.Serials = "SN-2"
	write("shipments", "", shipment, 200)
	write("orders", id, nil, 400)
	write("guides", "", map[string]string{"name": "Сборка", "link": "javascript:alert(1)"}, 400)
	write("guides", "", map[string]string{"name": "Сборка", "body": "Шаг 1", "deviceId": device.ID}, 200)
	write("guides", board.Guides[0].ID, nil, 200)
	if board.Activity[0].Action != "remove" || len(board.Guides) != 0 {
		t.Fatal("guide removal")
	}
}

func TestProductionSharingAndScope(t *testing.T) {
	service := productionService(t)
	editor := strings.Repeat("a", 32)
	viewer := strings.Repeat("b", 32)
	cfg := &ProductionSharing{Listen: "127.0.0.1:0", Users: []productionUser{{Token: editor, Name: "Мастер"}, {Token: viewer, Name: "Наблюдатель", ReadOnly: true}}}
	if !cfg.valid() {
		t.Fatal("rejected local listener")
	}
	cfg.Listen = "0.0.0.0:9001"
	if cfg.valid() {
		t.Fatal("external plaintext listener")
	}
	host := httptest.NewServer(cfg.handler(service))
	defer host.Close()
	for _, endpoint := range []string{"/api/state", "/api/backup", "/api/connections", "/"} {
		r, _ := http.NewRequest("GET", host.URL+endpoint, nil)
		r.Header.Set("Authorization", "Bearer "+editor)
		res, err := host.Client().Do(r)
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		if res.StatusCode != 404 {
			t.Fatal("personal route on team listener", endpoint)
		}
	}
	clientService := productionService(t)
	client := func(token string) http.Handler {
		c := &ProductionSharing{URL: host.URL, Token: token}
		if !c.valid() {
			t.Fatal("invalid client")
		}
		return NewWithProduction(clientService, t.TempDir(), c)
	}
	write, read := client(editor), client(viewer)
	productionCall(t, client(strings.Repeat("x", 32)), nil, 401)
	initial := productionCall(t, read, nil, 200)
	if !initial.ReadOnly || !initial.Shared || initial.Demo {
		t.Fatal("reader flags")
	}
	change := &application.ProductionChange{Kind: "parts", Data: json.RawMessage(`{"name":"Кабель","unit":"м","opening":1250}`)}
	productionCall(t, read, change, 403)
	saved := productionCall(t, write, change, 200)
	if saved.Board.Activity[0].Author != "Мастер" || !saved.Shared || saved.ReadOnly {
		t.Fatal("invalid editor identity")
	}
	productionCall(t, write, change, 409)
	if productionCall(t, read, nil, 200).Board.Revision != saved.Board.Revision {
		t.Fatal("reader did not see changes")
	}
	if len(productionCall(t, New(clientService, t.TempDir()), nil, 200).Board.Parts) != 0 {
		t.Fatal("copied shared records into personal database")
	}
	ctx := context.Background()
	profile, err := clientService.ProductionProfile(ctx)
	if err != nil {
		t.Fatal(err)
	}
	profile.Demo = true
	if err = clientService.Settings(ctx, profile); err != nil {
		t.Fatal(err)
	}
	demo := productionCall(t, read, nil, 200)
	if demo.Shared || !demo.Demo || len(demo.Board.Parts) < 2 {
		t.Fatal("demo not isolated")
	}
	change.Revision = saved.Board.Revision
	productionCall(t, write, change, 409)
	profile.Modules["production"] = false
	if err = clientService.Settings(ctx, profile); err != nil {
		t.Fatal(err)
	}
	productionCall(t, read, nil, 403)
}

func TestConcurrentProductionUpdates(t *testing.T) {
	s := productionService(t)
	ctx := context.Background()
	results := make(chan error, 2)
	for range 2 {
		go func() {
			_, err := s.Production(ctx, false, "Мастер", &application.ProductionChange{Kind: "parts", Data: json.RawMessage(`{"name":"Винт","unit":"шт"}`)})
			results <- err
		}()
	}
	a, b := <-results, <-results
	if (a == nil) == (b == nil) {
		t.Fatalf("exactly one update must succeed: %v, %v", a, b)
	}
	for _, err := range []error{a, b} {
		if err != nil && err != application.ErrConflict && err != domain.ErrRevision {
			t.Fatal(err)
		}
	}
}
