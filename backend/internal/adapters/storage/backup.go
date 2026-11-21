package storage

import (
	"archive/zip"
	"context"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"leadhelper/internal/ports"
	"os"
	"path/filepath"
	"strings"
	"time"
)

// VACUUM INTO takes a consistent database snapshot, including paged mail and
// project tables. Credentials are intentionally excluded from portable backups.
func (r *SQLiteRepository) Backup(ctx context.Context, out io.Writer, blobs ports.BlobStore) error {
	temp, e := os.MkdirTemp("", "leadhelper-backup-")
	if e != nil {
		return e
	}
	defer os.RemoveAll(temp)
	snapshot := filepath.Join(temp, "workspace.sqlite")
	if _, e = r.db.ExecContext(ctx, "VACUUM INTO ?", snapshot); e != nil {
		return e
	}
	z := zip.NewWriter(out)
	defer z.Close()
	meta, e := z.Create("manifest.json")
	if e != nil {
		return e
	}
	if e = json.NewEncoder(meta).Encode(map[string]any{"format": 1, "createdAt": time.Now().UTC(), "credentials": false}); e != nil {
		return e
	}
	add := func(path, name string) error {
		if e := ctx.Err(); e != nil {
			return e
		}
		f, e := os.Open(path)
		if e != nil {
			return e
		}
		defer f.Close()
		target, e := z.Create(name)
		if e != nil {
			return e
		}
		_, e = io.Copy(target, f)
		return e
	}
	if e = add(snapshot, "workspace.sqlite"); e != nil {
		return e
	}
	if b, ok := blobs.(*Blobs); ok {
		e = filepath.WalkDir(b.Directory, func(path string, d os.DirEntry, e error) error {
			if errors.Is(e, os.ErrNotExist) {
				return nil
			}
			if e != nil {
				return e
			}
			if d.Type()&os.ModeSymlink != 0 {
				return errors.New("backup contains a symbolic link")
			}
			if d.IsDir() {
				return nil
			}
			rel, e := filepath.Rel(b.Directory, path)
			if e != nil {
				return e
			}
			rel = filepath.ToSlash(rel)
			// A concurrent attachment write is published atomically under its hash.
			// Only committed immutable blobs belong in a database snapshot.
			if !backupBlobPath(rel) {
				return nil
			}
			return add(path, "mail-blobs/"+rel)
		})
		if e != nil {
			return e
		}
	}
	return z.Close()
}

func backupBlobPath(name string) bool {
	parts := strings.Split(name, "/")
	if len(parts) != 2 || len(parts[0]) != 2 || len(parts[1]) != 64 || parts[0] != parts[1][:2] || name != strings.ToLower(name) {
		return false
	}
	_, e := hex.DecodeString(parts[1])
	return e == nil
}

// Restore only into a newly allocated context directory. Never overwrite an
// existing workspace or materialize executable/configuration files from a zip.
func ExtractBackup(file, destination string) error {
	if _, e := os.Stat(destination); !errors.Is(e, os.ErrNotExist) {
		return errors.New("restore destination already exists")
	}
	z, e := zip.OpenReader(file)
	if e != nil {
		return e
	}
	defer z.Close()
	if len(z.File) > 100000 {
		return errors.New("too many backup files")
	}
	total := uint64(0)
	seen := map[string]bool{}
	hasDB, hasManifest := false, false
	for _, f := range z.File {
		n := f.Name
		if n != filepath.ToSlash(filepath.Clean(n)) || strings.Contains(n, "\\") || strings.Contains(n, ":") || strings.HasPrefix(n, "/") || strings.HasPrefix(n, "../") || f.Mode()&os.ModeSymlink != 0 || seen[n] {
			return errors.New("invalid backup path")
		}
		seen[n] = true
		if n != "manifest.json" && n != "workspace.sqlite" && !(strings.HasPrefix(n, "mail-blobs/") && backupBlobPath(strings.TrimPrefix(n, "mail-blobs/"))) {
			return errors.New("unexpected backup file")
		}
		if f.UncompressedSize64 > 1<<30 || total > 1<<30-f.UncompressedSize64 {
			return errors.New("backup exceeds 1 GiB")
		}
		total += f.UncompressedSize64
		if n == "workspace.sqlite" {
			hasDB = true
		}
		if n == "manifest.json" {
			r, e := f.Open()
			if e != nil {
				return e
			}
			var manifest struct {
				Format int `json:"format"`
			}
			e = json.NewDecoder(io.LimitReader(r, 4096)).Decode(&manifest)
			r.Close()
			if e != nil || manifest.Format != 1 {
				return errors.New("unsupported backup format")
			}
			hasManifest = true
		}
	}
	if !hasDB || !hasManifest {
		return errors.New("backup manifest or database missing")
	}
	if e = os.MkdirAll(destination, 0700); e != nil {
		return e
	}
	for _, f := range z.File {
		if e = extractBackupFile(f, destination); e != nil {
			return e
		}
	}
	return nil
}
func extractBackupFile(f *zip.File, dir string) error {
	path := filepath.Join(dir, filepath.FromSlash(f.Name))
	if e := os.MkdirAll(filepath.Dir(path), 0700); e != nil {
		return e
	}
	r, e := f.Open()
	if e != nil {
		return e
	}
	defer r.Close()
	w, e := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if e != nil {
		return e
	}
	defer w.Close()
	_, e = io.Copy(w, io.LimitReader(r, int64(f.UncompressedSize64)+1))
	if e != nil {
		return e
	}
	return w.Sync()
}
