//! Общая обвязка интеграционных тестов: имитация Supabase (PostgREST) в памяти
//! и помощник для запросов к приложению без сети.
#![allow(dead_code)]

use axum::{
    body::{Body, Bytes},
    extract::{Path, Query, State},
    http::{HeaderMap, Method, Request, StatusCode},
    response::{IntoResponse, Response},
    routing::{any, post},
    Json, Router,
};
use http_body_util::BodyExt;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    collections::HashMap,
    sync::{Arc, Mutex},
};
use tower::ServiceExt;
use trademind::{app, config::Config, db::Db, AppState};

pub fn digest(value: &str) -> String {
    hex::encode(Sha256::digest(value.as_bytes()))
}

pub const DEMO_ID: &str = "00000000-0000-4000-8000-000000000001";
pub const ADMIN_ID: &str = "00000000-0000-4000-8000-0000000000a1";
pub const MOD_ID: &str = "00000000-0000-4000-8000-0000000000b2";
pub const LESSON_ID: &str = "00000000-0000-4000-8000-00000000c0de";
pub const STAFF_PASSWORD: &str = "Модератор-пароль-2026!";

#[derive(Default)]
pub struct Live {
    pub session_id: String,
    pub prices: Vec<f64>,
    pub volumes: Vec<f64>,
    pub tick: usize,
    pub candle_ticks: i64,
    pub paused: bool,
    pub completed: bool,
}

/// Состояние имитируемой базы.
#[derive(Default)]
pub struct MockDb {
    pub users: Vec<Value>,
    pub passwords: HashMap<String, String>,
    pub sessions: HashMap<String, String>,
    pub staff: Vec<Value>,
    pub staff_sessions: Vec<Value>,
    pub lessons: Vec<Value>,
    pub progress: Vec<Value>,
    pub live: HashMap<String, Live>,
    pub trades: Vec<Value>,
    pub guard: HashMap<String, u32>,
    /// Принудительные ошибки: имя RPC или таблицы → (HTTP-статус, code, message).
    pub fail: HashMap<String, (u16, String, String)>,
    pub calls: Vec<String>,
    pub renew: bool,
    pub counter: u64,
}

impl MockDb {
    fn next_id(&mut self) -> String {
        self.counter += 1;
        format!("00000000-0000-4000-9000-{:012}", self.counter)
    }

    fn user_by_token(&self, token_hash: &str) -> Option<Value> {
        let id = self.sessions.get(token_hash)?;
        self.users.iter().find(|u| u["id"] == id.as_str()).cloned()
    }

    fn public_user(user: &Value) -> Value {
        json!({ "id": user["id"], "username": user["username"], "role": user["role"], "balance": user["balance"] })
    }

    fn live_state(&self, user_id: &str, scenario: &str) -> Value {
        let live = &self.live[&format!("{user_id}:{scenario}")];
        let ticks = live.candle_ticks.max(1) as usize;
        let price = live.prices[live.tick];
        let closed = live.tick / ticks;
        let candle = |i: usize| {
            let slice = &live.prices[i * ticks..((i + 1) * ticks).min(live.tick + 1)];
            json!({
                "time": format!("00:{:02}:{:02}", (i * ticks) / 60, (i * ticks) % 60),
                "open": slice[0], "close": slice[slice.len() - 1],
                "high": slice.iter().cloned().fold(f64::MIN, f64::max), "low": slice.iter().cloned().fold(f64::MAX, f64::min),
                "volume": live.volumes[i * ticks],
            })
        };
        let user = self.users.iter().find(|u| u["id"] == user_id).unwrap();
        let mut trades: Vec<Value> = self
            .trades
            .iter()
            .filter(|t| t["user_id"] == user_id && t["scenario_id"] == scenario)
            .cloned()
            .collect();
        trades.reverse();
        json!({
            "scenario_id": scenario,
            "session_id": live.session_id,
            "candles": (0..closed).map(candle).collect::<Vec<_>>(),
            "forming_candle": candle(closed),
            "current_price": price,
            "current_tick": live.tick,
            "total_ticks": live.prices.len(),
            "candle_index": closed,
            "total_candles": live.prices.len() / ticks,
            "candle_ticks": live.candle_ticks,
            "paused": live.paused,
            "status": if live.completed { "completed" } else { "active" },
            "snapshot_at": format!("2026-12-09T07:{:02}:{:02}.000Z", (live.tick / 60) % 60, live.tick % 60),
            "balance": user["balance"],
            "trades": trades,
        })
    }
}

