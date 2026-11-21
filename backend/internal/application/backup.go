package application

import (
	"context"
	"io"
	"leadhelper/internal/ports"
)

func (s *Service) Backup(ctx context.Context, w io.Writer) error {
	r, ok := s.repo.(interface {
		Backup(context.Context, io.Writer, ports.BlobStore) error
	})
	if !ok {
		return invalid("Резервные копии недоступны в этом хранилище")
	}
	return r.Backup(ctx, w, s.blobs)
}
