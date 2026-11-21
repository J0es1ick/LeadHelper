package integrations

import (
	"context"
	"encoding/json"
	"errors"
	"leadhelper/internal/domain"
	"net/mail"
	"strings"
)

type LiveMail struct {
	Hub      *Hub
	Fallback *IMAP
}

func (p LiveMail) MailSettingsAvailable() bool { return true }

func (p LiveMail) snapshot() *IMAP {
	c := p.Hub.config("mail")
	if c.Mail == nil {
		if p.Fallback != nil {
			return p.Fallback
		}
		return &IMAP{}
	}
	return mailSnapshot(*c.Mail)
}
func mailSnapshot(c domain.MailAccount) *IMAP {
	var smtp *SMTP
	if c.Send {
		password := c.SMTPPassword
		if password == "" {
			password = c.Password
		}
		user := c.SMTPUser
		if user == "" {
			user = c.User
		}
		smtp = &SMTP{Host: c.SMTPHost, Port: c.SMTPPort, User: user, Password: password, Security: c.SMTPSecurity, From: c.User}
	}
	return &IMAP{Host: c.Host, Port: c.Port, User: c.User, Password: c.Password, Folders: c.Folders, SMTP: smtp}
}
func (p LiveMail) Configured() bool                                 { return p.snapshot().Configured() }
func (p LiveMail) SendConfigured() bool                             { return p.snapshot().SendConfigured() }
func (p LiveMail) MailIdentity() (string, string)                   { return p.snapshot().MailIdentity() }
func (p LiveMail) AccountID() string                                { return p.snapshot().AccountID() }
func (p LiveMail) ValidateSend(v domain.Message) error              { return p.snapshot().ValidateSend(v) }
func (p LiveMail) Send(ctx context.Context, v domain.Message) error { return p.snapshot().Send(ctx, v) }
func (p LiveMail) SaveSent(ctx context.Context, v domain.Message) error {
	return p.snapshot().SaveSent(ctx, v)
}
func (p LiveMail) FetchMessages(ctx context.Context) ([]domain.Message, error) {
	return p.snapshot().FetchMessages(ctx)
}
func (p LiveMail) Sync(ctx context.Context, c map[string]domain.MailCheckpoint, commit func(domain.MailBatch) error) error {
	return p.snapshot().Sync(ctx, c, commit)
}
func (h *Hub) configureMail(ctx context.Context, c domain.IntegrationConfig) error {
	if c.Mail == nil {
		return errors.New("Укажите настройки почты")
	}
	v := *c.Mail
	v.Host = strings.TrimSpace(v.Host)
	v.User = strings.TrimSpace(v.User)
	v.SMTPHost = strings.TrimSpace(v.SMTPHost)
	v.SMTPUser = strings.TrimSpace(v.SMTPUser)
	if old := h.config("mail").Mail; old != nil {
		if v.Password == "" && v.Host == old.Host && v.User == old.User {
			v.Password = old.Password
		}
		if v.SMTPPassword == "" && v.SMTPHost == old.SMTPHost && v.SMTPUser == old.SMTPUser {
			v.SMTPPassword = old.SMTPPassword
		}
	}
	address, e := mail.ParseAddress(v.User)
	if e != nil || address.Address != v.User || len(v.Password) > 4096 || len(v.SMTPPassword) > 4096 || len(v.SMTPUser) > 320 || strings.ContainsAny(v.Password+v.SMTPPassword+v.SMTPUser, "\r\n") {
		return errors.New("Проверьте логин и пароль почты")
	}
	validHost := func(host string) bool {
		return host != "" && len(host) <= 253 && !strings.ContainsAny(host, "/\\\r\n\t @:")
	}
	if !validHost(v.Host) || v.Port < 1 || v.Port > 65535 || v.Password == "" || len(v.Folders) > 100 {
		return errors.New("Проверьте сервер IMAP, порт и пароль")
	}
	if v.Send && (!validHost(v.SMTPHost) || v.SMTPPort < 1 || v.SMTPPort > 65535 || (v.SMTPSecurity != "tls" && v.SMTPSecurity != "starttls")) {
		return errors.New("Проверьте SMTP: сервер, порт и TLS / STARTTLS")
	}
	// Read-only authentication probe, without fetching messages or sending mail.
	w, e := openIMAP(ctx, v.Host, v.Port)
	if e != nil {
		return errors.New("Не удалось подключиться к IMAP по TLS")
	}
	defer w.close()
	user, e := imapQuote(v.User)
	if e != nil {
		return e
	}
	password, e := imapQuote(v.Password)
	if e != nil {
		return e
	}
	if _, e = w.command(ctx, "LOGIN "+user+" "+password); e != nil {
		return errors.New("IMAP отклонил авторизацию")
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	updated := map[string]domain.IntegrationConfig{}
	for k, cfg := range h.configs {
		updated[k] = cfg
	}
	updated["mail"] = domain.IntegrationConfig{Mail: &v}
	raw, e := json.Marshal(updated)
	if e != nil {
		return e
	}
	if h.Save == nil {
		return errors.New("Хранилище подключений недоступно")
	}
	if e = h.Save(raw); e != nil {
		return e
	}
	h.configs = updated
	return nil
}
