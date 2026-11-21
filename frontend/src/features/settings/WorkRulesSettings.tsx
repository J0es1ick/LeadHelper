import { defaultWorkRules, type WorkRules } from "../../shared/work-rules";

export function WorkRulesSettings({
  value,
  change,
}: {
  value?: WorkRules;
  change: (value: WorkRules) => void;
}) {
  const config = value || defaultWorkRules;
  const days = [
    [1, "Пн"],
    [2, "Вт"],
    [3, "Ср"],
    [4, "Чт"],
    [5, "Пт"],
    [6, "Сб"],
    [0, "Вс"],
  ] as const;
  const zones = (
    Intl as unknown as { supportedValuesOf?: (key: string) => string[] }
  ).supportedValuesOf?.("timeZone") || [
    "UTC",
    "Europe/Moscow",
    "Europe/Berlin",
    "Asia/Almaty",
    "America/New_York",
  ];
  return (
    <section className="panel settings-section">
      <h2>Рабочий календарь</h2>
      <p>
        Даты задач, списаний, встреч и напоминаний отображаются в выбранном
        часовом поясе.
      </p>
      <div className="form-grid">
        <label>
          Часовой пояс
          <input
            list="personal-timezones"
            value={config.timezone}
            required
            onChange={(e) => change({ ...config, timezone: e.target.value })}
          />
          <datalist id="personal-timezones">
            {zones.map((zone) => (
              <option key={zone} value={zone} />
            ))}
          </datalist>
        </label>
        <label>
          Начало недели
          <select
            value={config.weekStart}
            onChange={(e) =>
              change({ ...config, weekStart: Number(e.target.value) })
            }
          >
            {days.map(([day, label]) => (
              <option key={day} value={day}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Часов в обычном рабочем дне
          <input
            type="number"
            min={0.5}
            max={16}
            step={0.5}
            value={config.hoursPerDay}
            required
            onChange={(e) =>
              change({ ...config, hoursPerDay: Number(e.target.value) })
            }
          />
        </label>
        <fieldset>
          <legend>Рабочие дни</legend>
          <div className="personal-weekdays">
            {days.map(([day, label]) => (
              <label key={day}>
                <input
                  type="checkbox"
                  checked={config.workDays.includes(day)}
                  onChange={(e) =>
                    change({
                      ...config,
                      workDays: e.target.checked
                        ? [...config.workDays, day]
                        : config.workDays.filter((d) => d !== day),
                    })
                  }
                />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="full-width">
          Дополнительные выходные
          <textarea
            value={config.holidays.join("\n")}
            placeholder="2026-12-31"
            rows={3}
            onChange={(e) =>
              change({
                ...config,
                holidays: e.target.value.split(/\n/),
              })
            }
          />
          <small>
            Одна дата в формате ГГГГ-ММ-ДД на строку. Отсутствия отдельных людей
            задаются в карточке участника.
          </small>
        </label>
      </div>
    </section>
  );
}
