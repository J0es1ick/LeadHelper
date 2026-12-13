package storage

import (
	"context"
	"leadhelper/internal/domain"
	"testing"
)

func TestProductionFileTransaction(t *testing.T) {
	ctx := context.Background()
	repo := sqlFixture(t, nil)
	old := domain.ProductionBoard{Revision: "before", Devices: []domain.Device{{ProductionRow: domain.ProductionRow{Name: "Терминал", ID: "one"}}}}
	if err := repo.SaveProduction(ctx, false, "", old, nil, nil); err != nil {
		t.Fatal(err)
	}
	f := domain.ProductionUpload{ProductionFile: domain.ProductionFile{ID: "media-one", Name: "Фотография.png", Type: "image/png"}, Content: []byte("image")}
	next := domain.ProductionBoard{Revision: "new"}
	// The second insert fails after writing the new board and first file.
	if err := repo.SaveProduction(ctx, false, "before", next, []domain.ProductionUpload{f, f}, nil); err == nil {
		t.Fatal("expected duplicate file error")
	}
	board, err := repo.Production(ctx, false)
	if err != nil || board.Revision != "before" || len(board.Devices) != 1 {
		t.Fatal("order did not roll back", err)
	}
	file, err := repo.ProductionFile(ctx, false, f.ID)
	if err != nil || file.ID != "" {
		t.Fatal("orphaned file", err)
	}
}
