package domain

import "time"

// Component quantities use thousandths of the chosen unit. Finished devices
// and order quantities are always whole units.
type MaterialLine struct {
	PartID string `json:"partId"`
	Amount int64  `json:"amount"`
}

type ProductionFile struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	Type string `json:"type"`
	Size int64  `json:"size"`
}

type ProductionUpload struct {
	ProductionFile
	Content []byte
}

type ProductionRow struct {
	Files []ProductionFile `json:"files,omitempty"`
	ID    string           `json:"id"`
	Name  string           `json:"name"`
	Notes string           `json:"notes"`
}

func (row *ProductionRow) Row() *ProductionRow { return row }

type Part struct {
	ProductionRow
	Code     string `json:"code"`
	Category string `json:"category"`
	Unit     string `json:"unit"`
	Opening  int64  `json:"opening"`
	Location string `json:"location"`
}

type Device struct {
	ProductionRow
	Code    string         `json:"code"`
	Version string         `json:"version"`
	Lines   []MaterialLine `json:"lines"`
	Steps   []string       `json:"steps,omitempty"`
}

type LineTask struct {
	ProductionRow
	Line       string   `json:"line"`
	Owner      string   `json:"owner"` // First assignee for older clients.
	Assignees  []string `json:"assignees,omitempty"`
	Completed  int64    `json:"completed"`
	OrderID    string   `json:"orderId"`
	DeviceID   string   `json:"deviceId"`
	Quantity   int64    `json:"quantity"`
	Status     string   `json:"status"`
	Date       string   `json:"date"`
	CreatedAt  string   `json:"createdAt"`
	StartedAt  string   `json:"startedAt,omitempty"`
	FinishedAt string   `json:"finishedAt,omitempty"`
}

type ProductionOrder struct {
	Project    string `json:"project,omitempty"`
	ProjectURL string `json:"projectUrl,omitempty"`
	ProductionRow
	DeviceID  string `json:"deviceId"`
	Owner     string `json:"owner"`
	Start     string `json:"start"`
	Date      string `json:"date"`
	Quantity  int64  `json:"quantity"`
	Completed int64  `json:"completed"`
	Checks    []int  `json:"checks,omitempty"`
	// The server takes this snapshot when the order is released.
	Snapshot *Device `json:"snapshot,omitempty"`
	Status   string  `json:"status"`
}

type Receipt struct {
	ProductionRow
	Code   string         `json:"code"`
	Date   string         `json:"date"`
	Status string         `json:"status"`
	Lines  []MaterialLine `json:"lines"`
}

type Shipment struct {
	TaskID        string `json:"taskId,omitempty"`
	Contact       string `json:"contact,omitempty"`
	Phone         string `json:"phone,omitempty"`
	Email         string `json:"email,omitempty"`
	Vehicle       string `json:"vehicle,omitempty"`
	Carrier       string `json:"carrier,omitempty"`
	SentDate      string `json:"sentDate,omitempty"`
	ETA           string `json:"eta,omitempty"`
	DeliveredDate string `json:"deliveredDate,omitempty"`
	ProductionRow
	OrderID  string `json:"orderId"`
	Date     string `json:"date"`
	Status   string `json:"status"`
	Quantity int64  `json:"quantity"`
	Address  string `json:"address"`
	Tracking string `json:"tracking"`
	Serials  string `json:"serials"`
}

type ProductionGuide struct {
	ProductionRow
	DeviceID string `json:"deviceId"`
	Version  string `json:"version"`
	Link     string `json:"link"`
	Body     string `json:"body"`
}

type ProductionEvent struct {
	At     time.Time `json:"at"`
	Author string    `json:"author"`
	Kind   string    `json:"kind"`
	ID     string    `json:"id"`
	Name   string    `json:"name"`
	Action string    `json:"action"`
	Detail string    `json:"detail"`
}

// A movement is the signed difference caused by one saved document. Existing
// balances imported from older boards have no timestamp.
type ProductionMovement struct {
	At       string         `json:"at,omitempty"`
	Author   string         `json:"author,omitempty"`
	Kind     string         `json:"kind"`
	ID       string         `json:"id"`
	Name     string         `json:"name"`
	DeviceID string         `json:"deviceId,omitempty"`
	Quantity int64          `json:"quantity,omitempty"`
	Lines    []MaterialLine `json:"lines"`
	OrderID  string         `json:"orderId,omitempty"`
	Reason   string         `json:"reason,omitempty"`
}

type ProductionBoard struct {
	Movements []ProductionMovement `json:"movements"`
	Tasks     []LineTask           `json:"tasks"`
	Revision  string               `json:"revision"`
	Parts     []Part               `json:"parts"`
	Devices   []Device             `json:"devices"`
	Orders    []ProductionOrder    `json:"orders"`
	Receipts  []Receipt            `json:"receipts"`
	Shipments []Shipment           `json:"shipments"`
	Guides    []ProductionGuide    `json:"guides"`
	Activity  []ProductionEvent    `json:"activity"`
}
