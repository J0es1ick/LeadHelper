package integrations

import (
	"context"
	"leadhelper/internal/domain"
	"testing"
)

func TestMailConfigPublicCopyDoesNotLeakOrEraseCredentials(t *testing.T) {
	hub, e := NewHub(map[string]domain.IntegrationConfig{"mail": {Mail: &domain.MailAccount{Host: "imap.example.test", Port: 993, User: "anna@example.test", Password: "private-password", SMTPPassword: "private-smtp"}}}, nil, func([]byte) error { return nil })
	if e != nil {
		t.Fatal(e)
	}
	public := hub.PublicConfig("mail")
	if public.Mail.Password != "" || public.Mail.SMTPPassword != "" {
		t.Fatal("credentials leaked")
	}
	p := LiveMail{Hub: hub}
	if !p.Configured() || p.snapshot().Password != "private-password" {
		t.Fatal("public read erased credentials")
	}
	if e = hub.Configure(context.Background(), "mail", domain.IntegrationConfig{Mail: &domain.MailAccount{Host: "bad/host", User: "anna@example.test", Password: "x", Port: 993}}); e == nil {
		t.Fatal("invalid host accepted")
	}
}
