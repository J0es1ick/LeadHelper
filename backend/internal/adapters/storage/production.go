package storage

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"leadhelper/internal/domain"
)

const productionSchema = `CREATE TABLE IF NOT EXISTS production (
    demo INTEGER PRIMARY KEY, revision TEXT NOT NULL, data TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS production_files (
 demo INTEGER NOT NULL, id TEXT NOT NULL, name TEXT NOT NULL,
 media_type TEXT NOT NULL, content BLOB NOT NULL, PRIMARY KEY (demo,id)
)`

func (r *SQLiteRepository) Production(ctx context.Context, demo bool) (domain.ProductionBoard, error) {
	var board domain.ProductionBoard
	var raw []byte
	err := r.db.QueryRowContext(ctx, "SELECT data FROM production WHERE demo=?", demo).Scan(&raw)
	if errors.Is(err, sql.ErrNoRows) {
		return board, nil
	}
	if err != nil {
		return board, err
	}
	err = json.Unmarshal(raw, &board)
	return board, err
}

// A single compare-and-swap covers the bill of materials, movements and log.
// A concurrent receipt or shipment cannot overwrite another stock movement.
func (r *SQLiteRepository) SaveProduction(ctx context.Context, demo bool, previous string, board domain.ProductionBoard, uploads []domain.ProductionUpload, removed []string) error {
	data, err := json.Marshal(board)
	if err != nil {
		return err
	}
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var result sql.Result
	if previous == "" {
		result, err = tx.ExecContext(ctx, "INSERT INTO production(demo, revision, data) VALUES(?,?,?) ON CONFLICT(demo) DO NOTHING", demo, board.Revision, string(data))
	} else {
		result, err = tx.ExecContext(ctx, "UPDATE production SET revision=?, data=? WHERE demo=? AND revision=?", board.Revision, string(data), demo, previous)
	}
	if err != nil {
		return err
	}
	changed, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if changed == 0 {
		return domain.ErrRevision
	}
	for _, f := range uploads {
		if _, err = tx.ExecContext(ctx, "INSERT INTO production_files(demo,id,name,media_type,content) VALUES(?,?,?,?,?)", demo, f.ID, f.Name, f.Type, f.Content); err != nil {
			return err
		}
	}
	for _, id := range removed {
		if _, err = tx.ExecContext(ctx, "DELETE FROM production_files WHERE demo=? AND id=?", demo, id); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func (r *SQLiteRepository) ProductionFile(ctx context.Context, demo bool, id string) (domain.ProductionUpload, error) {
	var f domain.ProductionUpload
	err := r.db.QueryRowContext(ctx, "SELECT name,media_type,content FROM production_files WHERE demo=? AND id=?", demo, id).Scan(&f.Name, &f.Type, &f.Content)
	if errors.Is(err, sql.ErrNoRows) {
		return f, nil
	}
	f.ID = id
	f.Size = int64(len(f.Content))
	return f, err
}
