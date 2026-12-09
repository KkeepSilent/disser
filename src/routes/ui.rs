//! HTML-страницы и обработчики HTML-форм, а также JSON-фрагменты для экрана симулятора.

use axum::{
    body::Bytes,
    extract::{Path, Query, State},
    http::{HeaderMap, HeaderValue, StatusCode},
    response::{Html, IntoResponse, Redirect, Response},
    routing::{get, post},
    Router,
};
use maud::Markup;
use serde_json::{json, Value};
use std::collections::HashMap;

use crate::{
    admin,
    auth::{self, LoginOutcome},
    db::num,
    i18n::{money, t, Lang, LANG_COOKIE},
    market,
    mentor::{self, TradeView},
    pages,
    routes::api::{self, db},
    web::{self, with_cookies, ApiError},
    SharedState,
};

pub fn router() -> Router<SharedState> {
    Router::new()
        .route("/", get(home))
        .route("/login", get(login_page).post(login_submit))
        .route("/logout", post(logout_submit))
        .route("/lang", get(switch_language))
        .route("/obuchenie", get(learning))
        .route("/obuchenie/{id}/quiz", post(quiz_submit))
        .route("/ui/simulator", post(simulator))
        .route("/admin", get(admin_page))
        .route(
            "/admin/login",
            get(staff_login_page).post(staff_login_submit),
        )
        .route("/admin/logout", post(staff_logout_submit))
        .route("/admin/password", post(staff_password_submit))
        .route("/admin/moderators", post(moderator_create))
        .route("/admin/moderators/{id}", post(moderator_toggle))
        .route("/admin/lessons", post(lesson_submit))
        .route(
            "/robots.txt",
            get(|| async { "User-Agent: *\nDisallow: /\n" }),
        )
}

fn html(markup: Markup) -> Response {
    let mut response = Html(markup.into_string()).into_response();
    response.headers_mut().insert(
        axum::http::header::CACHE_CONTROL,
        HeaderValue::from_static("private, no-store"),
    );
    response
}

fn html_status(status: StatusCode, markup: Markup) -> Response {
    let mut response = html(markup);
    *response.status_mut() = status;
    response
}

/// Страница ошибки вместо JSON для HTML-маршрутов.
fn error_page(lang: Lang, error: ApiError) -> Response {
    let status = error.status;
    let text = if status == StatusCode::SERVICE_UNAVAILABLE {
        error.message()
    } else {
        "Попробуйте обновить экран. Если ошибка повторится, войдите в систему заново.".into()
    };
    html_status(
        status,
        pages::message_page(
            lang,
            "TradeMind Education",
            "Не удалось загрузить страницу",
            &text,
        ),
    )
}

pub fn not_found(lang: Lang) -> Response {
    html_status(
        StatusCode::NOT_FOUND,
        pages::message_page(
            lang,
            "404",
            "Страница не найдена",
            "Проверьте адрес или вернитесь в симулятор.",
        ),
    )
}

fn see_other(location: &str) -> Response {
    Redirect::to(location).into_response()
}

pub fn parse_form(body: &[u8]) -> HashMap<String, String> {
    url::form_urlencoded::parse(body).into_owned().collect()
}

// ---------------- язык ----------------

async fn switch_language(
    headers: HeaderMap,
    Query(query): Query<HashMap<String, String>>,
) -> Response {
    let lang = if query.get("to").map(String::as_str) == Some("en") {
        "en"
    } else {
        "ru"
    };
    let back = query
        .get("back")
        .filter(|b| b.starts_with('/') && !b.starts_with("//"))
        .cloned()
        .unwrap_or_else(|| "/".into());
    let cookie = format!(
        "{LANG_COOKIE}={lang}; Path=/; Max-Age=31536000; SameSite=Lax{}",
        if web::is_local(&headers) {
            ""
        } else {
            "; Secure"
        }
    );
    with_cookies(see_other(&back), [HeaderValue::from_str(&cookie).unwrap()])
}

// ---------------- симулятор ----------------

