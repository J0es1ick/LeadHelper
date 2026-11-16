import { useState } from "react";
import { RefreshCw, ShieldCheck } from "lucide-react";
import { useData } from "../../app/store";
import { api } from "../../shared/api";
import { workspaceAccess } from "../../shared/access";
import type { Settings } from "../../shared/types";

export const professions: Record<string, string> = {
  auto: "Определять по должности",
  developer: "Разработка",
  analyst: "Системный / бизнес-анализ",
  qa: "Тестирование / QA",
  devops: "DevOps / SRE / администрирование",
  design: "Дизайн / UX",
  data: "Данные / ML",
  security: "Информационная безопасность",
  architect: "Архитектура",
  product: "Продукт",
  project: "Управление проектами",
  support: "Техническая поддержка",
  other: "Другая специализация",
};

export function RoleSettings({
  value,
  change,
}: {
  value: Settings["access"];
  change: (value: NonNullable<Settings["access"]>) => void;
}) {
  const { state, act } = useData();
  const access = workspaceAccess(state);
  const config = value || {
    role: "auto",
    profession: "auto",
    teamAnalysis: false,
  };
  const [busy, setBusy] = useState(false);
  const analyst =
    config.profession === "analyst" ||
    ((config.profession === "auto" || !config.profession) &&
      access.profession === "analyst");
  const effectiveLead =
    config.role === "lead" ||
    ((config.role === "auto" || !config.role) && !!state.self?.isLead);
  async function refresh() {
    setBusy(true);
    try {
      await act(
        () => api("/profile/refresh", "POST"),
        "Профиль и структура команды обновлены",
      );
    } catch {
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel settings-section role-settings">
      <h2>
        <ShieldCheck size={20} /> Роль и рабочее пространство
      </h2>
      <p>
        Руководитель любой специализации работает с командой. Исполнитель — со
        своими задачами и временем.
      </p>
      {!state.access && (
        <div className="inline-warning">
          Для настройки ролей требуется обновление сервера LeadHelper.
        </div>
      )}
      <div className="role-summary">
        <strong>
          {access.role === "lead" ? "Руководитель" : "Исполнитель"}
        </strong>
        <span>{professions[access.profession]}</span>
        <small>
          {access.source === "bitrix"
            ? "Определено по структуре Битрикс24"
            : access.source === "manual"
              ? "Выбрано вручную"
              : access.source === "legacy"
                ? "Текущий профиль · обновите данные для автоопределения"
                : "Личный режим"}
        </small>
      </div>
      <div className="form-grid">
        <label>
          Режим работы
          <select
            aria-label="Режим работы"
            disabled={!state.access}
            value={config.role || "auto"}
            onChange={(e) =>
              change({ ...config, role: e.target.value as typeof config.role })
            }
          >
            <option value="auto">Автоматически по структуре компании</option>
            <option value="lead">Руководитель</option>
            <option value="contributor">Исполнитель</option>
          </select>
        </label>
        <label>
          Специализация
          <select
            aria-label="Специализация"
            disabled={!state.access}
            value={config.profession || "auto"}
            onChange={(e) => change({ ...config, profession: e.target.value })}
          >
            {Object.entries(professions).map(([id, name]) => (
              <option value={id} key={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {analyst && !effectiveLead && (
        <label className="role-analysis-option">
          <input
            type="checkbox"
            disabled={!state.access}
            checked={config.teamAnalysis}
            onChange={(e) =>
              change({ ...config, teamAnalysis: e.target.checked })
            }
          />
          <span>
            <strong>Анализ часов команды</strong>
            <small>
              Просмотр и выгрузка часов своего отдела и подотделов. Часы
              руководителей скрыты, управление чужими задачами недоступно.
            </small>
          </span>
        </label>
      )}
      <p className="muted">
        Специализация не определяет подчинение: лиды разработки, аналитики, QA и
        других направлений используют один режим руководителя.
      </p>
      <button
        className="button small"
        type="button"
        disabled={busy || state.settings.demo || !state.access}
        onClick={() => void refresh()}
      >
        <RefreshCw size={15} className={busy ? "spin" : ""} />
        {busy ? "Обновление профиля…" : "Обновить профиль из сервисов"}
      </button>
    </section>
  );
}
