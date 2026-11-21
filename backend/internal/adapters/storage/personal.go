package storage

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"leadhelper/internal/domain"
	"strings"
	"time"
)

const personalSchema = `
CREATE TABLE IF NOT EXISTS actions(id TEXT PRIMARY KEY,demo INTEGER NOT NULL,status TEXT NOT NULL,project TEXT NOT NULL,due_date TEXT NOT NULL,remind TEXT NOT NULL,updated TEXT NOT NULL,search TEXT NOT NULL,request_id TEXT NOT NULL,version INTEGER NOT NULL,data TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS actions_page ON actions(demo,status,updated DESC,id);
CREATE INDEX IF NOT EXISTS actions_project ON actions(demo,project,updated DESC);
CREATE INDEX IF NOT EXISTS actions_remind ON actions(demo,julianday(remind),id) WHERE status<>'done' AND remind<>'';
CREATE UNIQUE INDEX IF NOT EXISTS actions_request ON actions(demo,request_id) WHERE request_id<>'';
CREATE TABLE IF NOT EXISTS action_reminder_receipts(id TEXT PRIMARY KEY REFERENCES actions(id) ON DELETE CASCADE,remind TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS project_context(id TEXT PRIMARY KEY,demo INTEGER NOT NULL,project TEXT NOT NULL,kind TEXT NOT NULL,updated TEXT NOT NULL,version INTEGER NOT NULL,data TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS project_context_page ON project_context(demo,project,updated DESC,id);
`
const actionEffectiveStatus = `CASE WHEN status='snoozed' AND julianday(remind)<=julianday(?) THEN 'open' ELSE status END`

var ErrPersonalRevision = domain.ErrRevision

func (r *SQLiteRepository) ActionReminders(ctx context.Context, demo bool) ([]domain.ActionItem, error) {
	rows, e := r.db.QueryContext(ctx, "SELECT data FROM actions a WHERE demo=? AND status<>'done' AND remind<>'' AND julianday(remind)<=julianday(?) AND NOT EXISTS (SELECT 1 FROM action_reminder_receipts r WHERE r.id=a.id AND r.remind=a.remind) ORDER BY julianday(remind),id LIMIT 100", demo, time.Now().UTC().Format(time.RFC3339Nano))
	if e != nil {
		return nil, e
	}
	defer rows.Close()
	out := []domain.ActionItem{}
	for rows.Next() {
		var raw string
		var v domain.ActionItem
		if e = rows.Scan(&raw); e != nil {
			return nil, e
		}
		if e = json.Unmarshal([]byte(raw), &v); e != nil {
			return nil, e
		}
		out = append(out, v)
	}
	return out, rows.Err()
}

// Delivery acknowledgement does not complete the action or change its version.
// Match the scheduled instant so a delayed receipt cannot hide a newer reminder.
func (r *SQLiteRepository) AcknowledgeActionReminders(ctx context.Context, demo bool, receipts []domain.ActionReminderReceipt) error {
	tx, e := r.db.BeginTx(ctx, nil)
	if e != nil {
		return e
	}
	defer tx.Rollback()
	for _, receipt := range receipts {
		_, e = tx.ExecContext(ctx, `INSERT INTO action_reminder_receipts(id,remind)
SELECT id,remind FROM actions WHERE id=? AND demo=? AND remind=? AND julianday(remind)<=julianday(?)
ON CONFLICT(id) DO UPDATE SET remind=excluded.remind`, receipt.ID, demo, receipt.RemindAt.UTC().Format(time.RFC3339Nano), time.Now().UTC().Format(time.RFC3339Nano))
		if e != nil {
			return e
		}
	}
	return tx.Commit()
}

