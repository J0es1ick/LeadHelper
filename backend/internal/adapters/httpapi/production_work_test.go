package httpapi

import (
	"bytes"
	"context"
	"encoding/json"
	"leadhelper/internal/application"
	"leadhelper/internal/domain"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
)

func TestProductionWorkTicketsAndShipping(t *testing.T) {
	h := New(productionService(t), t.TempDir())
	board := productionCall(t, h, nil, 200).Board
	write := func(kind, id string, data any, want int, lines ...string) {
		t.Helper()
		buf, err := json.Marshal(data)
		if err != nil {
			t.Fatal(err)
		}
		change := &application.ProductionChange{Revision: board.Revision, Kind: kind, ID: id, Data: buf, Generate: lines, Remove: data == nil}
		r := productionCall(t, h, change, want)
		if want == 200 {
			board = r.Board
		} else if productionCall(t, h, nil, 200).Board.Revision != board.Revision {
			t.Fatal("failed write changed board")
		}
	}
	write("devices", "", map[string]string{"name": "Терминал"}, 200)
	order := domain.ProductionOrder{ProductionRow: domain.ProductionRow{Name: "Т-01"}, Project: "Склад", ProjectURL: "https://example.test/docs", Date: "2026-12-20", Owner: "Мастер", Status: "planned", DeviceID: board.Devices[0].ID, Quantity: 5}
	write("orders", "", order, 400, "Резка", "Неизвестная")
	if len(productionCall(t, h, nil, 200).Board.Orders) > 0 {
		t.Fatal("partial order")
	}
	write("orders", "", order, 200, "Резка", "Гибка", "Сварка", "Покраска", "Сборка")
	id := board.Orders[0].ID
	write("orders", id, order, 200, "Сборка", "Резка")
	if len(board.Tasks) != 5 {
		t.Fatal("duplicate tasks")
	}
	for _, job := range board.Tasks {
		if job.OrderID != id || job.DeviceID != order.DeviceID || job.Quantity != 5 || job.Owner != order.Owner || job.Date != order.Date || job.CreatedAt == "" {
			t.Fatal("task defaults")
		}
	}
	task := board.Tasks[0]
	task.Completed = task.Quantity + 1
	write("tasks", task.ID, task, 400)
	task.Completed = 2
	write("tasks", task.ID, task, 200)
	if board.Tasks[0].Status != "active" || board.Tasks[0].Completed != 2 || board.Orders[0].Completed != 0 {
		t.Fatal("partial line output changed the order")
	}
	task.Status = "paused"
	write("tasks", task.ID, task, 200)
	if board.Tasks[0].Completed != 2 || board.Tasks[0].Status != "paused" {
		t.Fatal("pause lost progress")
	}
	task.Status = "finished"
	task.FinishedAt = "invalid"
	write("tasks", task.ID, task, 200)
	task = board.Tasks[0]
	if task.FinishedAt == "" || task.FinishedAt == "invalid" || task.StartedAt == "" || board.Orders[0].Completed != 0 || task.Completed != task.Quantity {
		t.Fatal("task timestamps or stock")
	}
	task.Status = "paused"
	write("tasks", task.ID, task, 200)
	if board.Tasks[0].FinishedAt != "" || board.Tasks[0].Completed != 0 {
		t.Fatal("reopened task counted as finished")
	}
	order.Status = "cancelled"
	write("orders", id, order, 400)
	write("orders", id, nil, 400)
	task.DeviceID = "other"
	write("tasks", task.ID, task, 400)
	ship := domain.Shipment{ProductionRow: domain.ProductionRow{Name: "Клиент", Notes: "Проверено"}, OrderID: id, TaskID: task.ID, Date: "2026-12-21", ETA: "2026-12-22", Contact: "Склад", Phone: "+7", Email: "test@example.org", Vehicle: "Фургон", Carrier: "Перевозчик", Address: "Город", Status: "planned", Quantity: 1}
	write("shipments", "", ship, 200)
	got := productionCall(t, h, nil, 200).Board.Shipments[0]
	if got.Email != ship.Email || got.Contact != ship.Contact || got.Carrier != ship.Carrier || got.ETA != ship.ETA || got.TaskID != ship.TaskID {
		t.Fatal("shipment fields lost")
	}
	write("tasks", task.ID, nil, 400)
	ship.ETA = "2026-12-19"
	write("shipments", got.ID, ship, 400)
	ship.ETA = ""
	ship.TaskID = "missing"
	write("shipments", got.ID, ship, 400)
	ship.TaskID = ""
	ship.Email = "invalid"
	write("shipments", got.ID, ship, 400)
	ship.Email = ""
	ship.DeliveredDate = "2026-12-23"
	write("shipments", got.ID, ship, 400)
}

