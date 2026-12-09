//! HTTP-утилиты: ответы с ошибками, cookie, проверка источника запроса.

use axum::{
    http::{header, HeaderMap, HeaderValue, StatusCode},
    response::{IntoResponse, Response},
    Json,
};
use serde_json::{json, Value};

use crate::db::{DbError, NOT_CONFIGURED};

/// Ошибка API: статус и JSON `{ "error": ... }` (плюс необязательные поля).
#[derive(Debug)]
pub struct ApiError {
    pub status: StatusCode,
    pub body: Value,
}

impl ApiError {
    pub fn new(status: u16, message: impl Into<String>) -> Self {
        Self {
            status: StatusCode::from_u16(status).unwrap_or(StatusCode::INTERNAL_SERVER_ERROR),
            body: json!({ "error": message.into() }),
        }
    }
    pub fn unauthorized() -> Self {
        Self::new(401, "Требуется вход в систему.")
    }
    pub fn forbidden() -> Self {
        Self::new(403, "Недостаточно прав для этого действия.")
    }
    pub fn bad_json() -> Self {
        Self::new(400, "Некорректный JSON.")
    }
    pub fn not_configured() -> Self {
        Self::new(503, NOT_CONFIGURED)
    }
    pub fn message(&self) -> String {
        self.body["error"].as_str().unwrap_or_default().to_owned()
    }
    /// Аналог `errorResponse` из прежней версии: сообщение базы, статус 500.
    pub fn from_db(error: DbError) -> Self {
        Self::new(
            500,
            if error.message.is_empty() {
                "Не удалось выполнить запрос к базе данных.".into()
            } else {
                error.message
            },
        )
    }
    /// Аналог `staffError`: внутренние ошибки скрываются.
    pub fn hidden(_: DbError) -> Self {
        Self::new(500, "Не удалось выполнить запрос. Повторите позже.")
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        no_store(self.status, self.body)
    }
}

pub type ApiResult = Result<Response, ApiError>;

pub fn no_store(status: StatusCode, body: Value) -> Response {
    let mut response = (status, Json(body)).into_response();
    response.headers_mut().insert(
        header::CACHE_CONTROL,
        HeaderValue::from_static("private, no-store"),
    );
    response
}

pub fn ok(body: Value) -> Response {
    no_store(StatusCode::OK, body)
}

pub fn created(body: Value) -> Response {
    no_store(StatusCode::CREATED, body)
}

/// Разбор тела запроса как JSON: пустое или некорректное тело → 400.
pub fn parse_body(body: &[u8]) -> Result<Value, ApiError> {
    serde_json::from_slice(body).map_err(|_| ApiError::bad_json())
}

// ---------- cookie ----------

pub fn get_cookie(headers: &HeaderMap, name: &str) -> Option<String> {
    headers
        .get_all(header::COOKIE)
        .iter()
        .filter_map(|value| value.to_str().ok())
        .flat_map(|line| line.split(';'))
        .filter_map(|pair| pair.trim().split_once('='))
        .find(|(key, _)| *key == name)
        .map(|(_, value)| value.to_owned())
}

#[derive(Clone, Copy)]
pub enum SameSite {
    Lax,
    Strict,
}

pub fn make_cookie(
    name: &str,
    value: &str,
    max_age: i64,
    secure: bool,
    same_site: SameSite,
) -> HeaderValue {
    let same_site = match same_site {
        SameSite::Lax => "Lax",
        SameSite::Strict => "Strict",
    };
    let mut cookie =
        format!("{name}={value}; Path=/; Max-Age={max_age}; HttpOnly; SameSite={same_site}");
    if secure {
        cookie.push_str("; Secure");
    }
    HeaderValue::from_str(&cookie).expect("корректный cookie")
}

pub fn clear_cookie(name: &str, same_site: SameSite) -> HeaderValue {
    make_cookie(name, "", 0, false, same_site)
}

pub fn with_cookies(
    mut response: Response,
    cookies: impl IntoIterator<Item = HeaderValue>,
) -> Response {
    for cookie in cookies {
        response.headers_mut().append(header::SET_COOKIE, cookie);
    }
    response
}

