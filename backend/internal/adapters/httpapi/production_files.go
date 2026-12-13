package httpapi

import (
	"encoding/json"
	"io"
	"leadhelper/internal/application"
	"leadhelper/internal/domain"
	"net/http"
	"strings"
)

// Stream bounded parts, keeping the files out of the JSON board and its polls.
const productionBodyLimit = 66 << 20

func productionMediaType(t string) bool {
	switch t {
	case "image/jpeg", "image/png", "image/webp", "image/gif", "video/mp4", "video/webm", "video/quicktime":
		return true
	}
	return false
}

func productionMultipart(w http.ResponseWriter, r *http.Request, c *application.ProductionChange) bool {
	fail := func(message string) bool { send(w, 400, map[string]string{"error": message}); return false }
	r.Body = http.MaxBytesReader(w, r.Body, productionBodyLimit)
	reader, err := r.MultipartReader()
	if err != nil {
		return fail("Не удалось прочитать вложения")
	}
	part, err := reader.NextPart()
	if err != nil || part.FormName() != "change" || part.FileName() != "" {
		return fail("Не передана карточка производства")
	}
	d := json.NewDecoder(io.LimitReader(part, 2<<20))
	d.DisallowUnknownFields()
	if d.Decode(c) != nil || d.Decode(new(any)) != io.EOF || c.Remove {
		return fail("Проверьте данные карточки")
	}
	remaining := int64(64 << 20)
	for {
		p, err := reader.NextPart()
		if err == io.EOF {
			return true
		}
		if err != nil {
			return fail("Не удалось прочитать вложения. Проверьте общий размер файлов")
		}
		name := strings.TrimSpace(p.FileName())
		if p.FormName() != "file" || len(c.Uploads) >= 10 || len(name) > 512 || name == "" || strings.ContainsAny(name, "/\\\r\n\x00") {
			return fail("Проверьте названия и количество файлов. Допускается до 10 вложений")
		}
		raw, err := io.ReadAll(io.LimitReader(p, remaining+1))
		size := int64(len(raw))
		if err != nil || size == 0 || size > remaining {
			return fail("Выберите непустые файлы общим размером до 64 МБ")
		}
		remaining -= size
		typ := http.DetectContentType(raw)
		if len(raw) >= 16 && string(raw[4:8]) == "ftyp" && string(raw[8:12]) == "qt  " {
			typ = "video/quicktime"
		}
		if !productionMediaType(typ) {
			return fail("Поддерживаются JPEG, PNG, GIF, WebP, MP4, MOV и WebM")
		}
		f := domain.ProductionFile{ID: application.ID("media-"), Name: name, Type: typ, Size: size}
		c.Uploads = append(c.Uploads, domain.ProductionUpload{ProductionFile: f, Content: raw})
	}
}