pub type Shared = Arc<Mutex<MockDb>>;

fn err(status: u16, code: &str, message: &str) -> Response {
    (
        StatusCode::from_u16(status).unwrap(),
        Json(json!({ "code": code, "message": message, "details": null, "hint": null })),
    )
        .into_response()
}

/// Статус 200 означает «вернуть `message` как JSON-ответ» (подмена результата).
fn injected(db: &MockDb, key: &str) -> Option<Response> {
    db.fail.get(key).map(|(status, code, message)| {
        if *status == 200 {
            Json(serde_json::from_str::<Value>(message).unwrap()).into_response()
        } else {
            err(*status, code, message)
        }
    })
}

async fn rpc(
    State(shared): State<Shared>,
    Path(name): Path<String>,
    Json(args): Json<Value>,
) -> Response {
    let mut db = shared.lock().unwrap();
    db.calls.push(format!("rpc:{name}"));
    if let Some(response) = injected(&db, &name) {
        return response;
    }
    let s = |key: &str| args[key].as_str().unwrap_or_default().to_owned();
    match name.as_str() {
        "login_app_session" => {
            let user = db.users.iter().find(|u| u["username"] == s("p_username").as_str()).cloned();
            match user {
                Some(user) if db.passwords.get(&s("p_username")) == Some(&s("p_password")) => {
                    db.sessions.insert(s("p_token_hash"), user["id"].as_str().unwrap().into());
                    Json(json!({ "user": MockDb::public_user(&user) })).into_response()
                }
                _ => Json(json!({ "error": "Неверный логин или пароль.", "status": 401 })).into_response(),
            }
        }
        "get_app_session" => match db.user_by_token(&s("p_token_hash")) {
            Some(user) => Json(json!({ "user": MockDb::public_user(&user), "session_renewed": args["p_renew"] == true && db.renew })).into_response(),
            None => Json(json!({ "user": null })).into_response(),
        },
        "logout_app_sessions" => {
            if let Some(hash) = args["p_app_token_hash"].as_str() {
                db.sessions.remove(hash);
            }
            if let Some(hash) = args["p_staff_token_hash"].as_str() {
                db.staff_sessions.retain(|row| row["token_hash"] != hash);
            }
            Json(Value::Null).into_response()
        }
        "get_authenticated_live_state" => live(&mut db, &args),
        "create_app_user" => {
            let username = s("p_username");
            if db.users.iter().any(|u| u["username"] == username.as_str()) {
                return err(409, "23505", "duplicate key value violates unique constraint");
            }
            let id = db.next_id();
            let user = json!({ "id": id, "username": username, "role": s("p_role"), "balance": args["p_balance"], "created_at": "2026-12-09T00:00:00Z", "updated_at": "2026-12-09T00:00:00Z" });
            db.passwords.insert(username, s("p_password"));
            db.users.push(user.clone());
            Json(json!([MockDb::public_user(&user)])).into_response()
        }
        "update_app_user" => {
            let id = s("p_user_id");
            let Some(index) = db.users.iter().position(|u| u["id"] == id.as_str()) else {
                return err(404, "P0002", "Пользователь не найден.");
            };
            if let Some(name) = args["p_username"].as_str() {
                if db.users.iter().any(|u| u["username"] == name && u["id"] != id.as_str()) {
                    return err(409, "23505", "duplicate");
                }
                db.users[index]["username"] = json!(name);
            }
            if !args["p_balance"].is_null() {
                db.users[index]["balance"] = args["p_balance"].clone();
            }
            if let Some(role) = args["p_role"].as_str() {
                db.users[index]["role"] = json!(role);
            }
            if let Some(password) = args["p_password"].as_str() {
                let name = db.users[index]["username"].as_str().unwrap().to_owned();
                db.passwords.insert(name, password.into());
            }
            Json(json!([MockDb::public_user(&db.users[index])])).into_response()
        }
        "reset_demo_account" => {
            let id = s("p_user_id");
            if let Some(user) = db.users.iter_mut().find(|u| u["id"] == id.as_str()) {
                user["balance"] = args["p_balance"].clone();
            }
            db.trades.retain(|t| t["user_id"] != id.as_str());
            // PostgREST отдаёт numeric строкой — проверяем, что клиент это переварит.
            Json(json!(args["p_balance"].as_f64().unwrap().to_string())).into_response()
        }
        "staff_login_guard" => {
            let count = db.guard.entry(s("p_key_hash")).or_insert(0);
            *count += 1;
            Json(json!(*count <= 5)).into_response()
        }
        "create_staff_session" => {
            let id = s("p_staff_id");
            let valid = db.staff.iter().any(|a| a["id"] == id.as_str() && a["password_hash"] == s("p_password_hash").as_str() && a["disabled"] == false);
            if valid {
                db.staff_sessions.push(json!({ "token_hash": s("p_token_hash"), "staff_id": id, "expires_at": "2999-01-01T00:00:00Z" }));
            }
            Json(json!(valid)).into_response()
        }
        "change_staff_password" => {
            let token = s("p_token_hash");
            let Some(staff_id) = db.staff_sessions.iter().find(|r| r["token_hash"] == token.as_str()).map(|r| r["staff_id"].clone()) else {
                return Json(json!(false)).into_response();
            };
            let Some(account) = db.staff.iter_mut().find(|a| a["id"] == staff_id && a["password_hash"] == s("p_expected_hash").as_str()) else {
                return Json(json!(false)).into_response();
            };
            account["password_hash"] = json!(s("p_new_hash"));
            db.staff_sessions.retain(|r| r["staff_id"] != staff_id);
            Json(json!(true)).into_response()
        }
        "submit_course_quiz" => {
            let id = s("p_lesson_id");
            let Some(lesson) = db.lessons.iter().find(|l| l["id"] == id.as_str() && l["published"] == true).cloned() else {
                return err(404, "P0002", "Урок не найден.");
            };
            if lesson["version"] != args["p_version"] {
                return err(409, "P0409", "Урок обновился. Обновите страницу.");
            }
            let answers = args["p_answers"].as_array().cloned().unwrap_or_default();
            let quiz = lesson["quiz"].as_array().unwrap();
            if answers.len() != quiz.len() {
                return err(400, "22023", "Ответьте на все вопросы.");
            }
            let feedback: Vec<Value> = quiz
                .iter()
                .map(|q| {
                    let chosen = answers.iter().find(|a| a["question_id"] == q["id"]).map(|a| a["option_id"].clone());
                    json!({ "question_id": q["id"], "correct": chosen.as_ref() == Some(&q["correct_option_id"]), "correct_option_id": q["correct_option_id"], "explanation": q["explanation"] })
                })
                .collect();
            let score = feedback.iter().filter(|f| f["correct"] == true).count();
            let total = feedback.len();
            let hash = s("p_learner_hash");
            db.progress.retain(|p| !(p["learner_hash"] == hash.as_str() && p["lesson_id"] == id.as_str()));
            db.progress.push(json!({ "learner_hash": hash, "lesson_id": id, "read_at": "2026-12-09T00:00:00Z", "score": score, "total": total, "passed": score == total, "lesson_version": lesson["version"] }));
            Json(json!({ "score": score, "total": total, "passed": score == total, "feedback": feedback })).into_response()
        }
        other => err(404, "PGRST202", &format!("Could not find the function public.{other}")),
    }
}

