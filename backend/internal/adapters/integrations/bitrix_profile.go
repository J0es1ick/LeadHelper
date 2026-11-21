package integrations

import (
	"context"
	"errors"
	"sort"
	"strconv"
	"strings"
	"time"

	"leadhelper/internal/domain"
)

type profileSection struct {
	title  string
	fields [][2]string
}

var profileSections = []profileSection{
	{"Контакты", [][2]string{
		{"EMAIL", "Почта"}, {"PERSONAL_MOBILE", "Мобильный телефон"}, {"WORK_PHONE", "Рабочий телефон"}, {"UF_PHONE_INNER", "Добавочный номер"}, {"PERSONAL_PHONE", "Телефон"},
		{"WORK_WWW", "Сайт компании"}, {"PERSONAL_WWW", "Личный сайт"}, {"UF_WEB_SITES", "Сайты"}, {"UF_ZOOM", "Zoom"}, {"UF_SKYPE", "Skype"}, {"UF_SKYPE_LINK", "Ссылка для связи"},
		{"UF_LINKEDIN", "LinkedIn"}, {"UF_TWITTER", "Twitter"}, {"UF_FACEBOOK", "Facebook"}, {"UF_XING", "XING"}, {"PERSONAL_ICQ", "ICQ"},
		{"PERSONAL_FAX", "Факс"}, {"WORK_FAX", "Рабочий факс"}, {"PERSONAL_PAGER", "Пейджер"}, {"WORK_PAGER", "Рабочий пейджер"},
	}},
	{"Работа", [][2]string{
		{"UF_DEPARTMENT", "Подразделения"}, {"WORK_DEPARTMENT", "Отдел"}, {"WORK_COMPANY", "Компания"}, {"UF_EMPLOYMENT_DATE", "Дата приёма на работу"}, {"UF_SKILLS", "Навыки"},
		{"WORK_PROFILE", "Направление деятельности"}, {"WORK_NOTES", "О работе"}, {"WORK_LOGO", "Логотип компании"}, {"UF_TIMEMAN", "Учёт рабочего времени"},
		{"WORK_CITY", "Город офиса"}, {"WORK_STREET", "Адрес офиса"}, {"WORK_STATE", "Регион офиса"}, {"WORK_COUNTRY", "Страна офиса"}, {"WORK_ZIP", "Почтовый индекс офиса"}, {"WORK_MAILBOX", "Абонентский ящик офиса"},
	}},
	{"О сотруднике", [][2]string{
		{"PERSONAL_NOTES", "О себе"}, {"PERSONAL_PROFESSION", "Профессия"}, {"UF_INTERESTS", "Интересы"}, {"PERSONAL_BIRTHDAY", "День рождения"}, {"TITLE", "Обращение"}, {"PERSONAL_GENDER", "Пол"},
		{"TIME_ZONE", "Часовой пояс"}, {"PERSONAL_CITY", "Город"}, {"UF_DISTRICT", "Район"}, {"PERSONAL_STREET", "Адрес"}, {"PERSONAL_STATE", "Регион"}, {"PERSONAL_COUNTRY", "Страна"}, {"PERSONAL_ZIP", "Почтовый индекс"}, {"PERSONAL_MAILBOX", "Абонентский ящик"},
	}},
	{"Профиль", [][2]string{
		{"ACTIVE", "Статус сотрудника"}, {"IS_ONLINE", "Сейчас в сети"}, {"USER_TYPE", "Тип пользователя"}, {"LAST_ACTIVITY_DATE", "Последняя активность"}, {"LAST_LOGIN", "Последний вход"}, {"DATE_REGISTER", "Дата регистрации"},
	}},
}

func profileValues(value any) []string {
	switch v := value.(type) {
	case []any:
		var values []string
		for _, item := range v {
			values = append(values, profileValues(item)...)
		}
		return values
	case map[string]any:
		for _, key := range []string{"VALUE", "value", "NAME", "name", "TEXT", "text", "URL", "url"} {
			if values := profileValues(v[key]); len(values) > 0 {
				return values
			}
		}
	case bool:
		if v {
			return []string{"Да"}
		}
		return []string{"Нет"}
	default:
		if text := strings.TrimSpace(str(value)); text != "" {
			return []string{text}
		}
	}
	return nil
}