/// Токен сессии — 64 шестнадцатеричных символа в нижнем регистре.
pub fn valid_token(token: &str) -> bool {
    token.len() == 64
        && token
            .bytes()
            .all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

// ---------- источник запроса ----------

fn host(headers: &HeaderMap) -> Option<&str> {
    headers
        .get(header::HOST)
        .and_then(|value| value.to_str().ok())
}

pub fn is_local(headers: &HeaderMap) -> bool {
    host(headers)
        .and_then(|host| url::Url::parse(&format!("http://{host}")).ok())
        .and_then(|url| url.host_str().map(str::to_owned))
        .is_some_and(|name| ["localhost", "127.0.0.1", "[::1]"].contains(&name.as_str()))
}

fn host_with_port(url: &url::Url) -> Option<String> {
    let name = url.host_str()?;
    Some(match url.port() {
        Some(port) => format!("{name}:{port}"),
        None => name.to_owned(),
    })
}

/// Защита от CSRF: Origin должен совпадать с Host; http разрешён только локально.
pub fn is_same_origin(headers: &HeaderMap) -> bool {
    let Some(origin) = headers
        .get(header::ORIGIN)
        .and_then(|value| value.to_str().ok())
    else {
        return false;
    };
    let Ok(origin) = url::Url::parse(origin) else {
        return false;
    };
    let Some(host) = host(headers) else {
        return false;
    };
    host_with_port(&origin).as_deref() == Some(host)
        && (origin.scheme() == "https" || (origin.scheme() == "http" && is_local(headers)))
}

pub fn require_same_origin(headers: &HeaderMap) -> Result<(), ApiError> {
    if is_same_origin(headers) {
        Ok(())
    } else {
        Err(ApiError::new(403, "Запрос с другого сайта запрещён."))
    }
}

pub fn client_ip(headers: &HeaderMap) -> String {
    headers
        .get("x-forwarded-for")
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.split(',').next())
        .map(|value| value.trim().to_owned())
        .unwrap_or_else(|| "local".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn headers(pairs: &[(&'static str, &'static str)]) -> HeaderMap {
        let mut map = HeaderMap::new();
        for (key, value) in pairs {
            map.append(*key, HeaderValue::from_static(value));
        }
        map
    }

    #[test]
    fn same_origin_rules() {
        assert!(is_same_origin(&headers(&[
            ("host", "localhost:3000"),
            ("origin", "http://localhost:3000")
        ])));
        assert!(is_same_origin(&headers(&[
            ("host", "example.com"),
            ("origin", "https://example.com")
        ])));
        assert!(!is_same_origin(&headers(&[
            ("host", "example.com"),
            ("origin", "http://example.com")
        ])));
        assert!(!is_same_origin(&headers(&[
            ("host", "example.com"),
            ("origin", "https://evil.com")
        ])));
        assert!(!is_same_origin(&headers(&[("host", "example.com")])));
        assert!(!is_same_origin(&headers(&[
            ("host", "example.com"),
            ("origin", "not a url")
        ])));
        assert!(!is_same_origin(&headers(&[(
            "origin",
            "https://example.com"
        )])));
        assert!(!is_local(&headers(&[("host", "bad host name")])));
        assert_eq!(
            client_ip(&headers(&[("x-forwarded-for", " 1.2.3.4 , 5.6.7.8")])),
            "1.2.3.4"
        );
        assert_eq!(client_ip(&headers(&[])), "local");
    }

    #[test]
    fn database_errors() {
        let error = |message: &str| DbError {
            code: String::new(),
            message: message.into(),
        };
        assert_eq!(
            ApiError::from_db(error("")).message(),
            "Не удалось выполнить запрос к базе данных."
        );
        assert_eq!(ApiError::from_db(error("boom")).message(), "boom");
        assert_eq!(ApiError::hidden(error("boom")).status, 500);
    }

    #[test]
    fn reads_cookies() {
        let map = headers(&[("cookie", "a=1; trademind_user=abc"), ("cookie", "b=2")]);
        assert_eq!(get_cookie(&map, "trademind_user").as_deref(), Some("abc"));
        assert_eq!(get_cookie(&map, "b").as_deref(), Some("2"));
        assert_eq!(get_cookie(&map, "c"), None);
    }
}
