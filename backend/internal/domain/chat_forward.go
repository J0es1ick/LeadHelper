package domain

import (
	"errors"
	"regexp"
	"strconv"
)

const ChatForwardLimit = 20

type ChatForwardMessage struct {
	MessageID string `json:"messageId"`
	RequestID string `json:"requestId"`
}
type ChatForward struct {
	AccountID string               `json:"accountId"`
	Messages  []ChatForwardMessage `json:"messages"`
}
type ChatForwardOutcome struct {
	MessageID    string `json:"messageId"`
	NewMessageID string `json:"newMessageId,omitempty"`
	Error        string `json:"error,omitempty"`
	Uncertain    bool   `json:"uncertain,omitempty"`
}
type ChatForwardResult struct {
	Items []ChatForwardOutcome `json:"items"`
}

var forwardUUID = regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$`)

func (f ChatForward) Validate() error {
	if f.AccountID == "" || len(f.AccountID) > 100 {
		return errors.New("Обновите список чатов перед пересылкой")
	}
	if len(f.Messages) == 0 || len(f.Messages) > ChatForwardLimit {
		return errors.New("Выберите от 1 до 20 сообщений")
	}
	ids, requests := map[string]bool{}, map[string]bool{}
	for _, m := range f.Messages {
		n, e := strconv.ParseInt(m.MessageID, 10, 64)
		if e != nil || n < 1 || n >= 1<<53 || strconv.FormatInt(n, 10) != m.MessageID || !forwardUUID.MatchString(m.RequestID) || ids[m.MessageID] || requests[m.RequestID] {
			return errors.New("Некорректный список сообщений для пересылки")
		}
		ids[m.MessageID], requests[m.RequestID] = true, true
	}
	return nil
}
