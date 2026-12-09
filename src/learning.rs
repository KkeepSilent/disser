//! Уроки курса: типы, валидация, публичное представление без правильных ответов.

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::i18n::Lang;

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq)]
pub struct Localized {
    pub ru: String,
    pub en: String,
}

impl Localized {
    pub fn get(&self, lang: Lang) -> &str {
        match lang {
            Lang::Ru => &self.ru,
            Lang::En => &self.en,
        }
    }
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq)]
pub struct Section {
    pub title: String,
    pub paragraphs: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub points: Option<Vec<String>>,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq)]
pub struct Source {
    pub title: String,
    pub href: String,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq)]
pub struct Material {
    pub title: String,
    pub description: String,
    pub goal: String,
    pub sections: Vec<Section>,
    pub example: String,
    pub exercise: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sources: Option<Vec<Source>>,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq)]
pub struct Content {
    pub ru: Material,
    pub en: Material,
}

impl Content {
    pub fn get(&self, lang: Lang) -> &Material {
        match lang {
            Lang::Ru => &self.ru,
            Lang::En => &self.en,
        }
    }
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq)]
pub struct QuizOption {
    pub id: String,
    pub text: Localized,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq)]
pub struct Question {
    pub id: String,
    pub prompt: Localized,
    pub options: Vec<QuizOption>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub correct_option_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub explanation: Option<Localized>,
}

/// Урок в том виде, в каком он лежит в `course_lessons`.
#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq)]
pub struct Lesson {
    #[serde(default)]
    pub id: String,
    pub slug: String,
    pub position: i64,
    pub duration_minutes: i64,
    pub published: bool,
    #[serde(default = "one")]
    pub version: i64,
    pub content: Content,
    pub quiz: Vec<Question>,
}

fn one() -> i64 {
    1
}

pub const LESSON_COLUMNS: &str = "id,slug,position,duration_minutes,published,version,content,quiz";

/// Для посетителей: без правильных ответов и объяснений.
pub fn public_lesson(mut lesson: Lesson) -> Lesson {
    for question in &mut lesson.quiz {
        question.correct_option_id = None;
        question.explanation = None;
    }
    lesson
}

fn text(value: &str, max: usize) -> bool {
    !value.trim().is_empty() && value.encode_utf16().count() <= max
}

fn localized(value: &Localized) -> bool {
    text(&value.ru, 12000) && text(&value.en, 12000)
}

/// Порт `validateLesson`. Принимает произвольный JSON, возвращает поля для записи.
pub fn validate_lesson(value: &Value) -> Result<Value, String> {
    if serde_json::to_string(value)
        .map(|s| s.encode_utf16().count())
        .unwrap_or(usize::MAX)
        > 750_000
    {
        return Err("Урок слишком большой.".into());
    }
    let meta_error = "Проверьте код, порядок и длительность урока.";
    let slug_ok = value["slug"].as_str().is_some_and(|slug| {
        (2..=64).contains(&slug.len())
            && slug
                .bytes()
                .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
    });
    let int_in = |key: &str, min: i64, max: i64| {
        value[key]
            .as_f64()
            .is_some_and(|n| n.fract() == 0.0 && n >= min as f64 && n <= max as f64)
    };
    if !slug_ok
        || !int_in("position", 0, 10000)
        || !int_in("duration_minutes", 1, 240)
        || !value["published"].is_boolean()
    {
        return Err(meta_error.into());
    }
    let content: Content = serde_json::from_value(value["content"].clone())
        .map_err(|_| "Заполните материал урока на русском и английском.".to_string())?;
    for material in [&content.ru, &content.en] {
        if !text(&material.title, 160)
            || !text(&material.description, 1000)
            || !text(&material.goal, 12000)
            || !text(&material.example, 12000)
            || material.sections.is_empty()
            || material.sections.len() > 20
            || material.exercise.is_empty()
            || !material.exercise.iter().all(|v| text(v, 12000))
        {
            return Err("Заполните материал урока на русском и английском.".into());
        }
        for section in &material.sections {
            if !text(&section.title, 160)
                || section.paragraphs.is_empty()
                || !section.paragraphs.iter().all(|v| text(v, 12000))
                || section
                    .points
                    .as_ref()
                    .is_some_and(|points| !points.iter().all(|v| text(v, 12000)))
            {
                return Err("Проверьте разделы лекции.".into());
            }
        }
        if material.sources.as_ref().is_some_and(|sources| {
            sources
                .iter()
                .any(|s| !text(&s.title, 160) || !s.href.starts_with("https://"))
        }) {
            return Err("Источники должны содержать название и HTTPS-ссылку.".into());
        }
    }
    let quiz: Vec<Question> = serde_json::from_value(value["quiz"].clone())
        .map_err(|_| "Добавьте от 1 до 20 вопросов с уникальными кодами.".to_string())?;
    let ids: std::collections::HashSet<&str> = quiz.iter().map(|q| q.id.as_str()).collect();
    if quiz.is_empty() || quiz.len() > 20 || ids.len() != quiz.len() {
        return Err("Добавьте от 1 до 20 вопросов с уникальными кодами.".into());
    }
    for question in &quiz {
        let option_ids: std::collections::HashSet<&str> =
            question.options.iter().map(|o| o.id.as_str()).collect();
        let valid = text(&question.id, 64)
            && localized(&question.prompt)
            && question.explanation.as_ref().is_some_and(localized)
            && question.options.len() == 4
            && option_ids.len() == 4
            && question
                .options
                .iter()
                .all(|o| text(&o.id, 64) && localized(&o.text))
            && question
                .correct_option_id
                .as_ref()
                .is_some_and(|id| option_ids.contains(id.as_str()));
        if !valid {
            return Err("В каждом вопросе нужны четыре разных варианта и один правильный ответ на двух языках.".into());
        }
    }
    Ok(serde_json::json!({
        "slug": value["slug"],
        "position": value["position"].as_f64().unwrap_or_default() as i64,
        "duration_minutes": value["duration_minutes"].as_f64().unwrap_or_default() as i64,
        "published": value["published"],
        "content": content,
        "quiz": quiz,
    }))
}