fn live(db: &mut MockDb, args: &Value) -> Response {
    let Some(user) = db.user_by_token(args["p_token_hash"].as_str().unwrap_or_default()) else {
        return err(401, "P0401", "Требуется вход в систему.");
    };
    let user_id = user["id"].as_str().unwrap().to_owned();
    let scenario = args["p_scenario_id"].as_str().unwrap().to_owned();
    let key = format!("{user_id}:{scenario}");
    let action = args["p_action"].as_str().unwrap_or("get").to_owned();
    let session = args["p_session_id"].as_str();
    let fresh_path = || {
        let prices: Vec<f64> = serde_json::from_value(args["p_prices"].clone()).unwrap();
        let volumes: Vec<f64> = serde_json::from_value(args["p_volumes"].clone()).unwrap();
        assert_eq!(
            prices.len(),
            1800,
            "сервер должен передать путь из 1800 тиков"
        );
        (prices, volumes)
    };
    match (session, db.live.contains_key(&key)) {
        (None, false) => {
            let (prices, volumes) = fresh_path();
            let session_id = db.next_id();
            db.live.insert(
                key.clone(),
                Live {
                    session_id,
                    prices,
                    volumes,
                    tick: 31,
                    candle_ticks: 15,
                    ..Default::default()
                },
            );
        }
        (None, true) => {
            assert!(
                args["p_prices"].is_array(),
                "новый путь передаётся при каждом запросе без сеанса"
            );
        }
        (Some(id), true) if db.live[&key].session_id == id => {}
        _ => return err(409, "P0002", "Сеанс не найден. Требуется новый путь."),
    }
    let advance = !db.live[&key].paused && action == "get";
    let mut new_trade = None;
    {
        let live = db.live.get_mut(&key).unwrap();
        if advance && !live.completed {
            live.tick = (live.tick + 1).min(live.prices.len() - 1);
            live.completed = live.tick == live.prices.len() - 1;
        }
    }
    let price = db.live[&key].prices[db.live[&key].tick];
    match action.as_str() {
        "pause" => db.live.get_mut(&key).unwrap().paused = true,
        "resume" => db.live.get_mut(&key).unwrap().paused = false,
        "speed" => {
            let ticks = args["p_candle_ticks"].as_f64().unwrap_or(0.0) as i64;
            if ![1, 3, 5, 15].contains(&ticks) {
                return err(400, "22023", "Недопустимая длительность свечи.");
            }
            db.live.get_mut(&key).unwrap().candle_ticks = ticks;
        }
        "restart" => {
            let (prices, volumes) = fresh_path();
            let session_id = db.next_id();
            for trade in db
                .trades
                .iter_mut()
                .filter(|t| t["user_id"] == user_id.as_str() && t["status"] == "open")
            {
                trade["status"] = json!("cancelled");
            }
            db.live.insert(
                key.clone(),
                Live {
                    session_id,
                    prices,
                    volumes,
                    tick: 31,
                    candle_ticks: 15,
                    ..Default::default()
                },
            );
        }
        "buy" | "sell" => {
            let quantity = args["p_quantity"].as_f64().unwrap();
            let balance = trademind::db::num(&user["balance"]);
            if quantity * price > balance {
                return err(
                    409,
                    "P0409",
                    &format!(
                        "Недостаточно средств: нужно ${:.2}, доступно ${balance:.2}.",
                        quantity * price
                    ),
                );
            }
            let stop = args["p_stop"].as_f64();
            let risk = stop
                .map(|s| ((price - s).abs() * quantity) / balance * 100.0)
                .unwrap_or(100.0);
            let id = db.next_id();
            let trade = json!({
                "id": id, "user_id": user_id, "scenario_id": scenario, "asset_symbol": args["p_asset"], "side": action,
                "entry_price": price.to_string(), "quantity": quantity, "stop_loss": stop, "risk_percent": format!("{risk:.4}"),
                "status": "open", "exit_price": null, "realized_pnl": null, "created_at": chrono::Utc::now().to_rfc3339(), "closed_at": null
            });
            db.trades.push(trade.clone());
            let user = db
                .users
                .iter_mut()
                .find(|u| u["id"] == user_id.as_str())
                .unwrap();
            user["balance"] = json!(balance - quantity * price);
            new_trade = Some(trade);
        }
        "close" => {
            let id = args["p_trade_id"].as_str().unwrap();
            let Some(trade) = db
                .trades
                .iter_mut()
                .find(|t| t["id"] == id && t["user_id"] == user_id.as_str())
            else {
                return err(400, "P0002", "Сделка не найдена.");
            };
            if trade["status"] != "open" {
                return err(409, "P0409", "Сделка уже закрыта.");
            }
            let entry: f64 = trade["entry_price"].as_str().unwrap().parse().unwrap();
            let quantity = trade["quantity"].as_f64().unwrap();
            let pnl = if trade["side"] == "buy" {
                (price - entry) * quantity
            } else {
                (entry - price) * quantity
            };
            trade["status"] = json!("closed");
            trade["exit_price"] = json!(price);
            trade["realized_pnl"] = json!(pnl);
            let user = db
                .users
                .iter_mut()
                .find(|u| u["id"] == user_id.as_str())
                .unwrap();
            user["balance"] = json!(trademind::db::num(&user["balance"]) + entry * quantity + pnl);
        }
        _ => {}
    }
    let mut state = db.live_state(&user_id, &scenario);
    if let Some(trade) = new_trade {
        state["trade"] = trade;
    }
    state["session_renewed"] = json!(db.renew);
    Json(state).into_response()
}

