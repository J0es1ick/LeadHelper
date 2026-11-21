package filepreview

import (
	"fmt"
	"strings"
	"testing"
)

func TestImportWorkbookLimitsAreIndependentOfPreview(t *testing.T) {
	data := archive(t, map[string]string{
		"xl/workbook.xml":            `<workbook xmlns:r="r"><sheets><sheet name="Presale" r:id="one"/><sheet name="Hidden" state="hidden" r:id="two"/></sheets></workbook>`,
		"xl/_rels/workbook.xml.rels": `<Relationships><Relationship Id="one" Target="worksheets/one.xml"/><Relationship Id="two" Target="worksheets/two.xml"/></Relationships>`,
		"xl/worksheets/one.xml":      `<worksheet><sheetData><row r="201" hidden="1"><c r="DU201" t="inlineStr"><is><t>Last status</t></is></c></row></sheetData></worksheet>`,
		"xl/worksheets/two.xml":      `<worksheet><sheetData><row><c t="inlineStr"><is><t>Secret draft</t></is></c></row></sheetData></worksheet>`,
	})
	p := ImportSpreadsheet("projects.xlsx", data)
	if len(p.Sheets[0].HiddenRows) != 1 || p.Sheets[0].HiddenRows[0] != 200 {
		t.Fatal("hidden row metadata lost")
	}
	if p.Kind != "table" || p.Truncated || len(p.Sheets) != 2 || !p.Sheets[1].Hidden || p.Sheets[0].Rows[200][124] != "Last status" {
		t.Fatalf("incomplete import: %+v", p)
	}
	if viewer := Build("projects.xlsx", "", data); !viewer.Truncated {
		t.Fatal("viewer should keep its smaller bounds")
	}
	if p = ImportSpreadsheet("large.csv", []byte(strings.Repeat("name,status\n", 5000))); p.Truncated || len(p.Sheets[0].Rows) != 5000 {
		t.Fatal("bounded CSV import rejected")
	}
	if p = ImportSpreadsheet("too-large.csv", []byte(strings.Repeat("name,status\n", 5001))); !p.Truncated {
		t.Fatal("row bound ignored")
	}
	if p = ImportSpreadsheet("too-wide.csv", []byte(strings.Repeat("cell,", 400)+"last\n")); !p.Truncated {
		t.Fatal("column bound ignored")
	}
	if p = ImportSpreadsheet("too-many-cells.csv", []byte(strings.Repeat(strings.Repeat("a,", 399)+"a\n", 751))); !p.Truncated {
		t.Fatal("cell bound ignored")
	}
}

func importWorkbook(t *testing.T, sheet string, extra map[string]string) []byte {
	t.Helper()
	files := map[string]string{
		"xl/workbook.xml":            `<workbook xmlns:r="r"><workbookPr date1904="1"/><sheets><sheet name="Projects" r:id="one"/></sheets></workbook>`,
		"xl/_rels/workbook.xml.rels": `<Relationships><Relationship Id="one" Target="worksheets/one.xml"/></Relationships>`,
		"xl/worksheets/one.xml":      sheet,
	}
	for k, v := range extra {
		files[k] = v
	}
	return archive(t, files)
}

func TestImportIgnoresFormattingOutsideDataAndKeepsPositions(t *testing.T) {
	data := importWorkbook(t, `<worksheet><dimension ref="A1:XFD1048576"/><cols><col min="1" max="16384" width="12"/></cols><sheetData>
<row r="1"><c r="A1" t="inlineStr"><is><t>Project</t></is></c><c r="B1" t="inlineStr"><is><t>Status</t></is></c><c r="XFD1" s="1"/></row>
<row r="3" hidden="1"><c r="A3" t="inlineStr" s="1"><is><t>Site</t></is></c><c r="B3" t="inlineStr"><is><t>Active</t></is></c><c r="C3" s="1"><v>45000</v></c><c r="D3" t="b"><v>0</v></c><c r="XFD3" t="s"><v>0</v></c></row>
<row r="5001"><c r="XFD5001" t="inlineStr"><is><t>   </t></is></c></row>
<row r="1048576"><c r="XFD1048576" s="1"/><c r="A1048576"><f>IF(A1="", "", "")</f><v/></c></row>
</sheetData><mergeCells>`+strings.Repeat(`<mergeCell ref="A5001:B5001"/>`, 1100)+`</mergeCells></worksheet>`, map[string]string{
		"xl/sharedStrings.xml": `<sst><si><t></t></si></sst>`,
		"xl/styles.xml":        `<styleSheet><fonts><font/><font><b/></font></fonts><cellXfs><xf/><xf fontId="1" numFmtId="14"/></cellXfs></styleSheet>`,
	})
	p := ImportSpreadsheet("data.xlsx", data)
	if message := ImportError(p); message != "" {
		t.Fatal(message)
	}
	s := p.Sheets[0]
	if len(s.Rows) != 3 || len(s.Rows[1]) != 0 || len(s.Rows[0]) != 2 || len(s.Rows[2]) != 4 || s.Rows[2][0] != "Site" || s.Rows[2][3] != "FALSE" {
		t.Fatalf("bad rows: %+v", s.Rows)
	}
	if len(s.HiddenRows) != 1 || s.HiddenRows[0] != 2 || !s.Date1904 || s.Cells["2:0"].Style != 1 || *s.Cells["2:2"].Number != 45000 || !p.Styles[1].Bold {
		t.Fatal("import metadata lost", s)
	}
	if len(s.Cells) != 6 {
		t.Fatal("empty formatted cells retained", len(s.Cells))
	}
}