func profileFieldValues(key string, value any) []string {
	if value == nil || value == "" {
		return nil
	}
	switch key {
	case "ACTIVE":
		if bitrixBool(value) {
			return []string{"В компании"}
		}
		return []string{"Уволен"}
	case "IS_ONLINE", "UF_TIMEMAN":
		return profileValues(bitrixBool(value))
	case "PERSONAL_GENDER":
		if value == "M" {
			return []string{"Мужской"}
		}
		if value == "F" {
			return []string{"Женский"}
		}
	case "USER_TYPE":
		if value == "employee" {
			return []string{"Сотрудник"}
		}
		if value == "extranet" {
			return []string{"Внешний сотрудник"}
		}
	case "PERSONAL_BIRTHDAY", "UF_EMPLOYMENT_DATE":
		if v, err := time.Parse("2006-01-02", strings.SplitN(str(value), "T", 2)[0]); err == nil {
			return []string{v.Format("02.01.2006")}
		}
	case "DATE_REGISTER", "LAST_LOGIN", "LAST_ACTIVITY_DATE":
		if v, err := time.Parse(time.RFC3339, str(value)); err == nil {
			return []string{v.Format("02.01.2006 15:04 MST")}
		}
	}
	if value == false {
		return nil
	}
	return profileValues(value)
}

func (b *Bitrix) profileDepartmentNames(ctx context.Context, ids []string) []string {
	var names []string
	for _, id := range ids {
		if !bitrixFileID.MatchString(id) {
			continue
		}
		var rows []map[string]any
		_, err := b.call(ctx, "department.get", map[string]any{"ID": id}, &rows)
		name := "Подразделение №" + id
		if err == nil {
			for _, row := range rows {
				if str(row["ID"]) == id && str(row["NAME"]) != "" {
					name = str(row["NAME"])
					break
				}
			}
		}
		names = append(names, name)
	}
	return names
}

func (b *Bitrix) UserProfile(ctx context.Context, id string) (domain.BitrixProfile, error) {
	out := domain.BitrixProfile{Fields: []domain.ProfileField{}}
	if !bitrixFileID.MatchString(id) {
		return out, errors.New("Некорректный профиль сотрудника")
	}
	var rows []map[string]any
	args := map[string]any{"filter": map[string]any{"ID": id}, "select": []string{"*", "UF_*"}, "IMAGE_RESIZE": "medium"}
	if _, err := b.call(ctx, "user.get", args, &rows); err != nil {
		return out, err
	}
	if len(rows) != 1 || str(rows[0]["ID"]) != id {
		return out, errors.New("Профиль не найден или недоступен")
	}
	row := rows[0]
	var names []string
	for _, key := range []string{"NAME", "SECOND_NAME", "LAST_NAME"} {
		if part := strings.TrimSpace(str(row[key])); part != "" {
			names = append(names, part)
		}
	}
	out.ID, out.AccountID, out.Name = id, b.AccountID(), strings.Join(names, " ")
	out.URL = b.base() + "/company/personal/user/" + id + "/"
	out.Position, out.AvatarURL = str(row["WORK_POSITION"]), b.avatarURL(row["PERSONAL_PHOTO"])
	known := map[string]bool{}
	for _, section := range profileSections {
		for _, field := range section.fields {
			known[field[0]] = true
			values := profileFieldValues(field[0], row[field[0]])
			if field[0] == "UF_DEPARTMENT" {
				values = b.profileDepartmentNames(ctx, values)
			}
			if len(values) > 0 {
				out.Fields = append(out.Fields, domain.ProfileField{Group: section.title, Label: field[1], Values: values})
			}
		}
	}
	var custom []string
	for code, value := range row {
		if strings.HasPrefix(code, "UF_") && !known[code] && len(profileValues(value)) > 0 {
			custom = append(custom, code)
		}
	}
	if len(custom) > 0 {
		labels := map[string]string{}
		b.call(ctx, "user.fields", map[string]any{}, &labels)
		sort.Strings(custom)
		for i, code := range custom {
			label := labels[code]
			if label == "" || label == code {
				label = "Дополнительное поле " + strconv.Itoa(i+1)
			}
			out.Fields = append(out.Fields, domain.ProfileField{Group: "Дополнительно", Label: label, Values: profileValues(row[code])})
		}
	}
	return out, nil
}
