package domain

type MailAccount struct {
	Host         string   `json:"host"`
	Port         int      `json:"port"`
	User         string   `json:"user"`
	Password     string   `json:"password"`
	SMTPHost     string   `json:"smtpHost"`
	SMTPPort     int      `json:"smtpPort"`
	SMTPUser     string   `json:"smtpUser"`
	SMTPPassword string   `json:"smtpPassword"`
	SMTPSecurity string   `json:"smtpSecurity"`
	Send         bool     `json:"send"`
	Folders      []string `json:"folders,omitempty"`
}
