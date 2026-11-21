package filepreview

import (
	"bytes"
	"encoding/csv"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"math"
	"path"
	"strconv"
	"strings"
	"unicode/utf8"

	"golang.org/x/text/encoding/unicode"
)

const maxImportSheetXML = 32 << 20
const maxImportExpanded = 64 << 20

type spreadsheetImportFailure struct {
	message string
	limit   bool
}

func (e *spreadsheetImportFailure) Error() string { return e.message }
func importLimit(message string) error {
	return &spreadsheetImportFailure{message: message, limit: true}
}
func importFailurePreview(err error) Preview {
	var reason *spreadsheetImportFailure
	if errors.As(err, &reason) {
		return Preview{Kind: "unsupported", Truncated: reason.limit, Notice: reason.message}
	}
	return Preview{Kind: "unsupported", Notice: "Не удалось прочитать XLSX: файл повреждён или защищён паролем. Откройте его в Excel и сохраните новую копию в формате XLSX."}
}

// ImportError is safe to show in the UI and never reports a partial import as success.
func ImportError(p Preview) string {
	if p.Kind == "table" && !p.Truncated {
		return ""
	}
	if p.Notice != "" {
		return p.Notice
	}
	return "Не удалось прочитать таблицу полностью. Сохраните её в XLSX, CSV или TSV и загрузите снова."
}

type importSheetRow struct {
	Number int               `xml:"r,attr"`
	Hidden bool              `xml:"hidden,attr"`
	Cells  []importSheetCell `xml:"c"`
}
type importSheetCell struct {
	Style   int    `xml:"s,attr"`
	Ref     string `xml:"r,attr"`
	Type    string `xml:"t,attr"`
	Value   string `xml:"v"`
	Formula string `xml:"f"`
	Inline  struct {
		Inner string `xml:",innerxml"`
	} `xml:"is"`
}

func (c importSheetCell) text(shared []string) (string, error) {
	value := c.Value
	switch c.Type {
	case "s":
		if value == "" {
			return "", nil
		}
		i, e := strconv.Atoi(value)
		if e != nil || i < 0 || i >= len(shared) {
			return "", errors.New("invalid shared string")
		}
		value = shared[i]
	case "inlineStr":
		return documentText([]byte("<root>" + c.Inline.Inner + "</root>"))
	case "b":
		if value == "1" {
			value = "TRUE"
		} else if value != "" {
			value = "FALSE"
		}
	}
	return value, nil
}

// The viewer keeps empty styled cells. Imports only need stored values and their
// number formats: stream one row at a time and ignore formatting-only tails.
// Interior row/column coordinates stay intact for mapping, dates and hidden rows.
func readImportSheet(a *officeArchive, target, name string, shared []string, limits sheetLimits, allocated, textBudget *int) (Sheet, error) {
	result := Sheet{Name: name, Rows: [][]string{}, Cells: map[string]SheetCell{}}
	f, ok := a.files[target]
	if !ok {
		return result, errors.New("missing worksheet")
	}
	label := fmt.Sprintf("Лист «%s»", clipText(name, 160))
	if f.UncompressedSize64 > maxImportSheetXML {
		return result, importLimit(label + ": распакованный XML листа превышает 32 МБ. Удалите лишние пустые строки с оформлением или разделите лист.")
	}
	if f.UncompressedSize64 > uint64(a.remaining) {
		return result, importLimit("Распакованный объём XLSX превышает 64 МБ. Удалите лишнее оформление или разделите книгу.")
	}
	r, e := f.Open()
	if e != nil {
		return result, e
	}
	defer r.Close()
	bounded := &io.LimitedReader{R: r, N: int64(f.UncompressedSize64) + 1}
	d := xml.NewDecoder(bounded)
	rowNumber := 0
	inData := false
	depth := 0
	rootSeen := false
	for {
		token, err := d.Token()
		if err == io.EOF {
			break
		}
		if err != nil {
			return result, err
		}
		switch t := token.(type) {
		case xml.StartElement:
			if depth == 0 {
				if rootSeen || t.Name.Local != "worksheet" {
					return result, errors.New("invalid worksheet root")
				}
				rootSeen = true
			}
			depth++
			if depth == 2 && t.Name.Local == "sheetData" {
				inData = true
				continue
			}
			if !inData || depth != 3 || t.Name.Local != "row" {
				continue
			}
			var row importSheetRow
			if err = d.DecodeElement(&row, &t); err != nil {
				return result, err
			}
			depth-- // DecodeElement consumed the matching row end tag.
			rowNumber++
			if row.Number != 0 {
				rowNumber = row.Number
			}
			for index, cell := range row.Cells {
				value, err := cell.text(shared)
				if err != nil {
					return result, err
				}
				if strings.TrimSpace(value) == "" {
					continue
				}
				if rowNumber < 1 {
					return result, errors.New("invalid worksheet row")
				}
				if rowNumber > limits.rows {
					return result, importLimit(fmt.Sprintf("%s: данные в строке %d выходят за предел %d строк. Перенесите их выше или разделите лист.", label, rowNumber, limits.rows))
				}
				col := columnLimit(cell.Ref, limits.columns)
				if cell.Ref == "" {
					col = index
				}
				if col < 0 {
					return result, errors.New("invalid worksheet cell")
				}
				if col >= limits.columns {
					return result, importLimit(fmt.Sprintf("%s: данные в строке %d выходят за предел %d столбцов. Удалите ненужные столбцы или разделите лист.", label, rowNumber, limits.columns))
				}
				if err = checkImportText(label, rowNumber, col+1, value, limits, textBudget); err != nil {
					return result, err
				}
				for len(result.Rows) < rowNumber {
					result.Rows = append(result.Rows, []string{})
				}
				values := result.Rows[rowNumber-1]
				needed := max(0, col+1-len(values))
				if *allocated+needed > limits.cells {
					return result, importLimit(fmt.Sprintf("%s: общий объём данных книги превышает %d ячеек, включая промежутки между заполненными столбцами. Разделите книгу.", label, limits.cells))
				}
				*allocated += needed
				for len(values) <= col {
					values = append(values, "")
				}
				values[col] = value
				result.Rows[rowNumber-1] = values
				format := SheetCell{Style: cell.Style, Formula: clipText(cell.Formula, 1000)}
				if cell.Type == "" || cell.Type == "n" {
					if n, err := strconv.ParseFloat(cell.Value, 64); err == nil && !math.IsNaN(n) && !math.IsInf(n, 0) {
						format.Number = &n
					}
				}
				result.Cells[fmt.Sprintf("%d:%d", rowNumber-1, col)] = format
			}
			if row.Hidden && rowNumber > 0 && rowNumber <= len(result.Rows) && len(result.Rows[rowNumber-1]) > 0 {
				result.HiddenRows = append(result.HiddenRows, rowNumber-1)
			}
		case xml.EndElement:
			if depth == 2 && t.Name.Local == "sheetData" {
				inData = false
			}
			depth--
		case xml.CharData:
			if depth == 0 && strings.TrimSpace(string(t)) != "" {
				return result, errors.New("text outside worksheet")
			}
		}
	}
	if !rootSeen || depth != 0 {
		return result, errors.New("incomplete worksheet")
	}
	consumed := int64(f.UncompressedSize64) + 1 - bounded.N
	a.remaining -= consumed
	if consumed > int64(f.UncompressedSize64) || a.remaining < 0 {
		return result, importLimit("Распакованный объём XLSX превышает допустимый размер.")
	}
	return result, nil
}

