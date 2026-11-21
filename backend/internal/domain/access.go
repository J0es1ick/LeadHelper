package domain

// AccessSettings configures this local workspace, not a shared-server login.
// Occupation is independent from management: every discipline may have a lead.
type AccessSettings struct {
	Role         string                `json:"role"`
	Profession   string                `json:"profession"`
	TeamAnalysis bool                  `json:"teamAnalysis"`
	Custom       *PersonalCapabilities `json:"custom,omitempty"`
}

// Personal view preferences never grant permissions in a connected service.
type PersonalCapabilities struct {
	TeamRead     bool     `json:"teamRead"`
	TeamManage   bool     `json:"teamManage"`
	Projects     bool     `json:"projects"`
	ExcludeLeads bool     `json:"excludeLeads"`
	MemberIDs    []string `json:"memberIds,omitempty"`
}

type WorkspaceAccess struct {
	Role         string `json:"role"`
	Profession   string `json:"profession"`
	Source       string `json:"source"`
	SelfID       string `json:"selfId"`
	TeamRead     bool   `json:"teamRead"`
	TeamManage   bool   `json:"teamManage"`
	Projects     bool   `json:"projects"`
	ExcludeLeads bool   `json:"excludeLeads"`
}