func (r *SQLiteRepository) ActionPage(ctx context.Context, demo bool, q domain.ActionQuery) (domain.ActionPage, error) {
	out := domain.ActionPage{Items: []domain.ActionItem{}, Counts: map[string]int{}, Page: q.Page, Limit: q.Limit}
	tx, e := r.db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true})
	if e != nil {
		return out, e
	}
	defer tx.Rollback()
	now := time.Now().UTC().Format(time.RFC3339Nano)
	where := "demo=? AND instr(search,?)>0"
	args := []any{demo, strings.ToLower(q.Search)}
	if q.ProjectID != "" {
		where += " AND project=?"
		args = append(args, q.ProjectID)
	}
	rows, e := tx.QueryContext(ctx, "SELECT "+actionEffectiveStatus+" effective,count(*) FROM actions WHERE "+where+" GROUP BY effective", append([]any{now}, args...)...)
	if e != nil {
		return out, e
	}
	for rows.Next() {
		var status string
		var count int
		if e = rows.Scan(&status, &count); e != nil {
			rows.Close()
			return out, e
		}
		out.Counts[status] = count
	}
	e = rows.Err()
	rows.Close()
	if e != nil {
		return out, e
	}
	if q.Status != "all" {
		where += " AND " + actionEffectiveStatus + "=?"
		args = append(args, now, q.Status)
	}
	if e = tx.QueryRowContext(ctx, "SELECT count(*) FROM actions WHERE "+where, args...).Scan(&out.Total); e != nil {
		return out, e
	}
	rows, e = tx.QueryContext(ctx, "SELECT data FROM actions WHERE "+where+" ORDER BY CASE WHEN due_date='' THEN 1 ELSE 0 END,due_date,updated DESC,id LIMIT ? OFFSET ?", append(args, q.Limit, (q.Page-1)*q.Limit)...)
	if e != nil {
		return out, e
	}
	defer rows.Close()
	for rows.Next() {
		var raw string
		var v domain.ActionItem
		if e = rows.Scan(&raw); e != nil {
			return out, e
		}
		if e = json.Unmarshal([]byte(raw), &v); e != nil {
			return out, e
		}
		if v.Status == "snoozed" && v.RemindAt != nil && !v.RemindAt.After(time.Now()) {
			v.Status = "open"
		}
		out.Items = append(out.Items, v)
	}
	if e = rows.Err(); e != nil {
		return out, e
	}
	rows.Close()
	return out, tx.Commit()
}
func (r *SQLiteRepository) Action(ctx context.Context, demo bool, id string) (domain.ActionItem, error) {
	var raw string
	var out domain.ActionItem
	e := r.db.QueryRowContext(ctx, "SELECT data FROM actions WHERE demo=? AND id=?", demo, id).Scan(&raw)
	if e == nil {
		e = json.Unmarshal([]byte(raw), &out)
	}
	return out, e
}
func (r *SQLiteRepository) SaveAction(ctx context.Context, demo bool, v domain.ActionItem) (domain.ActionItem, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	tx, e := r.db.BeginTx(ctx, nil)
	if e != nil {
		return v, e
	}
	defer tx.Rollback()
	if v.Version == 0 && v.RequestID != "" {
		var raw string
		e = tx.QueryRowContext(ctx, "SELECT data FROM actions WHERE demo=? AND request_id=?", demo, v.RequestID).Scan(&raw)
		if e == nil {
			e = json.Unmarshal([]byte(raw), &v)
			return v, e
		}
		if !errors.Is(e, sql.ErrNoRows) {
			return v, e
		}
	}
	version := v.Version
	v.Version++
	v.UpdatedAt = time.Now().UTC()
	if version == 0 {
		v.CreatedAt = v.UpdatedAt
	}
	raw, e := json.Marshal(v)
	if e != nil {
		return v, e
	}
	remind := ""
	if v.RemindAt != nil {
		remind = v.RemindAt.UTC().Format(time.RFC3339Nano)
	}
	args := []any{v.Status, v.ProjectID, v.DueDate, remind, v.UpdatedAt.Format(time.RFC3339Nano), strings.ToLower(v.Title + " " + v.Body), v.Version, string(raw)}
	if version == 0 {
		_, e = tx.ExecContext(ctx, "INSERT INTO actions(status,project,due_date,remind,updated,search,version,data,id,demo,request_id) VALUES(?,?,?,?,?,?,?,?,?,?,?)", append(args, v.ID, demo, v.RequestID)...)
	} else {
		var result sql.Result
		result, e = tx.ExecContext(ctx, "UPDATE actions SET status=?,project=?,due_date=?,remind=?,updated=?,search=?,version=?,data=? WHERE id=? AND demo=? AND version=?", append(args, v.ID, demo, version)...)
		if e == nil {
			n, _ := result.RowsAffected()
			if n != 1 {
				e = ErrPersonalRevision
			}
		}
	}
	if e != nil {
		return v, e
	}
	return v, tx.Commit()
}
func (r *SQLiteRepository) DeleteAction(ctx context.Context, demo bool, id string, version int) error {
	result, e := r.db.ExecContext(ctx, "DELETE FROM actions WHERE demo=? AND id=? AND version=?", demo, id, version)
	if e != nil {
		return e
	}
	n, _ := result.RowsAffected()
	if n != 1 {
		return ErrPersonalRevision
	}
	return nil
}
func (r *SQLiteRepository) ContextPage(ctx context.Context, demo bool, project string, page, limit int) (domain.ContextPage, error) {
	out := domain.ContextPage{Items: []domain.ContextItem{}, Page: page, Limit: limit}
	tx, e := r.db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true})
	if e != nil {
		return out, e
	}
	defer tx.Rollback()
	if e = tx.QueryRowContext(ctx, "SELECT count(*) FROM project_context WHERE demo=? AND project=?", demo, project).Scan(&out.Total); e != nil {
		return out, e
	}
	rows, e := tx.QueryContext(ctx, "SELECT data FROM project_context WHERE demo=? AND project=? ORDER BY updated DESC,id LIMIT ? OFFSET ?", demo, project, limit, (page-1)*limit)
	if e != nil {
		return out, e
	}
	defer rows.Close()
	for rows.Next() {
		var raw string
		var v domain.ContextItem
		if e = rows.Scan(&raw); e != nil {
			return out, e
		}
		if e = json.Unmarshal([]byte(raw), &v); e != nil {
			return out, e
		}
		out.Items = append(out.Items, v)
	}
	if e = rows.Err(); e != nil {
		return out, e
	}
	rows.Close()
	return out, tx.Commit()
}
func (r *SQLiteRepository) SaveContext(ctx context.Context, demo bool, v domain.ContextItem) (domain.ContextItem, error) {
	version := v.Version
	v.Version++
	v.UpdatedAt = time.Now().UTC()
	raw, e := json.Marshal(v)
	if e != nil {
		return v, e
	}
	if version == 0 {
		_, e = r.db.ExecContext(ctx, "INSERT INTO project_context VALUES(?,?,?,?,?,?,?)", v.ID, demo, v.ProjectID, v.Kind, v.UpdatedAt.Format(time.RFC3339Nano), v.Version, string(raw))
	} else {
		var result sql.Result
		result, e = r.db.ExecContext(ctx, "UPDATE project_context SET kind=?,updated=?,version=?,data=? WHERE id=? AND demo=? AND project=? AND version=?", v.Kind, v.UpdatedAt.Format(time.RFC3339Nano), v.Version, string(raw), v.ID, demo, v.ProjectID, version)
		if e == nil {
			n, _ := result.RowsAffected()
			if n != 1 {
				e = ErrPersonalRevision
			}
		}
	}
	return v, e
}
func (r *SQLiteRepository) DeleteContext(ctx context.Context, demo bool, id string, version int) error {
	result, e := r.db.ExecContext(ctx, "DELETE FROM project_context WHERE id=? AND demo=? AND version=?", id, demo, version)
	if e != nil {
		return e
	}
	n, _ := result.RowsAffected()
	if n != 1 {
		return ErrPersonalRevision
	}
	return nil
}
