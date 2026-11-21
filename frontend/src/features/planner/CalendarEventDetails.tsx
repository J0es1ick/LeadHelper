import { useEffect, useState } from "react";
import { CalendarDays, Check, Clock3, ExternalLink, MapPin, RefreshCw, Users, X } from "lucide-react";
import { useData } from "../../app/store";
import { api, endpoint } from "../../shared/api";
import type { CalendarDetail, CalendarEvent } from "../../shared/types";
import { Avatar, Modal } from "../../shared/ui";
import { workspaceTimezone } from "../../shared/work-rules";
import { BitrixText } from "../integrations/BitrixText";
import { cleanHTML } from "../mail/html";
import { clock } from "./calendar";
import "./calendar-details.css";

const statusNames: Record<string, string> = { Y: "Участие подтверждено", N: "Приглашение отклонено", Q: "Ожидает ответа", H: "Организатор" };
export function CalendarEventDetails({ event, close }: { event: CalendarEvent; close: () => void }) {
  const { state, notify } = useData();
  const demo = state.settings.demo;
  const [detail, setDetail] = useState<CalendarDetail | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const id = event.eventId || event.id.match(/^(\d+)-/)?.[1];
  useEffect(() => {
    const abort = new AbortController();
    setError("");
    setLoading(true);
    if (demo) {
      setDetail({ ...event, organizer: "Команда", description: "Обсудим текущие задачи и договоримся о следующих шагах.", recurring: false, canRespond: false, attendees: [], attendeeCount: 0 });
      setLoading(false);
      return;
    }
    if (!id) { setError("Обновите календарь, чтобы загрузить подробности встречи"); setLoading(false); return; }
    api<CalendarDetail>("/calendar/events/" + endpoint(id), "GET", undefined, abort.signal)
      .then((value) => {
        if (abort.signal.aborted) return;
        if (event.accountId && value.accountId !== event.accountId) throw new Error("Подключение изменилось. Обновите календарь и откройте встречу заново");
        setDetail(value);
      })
      .catch((e) => { if (!abort.signal.aborted) { setDetail(null); setError((e as Error).message); } })
      .finally(() => { if (!abort.signal.aborted) setLoading(false); });
    return () => abort.abort();
  }, [id, event, demo, reload]);
  async function respond(status: "Y" | "N") {
    if (!detail?.canRespond || busy || !id || demo) return;
    setBusy(true); setError("");
    try {
      const value = await api<CalendarDetail>("/calendar/events/" + endpoint(id) + "/response", "PATCH", { accountId: detail.accountId, status });
      setDetail(value);
      notify(status === "Y" ? "Участие во встрече подтверждено" : "Приглашение отклонено");
      window.dispatchEvent(new Event("leadhelper:calendar-updated"));
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  const current = detail || event;
  const portalURL = detail?.url || event.url;
  // getbyid returns the series base date; keep the occurrence selected in the plan.
  const start = detail?.recurring ? event.start : current.start;
  const end = detail?.recurring ? event.end : current.end;
  const date = (value: string) => new Date(value).toLocaleDateString("ru-RU", { timeZone: workspaceTimezone(), day: "numeric", month: "long", year: "numeric" });
  const lastDay = current.allDay ? new Date(Date.parse(end) - 1).toISOString() : end;
  return <Modal title="Подробности встречи" onClose={close} className="calendar-detail-modal">
    <div className="calendar-detail">
      <div className="calendar-detail-heading"><span className="calendar-detail-icon"><CalendarDays size={25} /></span><div><h3>{current.title}</h3>{detail?.meetingStatus && <span className={"calendar-response-status status-" + detail.meetingStatus}>{statusNames[detail.meetingStatus] || "Участник"}</span>}</div></div>
      <div className="calendar-detail-meta"><Clock3 size={18} /><div><strong>{date(start)}{date(start) !== date(lastDay) ? " — " + date(lastDay) : ""}</strong><span>{current.allDay ? "Весь день" : clock(start) + "–" + clock(end)} · {workspaceTimezone()}</span></div></div>
      {current.location && <div className="calendar-detail-meta"><MapPin size={18} /><BitrixText text={current.location} /></div>}
      {loading && <p className="muted" role="status">Загружаем подробности…</p>}
      {error && <p className="calendar-detail-error" role="alert">{error}</p>}
      {detail?.warning && <p className="calendar-detail-error">{detail.warning}</p>}
      {detail && <>
        {detail.description && <section className="calendar-description"><h4>О встрече</h4>{/<\/?(?:p|div|a|br|span|ul|strong)\b/i.test(detail.description) ? <div className="calendar-description-content" dangerouslySetInnerHTML={{ __html: cleanHTML(detail.description) }} /> : <BitrixText text={detail.description} className="calendar-description-content" />}</section>}
        {detail.organizer && <p className="calendar-organizer">Организатор: <strong>{detail.organizer}</strong></p>}
        {detail.attendees.length > 0 && <section className="calendar-attendees"><h4><Users size={17} /> Участники · {detail.attendeeCount}</h4><ul>{detail.attendees.map((p) => <li key={p.id}><Avatar name={p.name} /><span><strong>{p.name}</strong><small>{statusNames[p.status] || "Участник"}</small></span>{p.status === "Y" && <Check size={16} />}</li>)}</ul>{detail.attendeeCount > detail.attendees.length && <p className="muted">Показаны первые {detail.attendees.length} участников из {detail.attendeeCount}.</p>}</section>}
        {detail.recurring && <p className="calendar-series-note">Повторяющаяся встреча. Ответ применяется ко всей серии приглашения.</p>}
        {demo && <p className="muted">Демонстрационная встреча. Ответы доступны после подключения календаря.</p>}
      </>}
      <div className="calendar-detail-actions">
        {!demo && portalURL?.startsWith("https://") && (
          <a className="button" href={portalURL} target="_blank" rel="noopener noreferrer">
            <ExternalLink size={16} />Открыть в Битриксе
          </a>
        )}
        <button type="button" className="button" disabled={loading || busy} onClick={() => setReload((n) => n + 1)}><RefreshCw size={16} />Обновить</button>
        {detail?.canRespond && <><button type="button" className="button" disabled={busy || loading || detail.meetingStatus === "N"} onClick={() => void respond("N")}><X size={16} />Отказаться</button><button type="button" className="button primary" disabled={busy || loading || detail.meetingStatus === "Y"} onClick={() => void respond("Y")}><Check size={16} />{busy ? "Сохраняем…" : detail.meetingStatus === "Y" ? "Участие подтверждено" : "Принять приглашение"}</button></>}
      </div>
    </div>
  </Modal>;
}
