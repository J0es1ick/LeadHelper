package storage

import (
	"context"
	"database/sql"
	"encoding/json"
	"leadhelper/internal/domain"
	"net/mail"
	"strings"
	"time"
	"unicode"
)

const mailContactSchema = `
CREATE TABLE IF NOT EXISTS mail_contacts(id INTEGER PRIMARY KEY, demo INTEGER NOT NULL, email TEXT NOT NULL, name TEXT NOT NULL, stamp INTEGER NOT NULL, UNIQUE(demo,email));
CREATE VIRTUAL TABLE IF NOT EXISTS mail_contact_search USING fts5(text, tokenize='unicode61', prefix='2 3');
CREATE TABLE IF NOT EXISTS mail_contact_progress(id INTEGER PRIMARY KEY CHECK(id=1), last_row INTEGER NOT NULL, done INTEGER NOT NULL);
INSERT OR IGNORE INTO mail_contact_progress VALUES(1,0,0);
`

func normalizeContact(value string) string {
	return strings.ReplaceAll(strings.ToLower(value), "ё", "е")
}

// Header addresses only. Message bodies, quoted text and unsent drafts never
// introduce autocomplete candidates. Display names cannot introduce controls.
func messageContacts(m domain.Message) []domain.MailContact {
	if m.Folder == "drafts" || m.Folder == "trash" {
		return nil
	}
	out := []domain.MailContact{}
	seen := map[string]bool{}
	for i, field := range []string{m.From, m.To, m.CC} {
		addresses, err := mail.ParseAddressList(field)
		if err != nil {
			continue
		}
		for _, a := range addresses {
			email := strings.ToLower(strings.TrimSpace(a.Address))
			if !strings.Contains(email, "@") || len(email) > 320 || strings.ContainsAny(email, "\r\n\x00") || seen[email] {
				continue
			}
			name := a.Name
			if i == 0 && name == "" {
				name = m.FromName
			}
			name = strings.TrimSpace(strings.Map(func(r rune) rune {
				if unicode.IsControl(r) {
					return ' '
				}
				return r
			}, name))
			if chars := []rune(name); len(chars) > 200 {
				name = string(chars[:200])
			}
			seen[email] = true
			out = append(out, domain.MailContact{Name: name, Email: email})
		}
	}
	return out
}

func indexMailContacts(ctx context.Context, tx *sql.Tx, m domain.Message) error {
	for _, c := range messageContacts(m) {
		// Re-reading or re-syncing a message cannot inflate contact popularity.
		_, err := tx.ExecContext(ctx, `INSERT INTO mail_contacts(demo,email,name,stamp) VALUES(?,?,?,?)
     ON CONFLICT(demo,email) DO UPDATE SET
       name=CASE WHEN excluded.name<>'' AND (excluded.stamp>=mail_contacts.stamp OR mail_contacts.name='') THEN excluded.name ELSE mail_contacts.name END,
       stamp=max(mail_contacts.stamp,excluded.stamp)`, m.Demo, c.Email, c.Name, m.Date.UnixMicro())
		if err != nil {
			return err
		}
		var id int64
		var name string
		if err = tx.QueryRowContext(ctx, "SELECT id,name FROM mail_contacts WHERE demo=? AND email=?", m.Demo, c.Email).Scan(&id, &name); err != nil {
			return err
		}
		if _, err = tx.ExecContext(ctx, "DELETE FROM mail_contact_search WHERE rowid=?", id); err != nil {
			return err
		}
		if _, err = tx.ExecContext(ctx, "INSERT INTO mail_contact_search(rowid,text) VALUES(?,?)", id, normalizeContact(name+" "+c.Email)); err != nil {
			return err
		}
	}
	return nil
}

// Existing mail is indexed in bounded transactions in the background. Only
// summaries are decoded; a million message bodies never enter memory here.
func (r *SQLiteRepository) backfillMailContacts(ctx context.Context) {
	defer r.contactWorkers.Done()
	for {
		done, err := r.indexMailContactBatch(ctx)
		if done || ctx.Err() != nil {
			return
		}
		pause := 20 * time.Millisecond
		if err != nil {
			pause = time.Second
		}
		timer := time.NewTimer(pause)
		select {
		case <-ctx.Done():
			timer.Stop()
			return
		case <-timer.C:
		}
	}
}

func (r *SQLiteRepository) indexMailContactBatch(ctx context.Context) (bool, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return false, err
	}
	defer tx.Rollback()
	var last int64
	var done bool
	if err = tx.QueryRowContext(ctx, "SELECT last_row,done FROM mail_contact_progress WHERE id=1").Scan(&last, &done); err != nil || done {
		return done, err
	}
	rows, err := tx.QueryContext(ctx, "SELECT rowid,summary FROM messages WHERE rowid>? ORDER BY rowid LIMIT 250", last)
	if err != nil {
		return false, err
	}
	messages := []domain.Message{}
	for rows.Next() {
		var data string
		var m domain.Message
		if err = rows.Scan(&last, &data); err != nil {
			break
		}
		if err = json.Unmarshal([]byte(data), &m); err != nil {
			break
		}
		messages = append(messages, m)
	}
	if err == nil {
		err = rows.Err()
	}
	rows.Close()
	if err != nil {
		return false, err
	}
	for _, m := range messages {
		if err = indexMailContacts(ctx, tx, m); err != nil {
			return false, err
		}
	}
	done = len(messages) < 250
	if _, err = tx.ExecContext(ctx, "UPDATE mail_contact_progress SET last_row=?,done=? WHERE id=1", last, done); err != nil {
		return false, err
	}
	return done, tx.Commit()
}

func (r *SQLiteRepository) MailContacts(ctx context.Context, demo bool, search, own string) (domain.MailContactPage, error) {
	out := domain.MailContactPage{Items: []domain.MailContact{}}
	if err := r.db.QueryRowContext(ctx, "SELECT NOT done FROM mail_contact_progress WHERE id=1").Scan(&out.Indexing); err != nil {
		return out, err
	}
	query := ftsQuery(normalizeContact(search))
	if query == "" {
		return out, nil
	}
	rows, err := r.db.QueryContext(ctx, `SELECT c.name,c.email FROM mail_contact_search f JOIN mail_contacts c ON c.id=f.rowid
 WHERE mail_contact_search MATCH ? AND c.demo=? AND c.email<>?
 ORDER BY CASE WHEN c.email=? THEN 0 WHEN c.email LIKE ? ESCAPE '\' THEN 1 ELSE 2 END,c.stamp DESC,c.email LIMIT 12`, query, demo, strings.ToLower(own), strings.ToLower(search), strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(strings.ToLower(search))+"%")
	if err != nil {
		return out, err
	}
	defer rows.Close()
	for rows.Next() {
		var c domain.MailContact
		if err = rows.Scan(&c.Name, &c.Email); err != nil {
			return out, err
		}
		out.Items = append(out.Items, c)
	}
	return out, rows.Err()
}
