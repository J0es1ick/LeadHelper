package storage

import (
	"bytes"
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"errors"
)

var credentialHeader = []byte("LHSEC-AES1")

func sealCredentials(key, data []byte) ([]byte, error) {
	block, e := aes.NewCipher(key)
	if e != nil {
		return nil, e
	}
	gcm, e := cipher.NewGCM(block)
	if e != nil {
		return nil, e
	}
	nonce := make([]byte, gcm.NonceSize())
	if _, e = rand.Read(nonce); e != nil {
		return nil, e
	}
	out := append(append([]byte{}, credentialHeader...), nonce...)
	return gcm.Seal(out, nonce, data, credentialHeader), nil
}
func openCredentials(key, data []byte) ([]byte, error) {
	block, e := aes.NewCipher(key)
	if e != nil {
		return nil, e
	}
	gcm, e := cipher.NewGCM(block)
	if e != nil {
		return nil, e
	}
	offset := len(credentialHeader)
	if len(data) < offset+gcm.NonceSize()+gcm.Overhead() || !bytes.Equal(data[:offset], credentialHeader) {
		return nil, errors.New("Несовместимое хранилище подключений")
	}
	return gcm.Open(nil, data[offset:offset+gcm.NonceSize()], data[offset+gcm.NonceSize():], credentialHeader)
}
