import { useState } from "react";
import { api } from "../../shared/api";
import { usePersonalPage } from "../personal/use-personal";
import { useData } from "../../app/store";
type MailAccount = {
  host: string;
  port: number;
  user: string;
  password: string;
  smtpHost: string;
  smtpPort: number;
  smtpUser: string;
  smtpPassword: string;
  smtpSecurity: string;
  send: boolean;
};
export function MailAccountSettings() {
  const { state, act } = useData();
  const config = usePersonalPage<{ mail?: MailAccount }>("/connections/mail");
  const [form, setForm] = useState<MailAccount | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const value = form ||
    config.data?.mail || {
      host: "",
      port: 993,
      user: state.mailConnection?.email || "",
      password: "",
      smtpHost: "",
      smtpPort: 465,
      smtpUser: "",
      smtpPassword: "",
      smtpSecurity: "tls",
      send: true,
    };
  async function save() {
    setBusy(true);
    setError("");
    try {
      await act(
        () => api("/connections/mail", "PUT", { mail: value }),
        "Почта подключена",
      );
      setForm(null);
      config.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel settings-section">
      <h2>Почтовый аккаунт</h2>
      <p>
        IMAP для чтения, SMTP для отправки. Подходит провайдерам, которые
        поддерживают вход по паролю приложения.
      </p>
      {state.mailConnection?.email && (
        <p className="muted">Сейчас подключено: {state.mailConnection.email}</p>
      )}
      <div className="form-grid">
        {(
          [
            ["host", "Сервер IMAP", "text"],
            ["port", "Порт IMAP (TLS)", "number"],
            ["user", "Email / логин", "email"],
            ["password", "Пароль приложения IMAP", "password"],
            ["smtpHost", "Сервер SMTP", "text"],
            ["smtpPort", "Порт SMTP", "number"],
            ["smtpUser", "Логин SMTP (если отличается)", "text"],
            ["smtpPassword", "Пароль SMTP (если отличается)", "password"],
          ] as const
        ).map(([key, label, type]) => (
          <label key={key}>
            {label}
            <input
              autoComplete={type === "password" ? "new-password" : "off"}
              type={type}
              value={value[key]}
              onChange={(e) =>
                setForm({
                  ...value,
                  [key]:
                    type === "number" ? Number(e.target.value) : e.target.value,
                })
              }
            />
          </label>
        ))}
        <label>
          Защита SMTP
          <select
            value={value.smtpSecurity}
            onChange={(e) =>
              setForm({ ...value, smtpSecurity: e.target.value })
            }
          >
            <option value="tls">TLS</option>
            <option value="starttls">STARTTLS</option>
          </select>
        </label>
        <label className="role-analysis-option">
          <input
            type="checkbox"
            checked={value.send}
            onChange={(e) => setForm({ ...value, send: e.target.checked })}
          />
          Отправка почты
        </label>
      </div>
      <p className="muted">
        Пароли сохраняются только на сервере. При сохранении проверяется вход в
        IMAP; тестовое письмо не отправляется. Оставьте пароль пустым, чтобы
        сохранить уже настроенный для этого сервера.
      </p>
      {error && (
        <p role="alert" className="inline-warning">
          {error}
        </p>
      )}
      <button
        type="button"
        className="button"
        disabled={busy || !value.host || !value.user}
        onClick={() => void save()}
      >
        {busy ? "Проверка…" : "Проверить и подключить"}
      </button>
    </section>
  );
}
