package application

import (
	"context"
	"leadhelper/internal/domain"
	"net/mail"
	"strings"
	"unicode/utf8"
)

func validateMailWriting(value *domain.MailWriting) error {
	if value == nil {
		return nil
	}
	if utf8.RuneCountInString(value.Greeting) > 1000 || utf8.RuneCountInString(value.Signature) > 4000 || strings.ContainsAny(value.Greeting+value.Signature, "\x00") {
		return invalid("Приветствие — до 1000 символов, подпись — до 4000")
	}
	return nil
}

func (s *Service) SetMailWriting(ctx context.Context, value domain.MailWriting) error {
	if err := validateMailWriting(&value); err != nil {
		return err
	}
	return s.updateCore(ctx, func(st *domain.State) error { st.Settings.MailWriting = &value; return nil })
}

func (s *Service) MailContacts(ctx context.Context, search string) (domain.MailContactPage, error) {
	empty := domain.MailContactPage{Items: []domain.MailContact{}}
	st, err := s.mailContext(ctx)
	if err != nil {
		return empty, err
	}
	search = strings.TrimSpace(search)
	if utf8.RuneCountInString(search) > 120 {
		return empty, invalid("Слишком длинный поисковый запрос")
	}
	if utf8.RuneCountInString(search) < 2 {
		return empty, nil
	}
	own := st.Settings.Email
	if !st.Settings.Demo {
		if identity, ok := s.mail.(interface{ MailIdentity() (string, string) }); ok {
			if user, _ := identity.MailIdentity(); user != "" {
				own = user
			}
		}
	}
	if parsed, e := mail.ParseAddress(own); e == nil {
		own = parsed.Address
	}
	if repository, ok := s.repo.(interface {
		MailContacts(context.Context, bool, string, string) (domain.MailContactPage, error)
	}); ok {
		return repository.MailContacts(ctx, st.Settings.Demo, search, own)
	}
	return empty, nil
}