/// Разбор фильтров PostgREST вида `col=eq.value`.
fn matches(row: &Value, filters: &[(String, String)]) -> bool {
    filters.iter().all(|(column, condition)| {
        let (op, value) = condition.split_once('.').unwrap();
        let actual = match &row[column] {
            Value::String(s) => s.clone(),
            Value::Null => "null".into(),
            other => other.to_string(),
        };
        match op {
            "eq" => actual == value,
            "gt" => actual.as_str() > value,
            _ => panic!("неподдерживаемый фильтр {op}"),
        }
    })
}

fn project(row: &Value, select: Option<&str>) -> Value {
    let Some(select) = select else {
        return row.clone();
    };
    if select.contains('(') {
        return row.clone();
    }
    let mut out = serde_json::Map::new();
    for column in select.split(',') {
        out.insert(column.into(), row[column].clone());
    }
    Value::Object(out)
}

async fn table(
    State(shared): State<Shared>,
    method: Method,
    Path(name): Path<String>,
    Query(query): Query<Vec<(String, String)>>,
    headers: HeaderMap,
    body: Bytes,
) -> Response {
    let mut db = shared.lock().unwrap();
    db.calls.push(format!("{method}:{name}"));
    if let Some(response) = injected(&db, &name) {
        return response;
    }
    assert!(
        headers.get("apikey").is_some() && headers.get("authorization").is_some(),
        "ключ должен передаваться"
    );
    let select = query
        .iter()
        .find(|(k, _)| k == "select")
        .map(|(_, v)| v.clone());
    let filters: Vec<(String, String)> = query
        .iter()
        .filter(|(k, _)| !["select", "order", "on_conflict"].contains(&k.as_str()))
        .cloned()
        .collect();
    let body: Value = if body.is_empty() {
        Value::Null
    } else {
        serde_json::from_slice(&body).unwrap()
    };
    let rows: &mut Vec<Value> = match name.as_str() {
        "app_users" => &mut db.users,
        "staff_accounts" => &mut db.staff,
        "staff_sessions" => &mut db.staff_sessions,
        "course_lessons" => &mut db.lessons,
        "course_progress" => &mut db.progress,
        _ => return err(404, "42P01", "relation does not exist"),
    };
    match method {
        Method::GET if name == "staff_sessions" => {
            let found: Vec<Value> = rows
                .iter()
                .filter(|r| matches(r, &filters))
                .cloned()
                .collect();
            let joined: Vec<Value> = found
                .iter()
                .filter_map(|s| {
                    db.staff
                        .iter()
                        .find(|a| a["id"] == s["staff_id"])
                        .map(|a| json!({ "staff_accounts": a }))
                })
                .collect();
            Json(joined).into_response()
        }
        Method::GET => {
            let mut found: Vec<Value> = rows
                .iter()
                .filter(|r| matches(r, &filters))
                .map(|r| project(r, select.as_deref()))
                .collect();
            if name == "course_lessons" {
                found.sort_by_key(|r| {
                    (
                        r["position"].as_i64(),
                        r["slug"].as_str().map(str::to_owned),
                    )
                });
            }
            Json(found).into_response()
        }
        Method::POST => {
            let ignore = headers
                .get("prefer")
                .and_then(|p| p.to_str().ok())
                .is_some_and(|p| p.contains("ignore-duplicates"));
            let mut row = body.clone();
            let duplicate = match name.as_str() {
                "staff_accounts" => rows.iter().any(|r| r["username"] == row["username"]),
                "course_lessons" => rows.iter().any(|r| r["slug"] == row["slug"]),
                "course_progress" => rows.iter().any(|r| {
                    r["learner_hash"] == row["learner_hash"] && r["lesson_id"] == row["lesson_id"]
                }),
                _ => false,
            };
            if duplicate && ignore {
                return StatusCode::CREATED.into_response();
            }
            if duplicate {
                return err(
                    409,
                    "23505",
                    "duplicate key value violates unique constraint",
                );
            }
            if row["id"].is_null() {
                let id = db.next_id();
                row["id"] = json!(id);
                let rows: &mut Vec<Value> = match name.as_str() {
                    "staff_accounts" => &mut db.staff,
                    "course_lessons" => &mut db.lessons,
                    _ => &mut db.progress,
                };
                if name == "staff_accounts" {
                    row["disabled"] = json!(false);
                }
                if name == "course_lessons" {
                    row["version"] = json!(1);
                }
                rows.push(row.clone());
            } else {
                rows.push(row.clone());
            }
            Json(json!([project(&row, select.as_deref())])).into_response()
        }
        Method::PATCH => {
            let mut changed = Vec::new();
            for row in rows.iter_mut().filter(|r| matches(r, &filters)) {
                for (key, value) in body.as_object().unwrap() {
                    row[key] = value.clone();
                }
                changed.push(project(row, select.as_deref()));
            }
            Json(changed).into_response()
        }
        Method::DELETE => {
            let removed: Vec<Value> = rows
                .iter()
                .filter(|r| matches(r, &filters))
                .map(|r| project(r, select.as_deref()))
                .collect();
            rows.retain(|r| !matches(r, &filters));
            Json(removed).into_response()
        }
        _ => err(405, "", "method not allowed"),
    }
}

