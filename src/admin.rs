//! Кабинет управления: страницы и разбор форм редактора уроков.

use maud::{html, Markup};
use serde_json::Value;
use std::collections::HashMap;

use crate::{
    auth::StaffUser,
    i18n::{t, Lang},
    learning::{Content, Lesson, Localized, Material, Question, QuizOption, Section, Source},
    pages::{error_box, language_toggle, layout, Page},
};

// ---------------- разметка разделов ----------------

/// Разделы урока в текстовом виде:
/// `## Заголовок`, затем абзацы через пустую строку, пункты — строки с `- `.
pub fn sections_to_text(sections: &[Section]) -> String {
    sections
        .iter()
        .map(|section| {
            let mut out = format!(
                "## {}\n\n{}",
                section.title,
                section.paragraphs.join("\n\n")
            );
            if let Some(points) = section.points.as_ref().filter(|p| !p.is_empty()) {
                out.push_str("\n\n");
                out.push_str(
                    &points
                        .iter()
                        .map(|p| format!("- {p}"))
                        .collect::<Vec<_>>()
                        .join("\n"),
                );
            }
            out
        })
        .collect::<Vec<_>>()
        .join("\n\n")
}

pub fn text_to_sections(text: &str) -> Vec<Section> {
    let mut sections: Vec<Section> = Vec::new();
    let mut paragraph: Vec<String> = Vec::new();
    fn flush(sections: &mut [Section], paragraph: &mut Vec<String>) {
        if let Some(section) = sections.last_mut() {
            let joined = paragraph.join("\n").trim().to_owned();
            if !joined.is_empty() {
                section.paragraphs.push(joined);
            }
        }
        paragraph.clear();
    }
    for line in text.replace("\r\n", "\n").lines() {
        if let Some(title) = line.strip_prefix("## ") {
            flush(&mut sections, &mut paragraph);
            sections.push(Section {
                title: title.trim().to_owned(),
                paragraphs: Vec::new(),
                points: None,
            });
        } else if let Some(point) = line.trim_start().strip_prefix("- ") {
            flush(&mut sections, &mut paragraph);
            if sections.is_empty() {
                sections.push(Section::default());
            }
            let section = sections.last_mut().unwrap();
            let point = point.trim().to_owned();
            if !point.is_empty() {
                section.points.get_or_insert_with(Vec::new).push(point);
            }
        } else if line.trim().is_empty() {
            flush(&mut sections, &mut paragraph);
        } else {
            if sections.is_empty() {
                sections.push(Section::default());
            }
            paragraph.push(line.to_owned());
        }
    }
    flush(&mut sections, &mut paragraph);
    sections
}

pub fn sources_to_text(sources: &Option<Vec<Source>>) -> String {
    sources
        .iter()
        .flatten()
        .map(|s| format!("{} | {}", s.title, s.href))
        .collect::<Vec<_>>()
        .join("\n")
}

pub fn text_to_sources(text: &str) -> Option<Vec<Source>> {
    let sources: Vec<Source> = text
        .lines()
        .filter(|line| !line.trim().is_empty())
        .map(|line| match line.rsplit_once('|') {
            Some((title, href)) => Source {
                title: title.trim().into(),
                href: href.trim().into(),
            },
            None => Source {
                title: String::new(),
                href: line.trim().into(),
            },
        })
        .collect();
    (!sources.is_empty()).then_some(sources)
}

fn lines(text: &str) -> Vec<String> {
    text.lines()
        .map(str::trim)
        .filter(|l| !l.is_empty())
        .map(str::to_owned)
        .collect()
}

pub fn new_question() -> Question {
    let options: Vec<QuizOption> = (0..4)
        .map(|_| QuizOption {
            id: uuid::Uuid::new_v4().to_string(),
            text: Localized::default(),
        })
        .collect();
    Question {
        id: uuid::Uuid::new_v4().to_string(),
        prompt: Localized::default(),
        correct_option_id: Some(options[0].id.clone()),
        options,
        explanation: Some(Localized::default()),
    }
}

