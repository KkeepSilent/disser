//! Сессии пользователей симулятора и сотрудников, пароли сотрудников (scrypt),
//! демо-счёт.

use axum::http::{HeaderMap, HeaderValue};
use rand::RngCore;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use subtle::ConstantTimeEq;

use crate::{
    config::Config,
    db::{first, num, q, Db, DbError},
    web::{clear_cookie, get_cookie, is_local, make_cookie, valid_token, ApiError, SameSite},
};

pub const SESSION_COOKIE: &str = "trademind_user";
pub const SESSION_TTL_SECONDS: i64 = 7 * 86400;
pub const STAFF_COOKIE: &str = "trademind_staff";
pub const STAFF_SESSION_SECONDS: i64 = 8 * 60 * 60;
pub const LEARNER_COOKIE: &str = "trademind_learner";

/// SHA-256 в hex — так в базе хранятся хеши токенов.
pub fn digest(value: &str) -> String {
    hex::encode(Sha256::digest(value.as_bytes()))
}

pub fn random_token() -> String {
    let mut bytes = [0u8; 32];
    rand::thread_rng().fill_bytes(&mut bytes);
    hex::encode(bytes)
}

/// Сравнение секретов за постоянное время (через хеши одинаковой длины).
pub fn matches_secret(actual: Option<&str>, expected: Option<&str>) -> bool {
    match (actual, expected) {
        (Some(actual), Some(expected)) if !expected.is_empty() => Sha256::digest(actual.as_bytes())
            .ct_eq(&Sha256::digest(expected.as_bytes()))
            .into(),
        _ => false,
    }
}

// ---------------- пользователи симулятора ----------------

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct AppUser {
    pub id: String,
    pub username: String,
    pub role: String,
    #[serde(deserialize_with = "de_num")]
    pub balance: f64,
}

fn de_num<'de, D: serde::Deserializer<'de>>(deserializer: D) -> Result<f64, D::Error> {
    Ok(num(&Value::deserialize(deserializer)?))
}

pub fn session_token(headers: &HeaderMap) -> Option<String> {
    get_cookie(headers, SESSION_COOKIE).filter(|token| valid_token(token))
}

pub fn session_cookie(token: &str, headers: &HeaderMap) -> HeaderValue {
    make_cookie(
        SESSION_COOKIE,
        token,
        SESSION_TTL_SECONDS,
        !is_local(headers),
        SameSite::Lax,
    )
}

pub enum LoginOutcome {
    Ok(AppUser, HeaderValue),
    Denied(String, u16),
}

pub async fn create_user_session(
    db: &Db,
    username: &str,
    password: &str,
    headers: &HeaderMap,
) -> Result<LoginOutcome, DbError> {
    let token = random_token();
    let source = crate::web::client_ip(headers);
    let data = db
        .rpc(
            "login_app_session",
            json!({ "p_username": username, "p_password": password, "p_token_hash": digest(&token), "p_source_hash": digest(&source) }),
        )
        .await?;
    if let Ok(user) = serde_json::from_value::<AppUser>(data["user"].clone()) {
        return Ok(LoginOutcome::Ok(user, session_cookie(&token, headers)));
    }
    let message = data["error"]
        .as_str()
        .unwrap_or("Неверный логин или пароль.")
        .to_owned();
    let status = data["status"]
        .as_u64()
        .and_then(|s| u16::try_from(s).ok())
        .unwrap_or(401);
    Ok(LoginOutcome::Denied(message, status))
}

/// Текущий пользователь. При `renew` сессия продлевается, и возвращается новый cookie.
pub async fn current_user(
    db: &Db,
    headers: &HeaderMap,
    renew: bool,
) -> Result<(Option<AppUser>, Option<HeaderValue>), DbError> {
    let Some(token) = session_token(headers) else {
        return Ok((None, None));
    };
    let data = db
        .rpc(
            "get_app_session",
            json!({ "p_token_hash": digest(&token), "p_renew": renew }),
        )
        .await?;
    let user = serde_json::from_value::<AppUser>(data["user"].clone()).ok();
    let cookie = (renew && data["session_renewed"].as_bool() == Some(true))
        .then(|| session_cookie(&token, headers));
    Ok((user, cookie))
}

