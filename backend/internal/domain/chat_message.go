package domain

import (
	"errors"
	"strconv"
	"strings"
	"unicode/utf8"
)

type ChatMessage struct {
	Text      string `json:"text"`
	ReplyToID string `json:"replyToId,omitempty"`
	AccountID string `json:"accountId,omitempty"`
}

func (m ChatMessage) Validate() error {
	if strings.TrimSpace(m.Text) == "" || utf8.RuneCountInString(m.Text) > 10000 {
		return errors.New("Укажите текст до 10 000 символов")
	}
	if m.ReplyToID != "" {
		id, err := strconv.ParseInt(m.ReplyToID, 10, 64)
		if err != nil || id < 1 || id >= 1<<53 || strconv.FormatInt(id, 10) != m.ReplyToID {
			return errors.New("Некорректное исходное сообщение")
		}
	}
	return nil
}
