import { usePersonalPage } from "../personal/use-personal";
const labels: Record<string, string> = {
  tasks: "Задачи",
  planning: "Планирование",
  people: "Люди",
  projects: "Проекты",
  actions: "Действия по проектам",
  notes: "Заметки",
  backup: "Резервная копия",
  "task-create": "Создание задач",
  transitions: "Статусы",
  worklogs: "Списания времени",
  identity: "Мой профиль",
  chat: "Диалоги",
  files: "Файлы",
  news: "Новости",
  directory: "Справочник",
  calendar: "Календарь",
  "team-source": "Импорт команды",
  "mail-read": "Чтение писем",
  "mail-compose": "Редактор писем",
  attachments: "Вложения",
  threads: "Переписки",
  "knowledge-read": "Чтение страниц",
  "knowledge-search": "Поиск по базе знаний",
  "projects-import": "Импорт проектов",
  "people-import": "Импорт людей",
  "projects-sync": "Синхронизация проектов",
};
type Provider = {
  id: string;
  name: string;
  connected: boolean;
  capabilities: string[];
  setup: string;
  limitations: string;
};
export function CapabilityCatalog() {
  const { data, error } = usePersonalPage<Provider[]>("/capabilities");
  return (
    <section className="panel capability-catalog">
      <h2>Что дают подключения</h2>
      <p>
        Личные инструменты работают самостоятельно. Подключения добавляют данные
        и действия в пределах прав ваших аккаунтов.
      </p>
      {error ? (
        <p className="inline-warning">{error}</p>
      ) : (
        <div className="capability-grid">
          {data?.map((p) => (
            <article key={p.id}>
              <div className="personal-heading">
                <h3>{p.name}</h3>
                <small>{p.connected ? "Доступно" : "Можно подключить"}</small>
              </div>
              <p>{p.setup}</p>
              <div className="capability-tags">
                {p.capabilities.map((c) => (
                  <span key={c}>{labels[c] || c}</span>
                ))}
              </div>
              <p className="muted">{p.limitations}</p>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
