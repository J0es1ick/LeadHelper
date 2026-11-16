package integrations

import (
	"context"
	"errors"
	"leadhelper/internal/domain"
	"strconv"
)

// im.counters.get covers all dialogs in one request, including those outside
// the current recent-chat page. MESSENGER excludes service notifications and
// muted chats, just like Bitrix's messenger badge.
func (b *Bitrix) ChatCounters(ctx context.Context) (domain.ChatCounters, error) {
	out := domain.ChatCounters{AccountID: b.AccountID(), Dialogs: map[string]int{}}
	var result map[string]any
	if _, e := b.call(ctx, "im.counters.get", map[string]any{}, &result); e != nil {
		return out, e
	}
	total, e := strconv.Atoi(str(obj(result["TYPE"])["MESSENGER"]))
	if e != nil || total < 0 {
		return out, errors.New("Битрикс24 не вернул счётчик сообщений")
	}
	out.Unread = total
	for _, group := range []string{"CHAT", "DIALOG", "LINES"} {
		// Bitrix returns [] for an empty group and an object for a nonempty one.
		for id, value := range obj(result[group]) {
			if !bitrixFileID.MatchString(id) {
				continue
			}
			count, err := strconv.Atoi(str(value))
			if err != nil || count < 0 {
				continue
			}
			if group != "DIALOG" {
				id = "chat" + id
			}
			out.Dialogs[id] = count
		}
	}
	return out, nil
}
