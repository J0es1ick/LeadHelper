package integrations

import (
	"context"
	"encoding/json"
	"errors"
	"leadhelper/internal/domain"
	"strconv"
	"strings"
	"unicode/utf8"
)

func (b *Bitrix) ForwardChatMessages(ctx context.Context, dialog string, forward domain.ChatForward) (domain.ChatForwardResult, error) {
	out := domain.ChatForwardResult{Items: []domain.ChatForwardOutcome{}}
	if !remoteID.MatchString(dialog) {
		return out, errors.New("Некорректный диалог")
	}
	if e := forward.Validate(); e != nil {
		return out, e
	}
	if forward.AccountID != b.AccountID() {
		return out, errors.New("Подключение Битрикса изменилось. Откройте чат заново")
	}
	ids := make([]string, 0, len(forward.Messages))
	for _, m := range forward.Messages {
		ids = append(ids, strconv.Quote(m.RequestID)+":"+m.MessageID)
	}
	var result map[string]any
	// Use native forwarding: Bitrix preserves authors and attachments and deduplicates UUIDs.
	// A successful HTTP response can still contain refused or unconfirmed messages.
	_, e := b.call(ctx, "im.v2.Chat.Message.send", map[string]any{"dialogId": dialog, "fields": map[string]any{"forwardIds": json.RawMessage("{" + strings.Join(ids, ",") + "}")}}, &result)
	if e != nil {
		return out, e
	}
	confirmed, failed := obj(result["uuidMap"]), obj(result["failureMap"])
	for _, m := range forward.Messages {
		item := domain.ChatForwardOutcome{MessageID: m.MessageID}
		id := str(confirmed[m.RequestID])
		if n, e := strconv.ParseInt(id, 10, 64); e == nil && n > 0 && n < 1<<53 {
			item.NewMessageID = strconv.FormatInt(n, 10)
		} else if _, found := failed[m.RequestID]; found {
			item.Error = "Битрикс24 не разрешил переслать это сообщение. Возможно, оно удалено или доступ ограничен."
		} else {
			item.Error = "Битрикс24 не подтвердил пересылку. Можно повторить запрос без создания дублей."
			item.Uncertain = true
		}
		out.Items = append(out.Items, item)
	}
	return out, nil
}
func (p LiveBitrix) ForwardChatMessages(ctx context.Context, dialog string, forward domain.ChatForward) (domain.ChatForwardResult, error) {
	return p.Hub.bitrix().ForwardChatMessages(ctx, dialog, forward)
}

func (b *Bitrix) chatTargets(ctx context.Context, q domain.RemoteQuery) (domain.RemotePage, error) {
	out := domain.RemotePage{Items: []domain.RemoteItem{}, AccountID: b.AccountID()}
	term := strings.TrimSpace(q.Search)
	if utf8.RuneCountInString(term) < 2 || utf8.RuneCountInString(term) > 100 {
		return out, errors.New("Введите от 2 до 100 символов для поиска")
	}
	offset, e := remoteStart(q.Cursor)
	if e != nil {
		return out, e
	}
	for _, kind := range []string{"chat", "user"} {
		var rows []map[string]any
		meta, e := b.callPage(ctx, "im.search."+kind+".list", map[string]any{"FIND": term, "OFFSET": offset, "LIMIT": 25}, &rows)
		if e != nil {
			return out, e
		}
		if meta.Next != "" || len(rows) == 25 {
			out.Next = strconv.Itoa(offset + 25)
		}
		if len(rows) > 25 {
			rows = rows[:25]
		}
		for _, row := range rows {
			id := str(row["id"])
			if !bitrixFileID.MatchString(id) {
				continue
			}
			title := str(row["name"])
			if title == "" {
				title = str(row["title"])
			}
			text := str(row["work_position"])
			if kind == "chat" {
				id = "chat" + id
				text = "Групповой чат"
			}
			out.Items = append(out.Items, domain.RemoteItem{ID: id, Title: title, Text: text, Kind: "chat", AvatarURL: b.avatarURL(row["avatar"])})
		}
	}
	return out, nil
}