async fn home(
    State(state): State<SharedState>,
    headers: HeaderMap,
    Query(query): Query<HashMap<String, String>>,
) -> Response {
    let lang = Lang::from_headers(&headers);
    let result = async {
        let db = db(&state)?;
        let (user, cookie) = auth::current_user(db, &headers, true)
            .await
            .map_err(ApiError::from_db)?;
        let staff = auth::current_staff(db, &headers)
            .await
            .map_err(ApiError::from_db)?;
        Ok::<_, ApiError>((user, cookie, staff))
    }
    .await;
    match result {
        Ok((None, _, _)) => see_other("/login"),
        Ok((Some(user), cookie, staff)) => {
            let scenario = query
                .get("scenario")
                .and_then(|id| market::scenario(id))
                .unwrap_or(&market::SCENARIOS[0]);
            with_cookies(
                html(pages::trade_app(lang, &user, staff.as_ref(), scenario)),
                cookie,
            )
        }
        Err(error) => error_page(lang, error),
    }
}

fn default_quantity(balance: f64, price: f64, asset: &str) -> Option<f64> {
    if price <= 0.0 || !price.is_finite() {
        return None;
    }
    let decimals = match asset {
        "BTC" => 4,
        "ETH" => 3,
        _ => 2,
    };
    let scale = 10f64.powi(decimals);
    Some(((balance * 0.05 / price) * scale).floor().max(0.0) / scale).map(|q| q.max(0.01))
}

/// Действие на экране симулятора. Возвращает JSON с HTML-фрагментами.
async fn simulator(State(state): State<SharedState>, headers: HeaderMap, body: Bytes) -> Response {
    let lang = Lang::from_headers(&headers);
    let input = match web::parse_body(&body) {
        Ok(value) => value,
        Err(error) => return error.into_response(),
    };
    let action = input["action"].as_str().unwrap_or("get").to_owned();
    if ![
        "get", "buy", "sell", "close", "pause", "resume", "speed", "restart",
    ]
    .contains(&action.as_str())
    {
        return ApiError::new(400, t("Неизвестное действие.", lang)).into_response();
    }
    let page = input["page"].as_u64().unwrap_or(1).max(1) as usize;
    let response = match api::live_response(&state, &headers, &input, &action, true).await {
        Ok(response) => response,
        Err(mut error) => {
            error.body["error"] = json!(t(&error.message(), lang));
            return error.into_response();
        }
    };
    let (parts, body) = response.into_parts();
    let bytes = axum::body::to_bytes(body, 16 * 1024 * 1024)
        .await
        .unwrap_or_default();
    let live: Value = serde_json::from_slice(&bytes).unwrap_or(Value::Null);
    let Some(scenario) = live["scenario_id"].as_str().and_then(market::scenario) else {
        return ApiError::new(502, t("Сервер не вернул состояние рынка.", lang)).into_response();
    };
    let price = num(&live["current_price"]);
    let balance = num(&live["balance"]);
    let view = pages::simulator_parts(&live, scenario, lang, page, true);
    let mut out = json!({
        "session_id": live["session_id"],
        "scenario_id": scenario.id,
        "current_price": price,
        "balance": balance,
        "balance_text": money(balance, lang),
        "default_quantity": default_quantity(balance, price, scenario.asset),
        "completed": live["status"] == "completed",
        "snapshot_at": live["snapshot_at"],
        "stop_examples": view.stop_examples,
        "html": { "chart": view.chart.into_string(), "status": view.status.into_string(), "journal": view.journal.into_string() },
    });
    match action.as_str() {
        "buy" | "sell" => {
            if let Some(trade) = live.get("trade").filter(|t| t.is_object()) {
                let previous: Vec<TradeView> = live["trades"]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .filter(|row| row["id"] != trade["id"])
                    .map(TradeView::from_row)
                    .collect();
                // Наставник оценивает сделку относительно баланса до её открытия.
                let before = balance + num(&trade["entry_price"]) * num(&trade["quantity"]);
                let feedback = mentor::analyze_trade(
                    &TradeView::from_row(trade),
                    &previous,
                    before,
                    chrono::Utc::now(),
                );
                out["mentor_html"] = json!(pages::mentor_cards(&feedback, lang).into_string());
            }
            out["notice"] = json!(t("Сделка сохранена, баланс обновлён.", lang));
        }
        "close" => out["notice"] = json!(t("Позиция закрыта, результат зачислен на баланс.", lang)),
        "restart" => {
            out["notice"] = json!(t(
                "Начат новый случайный путь. Старые позиции закрыты, история сохранена.",
                lang
            ))
        }
        _ => {}
    }
    let mut response = (parts.status, axum::Json(out)).into_response();
    for cookie in parts.headers.get_all(axum::http::header::SET_COOKIE) {
        response
            .headers_mut()
            .append(axum::http::header::SET_COOKIE, cookie.clone());
    }
    response.headers_mut().insert(
        axum::http::header::CACHE_CONTROL,
        HeaderValue::from_static("no-store"),
    );
    response
}

