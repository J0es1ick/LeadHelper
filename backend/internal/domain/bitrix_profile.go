package domain

type ProfileField struct {
	Group  string   `json:"group"`
	Label  string   `json:"label"`
	Values []string `json:"values"`
}

type BitrixProfile struct {
	ID        string         `json:"id"`
	AccountID string         `json:"accountId"`
	Name      string         `json:"name"`
	Position  string         `json:"position,omitempty"`
	AvatarURL string         `json:"avatarUrl,omitempty"`
	URL       string         `json:"url"`
	Fields    []ProfileField `json:"fields"`
}