pub fn new_lesson() -> Lesson {
    let material = || Material {
        sections: vec![Section::default()],
        exercise: vec![],
        ..Default::default()
    };
    Lesson {
        id: String::new(),
        slug: String::new(),
        position: 0,
        duration_minutes: 10,
        published: false,
        version: 1,
        content: Content {
            ru: material(),
            en: material(),
        },
        quiz: vec![new_question()],
    }
}

/// Разбор полей формы редактора в урок. Числа, которые не разбираются,
/// превращаются в -1, чтобы их отклонила валидация.
pub fn lesson_from_form(form: &HashMap<String, String>) -> Lesson {
    let get = |key: &str| form.get(key).cloned().unwrap_or_default();
    let int = |key: &str| get(key).trim().parse::<i64>().unwrap_or(-1);
    let material = |lang: &str| Material {
        title: get(&format!("{lang}.title")),
        description: get(&format!("{lang}.description")),
        goal: get(&format!("{lang}.goal")),
        sections: text_to_sections(&get(&format!("{lang}.sections"))),
        example: get(&format!("{lang}.example")),
        exercise: lines(&get(&format!("{lang}.exercise"))),
        sources: text_to_sources(&get(&format!("{lang}.sources"))),
    };
    let mut quiz = Vec::new();
    let mut n = 0;
    while let Some(id) = form.get(&format!("q.{n}.id")) {
        let options: Vec<QuizOption> = (0..4)
            .map(|m| QuizOption {
                id: get(&format!("q.{n}.opt.{m}.id")),
                text: Localized {
                    ru: get(&format!("q.{n}.opt.{m}.ru")),
                    en: get(&format!("q.{n}.opt.{m}.en")),
                },
            })
            .collect();
        let correct = get(&format!("q.{n}.correct"));
        quiz.push(Question {
            id: id.clone(),
            prompt: Localized {
                ru: get(&format!("q.{n}.prompt.ru")),
                en: get(&format!("q.{n}.prompt.en")),
            },
            correct_option_id: Some(correct),
            options,
            explanation: Some(Localized {
                ru: get(&format!("q.{n}.explanation.ru")),
                en: get(&format!("q.{n}.explanation.en")),
            }),
        });
        n += 1;
    }
    Lesson {
        id: get("id"),
        slug: get("slug").trim().to_owned(),
        position: int("position"),
        duration_minutes: int("duration_minutes"),
        published: form
            .get("published")
            .is_some_and(|v| v == "on" || v == "true"),
        version: int("version"),
        content: Content {
            ru: material("ru"),
            en: material("en"),
        },
        quiz,
    }
}

/// Тело запроса для `save_lesson` (как JSON прежнего редактора).
pub fn lesson_payload(lesson: &Lesson) -> Value {
    let mut value = serde_json::to_value(lesson).unwrap_or(Value::Null);
    if let Some(object) = value.as_object_mut() {
        object.remove("id");
    }
    value
}

// ---------------- страницы ----------------

pub struct Dashboard<'a> {
    pub staff: &'a StaffUser,
    pub lessons: &'a [Lesson],
    pub accounts: &'a [Value],
    pub editing: Option<&'a Lesson>,
    pub error: Option<&'a str>,
    pub notice: Option<&'a str>,
}

