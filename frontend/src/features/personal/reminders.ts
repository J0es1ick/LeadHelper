import { useEffect } from "react";
import { useData } from "../../app/store";
import { api } from "../../shared/api";
import { poll } from "../../shared/live";
import { contextStorageKey } from "../../shared/context";
import { captureAction, type ActionItem } from "./model";
export function useActionReminders() {
  const { state, notify } = useData();
  useEffect(() => {
    if (state.settings.demo) return;
    const c = new AbortController();
    poll(
      async () => {
        const items = await api<ActionItem[]>(
          "/actions/reminders",
          "GET",
          undefined,
          c.signal,
        );
        if (c.signal.aborted) return;
        const deliver = () => {
          if (c.signal.aborted) return;
          const key = contextStorageKey("leadhelper.actions.reminders");
          let shown: Record<string, string> = {};
          try {
            shown = JSON.parse(localStorage.getItem(key) || "{}");
          } catch {}
          const fresh = items.filter(
            (v) => v.remindAt && shown[v.id] !== v.remindAt,
          );
          if (!fresh.length) return;
          for (const v of items) if (v.remindAt) shown[v.id] = v.remindAt;
          try {
            localStorage.setItem(
              key,
              JSON.stringify(
                Object.fromEntries(Object.entries(shown).slice(-1000)),
              ),
            );
          } catch {}
          notify(
            fresh.length === 1
              ? "Напоминание: " + fresh[0].title
              : `Действия ожидают внимания: ${fresh.length}`,
          );
          try {
            if (
              localStorage.getItem(
                contextStorageKey("leadhelper.notifications.desktop"),
              ) === "on" &&
              "Notification" in window &&
              Notification.permission === "granted"
            ) {
              const popup = new Notification(
                fresh.length === 1 ? fresh[0].title : "Напоминания о действиях",
                {
                  body:
                    fresh.length === 1
                      ? fresh[0].body.slice(0, 180)
                      : `Ожидают внимания: ${fresh.length}`,
                  tag: contextStorageKey("personal-actions"),
                },
              );
              popup.onclick = () => {
                window.focus();
                captureAction(fresh[0]);
                popup.close();
              };
            }
          } catch {}
        };
        if (navigator.locks)
          await navigator.locks.request(
            contextStorageKey("action-reminders"),
            deliver,
          );
        else deliver();
        if (items.length && !c.signal.aborted)
          await api(
            "/actions/reminders/ack",
            "POST",
            items.map((v) => ({ id: v.id, remindAt: v.remindAt })),
            c.signal,
          );
      },
      { signal: c.signal, interval: 15000, background: true },
    );
    return () => c.abort();
  }, [state.settings.demo, notify]);
}
