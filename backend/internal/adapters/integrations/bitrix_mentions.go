package integrations

import (
	"context"
	"errors"
	"leadhelper/internal/domain"
	"regexp"
	"strconv"
	"strings"
)

// Anchors are loaded independently of recent dialogs: one request for every
// chat, including mentions followed by newer, unrelated messages.
func (b *Bitrix) chatMentions(ctx context.Context) (domain.RemotePage, error) {
	out := domain.RemotePage{AccountID: b.AccountID(), Items: []domain.RemoteItem{}}
	var result struct {
		Anchors []map[string]any `json:"anchors"`
	}
	if _, err := b.call(ctx, "im.v2.Anchor.list", map[string]any{}, &result); err != nil {
		return out, err
	}
	if result.Anchors == nil {
		return out, errors.New("Битрикс24 не вернул список упоминаний")
	}
	seen := map[string]bool{}
	for _, anchor := range result.Anchors {
		if str(anchor["type"]) != "mention" {
			continue
		}
		chat, message := str(anchor["chatId"]), str(anchor["messageId"])
		if !positiveMessageID(chat) || !positiveMessageID(message) || seen[chat+":"+message] {
			continue
		}
		seen[chat+":"+message] = true
		out.Items = append(out.Items, domain.RemoteItem{ID: message, ChatID: chat, Kind: "mention", Title: "Вас упомянули", MessageID: message})
	}
	return out, nil
}

func positiveMessageID(value string) bool {
	n, err := strconv.ParseInt(value, 10, 64)
	return err == nil && n > 0 && n < 1<<53 && strconv.FormatInt(n, 10) == value
}

// Acknowledgement only removes the specified mentions in this dialog. It does
// not clear reactions or mentions in messages the user has not viewed.
func (b *Bitrix) ReadChatMentions(ctx context.Context, dialog string, ids []string) error {
	if !remoteID.MatchString(dialog) || len(ids) == 0 || len(ids) > 100 {
		return errors.New("Некорректные упоминания")
	}
	for _, id := range ids {
		if !positiveMessageID(id) {
			return errors.New("Некорректное сообщение")
		}
	}
	chat := strings.TrimPrefix(dialog, "chat")
	if !strings.HasPrefix(dialog, "chat") {
		var info map[string]any
		if _, err := b.call(ctx, "im.dialog.get", map[string]any{"DIALOG_ID": dialog}, &info); err != nil {
			return err
		}
		chat = str(info["id"])
	}
	page, err := b.chatMentions(ctx)
	if err != nil {
		return err
	}
	requested := map[string]bool{}
	for _, id := range ids {
		requested[id] = true
	}
	confirmed := []int64{}
	for _, item := range page.Items {
		if item.ChatID == chat && requested[item.ID] {
			id, _ := strconv.ParseInt(item.ID, 10, 64)
			confirmed = append(confirmed, id)
		}
	}
	if len(confirmed) == 0 {
		return nil
	} // Already read remotely.
	var success bool
	if _, err = b.call(ctx, "im.v2.Anchor.read", map[string]any{"messageIds": confirmed}, &success); err != nil {
		return err
	}
	if !success {
		return errors.New("Битрикс24 не подтвердил прочтение упоминания")
	}
	return nil
}

var mentionTag = regexp.MustCompile(`(?i)\[USER=(all|[1-9][0-9]*)(?:\s+[^\]]*)?\]`)
var quotedMention = regexp.MustCompile(`(?is)\[(?:CODE|QUOTE)(?:[ =][^\]]*)?\].*?(?:\[/(?:CODE|QUOTE)\]|$)`)

// Older portals can still identify a direct mention in the last unread message.
func recentMentions(row map[string]any, self string) []string {
	message := obj(row["message"])
	id := str(message["id"])
	if integer(row["counter"]) <= 0 || str(message["author_id"]) == self || str(message["author_id"]) == "0" || !positiveMessageID(id) {
		return nil
	}
	if read := str(row["last_id"]); positiveMessageID(read) {
		n, _ := strconv.ParseInt(id, 10, 64)
		r, _ := strconv.ParseInt(read, 10, 64)
		if n <= r {
			return nil
		}
	}
	text := quotedMention.ReplaceAllString(str(message["text"]), "")
	for _, match := range mentionTag.FindAllStringSubmatch(text, -1) {
		if match[1] == self || strings.EqualFold(match[1], "all") {
			return []string{id}
		}
	}
	return nil
}