pub fn dashboard(lang: Lang, view: Dashboard) -> Markup {
    let page = Page {
        lang,
        title: &t("Кабинет управления", lang),
        path: "/admin",
    };
    let staff = view.staff;
    layout(
        &page,
        html! {
            main.wide {
                header.panel.header {
                    div { h1.brand { (t("Кабинет управления", lang)) } p.muted { (staff.username) " · " (t(if staff.is_admin() { "Администратор" } else { "Модератор" }, lang)) } }
                    div.row {
                        (language_toggle(lang, "/admin"))
                        a.link href="/obuchenie" { (t("Обучение", lang)) }
                        form method="post" action="/admin/logout" { button.btn.btn-outline type="submit" { "⎋ " (t("Выйти", lang)) } }
                    }
                }
                (error_box(view.error, lang))
                @if let Some(notice) = view.notice { p.notice role="status" { (t(notice, lang)) } }
                details.panel.card {
                    summary.strong { (t("Сменить мой пароль", lang)) }
                    form.stack method="post" action="/admin/password" {
                        p.muted { (t("Пароль меняется для этого аккаунта на всех сайтах, подключённых к той же базе. После сохранения потребуется войти заново.", lang)) }
                        input type="text" name="username" autocomplete="username" value=(staff.username) readonly hidden;
                        div.three {
                            label { (t("Текущий пароль", lang)) input type="password" name="currentPassword" autocomplete="current-password" required maxlength="128"; }
                            label { (t("Новый пароль", lang)) input type="password" name="newPassword" autocomplete="new-password" required minlength="14" maxlength="128"; }
                            label { (t("Повторите новый пароль", lang)) input type="password" name="confirmPassword" autocomplete="new-password" required minlength="14" maxlength="128"; }
                        }
                        p.hint { (t("Пароль: 14–128 символов, минимум 6 разных.", lang)) }
                        button.btn.btn-dark type="submit" { (t("Сохранить новый пароль", lang)) }
                    }
                }
                @if staff.is_admin() {
                    details.panel.card {
                        summary.strong { (t("Управление модераторами", lang)) }
                        p.muted { (t("Модераторы могут создавать и редактировать уроки, но не управлять сотрудниками.", lang)) }
                        form.row.end method="post" action="/admin/moderators" {
                            label { (t("Логин", lang)) input name="username" required pattern="[a-z0-9_-]{3,32}"; }
                            label { (t("Пароль", lang)) input name="password" type="password" autocomplete="new-password" required minlength="14" maxlength="128"; }
                            button.btn.btn-dark type="submit" { (t("Создать модератора", lang)) }
                        }
                        p.hint { (t("Пароль: 14–128 символов, минимум 6 разных.", lang)) }
                        ul.list {
                            @for account in view.accounts.iter().filter(|a| a["id"] != staff.id.as_str()) {
                                @let disabled = account["disabled"].as_bool().unwrap_or(false);
                                li.between {
                                    span { (account["username"].as_str().unwrap_or_default()) " · " (t(if disabled { "Отключён" } else { "Активен" }, lang)) }
                                    form method="post" action={"/admin/moderators/" (account["id"].as_str().unwrap_or_default())} {
                                        input type="hidden" name="disabled" value=(!disabled);
                                        button.btn.btn-outline type="submit" { (t(if disabled { "Включить" } else { "Отключить" }, lang)) }
                                    }
                                }
                            }
                        }
                    }
                }
                @if let Some(lesson) = view.editing {
                    (editor(lesson, lang))
                } @else {
                    section.panel.card {
                        div.between { h2 { (t("Уроки и тесты", lang)) } a.btn.btn-dark href="/admin?edit=new" { (t("Добавить урок", lang)) } }
                        div.lessons {
                            @for lesson in view.lessons {
                                article.lesson-admin {
                                    h3 { (lesson.content.get(lang).title) }
                                    p.muted { (t(if lesson.published { "Опубликован" } else { "Черновик" }, lang)) " · " (lesson.quiz.len()) " " (t("Вопросы для самопроверки", lang)) }
                                    a.btn.btn-outline href={"/admin?edit=" (lesson.id)} { (t("Редактировать", lang)) }
                                }
                            }
                        }
                    }
                }
            }
        },
    )
}

fn field(
    label: &str,
    name: &str,
    value: &str,
    lang: Lang,
    multiline: bool,
    required: bool,
) -> Markup {
    html! {
        label {
            (t(label, lang))
            @if multiline { textarea name=(name) rows="4" maxlength="60000" required[required] { (value) } }
            @else { input name=(name) value=(value) maxlength="12000" required[required]; }
        }
    }
}

