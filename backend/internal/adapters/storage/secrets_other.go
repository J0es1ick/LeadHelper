//go:build !windows

package storage

import (
	"crypto/rand"
	"errors"
	"os"
	"path/filepath"
	"sync"
)

var secretKeyMu sync.Mutex

func (s Secrets) key(create bool) ([]byte, error) {
	secretKeyMu.Lock()
	defer secretKeyMu.Unlock()
	path := s.Path + ".key"
	key, e := os.ReadFile(path)
	if errors.Is(e, os.ErrNotExist) && create {
		if e = os.MkdirAll(filepath.Dir(path), 0700); e != nil {
			return nil, e
		}
		key = make([]byte, 32)
		if _, e = rand.Read(key); e != nil {
			return nil, e
		}
		f, e := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
		if e != nil {
			return nil, e
		}
		_, e = f.Write(key)
		if e == nil {
			e = f.Sync()
		}
		ce := f.Close()
		if e == nil {
			e = ce
		}
		if e != nil {
			return nil, e
		}
	}
	if e != nil && !errors.Is(e, os.ErrNotExist) {
		return nil, e
	}
	if len(key) != 32 {
		return nil, errors.New("Ключ хранилища подключений недоступен")
	}
	info, e := os.Stat(path)
	if e != nil {
		return nil, e
	}
	if info.Mode().Perm()&0077 != 0 {
		return nil, errors.New("Файл ключа должен быть доступен только владельцу (0600)")
	}
	return key, nil
}
func (s Secrets) encrypt(data []byte) ([]byte, error) {
	key, e := s.key(true)
	if e != nil {
		return nil, e
	}
	return sealCredentials(key, data)
}
func (s Secrets) decrypt(data []byte) ([]byte, error) {
	key, e := s.key(false)
	if e != nil {
		return nil, e
	}
	return openCredentials(key, data)
}