func TestProductionLineAssignees(t *testing.T) {
	h := New(productionService(t), t.TempDir())
	board := productionCall(t, h, &application.ProductionChange{
		Kind: "devices", Data: json.RawMessage(`{"name":"Терминал"}`),
	}, 200).Board
	order := domain.ProductionOrder{
		ProductionRow: domain.ProductionRow{Name: "Т-02"}, DeviceID: board.Devices[0].ID,
		Owner: "Мастер", Status: "planned", Quantity: 2, Date: "2026-12-20",
	}
	data, err := json.Marshal(order)
	if err != nil {
		t.Fatal(err)
	}
	c := application.ProductionChange{Revision: board.Revision, Kind: "orders", Data: data, Generate: []string{"Гибка", "Резка", "Сварка", "Покраска"}}
	for _, bad := range []map[string][]string{
		{"Сборка": {"Лишний сотрудник"}}, {"Гибка": {strings.Repeat("я", 121)}}, {"Резка": {"Два\nимени"}}, {"Резка": {"Иван", "   "}}, {"Резка": nil},
	} {
		c.LineAssignees = bad
		productionCall(t, h, &c, 400)
	}
	c.LineAssignees = map[string][]string{"Резка": {"  Олег  ", "Сергей", "олег"}, "Гибка": {"Ирина"}, "Покраска": {}}
	board = productionCall(t, h, &c, 200).Board
	if len(board.Orders) != 1 || board.Orders[0].Owner != "Мастер" || len(board.Tasks) != 4 {
		t.Fatal("incorrect order or task count")
	}
	c.Revision = board.Revision
	c.ID = board.Orders[0].ID
	c.Generate = []string{"Резка", "Сборка"}
	c.LineAssignees = map[string][]string{"Резка": {"Другой мастер"}, "Сборка": {"Алексей", "Ирина"}}
	productionCall(t, h, &c, 200)
	board = productionCall(t, h, nil, 200).Board
	want := map[string][]string{"Резка": {"Олег", "Сергей"}, "Гибка": {"Ирина"}, "Сварка": {"Мастер"}, "Покраска": {}, "Сборка": {"Алексей", "Ирина"}}
	var cut domain.LineTask
	for _, task := range board.Tasks {
		people, ok := want[task.Line]
		if !ok || !slices.Equal(people, task.Assignees) {
			t.Fatalf("unexpected assignees for %q: %v", task.Line, task.Assignees)
		}
		if task.Line == "Резка" {
			cut = task
		}
		delete(want, task.Line)
	}
	if len(want) != 0 {
		t.Fatalf("missing assignments: %v", want)
	}
	if cut.Owner != "Олег" {
		t.Fatal("missing legacy owner")
	}
	edit := func(names []string, status string, expected ...string) {
		t.Helper()
		fields := map[string]any{"name": cut.Name, "owner": cut.Owner, "line": cut.Line, "orderId": cut.OrderID, "deviceId": cut.DeviceID, "date": cut.Date, "quantity": cut.Quantity, "status": status}
		if names != nil {
			fields["assignees"] = names
		}
		body, err := json.Marshal(fields)
		if err != nil {
			t.Fatal(err)
		}
		board = productionCall(t, h, &application.ProductionChange{Revision: board.Revision, Kind: "tasks", ID: cut.ID, Data: body}, 200).Board
		for _, row := range board.Tasks {
			if row.ID == cut.ID {
				cut = row
			}
		}
		if !slices.Equal(expected, cut.Assignees) || len(expected) == 0 && cut.Owner != "" {
			t.Fatalf("assignment on edit: %#v", cut)
		}
	}
	edit(nil, "active", "Олег", "Сергей")
	edit([]string{"Ирина", "Сергей"}, "paused", "Ирина", "Сергей")
	edit([]string{}, "planned")
}

