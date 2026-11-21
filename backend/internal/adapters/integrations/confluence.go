package integrations

import (
	"context"
	"encoding/json"
	"errors"
	"leadhelper/internal/domain"
	"leadhelper/internal/mailbody"
	"net/http"
	"net/url"
	"strconv"
	"strings"
)

type Confluence struct {
	URL, Token string
	Client     *http.Client
}

// Data Center returns numeric space IDs and can quote content IDs.
type confluenceID string

func (id *confluenceID) UnmarshalJSON(data []byte) error {
	if len(data) > 0 && data[0] == '"' {
		return json.Unmarshal(data, (*string)(id))
	}
	var number json.Number
	if err := json.Unmarshal(data, &number); err != nil {
		return err
	}
	*id = confluenceID(number)
	return nil
}

func (c *Confluence) Configured() bool { return c != nil && c.URL != "" && c.Token != "" }
func (c *Confluence) Browse(ctx context.Context, q domain.RemoteQuery) (domain.RemotePage, error) {
	return c.browse(ctx, q, 25)
}

func (c *Confluence) browse(ctx context.Context, q domain.RemoteQuery, limit int) (domain.RemotePage, error) {
	out := domain.RemotePage{Items: []domain.RemoteItem{}}
	if !c.Configured() {
		return out, errors.New("Confluence не подключён. Добавьте персональный токен в Интеграциях")
	}
	if e := httpsURL(c.URL); e != nil {
		return out, e
	}
	start, e := remoteStart(q.Cursor)
	if e != nil {
		return out, e
	}
	values := url.Values{"start": {strconv.Itoa(start)}, "limit": {strconv.Itoa(limit)}}
	path := "/rest/api/space"
	switch q.Kind {
	case "spaces":
		if limit > 1 {
			values.Set("expand", "homepage")
		}
	case "space":
		if q.ID == "" || strings.ContainsAny(q.ID, "/\\?#") || q.ID == "." || q.ID == ".." {
			return out, errors.New("Некорректное пространство")
		}
		path += "/" + url.PathEscape(q.ID)
		values.Set("expand", "homepage")
	case "children":
		if !remoteID.MatchString(q.ID) {
			return out, errors.New("Некорректная родительская страница")
		}
		path = "/rest/api/content/" + url.PathEscape(q.ID) + "/child/page"
	case "pages", "blog":
		path = "/rest/api/content/search"
		cql := "type=page"
		if q.Kind == "blog" {
			cql = "type=blogpost"
		}
		if q.ID != "" {
			cql += " AND space=" + strconv.Quote(q.ID)
		}
		if strings.TrimSpace(q.Search) != "" {
			cql += " AND text~" + strconv.Quote(q.Search)
		}
		values.Set("cql", cql+" ORDER BY lastmodified DESC")
		values.Set("expand", "space,version")
	case "page":
		if !remoteID.MatchString(q.ID) {
			return out, errors.New("Некорректная страница")
		}
		path = "/rest/api/content/" + url.PathEscape(q.ID)
		values.Set("expand", "body.view,space,version,ancestors,history")
	default:
		return out, errors.New("Неизвестный раздел Confluence")
	}
	transport := c.Client
	if transport == nil {
		transport = client()
	}
	type page struct {
		ID               confluenceID
		Key, Name, Title string
		Links            struct{ WebUI, Next string } `json:"_links"`
		Space            struct{ Name, Key string }
		Homepage         struct{ ID confluenceID }
		Ancestors        []struct {
			ID    confluenceID
			Title string
		}
		ChildTypes struct{ Page struct{ Value *bool } }
		History    struct{ CreatedBy struct{ DisplayName string } }
		Version    struct {
			When string
			By   struct{ DisplayName string }
		}
		Body struct{ View struct{ Value string } }
	}
	convert := func(v page) domain.RemoteItem {
		id := string(v.ID)
		title := v.Title
		kind := "page"
		if q.Kind == "spaces" || q.Kind == "space" {
			id = v.Key
			title = v.Name
			kind = "space"
		}
		base := strings.TrimRight(c.URL, "/")
		webUI := v.Links.WebUI
		if strings.HasPrefix(webUI, "/") && !strings.HasPrefix(webUI, "//") {
			// Confluence _links.webui is relative to the installation's context path.
			webUI = base + webUI
		}
		pageURL := safeRemoteURL(base+"/", webUI)
		item := domain.RemoteItem{
			ID: id, Title: title, Kind: kind, Text: v.Space.Name, Parent: v.Space.Key,
			HomepageID: string(v.Homepage.ID), HasChildren: v.ChildTypes.Page.Value,
			CreatedBy: v.History.CreatedBy.DisplayName, Author: v.Version.By.DisplayName,
			Date: providerTime(v.Version.When), URL: pageURL,
		}
		for _, parent := range v.Ancestors {
			item.Ancestors = append(item.Ancestors, domain.ConfluencePageRef{ID: string(parent.ID), Title: parent.Title})
		}
		if v.Body.View.Value != "" {
			item.HTML = mailbody.CleanConfluence(v.Body.View.Value, pageURL)
		}
		return item
	}
	endpoint := strings.TrimRight(c.URL, "/") + path + "?" + values.Encode()
	headers := map[string]string{"Authorization": "Bearer " + c.Token}
	if q.Kind == "page" || q.Kind == "space" {
		var v page
		if e = request(ctx, transport, "GET", endpoint, nil, headers, &v); e != nil {
			return out, e
		}
		out.Items = append(out.Items, convert(v))
		return out, nil
	}
	var res struct {
		Results            []page
		Start, Size, Limit int
		Links              struct{ Next string } `json:"_links"`
	}
	if e = request(ctx, transport, "GET", endpoint, nil, headers, &res); e != nil {
		return out, e
	}
	if res.Results == nil {
		return out, errors.New("Confluence вернул ответ без списка результатов. Проверьте базовый адрес сервера")
	}
	for _, v := range res.Results {
		out.Items = append(out.Items, convert(v))
	}
	if res.Links.Next != "" && len(res.Results) > 0 {
		out.Next = strconv.Itoa(start + len(res.Results))
	}
	return out, nil
}
