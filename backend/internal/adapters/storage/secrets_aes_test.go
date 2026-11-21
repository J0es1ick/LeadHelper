package storage

import (
	"bytes"
	"testing"
)

func TestPortableCredentialsRejectWrongKeysAndTampering(t *testing.T) {
	key := bytes.Repeat([]byte{7}, 32)
	plain := []byte(`{"token":"private"}`)
	sealed, e := sealCredentials(key, plain)
	if e != nil || bytes.Contains(sealed, plain) {
		t.Fatal(e)
	}
	got, e := openCredentials(key, sealed)
	if e != nil || !bytes.Equal(got, plain) {
		t.Fatal(e)
	}
	if _, e = openCredentials(bytes.Repeat([]byte{8}, 32), sealed); e == nil {
		t.Fatal("wrong key accepted")
	}
	sealed[len(sealed)-1] ^= 1
	if _, e = openCredentials(key, sealed); e == nil {
		t.Fatal("modified ciphertext accepted")
	}
}