// ---------------- вход пользователя ----------------

async fn login_page(State(state): State<SharedState>, headers: HeaderMap) -> Response {
    let lang = Lang::from_headers(&headers);
    if let Some(db) = state.db.as_ref() {
        if let Ok((Some(_), _)) = auth::current_user(db, &headers, false).await {
            return see_other("/");
        }
    }
    html(pages::login_page(lang, "edu", None))
}

async fn login_submit(
    State(state): State<SharedState>,
    headers: HeaderMap,
    body: Bytes,
) -> Response {
    let lang = Lang::from_headers(&headers);
    let form = parse_form(&body);
    let typed = form.get("username").cloned().unwrap_or_default();
    let fail = |status: StatusCode, message: &str| {
        html_status(status, pages::login_page(lang, &typed, Some(message)))
    };
    if !web::is_same_origin(&headers) {
        return fail(StatusCode::FORBIDDEN, "Запрос с другого сайта запрещён.");
    }
    let (username, password) = match api::normalize_login(&json!(form)) {
        Ok(pair) => pair,
        Err(error) => return fail(error.status, &error.message()),
    };
    let db = match db(&state) {
        Ok(db) => db,
        Err(error) => return fail(error.status, &error.message()),
    };
    match auth::create_user_session(db, &username, &password, &headers).await {
        Ok(LoginOutcome::Ok(_, cookie)) => with_cookies(see_other("/"), [cookie]),
        Ok(LoginOutcome::Denied(message, status)) => fail(
            StatusCode::from_u16(status).unwrap_or(StatusCode::UNAUTHORIZED),
            &message,
        ),
        Err(error) => fail(
            StatusCode::INTERNAL_SERVER_ERROR,
            &ApiError::from_db(error).message(),
        ),
    }
}

async fn logout_submit(State(state): State<SharedState>, headers: HeaderMap) -> Response {
    let lang = Lang::from_headers(&headers);
    if !web::is_same_origin(&headers) {
        return error_page(lang, ApiError::new(403, "Запрос с другого сайта запрещён."));
    }
    let result = async {
        auth::logout_all(db(&state)?, &headers)
            .await
            .map_err(ApiError::from_db)
    }
    .await;
    match result {
        Ok(cookies) => with_cookies(see_other("/login"), cookies),
        Err(error) => error_page(lang, error),
    }
}

// ---------------- обучение ----------------

async fn render_learning(
    state: &SharedState,
    headers: &HeaderMap,
    quiz: Option<pages::QuizView>,
) -> Response {
    let lang = Lang::from_headers(headers);
    // Идентификатор ученика: из cookie или новый (тогда cookie выставляется в ответе).
    let (hash, cookie) = api::learner_hash(headers);
    let mut quiz = quiz;
    let result = async {
        let db = db(state)?;
        if let Some(view) = quiz.as_mut() {
            view.result = api::submit_quiz(db, &hash, &view.lesson_id, &view.payload())
                .await
                .unwrap_or_else(|error| json!({ "error": error.message() }));
        }
        let staff = auth::current_staff(db, headers)
            .await
            .map_err(ApiError::hidden)?;
        let (lessons, progress) = api::load_public_lessons(db, &hash).await?;
        Ok::<_, ApiError>((staff, lessons, progress))
    }
    .await;
    let markup = match &result {
        Ok((staff, lessons, progress)) => {
            pages::learning_page(lang, staff.as_ref(), lessons, progress, quiz.as_ref(), None)
        }
        Err(error) => pages::learning_page(lang, None, &[], &[], None, Some(&error.message())),
    };
    with_cookies(html(markup), cookie)
}

async fn learning(State(state): State<SharedState>, headers: HeaderMap) -> Response {
    render_learning(&state, &headers, None).await
}

async fn quiz_submit(
    State(state): State<SharedState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    body: Bytes,
) -> Response {
    let lang = Lang::from_headers(&headers);
    if !web::is_same_origin(&headers) {
        return error_page(lang, ApiError::new(403, "Запрос с другого сайта запрещён."));
    }
    let form = parse_form(&body);
    let answers: HashMap<String, String> = form
        .iter()
        .filter_map(|(k, v)| k.strip_prefix("q:").map(|q| (q.to_owned(), v.clone())))
        .collect();
    let version = form.get("version").and_then(|v| v.parse::<i64>().ok());
    let view = pages::QuizView {
        lesson_id: id,
        result: Value::Null,
        answers,
        version,
    };
    render_learning(&state, &headers, Some(view)).await
}