/// Завершает сессии пользователя и сотрудника и возвращает очищающие cookie.
pub async fn logout_all(db: &Db, headers: &HeaderMap) -> Result<Vec<HeaderValue>, DbError> {
    let token = session_token(headers);
    let staff_token = get_cookie(headers, STAFF_COOKIE).filter(|t| !t.is_empty());
    if token.is_some() || staff_token.is_some() {
        db.rpc(
            "logout_app_sessions",
            json!({
                "p_app_token_hash": token.as_deref().map(digest),
                "p_staff_token_hash": staff_token.as_deref().map(digest),
            }),
        )
        .await?;
    }
    Ok(vec![
        clear_cookie(SESSION_COOKIE, SameSite::Lax),
        clear_cookie(STAFF_COOKIE, SameSite::Strict),
    ])
}

pub fn valid_username(value: &str) -> bool {
    let count = value.chars().count();
    (2..=32).contains(&count)
        && value
            .chars()
            .all(|c| c.is_alphanumeric() || c == '_' || c == '-')
}

pub async fn demo_user(db: &Db, config: &Config) -> Result<AppUser, ApiError> {
    let username = config.demo_username.clone();
    if !valid_username(&username) {
        return Err(ApiError::new(
            500,
            "DEMO_USERNAME должен содержать от 2 до 32 букв, цифр, дефисов или подчёркиваний.",
        ));
    }
    let balance = config.demo_balance()?;
    let find = || async {
        db.select_one(
            "app_users",
            &format!(
                "select=id,username,role,balance&username=eq.{}",
                q(&username)
            ),
        )
        .await
        .map(|row| row.and_then(|row| serde_json::from_value::<AppUser>(row).ok()))
    };
    if let Some(user) = find().await.map_err(ApiError::from_db)? {
        return Ok(user);
    }
    // Функция хеширует случайный пароль ради NOT NULL-колонки; вход для демо — через login_app_session.
    match db
        .rpc(
            "create_app_user",
            json!({ "p_username": username, "p_password": random_token(), "p_balance": balance, "p_role": "user" }),
        )
        .await
    {
        Ok(data) => serde_json::from_value(first(data)).map_err(|_| ApiError::new(500, "Не удалось создать демо-счёт.")),
        Err(error) if error.code == "23505" => find()
            .await
            .map_err(ApiError::from_db)?
            .ok_or_else(|| ApiError::from_db(error)),
        Err(error) => Err(ApiError::from_db(error)),
    }
}

// ---------------- сотрудники ----------------

#[derive(Clone, Debug, Serialize)]
pub struct StaffUser {
    pub id: String,
    pub username: String,
    pub role: String,
}

impl StaffUser {
    pub fn is_admin(&self) -> bool {
        self.role == "admin"
    }
}

pub async fn current_staff(db: &Db, headers: &HeaderMap) -> Result<Option<StaffUser>, DbError> {
    let Some(token) = get_cookie(headers, STAFF_COOKIE).filter(|t| valid_token(t)) else {
        return Ok(None);
    };
    let now = q(&chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true));
    let row = db
        .select_one(
            "staff_sessions",
            &format!("select=staff_accounts!inner(id,username,role,disabled)&token_hash=eq.{}&expires_at=gt.{now}", digest(&token)),
        )
        .await?;
    let account = row
        .map(|row| row["staff_accounts"].clone())
        .unwrap_or(Value::Null);
    if account.is_null() || account["disabled"].as_bool() != Some(false) {
        return Ok(None);
    }
    Ok(Some(StaffUser {
        id: account["id"].as_str().unwrap_or_default().into(),
        username: account["username"].as_str().unwrap_or_default().into(),
        role: account["role"].as_str().unwrap_or_default().into(),
    }))
}

pub async fn require_staff(
    db: &Db,
    headers: &HeaderMap,
    admin_only: bool,
) -> Result<StaffUser, ApiError> {
    let staff = current_staff(db, headers).await.map_err(ApiError::hidden)?;
    let staff = staff.ok_or_else(|| ApiError::new(401, "Войдите в кабинет управления."))?;
    if admin_only && !staff.is_admin() {
        return Err(ApiError::new(403, "Доступно только администратору."));
    }
    Ok(staff)
}

