import { CheckCircle2, ArrowUpRight } from "lucide-react";
import { useData } from "../../app/store";
import { usePersonalPage } from "./use-personal";
import type { Connection } from "../../shared/types";
import { workspaceAccess } from "../../shared/access";
export function GettingStarted() {
  const { state } = useData();
  const connections = usePersonalPage<Connection[]>("/connections");
  const steps = [
    {
      title: "Личный профиль и календарь",
      body: "Выберите нужные функции, часовой пояс и рабочие дни.",
      href: "#settings",
      ready: !!state.settings.workRules,
    },
    {
      title: "Подключения на ваш выбор",
      body: "Начните с одного источника. Локальные задачи и заметки доступны сразу.",
      href: "#integrations",
      ready: connections.data?.some((c) => c.configured),
    },
    {
      title: "Команда, если она нужна",
      body: "Вручную, из таблицы или автоматически из Битрикса.",
      href: workspaceAccess(state).teamRead ? "#team" : "#settings",
      ready: state.members.some((m) => !m.demo && !m.inactive && !m.isSelf),
    },
  ];
  return (
    <section className="panel getting-started">
      <div className="personal-heading">
        <div>
          <h2>Пространство под вашу работу</h2>
          <p>
            Подключайте свои аккаунты и выбирайте удобный набор возможностей.
          </p>
        </div>
      </div>
      <div className="getting-started-grid">
        {steps.map((s) => (
          <a key={s.title} href={s.href}>
            <span>
              {s.ready ? (
                <CheckCircle2 size={19} />
              ) : (
                <ArrowUpRight size={19} />
              )}
            </span>
            <strong>{s.title}</strong>
            <p>{s.body}</p>
          </a>
        ))}
      </div>
    </section>
  );
}