// ---------------- кабинет управления ----------------

async fn staff_login_page(State(state): State<SharedState>, headers: HeaderMap) -> Response {
    let lang = Lang::from_headers(&headers);
    if let Some(db) = state.db.as_ref() {
        if let Ok(Some(_)) = auth::current_staff(db, &headers).await {
            return see_other("/admin");
        }
    }
    html(pages::staff_login_page(lang, "", None))
}

async fn staff_login_submit(
    State(state): State<SharedState>,
    headers: HeaderMap,
    body: Bytes,
) -> Response {
    let lang = Lang::from_headers(&headers);
    let form = parse_form(&body);
    let typed = form.get("username").cloned().unwrap_or_default();
    let result = async {
        web::require_same_origin(&headers)?;
        api::staff_sign_in(db(&state)?, &headers, &json!(form)).await
    }
    .await;
    match result {
        Ok((_, cookie)) => with_cookies(see_other("/admin"), [cookie]),
        Err(error) => html_status(
            error.status,
            pages::staff_login_page(lang, &typed, Some(&error.message())),
        ),
    }
}

async fn staff_logout_submit(State(state): State<SharedState>, headers: HeaderMap) -> Response {
    let lang = Lang::from_headers(&headers);
    let result = async {
        web::require_same_origin(&headers)?;
        api::staff_sign_out(db(&state)?, &headers).await
    }
    .await;
    match result {
        Ok(cookie) => with_cookies(see_other("/admin/login"), [cookie]),
        Err(error) => error_page(lang, error),
    }
}

struct AdminMessage<'a> {
    error: Option<&'a str>,
    notice: Option<&'a str>,
    editing: Option<crate::learning::Lesson>,
}

async fn render_admin(
    state: &SharedState,
    headers: &HeaderMap,
    status: StatusCode,
    message: AdminMessage<'_>,
    edit: Option<&str>,
) -> Response {
    let lang = Lang::from_headers(headers);
    let result = async {
        let db = db(state)?;
        let staff = match auth::current_staff(db, headers)
            .await
            .map_err(ApiError::hidden)?
        {
            Some(staff) => staff,
            None => return Ok(None),
        };
        let lessons = api::list_all_lessons(db).await?;
        let accounts = if staff.is_admin() {
            api::list_staff_accounts(db).await?
        } else {
            Vec::new()
        };
        Ok::<_, ApiError>(Some((staff, lessons, accounts)))
    }
    .await;
    match result {
        Ok(None) => see_other("/admin/login"),
        Ok(Some((staff, lessons, accounts))) => {
            let editing = message.editing.or_else(|| match edit {
                Some("new") => Some(admin::new_lesson()),
                Some(id) => lessons.iter().find(|l| l.id == id).cloned(),
                None => None,
            });
            html_status(
                status,
                admin::dashboard(
                    lang,
                    admin::Dashboard {
                        staff: &staff,
                        lessons: &lessons,
                        accounts: &accounts,
                        editing: editing.as_ref(),
                        error: message.error,
                        notice: message.notice,
                    },
                ),
            )
        }
        Err(error) => error_page(lang, error),
    }
}

async fn admin_page(
    State(state): State<SharedState>,
    headers: HeaderMap,
    Query(query): Query<HashMap<String, String>>,
) -> Response {
    let notice = query.get("notice").map(|n| match n.as_str() {
        "saved" => "Урок сохранён.",
        "moderator" => "Модератор создан.",
        _ => "Изменения сохранены.",
    });
    render_admin(
        &state,
        &headers,
        StatusCode::OK,
        AdminMessage {
            error: None,
            notice,
            editing: None,
        },
        query.get("edit").map(String::as_str),
    )
    .await
}

async fn staff_password_submit(
    State(state): State<SharedState>,
    headers: HeaderMap,
    body: Bytes,
) -> Response {
    let lang = Lang::from_headers(&headers);
    let form = parse_form(&body);
    let result = async {
        web::require_same_origin(&headers)?;
        api::change_staff_password(db(&state)?, &headers, &json!(form)).await
    }
    .await;
    match result {
        Ok(cookie) => with_cookies(
            html(pages::message_page(
                lang,
                "TradeMind Education",
                "Сменить мой пароль",
                "Пароль сохранён в базе. Все служебные сессии завершены. Войдите с новым паролем.",
            )),
            [cookie],
        ),
        Err(error)
            if error.status == StatusCode::UNAUTHORIZED
                && error.message() == "Войдите в кабинет управления." =>
        {
            see_other("/admin/login")
        }
        Err(error) => {
            render_admin(
                &state,
                &headers,
                error.status,
                AdminMessage {
                    error: Some(&error.message()),
                    notice: None,
                    editing: None,
                },
                None,
            )
            .await
        }
    }
}