pub async fn create_staff_session(
    db: &Db,
    staff_id: &str,
    password_hash: &str,
    headers: &HeaderMap,
) -> Result<HeaderValue, ApiError> {
    let token = random_token();
    let created = db
        .rpc(
            "create_staff_session",
            json!({ "p_staff_id": staff_id, "p_password_hash": password_hash, "p_token_hash": digest(&token) }),
        )
        .await
        .map_err(ApiError::hidden)?;
    if created.is_null() || created.as_bool() == Some(false) {
        return Err(ApiError::new(401, "Неверный логин или пароль."));
    }
    Ok(make_cookie(
        STAFF_COOKIE,
        &token,
        STAFF_SESSION_SECONDS,
        !is_local(headers),
        SameSite::Strict,
    ))
}

// ---------------- пароли сотрудников ----------------

pub fn strong_password(value: &str) -> bool {
    let length = value.encode_utf16().count();
    let distinct: std::collections::HashSet<char> = value.chars().collect();
    (14..=128).contains(&length) && distinct.len() >= 6
}

fn scrypt_key(password: &str, salt: &str) -> [u8; 64] {
    // N = 65536 (log2 = 16), r = 8, p = 1, длина ключа 64 — как в прежней версии.
    // Соль передаётся как hex-строка в UTF-8, ровно как делал Node.js.
    let params = scrypt::Params::new(16, 8, 1, 64).expect("параметры scrypt");
    let mut key = [0u8; 64];
    scrypt::scrypt(password.as_bytes(), salt.as_bytes(), &params, &mut key)
        .expect("длина ключа scrypt");
    key
}

pub async fn hash_staff_password(password: String) -> String {
    tokio::task::spawn_blocking(move || {
        let mut salt = [0u8; 16];
        rand::thread_rng().fill_bytes(&mut salt);
        let salt = hex::encode(salt);
        let key = scrypt_key(&password, &salt);
        format!("scrypt:{salt}:{}", hex::encode(key))
    })
    .await
    .expect("задача хеширования")
}

fn parse_hash(hash: &str) -> Option<(String, Vec<u8>)> {
    let rest = hash.strip_prefix("scrypt:")?;
    let (salt, key) = rest.split_once(':')?;
    let hex_ok = |s: &str, len: usize| {
        s.len() == len && s.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
    };
    (hex_ok(salt, 32) && hex_ok(key, 128)).then(|| (salt.to_owned(), hex::decode(key).unwrap()))
}

/// Проверка пароля. Для несуществующего аккаунта всё равно считается scrypt,
/// чтобы время ответа не выдавало наличие логина.
pub async fn verify_staff_password(password: String, hash: Option<String>) -> bool {
    tokio::task::spawn_blocking(move || {
        let parsed = hash.as_deref().and_then(parse_hash);
        let (salt, expected) = parsed
            .clone()
            .unwrap_or_else(|| ("0".repeat(32), vec![0u8; 64]));
        let key = scrypt_key(&password, &salt);
        bool::from(key.ct_eq(expected.as_slice())) && parsed.is_some()
    })
    .await
    .unwrap_or(false)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn password_rules() {
        assert!(strong_password("abcdefghijklmn"));
        assert!(!strong_password("aaaaaaaaaaaaaaaa"));
        assert!(!strong_password("short1"));
    }

    #[test]
    fn usernames() {
        assert!(valid_username("edu"));
        assert!(valid_username("учитель_1"));
        assert!(!valid_username("a"));
        assert!(!valid_username("bad name"));
    }

    #[tokio::test]
    async fn scrypt_roundtrip() {
        let hash = hash_staff_password("correct horse battery".into()).await;
        assert!(verify_staff_password("correct horse battery".into(), Some(hash.clone())).await);
        assert!(!verify_staff_password("wrong".into(), Some(hash)).await);
        assert!(!verify_staff_password("x".into(), None).await);
    }

    #[test]
    fn secrets() {
        assert!(matches_secret(Some("Bearer x"), Some("Bearer x")));
        assert!(!matches_secret(Some("Bearer y"), Some("Bearer x")));
        assert!(!matches_secret(None, Some("x")));
    }
}
