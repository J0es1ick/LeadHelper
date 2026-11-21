package domain

type MailWriting struct {
	Greeting    string `json:"greeting"`
	Signature   string `json:"signature"`
	NewMessages bool   `json:"newMessages"`
	Replies     bool   `json:"replies"`
}

type MailContact struct {
	Name  string `json:"name"`
	Email string `json:"email"`
}

type MailContactPage struct {
	Items    []MailContact `json:"items"`
	Indexing bool          `json:"indexing"`
}