pub fn sample_lesson(id: &str, slug: &str, position: i64, published: bool) -> Value {
    let material = |lang: &str| {
        json!({
            "title": format!("{slug} {lang}"), "description": "Описание урока", "goal": "Цель урока",
            "sections": [{ "title": "Раздел", "paragraphs": ["Абзац"], "points": ["Пункт"] }],
            "example": "Пример", "exercise": ["Шаг 1"],
            "sources": [{ "title": "Источник", "href": "https://example.com" }]
        })
    };
    let options: Vec<Value> = (1..=4).map(|i| json!({ "id": format!("o{i}"), "text": { "ru": format!("Вариант {i}"), "en": format!("Option {i}") } })).collect();
    json!({
        "id": id, "slug": slug, "position": position, "duration_minutes": 8, "published": published, "version": 1,
        "content": { "ru": material("ru"), "en": material("en") },
        "quiz": [
            { "id": "q1", "prompt": { "ru": "Вопрос 1", "en": "Question 1" }, "options": options, "correct_option_id": "o2", "explanation": { "ru": "Потому что", "en": "Because" } },
            { "id": "q2", "prompt": { "ru": "Вопрос 2", "en": "Question 2" }, "options": options, "correct_option_id": "o1", "explanation": { "ru": "Так", "en": "So" } }
        ]
    })
}

