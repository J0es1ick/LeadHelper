import { usePersonalPage } from "../personal/use-personal";
import type { Member } from "../../shared/types";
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
  const roster = usePersonalPage<Member[]>("/personal/roster");
  const people = roster.data || state.members;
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
        <ShieldCheck size={20} /> Личный рабочий профиль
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
        Профиль определяет ваш личный вид приложения. Доступ к данным и
        действиям во внешних сервисах определяется подключёнными аккаунтами.
      </p>
      <label className="role-analysis-option">
        <input
          type="checkbox"
          checked={!!config.custom}
          onChange={(e) =>
            change({
              ...config,
              custom: e.target.checked
                ? {
                    teamRead: access.teamRead,
                    teamManage: access.teamManage,
                    projects: access.projects,
                    excludeLeads: access.excludeLeads,
                  }
                : undefined,
            })
          }
        />
        <span>
          <strong>Настроить возможности отдельно</strong>
          <small>Использовать свой набор функций поверх шаблона профиля.</small>
        </span>
      </label>
      {config.custom && (
        <div className="personal-capabilities">
          {(
            [
              ["teamRead", "Просмотр команды и её времени"],
              ["teamManage", "Планирование команды и локальное редактирование"],
              ["projects", "Проекты и связанные материалы"],
              ["excludeLeads", "Исключать руководителей из командных сводок"],
            ] as const
          ).map(([key, label]) => (
            <label className="role-analysis-option" key={key}>
              <input
                type="checkbox"
                checked={config.custom![key]}
                onChange={(e) =>
                  change({
                    ...config,
                    custom: { ...config.custom!, [key]: e.target.checked },
                  })
                }
              />
              <span>{label}</span>
            </label>
          ))}
          <label>
            Личная выборка участников
            <select
              multiple
              size={Math.min(7, Math.max(3, people.length))}
              value={config.custom.memberIds || []}
              onChange={(e) =>
                change({
                  ...config,
                  custom: {
                    ...config.custom!,
                    memberIds: [...e.target.selectedOptions].map(
                      (o) => o.value,
                    ),
                  },
                })
              }
            >
              {people
                .filter((m) => !m.isSelf && !m.inactive)
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
            </select>
            <small>
              Без выбора — все доступные участники. Ваши задачи и время остаются
              видимыми.
            </small>
          </label>
          {!!config.custom.memberIds?.length && (
            <button
              type="button"
              className="text-button"
              onClick={() =>
                change({
                  ...config,
                  custom: { ...config.custom!, memberIds: [] },
                })
              }
            >
              Сбросить выборку
            </button>
          )}
        </div>
      )}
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