async fn moderator_create(
    State(state): State<SharedState>,
    headers: HeaderMap,
    body: Bytes,
) -> Response {
    let form = parse_form(&body);
    let result = async {
        web::require_same_origin(&headers)?;
        let db = db(&state)?;
        auth::require_staff(db, &headers, true).await?;
        api::create_moderator(db, &json!({ "username": form.get("username"), "password": form.get("password"), "role": "moderator" })).await
    }
    .await;
    match result {
        Ok(_) => see_other("/admin?notice=moderator"),
        Err(error) => {
            render_admin(
                &state,
                &headers,
                error.status,
                AdminMessage {
                    error: Some(&error.message()),
                    notice: None,
                    editing: None,
                },
                None,
            )
            .await
        }
    }
}

async fn moderator_toggle(
    State(state): State<SharedState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    body: Bytes,
) -> Response {
    let form = parse_form(&body);
    let result = async {
        web::require_same_origin(&headers)?;
        let db = db(&state)?;
        auth::require_staff(db, &headers, true).await?;
        let disabled = form.get("disabled").map(String::as_str) == Some("true");
        api::set_moderator_disabled(db, &id, disabled).await
    }
    .await;
    match result {
        Ok(_) => see_other("/admin?notice=updated"),
        Err(error) => {
            render_admin(
                &state,
                &headers,
                error.status,
                AdminMessage {
                    error: Some(&error.message()),
                    notice: None,
                    editing: None,
                },
                None,
            )
            .await
        }
    }
}

async fn lesson_submit(
    State(state): State<SharedState>,
    headers: HeaderMap,
    body: Bytes,
) -> Response {
    let form = parse_form(&body);
    let mut lesson = admin::lesson_from_form(&form);
    let op = form.get("op").cloned().unwrap_or_else(|| "save".into());
    if op == "add" || op.starts_with("remove:") {
        if op == "add" && lesson.quiz.len() < 20 {
            lesson.quiz.push(admin::new_question());
        }
        if let Some(index) = op
            .strip_prefix("remove:")
            .and_then(|i| i.parse::<usize>().ok())
        {
            if index < lesson.quiz.len() && lesson.quiz.len() > 1 {
                lesson.quiz.remove(index);
            }
        }
        return render_admin(
            &state,
            &headers,
            StatusCode::OK,
            AdminMessage {
                error: None,
                notice: None,
                editing: Some(lesson),
            },
            None,
        )
        .await;
    }
    let result = async {
        web::require_same_origin(&headers)?;
        let db = db(&state)?;
        let staff = auth::require_staff(db, &headers, false).await?;
        let id = (!lesson.id.is_empty()).then_some(lesson.id.as_str());
        api::save_lesson(db, &staff, id, &admin::lesson_payload(&lesson)).await
    }
    .await;
    match result {
        Ok(_) => see_other("/admin?notice=saved"),
        Err(error) if error.status == StatusCode::UNAUTHORIZED => see_other("/admin/login"),
        Err(error) => {
            render_admin(
                &state,
                &headers,
                error.status,
                AdminMessage {
                    error: Some(&error.message()),
                    notice: None,
                    editing: Some(lesson),
                },
                None,
            )
            .await
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn quantity_defaults() {
        assert_eq!(default_quantity(25_000.0, 67_000.0, "BTC"), Some(0.0186));
        assert_eq!(default_quantity(25_000.0, 1900.0, "ETH"), Some(0.657));
        assert_eq!(default_quantity(25_000.0, 76.0, "SOL"), Some(16.44));
        assert_eq!(default_quantity(0.0, 76.0, "SOL"), Some(0.01));
        assert_eq!(default_quantity(10.0, 0.0, "SOL"), None);
    }

    #[test]
    fn parses_forms() {
        let form = parse_form(b"username=edu&password=a%20b&q%3Aq1=o2");
        assert_eq!(form["password"], "a b");
        assert_eq!(form["q:q1"], "o2");
    }
}