pub fn seeded() -> MockDb {
    let mut db = MockDb::default();
    db.users.push(json!({ "id": DEMO_ID, "username": "edu", "role": "user", "balance": "25000.00", "created_at": "2026-12-01T00:00:00Z", "updated_at": "2026-12-01T00:00:00Z" }));
    db.passwords.insert("edu".into(), "123".into());
    let reference: Value =
        serde_json::from_str(include_str!("../fixtures/node-reference.json")).unwrap();
    let hash = reference["staff_hash"].as_str().unwrap();
    db.staff.push(json!({ "id": ADMIN_ID, "username": "admin", "role": "admin", "password_hash": hash, "disabled": false, "created_at": "2026-12-01T00:00:00Z" }));
    db.staff.push(json!({ "id": MOD_ID, "username": "moder", "role": "moderator", "password_hash": hash, "disabled": false, "created_at": "2026-12-02T00:00:00Z" }));
    db.lessons
        .push(sample_lesson(LESSON_ID, "risk-basics", 1, true));
    db.lessons.push(sample_lesson(
        "00000000-0000-4000-8000-00000000d00d",
        "draft",
        2,
        false,
    ));
    db
}

/// Запущенная имитация Supabase и приложение поверх неё.
pub struct TestApp {
    pub mock: Shared,
    pub app: Router,
    pub cookies: HashMap<String, String>,
    pub host: String,
}