#[cfg(test)]
pub mod tests {
    use super::*;
    use serde_json::json;

    pub fn sample() -> Value {
        let material = |lang: &str| {
            json!({
                "title": format!("Риск {lang}"), "description": "Описание", "goal": "Цель",
                "sections": [{ "title": "Раздел", "paragraphs": ["Текст"], "points": ["Пункт"] }],
                "example": "Пример", "exercise": ["Шаг"],
                "sources": [{ "title": "Источник", "href": "https://example.com" }]
            })
        };
        let options: Vec<Value> = (1..=4)
            .map(|i| json!({ "id": format!("o{i}"), "text": { "ru": "в", "en": "o" } }))
            .collect();
        json!({
            "slug": "risk-basics", "position": 1, "duration_minutes": 8, "published": true,
            "content": { "ru": material("ru"), "en": material("en") },
            "quiz": [{ "id": "q1", "prompt": { "ru": "Вопрос", "en": "Q" }, "options": options,
                       "correct_option_id": "o2", "explanation": { "ru": "Так", "en": "So" } }]
        })
    }

    #[test]
    fn accepts_valid_lesson() {
        let clean = validate_lesson(&sample()).unwrap();
        assert_eq!(clean["slug"], "risk-basics");
        assert_eq!(clean["quiz"][0]["correct_option_id"], "o2");
    }

    #[test]
    fn rejects_bad_lessons() {
        let mut bad = sample();
        bad["slug"] = json!("Bad Slug");
        assert!(validate_lesson(&bad).is_err());
        let mut bad = sample();
        bad["quiz"][0]["correct_option_id"] = json!("missing");
        assert!(validate_lesson(&bad).is_err());
        let mut bad = sample();
        bad["content"]["en"]["sources"][0]["href"] = json!("http://x");
        assert_eq!(
            validate_lesson(&bad).unwrap_err(),
            "Источники должны содержать название и HTTPS-ссылку."
        );
        let mut bad = sample();
        bad["position"] = json!(1.5);
        assert!(validate_lesson(&bad).is_err());
        let mut bad = sample();
        bad["content"]["ru"]["goal"] = json!("x".repeat(800_000));
        assert_eq!(validate_lesson(&bad).unwrap_err(), "Урок слишком большой.");
        let mut bad = sample();
        bad["content"]["ru"]["sections"][0]["paragraphs"] = json!([]);
        assert_eq!(
            validate_lesson(&bad).unwrap_err(),
            "Проверьте разделы лекции."
        );
        let mut bad = sample();
        let question = bad["quiz"][0].clone();
        bad["quiz"] = json!([question.clone(), question]);
        assert_eq!(
            validate_lesson(&bad).unwrap_err(),
            "Добавьте от 1 до 20 вопросов с уникальными кодами."
        );
        let mut bad = sample();
        bad["content"] = json!("text");
        assert!(validate_lesson(&bad).is_err());
        let mut bad = sample();
        bad["quiz"] = json!("text");
        assert!(validate_lesson(&bad).is_err());
    }

    #[test]
    fn public_hides_answers() {
        let lesson: Lesson = serde_json::from_value(sample()).unwrap();
        let public = serde_json::to_value(public_lesson(lesson)).unwrap();
        assert!(public["quiz"][0].get("correct_option_id").is_none());
        assert!(public["quiz"][0].get("explanation").is_none());
    }
}
