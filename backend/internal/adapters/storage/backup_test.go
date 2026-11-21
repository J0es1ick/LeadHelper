package storage

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/json"
	"leadhelper/internal/domain"
	"os"
	"path/filepath"
	"testing"
)

func TestPortableBackupRestoresActionsMailAndBlobs(t *testing.T) {
	ctx := context.Background()
	r := sqlFixture(t, []domain.Message{{ID: "mail-1", MessageID: "<1@test>", Subject: "A", Folder: "inbox", Body: "Mail body"}})
	v, e := r.SaveAction(ctx, false, domain.ActionItem{ID: "a", Title: "Review", Status: "open"})
	if e != nil {
		t.Fatal(e)
	}
	blobs := &Blobs{Directory: filepath.Join(t.TempDir(), "blobs")}
	key, e := blobs.Put(ctx, []byte("attachment"))
	if e != nil {
		t.Fatal(e)
	}
	// Ignore a not-yet-committed concurrent attachment and unrelated files.
	if e = os.WriteFile(filepath.Join(blobs.Directory, key[:2], "blob-incomplete.tmp"), []byte("partial"), 0600); e != nil {
		t.Fatal(e)
	}
	if e = os.WriteFile(filepath.Join(blobs.Directory, "credentials.txt"), []byte("not a blob"), 0600); e != nil {
		t.Fatal(e)
	}
	var out bytes.Buffer
	if e = r.Backup(ctx, &out, blobs); e != nil {
		t.Fatal(e)
	}
	root := t.TempDir()
	file := filepath.Join(root, "backup.zip")
	os.WriteFile(file, out.Bytes(), 0600)
	dest := filepath.Join(root, "restored")
	if e = ExtractBackup(file, dest); e != nil {
		t.Fatal(e)
	}
	if _, e = os.Stat(filepath.Join(dest, "mail-blobs", key[:2], "blob-incomplete.tmp")); !os.IsNotExist(e) {
		t.Fatal("partial attachment was copied", e)
	}
	if _, e = os.Stat(filepath.Join(dest, "mail-blobs", "credentials.txt")); !os.IsNotExist(e) {
		t.Fatal("unrelated file was copied", e)
	}
	restored, e := OpenSQLite(filepath.Join(dest, "workspace.sqlite"), "", domain.State{})
	if e != nil {
		t.Fatal(e)
	}
	defer restored.Close()
	got, e := restored.Action(ctx, false, "a")
	if e != nil || got.Title != v.Title {
		t.Fatal(got, e)
	}
	mail, e := restored.MailMessage(ctx, "mail-1", false)
	if e != nil || mail.Body != "Mail body" {
		t.Fatal(mail, e)
	}
	data, e := (&Blobs{Directory: filepath.Join(dest, "mail-blobs")}).Get(ctx, key)
	if e != nil || string(data) != "attachment" {
		t.Fatal(string(data), e)
	}
	if e = ExtractBackup(file, dest); e == nil {
		t.Fatal("existing context overwritten")
	}
}
func TestRestoreRejectsPathsAndCredentialFiles(t *testing.T) {
	for _, name := range []string{"../escaped", "mail-blobs/../../escaped", "C:/escaped", "integration-secrets.bin", "mail-blobs/a:b", "mail-blobs/credentials.txt", "mail-blobs/ab/blob-incomplete.tmp"} {
		t.Run(name, func(t *testing.T) {
			var b bytes.Buffer
			z := zip.NewWriter(&b)
			m, _ := z.Create("manifest.json")
			json.NewEncoder(m).Encode(map[string]int{"format": 1})
			f, _ := z.Create("workspace.sqlite")
			f.Write([]byte("test"))
			f, _ = z.Create(name)
			f.Write([]byte("bad"))
			z.Close()
			root := t.TempDir()
			file := filepath.Join(root, "bad.zip")
			os.WriteFile(file, b.Bytes(), 0600)
			if e := ExtractBackup(file, filepath.Join(root, "new")); e == nil {
				t.Fatal("unsafe archive accepted")
			}
		})
	}
}