pub fn editor(lesson: &Lesson, lang: Lang) -> Markup {
    let is_new = lesson.id.is_empty();
    html! {
        section.panel.card #editor {
            h2 { (t(if is_new { "Новый урок" } else { "Редактировать урок" }, lang)) }
            form.stack method="post" action="/admin/lessons" {
                input type="hidden" name="id" value=(lesson.id);
                input type="hidden" name="version" value=(lesson.version);
                div.three {
                    (field("Код урока", "slug", &lesson.slug, lang, false, true))
                    label { (t("Порядок", lang)) input type="number" name="position" min="0" max="10000" required value=(lesson.position); }
                    label { (t("Длительность, мин", lang)) input type="number" name="duration_minutes" min="1" max="240" required value=(lesson.duration_minutes); }
                }
                label.check { input type="checkbox" name="published" checked[lesson.published]; (t("Опубликовать для посетителей", lang)) }
                p.muted { (t("Заполните обе языковые версии перед сохранением.", lang)) }
                div.two {
                    @for (code, name) in [(Lang::Ru, "Русский"), (Lang::En, "English")] {
                        @let m = lesson.content.get(code);
                        @let p = code.code();
                        fieldset.box {
                            legend { (name) }
                            (field("Заголовок", &format!("{p}.title"), &m.title, lang, false, true))
                            (field("Краткое описание", &format!("{p}.description"), &m.description, lang, false, true))
                            (field("Цель урока", &format!("{p}.goal"), &m.goal, lang, true, true))
                            (field("Разделы лекции", &format!("{p}.sections"), &sections_to_text(&m.sections), lang, true, true))
                            p.hint { "## " (t("Название раздела", lang)) " · " (t("Абзацы разделяйте пустой строкой.", lang)) " · - " (t("Ключевые пункты, по одному в строке", lang)) }
                            (field("Учебный пример", &format!("{p}.example"), &m.example, lang, true, true))
                            (field("Практика, по одному шагу в строке", &format!("{p}.exercise"), &m.exercise.join("\n"), lang, true, true))
                            (field("Источники и дополнительное чтение", &format!("{p}.sources"), &sources_to_text(&m.sources), lang, true, false))
                            p.hint { (t("Название источника", lang)) " | " (t("HTTPS-ссылка", lang)) }
                        }
                    }
                }
                h3 { (t("Тест к модулю", lang)) }
                p.muted { (t("В каждом вопросе четыре варианта. Отметьте один правильный; порядок перемешивается у посетителя.", lang)) }
                @for (n, q) in lesson.quiz.iter().enumerate() {
                    section.box {
                        h4 { (t("Вопрос", lang)) " " (n + 1) }
                        input type="hidden" name={"q." (n) ".id"} value=(q.id);
                        div.two {
                            (field("Текст вопроса", &format!("q.{n}.prompt.ru"), &q.prompt.ru, lang, true, true))
                            (field("Текст вопроса", &format!("q.{n}.prompt.en"), &q.prompt.en, lang, true, true))
                        }
                        @for (m, option) in q.options.iter().enumerate() {
                            div.option-edit {
                                input type="hidden" name={"q." (n) ".opt." (m) ".id"} value=(option.id);
                                label.check {
                                    input type="radio" name={"q." (n) ".correct"} value=(option.id) checked[q.correct_option_id.as_deref() == Some(option.id.as_str())];
                                    (t("Вариант", lang)) " " (m + 1) " — " (t("Правильный ответ", lang))
                                }
                                div.two {
                                    input name={"q." (n) ".opt." (m) ".ru"} value=(option.text.ru) placeholder="RU" required;
                                    input name={"q." (n) ".opt." (m) ".en"} value=(option.text.en) placeholder="EN" required;
                                }
                            }
                        }
                        @let explanation = q.explanation.clone().unwrap_or_default();
                        div.two {
                            (field("Объяснение ответа", &format!("q.{n}.explanation.ru"), &explanation.ru, lang, true, true))
                            (field("Объяснение ответа", &format!("q.{n}.explanation.en"), &explanation.en, lang, true, true))
                        }
                        button.btn.btn-link type="submit" name="op" value={"remove:" (n)} formnovalidate disabled[lesson.quiz.len() <= 1] { (t("Удалить вопрос", lang)) }
                    }
                }
                button.btn.btn-outline type="submit" name="op" value="add" formnovalidate disabled[lesson.quiz.len() >= 20] { (t("Добавить вопрос", lang)) }
                div.row {
                    button.btn.btn-dark type="submit" name="op" value="save" { (t("Сохранить урок", lang)) }
                    a.btn.btn-outline href="/admin" { (t("Отмена", lang)) }
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::learning::validate_lesson;

    #[test]
    fn sections_roundtrip() {
        let sections = vec![
            Section {
                title: "Риск".into(),
                paragraphs: vec!["Первый".into(), "Второй\nс переносом".into()],
                points: Some(vec!["А".into(), "Б".into()]),
            },
            Section {
                title: "Стоп".into(),
                paragraphs: vec!["Текст".into()],
                points: None,
            },
        ];
        assert_eq!(text_to_sections(&sections_to_text(&sections)), sections);
    }

    #[test]
    fn sections_without_heading() {
        let parsed = text_to_sections("просто текст\n- пункт");
        assert_eq!(parsed.len(), 1);
        assert_eq!(parsed[0].title, "");
        assert_eq!(
            parsed[0].points.as_deref(),
            Some(&["пункт".to_string()][..])
        );
        assert!(text_to_sections("").is_empty());
        let leading = text_to_sections("- первый\n-  \n## Заголовок\nтекст");
        assert_eq!(
            leading[0].points.as_deref(),
            Some(&["первый".to_string()][..])
        );
        assert_eq!(leading[1].paragraphs, vec!["текст".to_string()]);
    }

    #[test]
    fn sources_roundtrip() {
        let sources = Some(vec![Source {
            title: "SEC | guide".into(),
            href: "https://sec.gov".into(),
        }]);
        assert_eq!(text_to_sources(&sources_to_text(&sources)), sources);
        assert_eq!(text_to_sources("  \n"), None);
        assert_eq!(text_to_sources("https://x").unwrap()[0].title, "");
    }

    #[test]
    fn form_to_valid_lesson() {
        let lesson: Lesson = serde_json::from_value(crate::learning::tests::sample()).unwrap();
        let mut form = HashMap::new();
        form.insert("slug".into(), lesson.slug.clone());
        form.insert("position".into(), "1".into());
        form.insert("duration_minutes".into(), "8".into());
        form.insert("published".into(), "on".into());
        form.insert("version".into(), "3".into());
        for (code, m) in [("ru", &lesson.content.ru), ("en", &lesson.content.en)] {
            form.insert(format!("{code}.title"), m.title.clone());
            form.insert(format!("{code}.description"), m.description.clone());
            form.insert(format!("{code}.goal"), m.goal.clone());
            form.insert(format!("{code}.sections"), sections_to_text(&m.sections));
            form.insert(format!("{code}.example"), m.example.clone());
            form.insert(format!("{code}.exercise"), m.exercise.join("\n"));
            form.insert(format!("{code}.sources"), sources_to_text(&m.sources));
        }
        let q = &lesson.quiz[0];
        form.insert("q.0.id".into(), q.id.clone());
        form.insert("q.0.prompt.ru".into(), q.prompt.ru.clone());
        form.insert("q.0.prompt.en".into(), q.prompt.en.clone());
        form.insert("q.0.correct".into(), q.correct_option_id.clone().unwrap());
        form.insert("q.0.explanation.ru".into(), "Так".into());
        form.insert("q.0.explanation.en".into(), "So".into());
        for (m, o) in q.options.iter().enumerate() {
            form.insert(format!("q.0.opt.{m}.id"), o.id.clone());
            form.insert(format!("q.0.opt.{m}.ru"), o.text.ru.clone());
            form.insert(format!("q.0.opt.{m}.en"), o.text.en.clone());
        }
        let parsed = lesson_from_form(&form);
        assert_eq!(parsed.version, 3);
        assert_eq!(parsed.content, lesson.content);
        assert_eq!(parsed.quiz, lesson.quiz);
        assert!(validate_lesson(&lesson_payload(&parsed)).is_ok());

        form.insert("position".into(), "abc".into());
        assert!(validate_lesson(&lesson_payload(&lesson_from_form(&form))).is_err());
    }

    #[test]
    fn new_lesson_shape() {
        let lesson = new_lesson();
        assert_eq!(lesson.quiz.len(), 1);
        assert_eq!(lesson.quiz[0].options.len(), 4);
        assert_eq!(
            lesson.quiz[0].correct_option_id.as_deref(),
            Some(lesson.quiz[0].options[0].id.as_str())
        );
        let html = editor(&lesson, Lang::En).into_string();
        assert!(html.contains("New lesson") || html.contains("Новый урок"));
    }
}
