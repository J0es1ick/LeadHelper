package application

import (
	"context"
	"leadhelper/internal/domain"
	"strings"
	"testing"
)

func TestMailWritingValidationAndOlderSettingsPreservation(t *testing.T) {
	s, _ := personalFixture(t)
	ctx := context.Background()
	old, err := s.State(ctx)
	if err != nil {
		t.Fatal(err)
	}
	pref := domain.MailWriting{Greeting: "Здравствуйте!", Signature: "С уважением,\nИмя", NewMessages: true}
	if err = s.SetMailWriting(ctx, pref); err != nil {
		t.Fatal(err)
	}
	if err = s.Settings(ctx, old.Settings); err != nil {
		t.Fatal(err)
	}
	st, err := s.State(ctx)
	if err != nil || st.Settings.MailWriting == nil || *st.Settings.MailWriting != pref {
		t.Fatal("older client erased signature", err)
	}
	pref.Signature = strings.Repeat("я", 4001)
	if err = s.SetMailWriting(ctx, pref); err == nil {
		t.Fatal("oversized signature accepted")
	}
	pref.Signature = "bad\x00text"
	if err = s.SetMailWriting(ctx, pref); err == nil {
		t.Fatal("NUL accepted")
	}
}
