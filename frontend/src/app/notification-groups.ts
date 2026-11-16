import type { InboxNotification } from "../shared/types";

// The stored message notices remain separate for exact read acknowledgements.
// Only their presentation is grouped; desktop pushes still use the raw stream.
export function groupNotifications(items: InboxNotification[]) {
  const groups = new Map<string, InboxNotification>();
  for (const notice of items) {
    if (notice.read) continue;
    const account = notice.id.includes(":messages:")
      ? notice.id.split(":messages:")[0]
      : "";
    const key =
      notice.provider === "bitrix" && notice.target
        ? JSON.stringify([notice.provider, account, notice.target])
        : JSON.stringify([notice.provider, notice.id]);
    const old = groups.get(key);
    const at = Date.parse(notice.at) || 0,
      previous = old ? Date.parse(old.at) || 0 : -1;
    const message = notice.id.split(":messages:")[1],
      oldMessage = old?.id.split(":messages:")[1];
    if (
      !old ||
      at > previous ||
      (at === previous &&
        message &&
        oldMessage &&
        /^\d+$/.test(message) &&
        /^\d+$/.test(oldMessage) &&
        BigInt(message) > BigInt(oldMessage))
    )
      groups.set(key, notice);
  }
  return [...groups.values()].sort(
    (a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0),
  );
}