func checkImportText(label string, row, col int, value string, limits sheetLimits, budget *int) error {
	if len(value) > limits.cellText {
		return importLimit(fmt.Sprintf("%s: текст в строке %d, столбце %d превышает %d байт. Сократите содержимое ячейки.", label, row, col, limits.cellText))
	}
	if len(value) > *budget {
		return importLimit(label + ": общий объём текста книги превышает 2 МБ. Разделите таблицу на части.")
	}
	*budget -= len(value)
	return nil
}

func importDelimited(name string, data []byte, limits sheetLimits) Preview {
	if bytes.HasPrefix(data, []byte{0xff, 0xfe}) || bytes.HasPrefix(data, []byte{0xfe, 0xff}) {
		decoded, e := unicode.UTF16(unicode.LittleEndian, unicode.ExpectBOM).NewDecoder().Bytes(data)
		if e != nil {
			return Preview{Kind: "unsupported", Notice: "Не удалось прочитать кодировку таблицы. Сохраните CSV/TSV в UTF-8."}
		}
		data = decoded
	}
	if !utf8.Valid(data) || bytes.IndexByte(data, 0) >= 0 {
		return Preview{Kind: "unsupported", Notice: "Сохраните CSV/TSV в кодировке UTF-8 и загрузите снова."}
	}
	text := string(bytes.TrimPrefix(data, []byte{0xef, 0xbb, 0xbf}))
	r := csv.NewReader(strings.NewReader(text))
	r.FieldsPerRecord = -1
	first, _, _ := strings.Cut(text, "\n")
	if strings.EqualFold(path.Ext(name), ".tsv") {
		r.Comma = '\t'
	} else if strings.Count(first, ";") > strings.Count(first, ",") {
		r.Comma = ';'
	}
	rows := [][]string{}
	allocated, budget := 0, limits.text
	for number := 1; ; number++ {
		row, e := r.Read()
		if e == io.EOF {
			break
		}
		if e != nil {
			var detail *csv.ParseError
			if errors.As(e, &detail) {
				number = detail.Line
			}
			return Preview{Kind: "unsupported", Notice: fmt.Sprintf("Не удалось разобрать CSV/TSV в строке %d. Проверьте кавычки и разделители или сохраните таблицу как XLSX.", number)}
		}
		for len(row) > 0 && strings.TrimSpace(row[len(row)-1]) == "" {
			row = row[:len(row)-1]
		}
		if len(row) == 0 {
			continue
		}
		if number > limits.rows {
			return importFailurePreview(importLimit(fmt.Sprintf("Таблица содержит данные после строки %d; предел — %d строк. Разделите её на части.", limits.rows, limits.rows)))
		}
		if len(row) > limits.columns {
			return importFailurePreview(importLimit(fmt.Sprintf("Строка %d содержит %d столбцов с данными; предел — %d.", number, len(row), limits.columns)))
		}
		allocated += len(row)
		if allocated > limits.cells {
			return importFailurePreview(importLimit(fmt.Sprintf("Таблица превышает предел %d ячеек. Разделите её на части.", limits.cells)))
		}
		for col, v := range row {
			if e = checkImportText("Таблица", number, col+1, v, limits, &budget); e != nil {
				return importFailurePreview(e)
			}
		}
		for len(rows) < number {
			rows = append(rows, []string{})
		}
		rows[number-1] = row
	}
	return Preview{Kind: "table", Sheets: []Sheet{{Name: name, Rows: rows}}}
}
