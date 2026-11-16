package integrations

import (
	"context"
	"errors"
	"leadhelper/internal/domain"
	"net/url"
	"strconv"
)

func (b *Bitrix) SendChatMessage(ctx context.Context, dialog string, message domain.ChatMessage) error {
	if !remoteID.MatchString(dialog) {
		return errors.New("Некорректный диалог")
	}
	if e := message.Validate(); e != nil {
		return e
	}
	if message.AccountID != "" && message.AccountID != b.AccountID() {
		return errors.New("Подключение Битрикса изменилось. Откройте чат заново")
	}
	args := map[string]any{"DIALOG_ID": dialog, "MESSAGE": message.Text}
	if message.ReplyToID != "" {
		args["REPLY_ID"], _ = strconv.ParseInt(message.ReplyToID, 10, 64)
	}
	var result any
	if _, e := b.call(ctx, "im.message.add", args, &result); e != nil {
		return e
	}
	if !bitrixFileID.MatchString(str(result)) {
		return errors.New("Не удалось подтвердить отправку сообщения. Проверьте чат перед повтором")
	}
	return nil
}
func (p LiveBitrix) SendChatMessage(ctx context.Context, dialog string, message domain.ChatMessage) error {
	return p.Hub.bitrix().SendChatMessage(ctx, dialog, message)
}

func (b *Bitrix) messageReply(message map[string]any, dialog string) *domain.MessageReference {
	params := obj(message["params"])
	for _, raw := range []any{params["REPLY_ID"], params["replyId"], message["reply_id"], message["replyId"]} {
		if values, ok := raw.([]any); ok && len(values) > 0 {
			raw = values[0]
		}
		id := str(raw)
		n, e := strconv.ParseInt(id, 10, 64)
		if e == nil && n > 0 && n < 1<<53 && id != str(message["id"]) {
			return &domain.MessageReference{DialogID: dialog, MessageID: strconv.FormatInt(n, 10), URL: b.base() + "/online/?IM_DIALOG=" + url.QueryEscape(dialog) + "&IM_MESSAGE=" + strconv.FormatInt(n, 10)}
		}
	}
	return nil
}