func TestImportStreamsFormattingLargerThanViewerXMLLimit(t *testing.T) {
	var sheet strings.Builder
	sheet.WriteString(`<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Project</t></is></c></row>`)
	for n := 6000; sheet.Len() <= maxXML+1024; n++ {
		fmt.Fprintf(&sheet, `<row r="%d" ht="15" customHeight="1"><c r="XFD%d" s="0"/></row>`, n, n)
	}
	sheet.WriteString(`</sheetData></worksheet>`)
	data := importWorkbook(t, sheet.String(), nil)
	p := ImportSpreadsheet("formatted.xlsx", data)
	if message := ImportError(p); message != "" {
		t.Fatal(message)
	}
	if len(p.Sheets[0].Rows) != 1 || p.Sheets[0].Rows[0][0] != "Project" {
		t.Fatal("formatting became data")
	}
	if viewer := Build("formatted.xlsx", "", data); viewer.Kind != "unsupported" {
		t.Fatal("viewer XML bound changed")
	}
}

func TestImportReportsRealLimitsAndRejectsMalformedSheets(t *testing.T) {
	for _, tc := range []struct {
		name, xml, want string
		limited         bool
	}{
		{"row", `<row r="5001"><c r="A5001"><v>1</v></c></row>`, "строке 5001", true},
		{"column", `<row r="1"><c r="OK1"><v>1</v></c></row>`, "400 столбцов", true},
		{"cell text", `<row r="1"><c r="A1" t="inlineStr"><is><t>` + strings.Repeat("x", 60001) + `</t></is></c></row>`, "60000 байт", true},
		{"malformed", `<row r="1"><c`, "повреждён", false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			p := ImportSpreadsheet("data.xlsx", importWorkbook(t, `<worksheet><sheetData>`+tc.xml+`</sheetData></worksheet>`, nil))
			if !strings.Contains(ImportError(p), tc.want) || p.Truncated != tc.limited {
				t.Fatal(p)
			}
		})
	}
	for _, tc := range []struct{ name, data, want string }{
		{"bad.csv", "Name,Status\n\"unclosed", "строке 2"},
		{"text.csv", strings.Repeat(strings.Repeat("x", 50000)+"\n", 43), "2 МБ"},
		{"cell.csv", strings.Repeat("x", 60001), "60000 байт"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			p := ImportSpreadsheet(tc.name, []byte(tc.data))
			if !strings.Contains(ImportError(p), tc.want) {
				t.Fatal(p)
			}
		})
	}
}

func TestDelimitedImportIgnoresEmptyTailsWithoutMovingData(t *testing.T) {
	p := ImportSpreadsheet("projects.csv", []byte("Name,Status"+strings.Repeat(",", 500)+"\n,,\nSite,Active\n"+strings.Repeat(",,,,\n", 5500)))
	if message := ImportError(p); message != "" {
		t.Fatal(message)
	}
	if len(p.Sheets[0].Rows) != 3 || len(p.Sheets[0].Rows[0]) != 2 || len(p.Sheets[0].Rows[1]) != 0 || p.Sheets[0].Rows[2][0] != "Site" {
		t.Fatal(p.Sheets[0].Rows)
	}
}

func TestImportDoesNotSilentlyAcceptInvalidWorksheetDocuments(t *testing.T) {
	for _, sheet := range []string{"", "not XML", `<other/>`, `<worksheet/><worksheet/>`, `<worksheet/>trailing`, `<worksheet><sheetData>`} {
		p := ImportSpreadsheet("data.xlsx", importWorkbook(t, sheet, nil))
		if ImportError(p) == "" || p.Truncated {
			t.Fatalf("invalid worksheet accepted as data or limit: %q %+v", sheet, p)
		}
	}
}
