package storage

import (
	"context"
	"fmt"
	"leadhelper/internal/domain"
	"strings"
	"testing"
	"time"
)

func TestMailContactsHeaderSearchAndIsolation(t *testing.T) {
	now := time.Now()
	messages := []domain.Message{
		{ID: "old", Folder: "inbox", From: "anna@example.test", FromName: "Старая Анна", To: "me@example.test", Body: "hidden@example.test", Date: now.Add(-time.Hour)},
		{ID: "recent", Folder: "sent", From: "me@example.test", To: `"Анна, Ёлкина" <Anna@example.test>`, CC: `Пётр <petr@example.test>`, Date: now},
		{ID: "copy", Folder: "inbox", From: "anna@example.test", Date: now.Add(time.Hour)},
		{ID: "draft", Folder: "drafts", To: "draft@example.test", Date: now},
		{ID: "trash", Folder: "trash", From: "trash@example.test", Date: now},
		{ID: "demo", Folder: "inbox", From: "demo@example.test", Demo: true, Date: now},
	}
	r := sqlFixture(t, messages)
	ctx := context.Background()
	for _, test := range []struct {
		query       string
		demo        bool
		count       int
		email, name string
	}{
		{"анна ел", false, 1, "anna@example.test", "Анна, Ёлкина"},
		{"anna@ex", false, 1, "anna@example.test", "Анна, Ёлкина"},
		{"пе", false, 1, "petr@example.test", "Пётр"},
		{"example.test", false, 2, "", ""},
		{"demo", false, 0, "", ""},
		{"demo", true, 1, "demo@example.test", ""},
		{"hidden", false, 0, "", ""},
		{"draft", false, 0, "", ""},
		{"trash", false, 0, "", ""},
		{`" OR *`, false, 0, "", ""},
	} {
		page, err := r.MailContacts(ctx, test.demo, test.query, "me@example.test")
		if err != nil || len(page.Items) != test.count {
			t.Fatalf("query=%q: %+v %v", test.query, page, err)
		}
		if test.email != "" && (page.Items[0].Email != test.email || page.Items[0].Name != test.name) {
			t.Fatalf("wrong contact: %+v", page.Items)
		}
	}
}
func TestMailContactsBackfillIsBoundedAndResumable(t *testing.T) {
	messages := []domain.Message{}
	for i := 0; i < 301; i++ {
		messages = append(messages, domain.Message{ID: fmt.Sprint(i), Folder: "inbox", From: fmt.Sprintf("person%03d@example.test", i), Body: strings.Repeat("large body ", 100), Date: time.Now()})
	}
	r := sqlFixture(t, messages)
	r.contactCancel()
	r.contactWorkers.Wait()
	ctx := context.Background()
	if _, err := r.db.Exec("DELETE FROM mail_contacts; DELETE FROM mail_contact_search; UPDATE mail_contact_progress SET done=0,last_row=0"); err != nil {
		t.Fatal(err)
	}
	done, err := r.indexMailContactBatch(ctx)
	if err != nil || done {
		t.Fatal("first migration batch", done, err)
	}
	var count int
	if err = r.db.QueryRow("SELECT count(*) FROM mail_contacts").Scan(&count); err != nil || count != 250 {
		t.Fatal(count, err)
	}
	page, err := r.MailContacts(ctx, false, "person", "")
	if err != nil || len(page.Items) != 12 || !page.Indexing {
		t.Fatal("bounded partial search", page, err)
	}
	done, err = r.indexMailContactBatch(ctx)
	if err != nil || !done {
		t.Fatal("second batch", done, err)
	}
	page, err = r.MailContacts(ctx, false, "person300", "")
	if err != nil || len(page.Items) != 1 || page.Indexing {
		t.Fatal("backfill incomplete", page, err)
	}
}
