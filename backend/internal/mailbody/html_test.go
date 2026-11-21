package mailbody

import (
	"strings"
	"testing"
)

func TestUntrustedHTML(t *testing.T) {
	source := `<head><style>body{display:none}</style></head><p onclick="steal()">Hello <b>world</b><img src="cid:safe" onerror="steal()"><img src="javascript:bad()"><a href="javascript:bad()">bad</a><a href="https://example.test">good</a></p><svg><script>steal()</script></svg><iframe src="/api/state"></iframe><form action="/api/settings"><input></form><span style="background:url(https://tracking.test)">text</span>`
	clean := Clean(source)
	for _, bad := range []string{"script", "onclick", "onerror", "steal()", "<svg", "<iframe", "<form", "background", "tracking.test"} {
		if strings.Contains(clean, bad) {
			t.Fatalf("active content %q: %s", bad, clean)
		}
	}
	for _, good := range []string{"<b>world</b>", `src="cid:safe"`, `href="https://example.test"`} {
		if !strings.Contains(clean, good) {
			t.Fatalf("lost %q", good)
		}
	}
}

func TestConfluenceKeepsArticleLayoutAndResolvesPortalLinks(t *testing.T) {
	source := `<div class="columnLayout two-equal custom"><div class="cell"><h2 id="part">Section</h2><a href="#part">Contents</a><img src="/wiki/download/attachments/1/photo.png"><img src="https://outside.example/photo.png"></div><div class="cell confluence-information-macro"><table><tr><td colspan="2">Details</td></tr></table></div></div>`
	page := CleanConfluence(source, "https://docs.example/wiki/display/TEAM/Guide")
	for _, want := range []string{`class="wiki-columnLayout wiki-two-equal"`, `id="wiki-anchor-part"`, `href="https://docs.example/wiki/display/TEAM/Guide#part"`, `src="https://docs.example/wiki/download/attachments/1/photo.png"`, "wiki-confluence-information-macro", `colspan="2"`} {
		if !strings.Contains(page, want) {
			t.Errorf("article lost %s", want)
		}
	}
	if strings.Contains(page, "custom") || strings.Contains(page, "outside.example") || strings.Contains(Clean(source), "wiki-columnLayout") {
		t.Fatal("unexpected article attributes or cross-origin image")
	}
}
