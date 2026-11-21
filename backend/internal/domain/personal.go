package domain

import (
	"errors"
	"time"
)

var ErrRevision = errors.New("Запись изменилась. Обновите её перед сохранением")

type ResourceRef struct {
	Kind         string `json:"kind"`
	Provider     string `json:"provider,omitempty"`
	ConnectionID string `json:"connectionId,omitempty"`
	ExternalID   string `json:"externalId,omitempty"`
	URL          string `json:"url,omitempty"`
}
type ActionItem struct {
	ID        string       `json:"id"`
	Title     string       `json:"title"`
	Body      string       `json:"body"`
	Status    string       `json:"status"`
	ProjectID string       `json:"projectId,omitempty"`
	DueDate   string       `json:"dueDate,omitempty"`
	RemindAt  *time.Time   `json:"remindAt,omitempty"`
	Source    *ResourceRef `json:"source,omitempty"`
	TaskID    string       `json:"taskId,omitempty"`
	RequestID string       `json:"requestId,omitempty"`
	Version   int          `json:"version"`
	CreatedAt time.Time    `json:"createdAt"`
	UpdatedAt time.Time    `json:"updatedAt"`
}
type ActionQuery struct {
	Status, Search, ProjectID string
	Page, Limit               int
}
type ActionReminderReceipt struct {
	ID       string    `json:"id"`
	RemindAt time.Time `json:"remindAt"`
}
type ActionPage struct {
	Items  []ActionItem   `json:"items"`
	Total  int            `json:"total"`
	Page   int            `json:"page"`
	Limit  int            `json:"limit"`
	Counts map[string]int `json:"counts"`
}
type ContextItem struct {
	ID        string       `json:"id"`
	ProjectID string       `json:"projectId"`
	Kind      string       `json:"kind"`
	Title     string       `json:"title"`
	Body      string       `json:"body"`
	Resource  *ResourceRef `json:"resource,omitempty"`
	Version   int          `json:"version"`
	UpdatedAt time.Time    `json:"updatedAt"`
}
type ContextPage struct {
	Items []ContextItem `json:"items"`
	Total int           `json:"total"`
	Page  int           `json:"page"`
	Limit int           `json:"limit"`
}
