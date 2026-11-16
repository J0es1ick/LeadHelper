package integrations

import (
	"context"
	"errors"
	"leadhelper/internal/domain"
	"strconv"
)

// These are other participants' read positions, never the current user's last_id.
// Kept separate from loading messages so slow receipt requests do not block a chat.
func (b *Bitrix) chatReceipts(ctx context.Context, dialog string) (domain.RemotePage, error) {
	out := domain.RemotePage{Items: []domain.RemoteItem{}, AccountID: b.AccountID()}
	if !remoteID.MatchString(dialog) {
		return out, errors.New("Некорректный диалог")
	}
	var info struct {
		Readers []map[string]any `json:"readed_list"`
	}
	if _, e := b.call(ctx, "im.dialog.get", map[string]any{"DIALOG_ID": dialog}, &info); e != nil {
		return out, e
	}
	for _, r := range info.Readers {
		user, message := str(r["user_id"]), str(r["message_id"])
		if !bitrixFileID.MatchString(user) || user == b.userID() {
			continue
		}
		n, e := strconv.ParseInt(message, 10, 64)
		if e != nil || n <= 0 || n >= 1<<53 {
			continue
		}
		name := str(r["user_name"])
		if name == "" {
			name = "Участник чата"
		}
		out.Items = append(out.Items, domain.RemoteItem{ID: user, Title: name, MessageID: strconv.FormatInt(n, 10)})
	}
	return out, nil
}