pub struct Reply {
    pub status: StatusCode,
    pub headers: HeaderMap,
    pub text: String,
}

impl Reply {
    pub fn json(&self) -> Value {
        serde_json::from_str(&self.text).unwrap_or_else(|_| panic!("ожидался JSON: {}", self.text))
    }
    pub fn location(&self) -> &str {
        self.headers
            .get("location")
            .map(|v| v.to_str().unwrap())
            .unwrap_or_default()
    }
    pub fn set_cookies(&self) -> Vec<String> {
        self.headers
            .get_all("set-cookie")
            .iter()
            .map(|v| v.to_str().unwrap().to_owned())
            .collect()
    }
}

pub async fn spawn_mock(db: MockDb) -> (Shared, String) {
    let shared: Shared = Arc::new(Mutex::new(db));
    let router = Router::new()
        .route("/rest/v1/rpc/{name}", post(rpc))
        .route("/rest/v1/{table}", any(table))
        .with_state(shared.clone());
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}", listener.local_addr().unwrap());
    tokio::spawn(async move { axum::serve(listener, router).await.unwrap() });
    (shared, url)
}

pub fn config() -> Config {
    Config {
        demo_username: "edu".into(),
        demo_balance_raw: "25000".into(),
        cron_secret: Some("cron-secret".into()),
    }
}

impl TestApp {
    pub async fn new() -> Self {
        Self::with(seeded()).await
    }

    pub async fn with(db: MockDb) -> Self {
        let (mock, url) = spawn_mock(db).await;
        let app = app(AppState {
            db: Some(Db::new(&url, "sb_secret_test")),
            config: config(),
        });
        Self {
            mock,
            app,
            cookies: HashMap::new(),
            host: "localhost:3000".into(),
        }
    }

    pub fn without_database() -> Self {
        let app = app(AppState {
            db: None,
            config: config(),
        });
        Self {
            mock: Arc::new(Mutex::new(MockDb::default())),
            app,
            cookies: HashMap::new(),
            host: "localhost:3000".into(),
        }
    }

