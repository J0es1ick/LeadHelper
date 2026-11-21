package application

type ProviderCapabilities struct {
	ID           string   `json:"id"`
	Name         string   `json:"name"`
	Connected    bool     `json:"connected"`
	Capabilities []string `json:"capabilities"`
	Setup        string   `json:"setup"`
	Limitations  string   `json:"limitations"`
}

func (s *Service) Capabilities() []ProviderCapabilities {
	connected := map[string]bool{}
	for _, c := range s.Connections() {
		connected[c.ID] = c.Configured
	}
	return []ProviderCapabilities{
		{"local", "Локально", true, []string{"tasks", "planning", "people", "projects", "actions", "notes", "backup"}, "Без подключения", "Данные хранятся на этом компьютере"},
		{"jira", "Jira", connected["jira"], []string{"tasks", "task-create", "transitions", "worklogs", "identity"}, "Cloud или Server / Data Center", "Доступ и поля задач определяются вашим аккаунтом Jira"},
		{"bitrix", "Битрикс24", connected["bitrix"], []string{"chat", "files", "news", "directory", "calendar", "team-source"}, "Входящий вебхук", "Импорт команды необязателен; методы зависят от прав и тарифа"},
		{"mail", "Почта", connected["mail"], []string{"mail-read", "mail-compose", "attachments", "threads"}, "IMAP + SMTP; Microsoft Graph через конфигурацию сервера", "SMTP настраивается отдельно; OAuth-вход из интерфейса пока не поддерживается"},
		{"confluence", "Confluence", connected["confluence"], []string{"knowledge-read", "knowledge-search"}, "Адрес сервера и персональный токен", "Просмотр и поиск; редактирование страниц не реализовано"},
		{"sheets", "Таблицы", s.projectSource != nil && s.projectSource.Configured(), []string{"projects-import", "people-import", "projects-sync"}, "XLSX / CSV / TSV; Google Таблицы", "Синхронизация Google Таблиц требует отдельного подключения"},
	}
}