func TestProductionSharedMedia(t *testing.T) {
	s := productionService(t)
	token, view := strings.Repeat("x", 32), strings.Repeat("y", 32)
	cfg := &ProductionSharing{Users: []productionUser{{Token: token, Name: "Редактор"}, {Token: view, Name: "Чтение", ReadOnly: true}}}
	srv := httptest.NewServer(cfg.handler(s))
	defer srv.Close()
	clientService := productionService(t)
	client := func(key string) http.Handler {
		return NewWithProduction(clientService, t.TempDir(), &ProductionSharing{URL: srv.URL, Token: key})
	}
	h, read := client(token), client(view)
	post := func(handler http.Handler, change application.ProductionChange, want int, files ...[]byte) *domain.ProductionBoard {
		t.Helper()
		var b bytes.Buffer
		writer := multipart.NewWriter(&b)
		msg, _ := json.Marshal(change)
		if err := writer.WriteField("change", string(msg)); err != nil {
			t.Fatal(err)
		}
		for _, content := range files {
			p, err := writer.CreateFormFile("file", "Фотография.png")
			if err != nil {
				t.Fatal(err)
			}
			if _, err = p.Write(content); err != nil {
				t.Fatal(err)
			}
		}
		if err := writer.Close(); err != nil {
			t.Fatal(err)
		}
		r := httptest.NewRequest("POST", "http://localhost/api/production", &b)
		r.Header.Set("X-LeadHelper", "1")
		r.Header.Set("Content-Type", writer.FormDataContentType())
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, r)
		if w.Code != want {
			t.Fatalf("expected %d, got %d: %s", want, w.Code, w.Body.String())
		}
		if want != 200 {
			return nil
		}
		var result productionResponse
		if err := json.Unmarshal(w.Body.Bytes(), &result); err != nil {
			t.Fatal(err)
		}
		return result.Board
	}
	get := func(id string, partial bool, want int) []byte {
		t.Helper()
		r := httptest.NewRequest("GET", "http://localhost/api/production?file="+id, nil)
		if partial {
			r.Header.Set("Range", "bytes=1-3")
		}
		w := httptest.NewRecorder()
		read.ServeHTTP(w, r)
		if w.Code != want {
			t.Fatalf("media response %d: %s", w.Code, w.Body.String())
		}
		return w.Body.Bytes()
	}
	png := []byte("\x89PNG\r\n\x1a\ncontent")
	video := []byte("\x00\x00\x00\x18ftypmp42\x00\x00\x00\x00isommp42")
	c := application.ProductionChange{Kind: "devices", Data: json.RawMessage(`{"name":"Тест"}`)}
	post(read, c, 403, png)
	post(h, c, 400, []byte("plain text"))
	post(h, c, 400, png, png, png, png, png, png, png, png, png, png, png)
	b := post(h, c, 200, png, video)
	post(h, c, 409, png)
	model := b.Devices[0]
	if len(model.Files) != 2 || model.Files[1].Type != "video/mp4" {
		t.Fatal("missing files")
	}
	id := model.Files[0].ID
	if !bytes.Equal(get(id, false, 200), png) || !bytes.Equal(get(model.Files[1].ID, true, 206), video[1:4]) {
		t.Fatal("wrong content")
	}
	if _, err := s.ProductionFile(context.Background(), true, id); err != application.ErrNotFound {
		t.Fatal("demo leaked file")
	}
	c.Revision = b.Revision
	c.Data, _ = json.Marshal(model)
	productionCall(t, h, &c, 400)
	c.ID = model.ID
	c.Data = json.RawMessage(`{"name":"Изменено"}`)
	b = productionCall(t, h, &c, 200).Board
	if len(b.Devices[0].Files) != 2 {
		t.Fatal("omitted files must be kept")
	}
	c.Revision = b.Revision
	c.Data = json.RawMessage(`{"name":"Изменено","files":[]}`)
	b = productionCall(t, h, &c, 200).Board
	get(id, false, 404)
	c.Revision = b.Revision
	b = post(h, c, 200, png)
	id = b.Devices[0].Files[0].ID
	c.Revision = b.Revision
	c.Remove = true
	productionCall(t, h, &c, 200)
	get(id, false, 404)
}