    pub fn db(&self) -> std::sync::MutexGuard<'_, MockDb> {
        self.mock.lock().unwrap()
    }

    /// Запрос «из браузера на этом же сайте»: Origin совпадает с Host.
    pub async fn send(
        &mut self,
        method: &str,
        uri: &str,
        content_type: Option<&str>,
        body: impl Into<Body>,
        origin: Option<&str>,
    ) -> Reply {
        let mut request = Request::builder()
            .method(method)
            .uri(uri)
            .header("host", &self.host);
        if let Some(origin) = origin {
            request = request.header("origin", origin);
        }
        if let Some(content_type) = content_type {
            request = request.header("content-type", content_type);
        }
        if !self.cookies.is_empty() {
            let cookie = self
                .cookies
                .iter()
                .map(|(k, v)| format!("{k}={v}"))
                .collect::<Vec<_>>()
                .join("; ");
            request = request.header("cookie", cookie);
        }
        let response = self
            .app
            .clone()
            .oneshot(request.body(body.into()).unwrap())
            .await
            .unwrap();
        let (parts, body) = response.into_parts();
        for cookie in parts.headers.get_all("set-cookie") {
            let pair = cookie.to_str().unwrap().split(';').next().unwrap();
            let (name, value) = pair.split_once('=').unwrap();
            if value.is_empty() {
                self.cookies.remove(name);
            } else {
                self.cookies.insert(name.into(), value.into());
            }
        }
        let bytes = body.collect().await.unwrap().to_bytes();
        Reply {
            status: parts.status,
            headers: parts.headers,
            text: String::from_utf8_lossy(&bytes).into_owned(),
        }
    }

    pub fn origin(&self) -> String {
        format!("http://{}", self.host)
    }

    pub async fn get(&mut self, uri: &str) -> Reply {
        self.send("GET", uri, None, Body::empty(), None).await
    }

    pub async fn json(&mut self, method: &str, uri: &str, body: Value) -> Reply {
        let origin = self.origin();
        self.send(
            method,
            uri,
            Some("application/json"),
            body.to_string(),
            Some(&origin),
        )
        .await
    }

    pub async fn json_cross_site(&mut self, method: &str, uri: &str, body: Value) -> Reply {
        self.send(
            method,
            uri,
            Some("application/json"),
            body.to_string(),
            Some("https://evil.example"),
        )
        .await
    }

    pub async fn raw(&mut self, method: &str, uri: &str, body: &str) -> Reply {
        let origin = self.origin();
        self.send(
            method,
            uri,
            Some("application/json"),
            body.to_owned(),
            Some(&origin),
        )
        .await
    }

    pub async fn form(&mut self, uri: &str, pairs: &[(&str, &str)]) -> Reply {
        let body: String = url::form_urlencoded::Serializer::new(String::new())
            .extend_pairs(pairs)
            .finish();
        let origin = self.origin();
        self.send(
            "POST",
            uri,
            Some("application/x-www-form-urlencoded"),
            body,
            Some(&origin),
        )
        .await
    }

    pub async fn login_user(&mut self) {
        let reply = self
            .json(
                "POST",
                "/api/auth/login",
                json!({ "username": "EDU", "password": "123" }),
            )
            .await;
        assert_eq!(reply.status, 200, "{}", reply.text);
    }

    pub async fn login_staff(&mut self, username: &str) {
        self.login_staff_with(username, STAFF_PASSWORD).await;
    }

    pub async fn login_staff_with(&mut self, username: &str, password: &str) {
        let reply = self
            .json(
                "POST",
                "/api/staff/login",
                json!({ "username": username, "password": password }),
            )
            .await;
        assert_eq!(reply.status, 200, "{}", reply.text);
    }

    pub fn fail(&self, key: &str, status: u16, code: &str, message: &str) {
        self.db()
            .fail
            .insert(key.into(), (status, code.into(), message.into()));
    }

    pub fn heal(&self, key: &str) {
        self.db().fail.remove(key);
    }
}
