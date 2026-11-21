import { useEffect, useState } from "react";
import { ExternalLink, RefreshCw } from "lucide-react";
import { api, endpoint } from "../../shared/api";
import { Avatar, Modal } from "../../shared/ui";
import "./bitrix-profile.css";

export interface ProfileTarget {
  id: string;
  name: string;
  avatarUrl?: string;
  portalUrl?: string;
}
interface Field {
  group: string;
  label: string;
  values: string[];
}
interface Profile {
  id: string;
  accountId: string;
  name: string;
  position?: string;
  avatarUrl?: string;
  url: string;
  fields: Field[];
}

export function isUserID(id?: string): id is string {
  return !!id && /^[1-9]\d{0,18}$/.test(id);
}

function profileURL(target: ProfileTarget) {
  if (!target.portalUrl || !isUserID(target.id)) return;
  try {
    const portal = new URL(target.portalUrl);
    if (portal.protocol === "https:" && !portal.username && !portal.password)
      return portal.origin + "/company/personal/user/" + target.id + "/";
  } catch { return; }
}

export function BitrixProfile({ target, account, close }: {
  target: ProfileTarget;
  account?: string;
  close: () => void;
}) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    setProfile(null);
    setError("");
    api<Profile>("/bitrix/users/" + endpoint(target.id), "GET", undefined, abort.signal)
      .then((value) => {
        if (abort.signal.aborted) return;
        if (value.id !== target.id || (account && account !== value.accountId))
          throw new Error("Подключение изменилось. Откройте профиль заново.");
        setProfile(value);
      })
      .catch((e) => { if (!abort.signal.aborted) setError((e as Error).message); });
    return () => abort.abort();
  }, [target.id, account, retry]);

  const groups = new Map<string, Field[]>();
  for (const field of profile?.fields || []) {
    const fields = groups.get(field.group) || [];
    fields.push(field);
    groups.set(field.group, fields);
  }
  const name = profile?.name || target.name;
  const url = profile?.url || profileURL(target);
  return (
    <Modal title="Профиль сотрудника" onClose={close}>
      <div className="bx-profile-card">
        <header>
          <Avatar name={name} src={profile?.avatarUrl || target.avatarUrl} />
          <div><h3>{name}</h3>{profile?.position && <p>{profile.position}</p>}</div>
        </header>
        {url?.startsWith("https://") && (
          <a className="button" href={url} target="_blank" rel="noopener noreferrer">
            <ExternalLink size={16} />Открыть в Битриксе
          </a>
        )}
        {error ? (
          <div>
            <p role="alert">{error}</p>
            <button type="button" className="button" onClick={() => setRetry((n) => n + 1)}>
              <RefreshCw size={15} />Повторить
            </button>
          </div>
        ) : !profile && <p role="status">Загружаем профиль…</p>}
        {Array.from(groups, ([title, fields]) => (
          <section key={title}>
            <h4>{title}</h4>
            <dl>{fields.map((field, index) => (
              <div key={index}><dt>{field.label}</dt><dd>{field.values.map((value, i) => (
                <span key={i}>{/^https?:\/\//i.test(value)
                  ? <a href={value} target="_blank" rel="noopener noreferrer">{value}</a>
                  : value}</span>
              ))}</dd></div>
            ))}</dl>
          </section>
        ))}
      </div>
    </Modal>
  );
}
