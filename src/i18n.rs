//! Двуязычный интерфейс (ru/en) и форматирование чисел.

use axum::http::HeaderMap;
use once_cell::sync::Lazy;
use regex::Regex;
use std::collections::HashMap;

use crate::web::get_cookie;

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Lang {
    Ru,
    En,
}

impl Lang {
    pub fn code(self) -> &'static str {
        match self {
            Lang::Ru => "ru",
            Lang::En => "en",
        }
    }
    pub fn other(self) -> Lang {
        match self {
            Lang::Ru => Lang::En,
            Lang::En => Lang::Ru,
        }
    }
    pub fn from_headers(headers: &HeaderMap) -> Lang {
        match get_cookie(headers, LANG_COOKIE).as_deref() {
            Some("en") => Lang::En,
            _ => Lang::Ru,
        }
    }
}

pub const LANG_COOKIE: &str = "trademind_language";

static ENGLISH: Lazy<HashMap<String, String>> = Lazy::new(|| {
    serde_json::from_str(include_str!("../assets/translations-en.json")).expect("словарь переводов")
});

static ENGLISH_LOWER: Lazy<HashMap<String, String>> = Lazy::new(|| {
    ENGLISH
        .iter()
        .map(|(key, value)| (key.to_lowercase(), value.clone()))
        .collect()
});

static FUNDS: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"^Недостаточно средств: нужно (.+), доступно (.+)\.$").unwrap());

/// Перевод строки интерфейса. Ключ — русский текст; неизвестные строки возвращаются как есть.
pub fn t(text: &str, lang: Lang) -> String {
    if lang == Lang::Ru {
        return text.to_owned();
    }
    if let Some(value) = ENGLISH
        .get(text)
        .or_else(|| ENGLISH_LOWER.get(&text.to_lowercase()))
    {
        return value.clone();
    }
    if let Some(caps) = FUNDS.captures(text) {
        return format!(
            "Insufficient funds: required {}, available {}.",
            &caps[1], &caps[2]
        );
    }
    text.to_owned()
}

/// Число с группировкой разрядов, как `toLocaleString` (ru-RU / en-US).
/// `min`/`max` — минимальное и максимальное число знаков после запятой.
pub fn number(value: f64, min: usize, max: usize, lang: Lang) -> String {
    if !value.is_finite() {
        return "—".into();
    }
    let negative = value < 0.0;
    let mut text = format!("{:.*}", max, value.abs());
    if let Some(dot) = text.find('.') {
        let keep = text[dot + 1..].trim_end_matches('0').len().max(min);
        text.truncate(if keep == 0 { dot } else { dot + 1 + keep });
    }
    let (int, frac) = match text.split_once('.') {
        Some((int, frac)) => (int.to_owned(), Some(frac.to_owned())),
        None => (text, None),
    };
    let (group, decimal) = match lang {
        Lang::Ru => ('\u{a0}', ','),
        Lang::En => (',', '.'),
    };
    let digits: Vec<char> = int.chars().collect();
    // ru-RU не группирует четырёхзначные числа (1000, но 10 000).
    let grouping = !(lang == Lang::Ru && digits.len() <= 4);
    let mut out = String::new();
    for (index, digit) in digits.iter().enumerate() {
        if grouping && index > 0 && (digits.len() - index) % 3 == 0 {
            out.push(group);
        }
        out.push(*digit);
    }
    if let Some(frac) = frac {
        out.push(decimal);
        out.push_str(&frac);
    }
    let zero = out.chars().all(|c| matches!(c, '0' | ',' | '.' | '\u{a0}'));
    if negative && !zero {
        format!("-{out}")
    } else {
        out
    }
}

pub fn money(value: f64, lang: Lang) -> String {
    format!(
        "{}${}",
        if value < 0.0 { "−" } else { "" },
        number(value.abs(), 2, 2, lang)
    )
}

pub fn signed_money(value: f64, lang: Lang) -> String {
    format!(
        "{}{}",
        if value < 0.0 { "−" } else { "+" },
        money(value.abs(), lang)
    )
}

pub fn percent(value: f64, digits: usize, lang: Lang) -> String {
    format!("{}%", number(value, digits, digits, lang).replace('-', "−"))
}

pub fn signed(value: f64, max: usize, lang: Lang) -> String {
    format!(
        "{}{}",
        if value >= 0.0 { "+" } else { "−" },
        number(value.abs(), 0, max, lang)
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn formats_like_intl() {
        assert_eq!(money(25000.0, Lang::Ru), "$25\u{a0}000,00");
        assert_eq!(money(25000.0, Lang::En), "$25,000.00");
        assert_eq!(money(-1234.5, Lang::En), "−$1,234.50");
        assert_eq!(money(1234.5, Lang::Ru), "$1234,50");
        assert_eq!(number(67012.3456, 0, 2, Lang::En), "67,012.35");
        assert_eq!(number(76.0, 0, 2, Lang::En), "76");
        assert_eq!(signed_money(-5.0, Lang::En), "−$5.00");
        assert_eq!(percent(1.5, 2, Lang::Ru), "1,50%");
        assert_eq!(percent(-1.5, 1, Lang::En), "−1.5%");
        assert_eq!(number(f64::NAN, 0, 2, Lang::En), "—");
        assert_eq!(number(-0.001, 0, 2, Lang::En), "0");
        assert_eq!(number(-1234567.0, 0, 0, Lang::Ru), "-1\u{a0}234\u{a0}567");
        assert_eq!(signed(-2.5, 2, Lang::En), "−2.5");
        assert_eq!(Lang::En.other(), Lang::Ru);
    }

    #[test]
    fn translates() {
        assert_eq!(t("Обучение", Lang::En), "Learning");
        assert_eq!(t("Обучение", Lang::Ru), "Обучение");
        assert_eq!(t("обучение", Lang::En), "Learning", "без учёта регистра");
        assert_eq!(t("Нет такой строки", Lang::En), "Нет такой строки");
        assert_eq!(
            t("Недостаточно средств: нужно $5, доступно $1.", Lang::En),
            "Insufficient funds: required $5, available $1."
        );
    }
}
