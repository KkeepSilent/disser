//! JSON API — те же маршруты, коды ответов и тексты ошибок, что и в прежней версии.

use axum::{
    body::Bytes,
    extract::{Path, Query, State},
    http::{HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    routing::{get, patch, post, put},
    Router,
};
use serde_json::{json, Map, Value};
use std::collections::HashMap;

use crate::{
    auth::{self, LoginOutcome},
    db::{first, num, q, Db},
    learning::{self, Lesson, LESSON_COLUMNS},
    market,
    web::{self, created, ok, parse_body, require_same_origin, with_cookies, ApiError, ApiResult},
    AppState, SharedState,
};

pub fn router() -> Router<SharedState> {
    Router::new()
        .route("/api/market/live", get(live_get).post(live_control))
        .route("/api/trades", get(live_get).post(trade_open))
        .route("/api/trades/{id}/close", post(trade_close))
        .route("/api/simulations/restart", post(restart))
        .route("/api/auth/login", post(login))
        .route("/api/auth/logout", post(logout))
        .route("/api/auth/me", get(me))
        .route(
            "/api/demo/reset",
            get(demo_reset_cron).post(demo_reset_admin),
        )
        .route("/api/users", get(users_list).post(users_create))
        .route("/api/users/{id}", patch(users_update).delete(users_delete))
        .route("/api/lessons", get(lessons_public))
        .route("/api/lessons/{id}/progress", post(lesson_progress))
        .route("/api/lessons/{id}/attempts", post(lesson_attempt))
        .route("/api/staff/login", post(staff_login))
        .route("/api/staff/logout", post(staff_logout))
        .route("/api/staff/password", post(staff_password))
        .route(
            "/api/staff/accounts",
            get(staff_accounts).post(staff_account_create),
        )
        .route("/api/staff/accounts/{id}", patch(staff_account_toggle))
        .route(
            "/api/staff/lessons",
            get(staff_lessons).post(staff_lesson_create),
        )
        .route("/api/staff/lessons/{id}", put(staff_lesson_update))
}

pub fn db(state: &AppState) -> Result<&Db, ApiError> {
    state.db.as_ref().ok_or_else(ApiError::not_configured)
}

// ---------------- рынок и сделки ----------------

pub async fn live_response(
    state: &AppState,
    headers: &HeaderMap,
    input: &Value,
    action: &str,
    mutating: bool,
) -> ApiResult {
    let Some(token) = auth::session_token(headers) else {
        return Err(ApiError::unauthorized());
    };
    if mutating && !web::is_same_origin(headers) {
        return Err(ApiError::new(403, "Запрос с другого сайта запрещён."));
    }
    let result = market::live(db(state)?, &token, input, action).await?;
    let status = if action == "buy" || action == "sell" {
        StatusCode::CREATED
    } else {
        StatusCode::OK
    };
    let mut response = web::no_store(status, result.state);
    response.headers_mut().insert(
        axum::http::header::CACHE_CONTROL,
        "no-store".parse().unwrap(),
    );
    Ok(if result.renewed {
        with_cookies(response, [auth::session_cookie(&token, headers)])
    } else {
        response
    })
}

async fn live_get(
    State(state): State<SharedState>,
    headers: HeaderMap,
    Query(params): Query<HashMap<String, String>>,
) -> ApiResult {
    let input: Map<String, Value> = params
        .into_iter()
        .map(|(k, v)| (k, Value::String(v)))
        .collect();
    live_response(&state, &headers, &Value::Object(input), "get", false).await
}

async fn live_control(
    State(state): State<SharedState>,
    headers: HeaderMap,
    body: Bytes,
) -> ApiResult {
    let body = parse_body(&body)?;
    let action = body["action"].as_str().unwrap_or_default().to_owned();
    if !["pause", "resume", "speed"].contains(&action.as_str()) {
        return Err(ApiError::new(400, "Неизвестное действие."));
    }
    live_response(&state, &headers, &body, &action, true).await
}

async fn trade_open(
    State(state): State<SharedState>,
    headers: HeaderMap,
    body: Bytes,
) -> ApiResult {
    let body = parse_body(&body)?;
    let side = body["side"].as_str().unwrap_or_default().to_owned();
    if side != "buy" && side != "sell" {
        return Err(ApiError::new(400, "Выберите Buy или Sell."));
    }
    live_response(&state, &headers, &body, &side, true).await
}

async fn trade_close(
    State(state): State<SharedState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    body: Bytes,
) -> ApiResult {
    let mut body = parse_body(&body)?;
    if let Some(object) = body.as_object_mut() {
        object.insert("trade_id".into(), Value::String(id));
    }
    live_response(&state, &headers, &body, "close", true).await
}

async fn restart(State(state): State<SharedState>, headers: HeaderMap, body: Bytes) -> ApiResult {
    let body = parse_body(&body)?;
    live_response(&state, &headers, &body, "restart", true).await
}

// ---------------- вход пользователей ----------------

pub fn normalize_login(body: &Value) -> Result<(String, String), ApiError> {
    let username = body["username"]
        .as_str()
        .unwrap_or_default()
        .trim()
        .to_lowercase();
    let password = body["password"].as_str().unwrap_or_default().to_owned();
    if !auth::valid_username(&username) || password.is_empty() || password.len() > 72 {
        return Err(ApiError::new(
            400,
            "Введите логин и пароль длиной до 72 байт.",
        ));
    }
    Ok((username, password))
}

async fn login(State(state): State<SharedState>, headers: HeaderMap, body: Bytes) -> ApiResult {
    require_same_origin(&headers)?;
    let body = parse_body(&body)?;
    let (username, password) = normalize_login(&body)?;
    match auth::create_user_session(db(&state)?, &username, &password, &headers)
        .await
        .map_err(ApiError::from_db)?
    {
        LoginOutcome::Ok(user, cookie) => Ok(with_cookies(ok(json!({ "user": user })), [cookie])),
        LoginOutcome::Denied(message, status) => Err(ApiError::new(status, message)),
    }
}

async fn logout(State(state): State<SharedState>, headers: HeaderMap) -> ApiResult {
    require_same_origin(&headers)?;
    let cookies = auth::logout_all(db(&state)?, &headers)
        .await
        .map_err(ApiError::from_db)?;
    Ok(with_cookies(ok(json!({ "ok": true })), cookies))
}

async fn me(State(state): State<SharedState>, headers: HeaderMap) -> ApiResult {
    let (user, cookie) = auth::current_user(db(&state)?, &headers, true)
        .await
        .map_err(ApiError::from_db)?;
    let user = user.ok_or_else(ApiError::unauthorized)?;
    Ok(with_cookies(ok(json!({ "user": user })), cookie))
}

// ---------------- демо-счёт ----------------

async fn reset_demo(state: &AppState) -> ApiResult {
    let db = db(state)?;
    let user = auth::demo_user(db, &state.config).await?;
    let data = db
        .rpc(
            "reset_demo_account",
            json!({ "p_user_id": user.id, "p_balance": state.config.demo_balance()? }),
        )
        .await
        .map_err(ApiError::from_db)?;
    Ok(ok(json!({ "ok": true, "balance": num(&data) })))
}

async fn demo_reset_admin(State(state): State<SharedState>, headers: HeaderMap) -> ApiResult {
    let staff = auth::current_staff(db(&state)?, &headers)
        .await
        .map_err(ApiError::from_db)?;
    if staff.is_some_and(|s| s.is_admin()) && web::is_same_origin(&headers) {
        reset_demo(&state).await
    } else {
        Err(ApiError::forbidden())
    }
}

async fn demo_reset_cron(State(state): State<SharedState>, headers: HeaderMap) -> ApiResult {
    let expected = state
        .config
        .cron_secret
        .as_ref()
        .map(|secret| format!("Bearer {secret}"));
    let actual = headers.get("authorization").and_then(|v| v.to_str().ok());
    if auth::matches_secret(actual, expected.as_deref()) {
        reset_demo(&state).await
    } else {
        Err(ApiError::forbidden())
    }
}

// ---------------- администрирование счетов ----------------

async fn account_admin_guard(
    state: &AppState,
    headers: &HeaderMap,
    is_get: bool,
) -> Result<(), ApiError> {
    let db = db(state)?;
    match auth::current_staff(db, headers)
        .await
        .map_err(ApiError::from_db)?
    {
        None => {
            let (user, _) = auth::current_user(db, headers, false)
                .await
                .map_err(ApiError::from_db)?;
            Err(if user.is_some() {
                ApiError::forbidden()
            } else {
                ApiError::unauthorized()
            })
        }
        Some(staff) if staff.is_admin() && (is_get || web::is_same_origin(headers)) => Ok(()),
        Some(_) => Err(ApiError::forbidden()),
    }
}

async fn users_list(State(state): State<SharedState>, headers: HeaderMap) -> ApiResult {
    account_admin_guard(&state, &headers, true).await?;
    let users = db(&state)?
        .select(
            "app_users",
            "select=id,username,role,balance,created_at,updated_at&order=created_at.asc",
        )
        .await
        .map_err(ApiError::from_db)?;
    Ok(ok(json!({ "users": users })))
}

const USERNAME_ERROR: &str = "Логин: 2–32 буквы, цифры, дефис или подчёркивание.";

async fn users_create(
    State(state): State<SharedState>,
    headers: HeaderMap,
    body: Bytes,
) -> ApiResult {
    account_admin_guard(&state, &headers, false).await?;
    let body = parse_body(&body)?;
    let username = body["username"]
        .as_str()
        .unwrap_or_default()
        .trim()
        .to_owned();
    let password = body["password"].as_str().unwrap_or_default().to_owned();
    let balance = num(&body["balance"]);
    let role = body["role"]
        .as_str()
        .filter(|r| *r == "admin" || *r == "user");
    if !auth::valid_username(&username) {
        return Err(ApiError::new(400, USERNAME_ERROR));
    }
    if password.is_empty() || password.chars().count() > 72 {
        return Err(ApiError::new(400, "Укажите пароль длиной до 72 символов."));
    }
    if !balance.is_finite() || !(0.0..=1_000_000_000_000.0).contains(&balance) {
        return Err(ApiError::new(
            400,
            "Баланс должен быть числом от 0 до 1 000 000 000 000.",
        ));
    }
    let Some(role) = role else {
        return Err(ApiError::new(400, "Укажите роль пользователя."));
    };
    match db(&state)?
        .rpc("create_app_user", json!({ "p_username": username, "p_password": password, "p_balance": balance, "p_role": role }))
        .await
    {
        Ok(data) => Ok(created(json!({ "user": first(data) }))),
        Err(error) if error.code == "23505" => Err(ApiError::new(409, "Этот логин уже занят.")),
        Err(error) => Err(ApiError::from_db(error)),
    }
}

async fn users_update(
    State(state): State<SharedState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    body: Bytes,
) -> ApiResult {
    account_admin_guard(&state, &headers, false).await?;
    let db = db(&state)?;
    let demo = auth::demo_user(db, &state.config).await?;
    let body = parse_body(&body)?;
    let present =
        |key: &str| body.get(key).is_some_and(|v| !v.is_null()) || body.get(key).is_some();
    let username = present("username").then(|| {
        body["username"]
            .as_str()
            .unwrap_or_default()
            .trim()
            .to_owned()
    });
    let password = match &body["password"] {
        Value::String(s) if s.is_empty() => None,
        Value::Null if !present("password") => None,
        Value::String(s) => Some(s.clone()),
        _ => Some(String::new()),
    };
    let balance = present("balance").then(|| num(&body["balance"]));
    let role = present("role").then(|| {
        body["role"]
            .as_str()
            .filter(|r| *r == "admin" || *r == "user")
            .unwrap_or("")
            .to_owned()
    });
    if username.as_ref().is_some_and(|u| !auth::valid_username(u)) {
        return Err(ApiError::new(400, USERNAME_ERROR));
    }
    if password
        .as_ref()
        .is_some_and(|p| p.is_empty() || p.chars().count() > 72)
    {
        return Err(ApiError::new(
            400,
            "Пароль должен содержать до 72 символов.",
        ));
    }
    if balance.is_some_and(|b| !b.is_finite() || !(0.0..=1_000_000_000_000.0).contains(&b)) {
        return Err(ApiError::new(
            400,
            "Баланс должен быть неотрицательным числом.",
        ));
    }
    if role.as_deref() == Some("") {
        return Err(ApiError::new(400, "Недопустимая роль."));
    }
    if id == demo.id
        && username
            .as_ref()
            .is_some_and(|u| u.to_lowercase() != demo.username)
    {
        return Err(ApiError::new(
            409,
            "Логин демо-счёта задаётся через DEMO_USERNAME.",
        ));
    }
    match db
        .rpc(
            "update_app_user",
            json!({ "p_user_id": id, "p_username": username, "p_password": password, "p_balance": balance, "p_role": role }),
        )
        .await
    {
        Ok(data) => Ok(ok(json!({ "user": first(data) }))),
        Err(error) if error.code == "23505" => Err(ApiError::new(409, "Этот логин уже занят.")),
        Err(error) if error.code == "P0002" => Err(ApiError::new(404, "Пользователь не найден.")),
        Err(error) => Err(ApiError::from_db(error)),
    }
}

async fn users_delete(
    State(state): State<SharedState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> ApiResult {
    account_admin_guard(&state, &headers, false).await?;
    let db = db(&state)?;
    let demo = auth::demo_user(db, &state.config).await?;
    if id == demo.id {
        return Err(ApiError::new(409, "Нельзя удалить активный демо-счёт."));
    }
    let rows = db
        .delete("app_users", &format!("id=eq.{}&select=id", q(&id)))
        .await
        .map_err(ApiError::from_db)?;
    if rows.is_empty() {
        return Err(ApiError::new(404, "Пользователь не найден."));
    }
    Ok(ok(json!({ "ok": true })))
}

// ---------------- курс ----------------

/// Анонимный идентификатор ученика (cookie) — хеш хранится в `course_progress`.
/// Если cookie нет, создаётся новый идентификатор и возвращается cookie для ответа.
pub fn learner_hash(headers: &HeaderMap) -> (String, Option<axum::http::HeaderValue>) {
    if let Some(token) =
        web::get_cookie(headers, auth::LEARNER_COOKIE).filter(|t| web::valid_token(t))
    {
        return (auth::digest(&token), None);
    }
    let token = auth::random_token();
    let cookie = web::make_cookie(
        auth::LEARNER_COOKIE,
        &token,
        365 * 86400,
        !web::is_local(headers),
        web::SameSite::Lax,
    );
    (auth::digest(&token), Some(cookie))
}

pub async fn load_public_lessons(
    db: &Db,
    hash: &str,
) -> Result<(Vec<Lesson>, Vec<Value>), ApiError> {
    let rows = db
        .select(
            "course_lessons",
            &format!("select={LESSON_COLUMNS}&published=eq.true&order=position.asc,slug.asc"),
        )
        .await
        .map_err(ApiError::hidden)?;
    let lessons: Vec<Lesson> = rows
        .into_iter()
        .filter_map(|row| serde_json::from_value(row).ok())
        .map(learning::public_lesson)
        .collect();
    let progress = db
        .select(
            "course_progress",
            &format!(
                "select=lesson_id,read_at,score,total,passed,lesson_version&learner_hash=eq.{hash}"
            ),
        )
        .await
        .map_err(ApiError::hidden)?;
    Ok((lessons, progress))
}

async fn lessons_public(State(state): State<SharedState>, headers: HeaderMap) -> ApiResult {
    let (hash, cookie) = learner_hash(&headers);
    let (lessons, progress) = load_public_lessons(db(&state)?, &hash).await?;
    Ok(with_cookies(
        ok(json!({ "lessons": lessons, "progress": progress })),
        cookie,
    ))
}

pub async fn mark_read(db: &Db, hash: &str, id: &str) -> Result<(), ApiError> {
    let lesson = db
        .select_one(
            "course_lessons",
            &format!("select=id,version&id=eq.{}&published=eq.true", q(id)),
        )
        .await
        .map_err(ApiError::hidden)?
        .ok_or_else(|| ApiError::new(404, "Урок не найден."))?;
    db.insert(
        "course_progress",
        "on_conflict=learner_hash,lesson_id",
        json!({ "learner_hash": hash, "lesson_id": id, "lesson_version": lesson["version"] }),
        "resolution=ignore-duplicates,return=minimal",
    )
    .await
    .map_err(ApiError::hidden)?;
    Ok(())
}

async fn lesson_progress(
    State(state): State<SharedState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> ApiResult {
    require_same_origin(&headers)?;
    let (hash, cookie) = learner_hash(&headers);
    mark_read(db(&state)?, &hash, &id).await?;
    Ok(with_cookies(ok(json!({ "ok": true })), cookie))
}

pub async fn submit_quiz(db: &Db, hash: &str, id: &str, body: &Value) -> Result<Value, ApiError> {
    let answers_ok = body["answers"].as_array().is_some_and(|answers| {
        answers.len() <= 20
            && answers
                .iter()
                .all(|a| a["question_id"].is_string() && a["option_id"].is_string())
    });
    if !body["version"].is_i64() || !answers_ok {
        return Err(ApiError::new(400, "Проверьте ответы на вопросы."));
    }
    db.rpc(
        "submit_course_quiz",
        json!({ "p_learner_hash": hash, "p_lesson_id": id, "p_version": body["version"], "p_answers": body["answers"] }),
    )
    .await
    .map_err(|error| {
        let status = match error.code.as_str() {
            "40001" | "P0409" => 409,
            "P0002" => 404,
            _ => 400,
        };
        ApiError::new(status, error.message)
    })
}

async fn lesson_attempt(
    State(state): State<SharedState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    body: Bytes,
) -> ApiResult {
    require_same_origin(&headers)?;
    let body = parse_body(&body)?;
    let (hash, cookie) = learner_hash(&headers);
    let result = submit_quiz(db(&state)?, &hash, &id, &body).await?;
    Ok(with_cookies(ok(result), cookie))
}

// ---------------- сотрудники ----------------

fn staff_username(body: &Value) -> Option<String> {
    let username = body["username"].as_str()?.trim().to_lowercase();
    ((3..=32).contains(&username.len())
        && username
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'_' || b == b'-'))
    .then_some(username)
}

pub async fn staff_sign_in(
    db: &Db,
    headers: &HeaderMap,
    body: &Value,
) -> Result<(auth::StaffUser, axum::http::HeaderValue), ApiError> {
    let password = body["password"]
        .as_str()
        .filter(|p| p.encode_utf16().count() <= 128);
    let (Some(username), Some(password)) = (staff_username(body), password) else {
        return Err(ApiError::new(400, "Проверьте логин и пароль."));
    };
    let ip = web::client_ip(headers);
    for key in [format!("user:{username}"), format!("ip:{ip}")] {
        let allowed = db
            .rpc(
                "staff_login_guard",
                json!({ "p_key_hash": auth::digest(&key) }),
            )
            .await
            .map_err(ApiError::hidden)?;
        if allowed.as_bool() != Some(true) {
            return Err(ApiError::new(
                429,
                "Слишком много попыток. Повторите через 15 минут.",
            ));
        }
    }
    let account = db
        .select_one(
            "staff_accounts",
            &format!(
                "select=id,username,role,password_hash,disabled&username=eq.{}",
                q(&username)
            ),
        )
        .await
        .map_err(ApiError::hidden)?;
    let hash = account
        .as_ref()
        .and_then(|a| a["password_hash"].as_str())
        .map(str::to_owned);
    let valid = auth::verify_staff_password(password.to_owned(), hash.clone()).await;
    let account = account.filter(|a| valid && a["disabled"].as_bool() == Some(false));
    let Some(account) = account else {
        return Err(ApiError::new(401, "Неверный логин или пароль."));
    };
    let cookie = auth::create_staff_session(
        db,
        account["id"].as_str().unwrap_or_default(),
        &hash.unwrap_or_default(),
        headers,
    )
    .await?;
    Ok((
        auth::StaffUser {
            id: account["id"].as_str().unwrap_or_default().into(),
            username: account["username"].as_str().unwrap_or_default().into(),
            role: account["role"].as_str().unwrap_or_default().into(),
        },
        cookie,
    ))
}

async fn staff_login(
    State(state): State<SharedState>,
    headers: HeaderMap,
    body: Bytes,
) -> ApiResult {
    require_same_origin(&headers)?;
    let body = parse_body(&body)?;
    let (staff, cookie) = staff_sign_in(db(&state)?, &headers, &body).await?;
    Ok(with_cookies(ok(json!({ "staff": staff })), [cookie]))
}

pub async fn staff_sign_out(
    db: &Db,
    headers: &HeaderMap,
) -> Result<axum::http::HeaderValue, ApiError> {
    if let Some(token) = web::get_cookie(headers, auth::STAFF_COOKIE).filter(|t| !t.is_empty()) {
        db.delete(
            "staff_sessions",
            &format!("token_hash=eq.{}", auth::digest(&token)),
        )
        .await
        .map_err(ApiError::hidden)?;
    }
    Ok(web::clear_cookie(auth::STAFF_COOKIE, web::SameSite::Strict))
}

async fn staff_logout(State(state): State<SharedState>, headers: HeaderMap) -> ApiResult {
    require_same_origin(&headers)?;
    let cookie = staff_sign_out(db(&state)?, &headers).await?;
    Ok(with_cookies(ok(json!({ "ok": true })), [cookie]))
}

pub async fn change_staff_password(
    db: &Db,
    headers: &HeaderMap,
    body: &Value,
) -> Result<axum::http::HeaderValue, ApiError> {
    let staff = auth::require_staff(db, headers, false).await?;
    let current = body["currentPassword"].as_str().unwrap_or_default();
    let new = body["newPassword"].as_str().unwrap_or_default();
    if current.is_empty() || current.encode_utf16().count() > 128 {
        return Err(ApiError::new(400, "Введите текущий пароль."));
    }
    if !auth::strong_password(new) {
        return Err(ApiError::new(
            400,
            "Пароль: 14–128 символов, минимум 6 разных.",
        ));
    }
    if body["confirmPassword"].as_str() != Some(new) {
        return Err(ApiError::new(400, "Пароли не совпадают."));
    }
    if current == new {
        return Err(ApiError::new(
            400,
            "Новый пароль должен отличаться от текущего.",
        ));
    }
    let allowed = db
        .rpc(
            "staff_login_guard",
            json!({ "p_key_hash": auth::digest(&format!("password:{}", staff.id)) }),
        )
        .await
        .map_err(ApiError::hidden)?;
    if allowed.as_bool() != Some(true) {
        return Err(ApiError::new(
            429,
            "Слишком много попыток. Повторите через 15 минут.",
        ));
    }
    let account = db
        .select_one(
            "staff_accounts",
            &format!(
                "select=password_hash&id=eq.{}&disabled=eq.false",
                q(&staff.id)
            ),
        )
        .await
        .map_err(ApiError::hidden)?;
    let hash = account
        .as_ref()
        .and_then(|a| a["password_hash"].as_str())
        .map(str::to_owned);
    if !auth::verify_staff_password(current.to_owned(), hash.clone()).await || account.is_none() {
        return Err(ApiError::new(401, "Неверный текущий пароль."));
    }
    let token = web::get_cookie(headers, auth::STAFF_COOKIE)
        .ok_or_else(|| ApiError::new(401, "Войдите в кабинет управления."))?;
    let changed = db
        .rpc(
            "change_staff_password",
            json!({
                "p_token_hash": auth::digest(&token),
                "p_expected_hash": hash,
                "p_new_hash": auth::hash_staff_password(new.to_owned()).await,
            }),
        )
        .await
        .map_err(ApiError::hidden)?;
    if changed.as_bool() != Some(true) {
        return Err(ApiError::new(
            409,
            "Сессия или пароль изменились. Войдите заново.",
        ));
    }
    Ok(web::clear_cookie(auth::STAFF_COOKIE, web::SameSite::Strict))
}

async fn staff_password(
    State(state): State<SharedState>,
    headers: HeaderMap,
    body: Bytes,
) -> ApiResult {
    require_same_origin(&headers)?;
    let db = db(&state)?;
    auth::require_staff(db, &headers, false).await?;
    let body = parse_body(&body)?;
    let cookie = change_staff_password(db, &headers, &body).await?;
    Ok(with_cookies(ok(json!({ "ok": true })), [cookie]))
}

pub async fn list_staff_accounts(db: &Db) -> Result<Vec<Value>, ApiError> {
    db.select(
        "staff_accounts",
        "select=id,username,role,disabled,created_at&order=created_at.asc",
    )
    .await
    .map_err(ApiError::hidden)
}

async fn staff_accounts(State(state): State<SharedState>, headers: HeaderMap) -> ApiResult {
    let db = db(&state)?;
    auth::require_staff(db, &headers, true).await?;
    Ok(ok(json!({ "accounts": list_staff_accounts(db).await? })))
}

pub async fn create_moderator(db: &Db, body: &Value) -> Result<Value, ApiError> {
    let password = body["password"]
        .as_str()
        .filter(|p| auth::strong_password(p));
    let (Some(username), Some(password)) = (staff_username(body), password) else {
        return Err(ApiError::new(
            400,
            "Логин: 3–32 латинских символа. Пароль: 14–128 символов, минимум 6 разных.",
        ));
    };
    if !body["role"].is_null() && body["role"].as_str() != Some("moderator") {
        return Err(ApiError::new(403, "Можно создавать только модераторов."));
    }
    let row = json!({ "username": username, "password_hash": auth::hash_staff_password(password.to_owned()).await, "role": "moderator" });
    match db
        .insert(
            "staff_accounts",
            "select=id,username,role,disabled",
            row,
            "return=representation",
        )
        .await
    {
        Ok(rows) => Ok(rows.into_iter().next().unwrap_or(Value::Null)),
        Err(error) if error.code == "23505" => Err(ApiError::new(409, "Этот логин уже занят.")),
        Err(error) => Err(ApiError::hidden(error)),
    }
}

async fn staff_account_create(
    State(state): State<SharedState>,
    headers: HeaderMap,
    body: Bytes,
) -> ApiResult {
    require_same_origin(&headers)?;
    let db = db(&state)?;
    auth::require_staff(db, &headers, true).await?;
    let body = parse_body(&body)?;
    Ok(created(
        json!({ "account": create_moderator(db, &body).await? }),
    ))
}

pub async fn set_moderator_disabled(db: &Db, id: &str, disabled: bool) -> Result<Value, ApiError> {
    let rows = db
        .update(
            "staff_accounts",
            &format!(
                "id=eq.{}&role=eq.moderator&select=id,username,role,disabled",
                q(id)
            ),
            json!({ "disabled": disabled }),
        )
        .await
        .map_err(ApiError::hidden)?;
    let account = rows
        .into_iter()
        .next()
        .ok_or_else(|| ApiError::new(404, "Модератор не найден."))?;
    if disabled {
        db.delete("staff_sessions", &format!("staff_id=eq.{}", q(id)))
            .await
            .map_err(ApiError::hidden)?;
    }
    Ok(account)
}

async fn staff_account_toggle(
    State(state): State<SharedState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    body: Bytes,
) -> ApiResult {
    require_same_origin(&headers)?;
    let db = db(&state)?;
    auth::require_staff(db, &headers, true).await?;
    let body = parse_body(&body)?;
    let only_disabled = body
        .as_object()
        .is_some_and(|o| o.keys().all(|k| k == "disabled"));
    let Some(disabled) = body["disabled"].as_bool().filter(|_| only_disabled) else {
        return Err(ApiError::new(
            400,
            "Разрешено только включение и отключение модератора.",
        ));
    };
    Ok(ok(
        json!({ "account": set_moderator_disabled(db, &id, disabled).await? }),
    ))
}

pub async fn list_all_lessons(db: &Db) -> Result<Vec<Lesson>, ApiError> {
    let rows = db
        .select(
            "course_lessons",
            &format!("select={LESSON_COLUMNS}&order=position.asc,slug.asc"),
        )
        .await
        .map_err(ApiError::hidden)?;
    Ok(rows
        .into_iter()
        .filter_map(|row| serde_json::from_value(row).ok())
        .collect())
}

async fn staff_lessons(State(state): State<SharedState>, headers: HeaderMap) -> ApiResult {
    let db = db(&state)?;
    auth::require_staff(db, &headers, false).await?;
    Ok(ok(json!({ "lessons": list_all_lessons(db).await? })))
}

/// Создание (`id = None`) или обновление урока с оптимистичной блокировкой по версии.
pub async fn save_lesson(
    db: &Db,
    staff: &auth::StaffUser,
    id: Option<&str>,
    body: &Value,
) -> Result<Value, ApiError> {
    if id.is_some() && !body["version"].as_i64().is_some_and(|v| v >= 1) {
        return Err(ApiError::new(400, "Обновите редактор урока."));
    }
    let mut value =
        learning::validate_lesson(body).map_err(|message| ApiError::new(400, message))?;
    value["updated_by"] = json!(staff.id);
    let result = match id {
        None => {
            db.insert(
                "course_lessons",
                "select=id,version",
                value,
                "return=representation",
            )
            .await
        }
        Some(id) => {
            let version = body["version"].as_i64().unwrap_or_default();
            value["version"] = json!(version + 1);
            value["updated_at"] =
                json!(chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true));
            db.update(
                "course_lessons",
                &format!("id=eq.{}&version=eq.{version}&select=id,version", q(id)),
                value,
            )
            .await
        }
    };
    match result {
        Ok(rows) => rows
            .into_iter()
            .next()
            .ok_or_else(|| ApiError::new(409, "Урок изменился. Обновите страницу.")),
        Err(error) if error.code == "23505" => Err(ApiError::new(409, "Код урока уже занят.")),
        Err(error) => Err(ApiError::hidden(error)),
    }
}

async fn staff_lesson_create(
    State(state): State<SharedState>,
    headers: HeaderMap,
    body: Bytes,
) -> ApiResult {
    require_same_origin(&headers)?;
    let db = db(&state)?;
    let staff = auth::require_staff(db, &headers, false).await?;
    let body = parse_body(&body)?;
    Ok(created(
        json!({ "lesson": save_lesson(db, &staff, None, &body).await? }),
    ))
}

async fn staff_lesson_update(
    State(state): State<SharedState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    body: Bytes,
) -> ApiResult {
    require_same_origin(&headers)?;
    let db = db(&state)?;
    let staff = auth::require_staff(db, &headers, false).await?;
    let body = parse_body(&body)?;
    Ok(ok(
        json!({ "lesson": save_lesson(db, &staff, Some(&id), &body).await? }),
    ))
}

pub fn not_found() -> Response {
    ApiError::new(404, "Не найдено.").into_response()
}
