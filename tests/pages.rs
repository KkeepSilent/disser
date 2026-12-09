//! Интеграционные тесты HTML-страниц, форм и фрагментов экрана симулятора.

mod common;

use common::*;
use serde_json::{json, Value};

#[tokio::test]
async fn static_assets_and_robots() {
    let mut app = TestApp::new().await;
    let css = app.get("/assets/app.css").await;
    assert_eq!(css.headers["content-type"], "text/css; charset=utf-8");
    assert!(css.text.contains(".panel"));
    assert!(app
        .get("/assets/app.js")
        .await
        .text
        .contains("/ui/simulator"));
    assert!(app.get("/assets/icon.svg").await.text.contains("<svg"));
    assert_eq!(
        app.get("/robots.txt").await.text,
        "User-Agent: *\nDisallow: /\n"
    );
}

#[tokio::test]
async fn not_found_page_in_both_languages() {
    let mut app = TestApp::new().await;
    let page = app.get("/nope").await;
    assert_eq!(page.status, 404);
    assert!(page.text.contains("Страница не найдена"));
    let switch = app.get("/lang?to=en&back=/nope").await;
    assert_eq!(switch.status, 303);
    assert_eq!(switch.location(), "/nope");
    assert!(switch.set_cookies()[0].starts_with("trademind_language=en"));
    let page = app.get("/nope").await;
    assert!(page.text.contains("Page not found"), "{}", page.text);
    assert!(page.text.contains(r#"<html lang="en">"#));
}

#[tokio::test]
async fn language_switch_rejects_open_redirects() {
    let mut app = TestApp::new().await;
    assert_eq!(
        app.get("/lang?to=ru&back=//evil.example").await.location(),
        "/"
    );
    assert_eq!(
        app.get("/lang?to=xx&back=https://evil.example")
            .await
            .location(),
        "/"
    );
    app.host = "trademind.example".into();
    assert!(app.get("/lang?to=en").await.set_cookies()[0].contains("; Secure"));
}

#[tokio::test]
async fn home_requires_login() {
    let mut app = TestApp::new().await;
    let home = app.get("/").await;
    assert_eq!(home.status, 303);
    assert_eq!(home.location(), "/login");
    let login = app.get("/login").await;
    assert_eq!(login.status, 200);
    assert!(login.text.contains("Вход в симулятор"));
    assert!(login.text.contains(r#"value="edu""#));
}

#[tokio::test]
async fn login_form_flow() {
    let mut app = TestApp::new().await;
    let wrong = app
        .form("/login", &[("username", "edu"), ("password", "bad")])
        .await;
    assert_eq!(wrong.status, 401);
    assert!(wrong.text.contains("Неверный логин или пароль."));
    let invalid = app
        .form("/login", &[("username", "e"), ("password", "1")])
        .await;
    assert_eq!(invalid.status, 400);
    let cross = app
        .send(
            "POST",
            "/login",
            Some("application/x-www-form-urlencoded"),
            "username=edu&password=123",
            Some("https://evil.example"),
        )
        .await;
    assert_eq!(cross.status, 403);

    let ok = app
        .form("/login", &[("username", "edu"), ("password", "123")])
        .await;
    assert_eq!(ok.status, 303);
    assert_eq!(ok.location(), "/");
    assert_eq!(app.get("/login").await.location(), "/", "уже вошёл");

    let home = app.get("/?scenario=panic-selloff").await;
    assert_eq!(home.status, 200);
    assert!(home.text.contains("Паническая распродажа"));
    assert!(home.text.contains(r#"data-scenario="panic-selloff""#));
    assert!(home.text.contains(r#"step="0.001""#));
    assert!(home.text.contains("$25\u{a0}000,00"));
    assert!(app
        .get("/?scenario=false-breakout")
        .await
        .text
        .contains(r#"step="0.01""#));

    let out = app.form("/logout", &[]).await;
    assert_eq!(out.location(), "/login");
    assert_eq!(app.get("/").await.location(), "/login");
    let cross = app
        .send("POST", "/logout", None, "", Some("https://evil.example"))
        .await;
    assert_eq!(cross.status, 403);
}

#[tokio::test]
async fn login_form_database_failures() {
    let mut app = TestApp::new().await;
    app.fail("login_app_session", 500, "XX000", "boom");
    let reply = app
        .form("/login", &[("username", "edu"), ("password", "123")])
        .await;
    assert_eq!(reply.status, 500);
    assert!(reply.text.contains("boom"));
    let mut none = TestApp::without_database();
    assert_eq!(
        none.form("/login", &[("username", "edu"), ("password", "123")])
            .await
            .status,
        503
    );
    assert_eq!(none.get("/").await.status, 503);
    assert_eq!(none.get("/login").await.status, 200);
    assert_eq!(none.get("/admin/login").await.status, 200);
    assert_eq!(none.form("/logout", &[]).await.status, 503);
}

#[tokio::test]
async fn home_shows_staff_link_in_english() {
    let mut app = TestApp::new().await;
    app.login_user().await;
    app.login_staff("admin").await;
    app.cookies.insert("trademind_language".into(), "en".into());
    let page = app.get("/").await;
    assert!(page.text.contains("admin · Administrator"), "{}", page.text);
    assert!(
        page.text.contains("Rising market") || page.text.contains("Uptrend"),
        "{}",
        &page.text[..400]
    );
    assert!(page.text.contains(r#"step="0.0001""#));
    app.fail("get_app_session", 500, "XX000", "boom");
    let broken = app.get("/").await;
    assert_eq!(broken.status, 500);
    assert!(
        broken.text.contains("Could not load the page")
            || broken.text.contains("Не удалось загрузить страницу")
    );
}

async fn fragment(app: &mut TestApp, body: Value) -> Value {
    let reply = app.json("POST", "/ui/simulator", body).await;
    assert!(reply.status.is_success(), "{}", reply.text);
    reply.json()
}

#[tokio::test]
async fn simulator_fragments_cover_every_action() {
    let mut app = TestApp::new().await;
    let unauth = app
        .json(
            "POST",
            "/ui/simulator",
            json!({ "scenario_id": "uptrend-basics" }),
        )
        .await;
    assert_eq!(unauth.status, 401);
    app.login_user().await;

    assert_eq!(app.raw("POST", "/ui/simulator", "nope").await.status, 400);
    let unknown = app
        .json(
            "POST",
            "/ui/simulator",
            json!({ "action": "fly", "scenario_id": "uptrend-basics" }),
        )
        .await;
    assert_eq!(unknown.json()["error"], "Неизвестное действие.");

    let state = fragment(&mut app, json!({ "scenario_id": "uptrend-basics" })).await;
    let session = state["session_id"].as_str().unwrap().to_owned();
    let price = state["current_price"].as_f64().unwrap();
    assert_eq!(state["balance_text"], "$25\u{a0}000,00");
    assert!(state["default_quantity"].as_f64().unwrap() > 0.0);
    assert!(state["html"]["chart"].as_str().unwrap().contains("<svg"));
    assert!(state["html"]["status"].as_str().unwrap().contains("● Live"));
    assert!(state["html"]["journal"]
        .as_str()
        .unwrap()
        .contains("Сделок в этом сценарии пока нет."));
    assert!(state["stop_examples"]
        .as_str()
        .unwrap()
        .starts_with("Стоп Buy:"));

    let base = |action: &str| json!({ "action": action, "scenario_id": "uptrend-basics", "session_id": session });
    let mut buy = base("buy");
    buy["quantity"] = json!(0.1);
    buy["stop_loss"] = json!(price * 0.5);
    buy["expected_price"] = json!(price);
    let bought = fragment(&mut app, buy.clone()).await;
    assert_eq!(bought["notice"], "Сделка сохранена, баланс обновлён.");
    let mentor = bought["mentor_html"].as_str().unwrap();
    assert!(
        mentor.contains("Крупная позиция") && mentor.contains("Риск выше учебного лимита"),
        "{mentor}"
    );
    let journal = bought["html"]["journal"].as_str().unwrap();
    assert!(
        journal.contains("BUY · BTC")
            && journal.contains("Открыта")
            && journal.contains("data-close")
    );
    assert!(bought["html"]["chart"]
        .as_str()
        .unwrap()
        .contains("Вход BUY"));

    // Ещё 11 сделок → вторая страница журнала.
    buy["quantity"] = json!(0.01);
    buy["stop_loss"] = Value::Null;
    for _ in 0..11 {
        fragment(&mut app, buy.clone()).await;
    }
    let mut page2 = base("get");
    page2["page"] = json!(2);
    let second = fragment(&mut app, page2).await;
    assert!(
        second["html"]["journal"]
            .as_str()
            .unwrap()
            .contains("Страница 2 из 2"),
        "{}",
        second["html"]["journal"]
    );

    let trade_id = bought["html"]["journal"]
        .as_str()
        .unwrap()
        .split("data-close=\"")
        .nth(1)
        .unwrap()
        .split('"')
        .next()
        .unwrap()
        .to_owned();
    let mut close = base("close");
    close["trade_id"] = json!(trade_id);
    close["page"] = json!(2);
    let closed = fragment(&mut app, close).await;
    assert_eq!(
        closed["notice"],
        "Позиция закрыта, результат зачислен на баланс."
    );
    assert!(closed["html"]["journal"]
        .as_str()
        .unwrap()
        .contains("Закрыта"));

    let paused = fragment(&mut app, base("pause")).await;
    assert!(paused["html"]["status"]
        .as_str()
        .unwrap()
        .contains("● Пауза"));
    assert!(paused["html"]["status"]
        .as_str()
        .unwrap()
        .contains("Продолжить"));
    fragment(&mut app, base("resume")).await;
    let mut speed = base("speed");
    speed["candle_ticks"] = json!(3);
    let fast = fragment(&mut app, speed).await;
    assert!(fast["html"]["status"]
        .as_str()
        .unwrap()
        .contains(r#"<option value="3" selected>"#));

    let restarted = fragment(&mut app, base("restart")).await;
    assert_eq!(
        restarted["notice"],
        "Начат новый случайный путь. Старые позиции закрыты, история сохранена."
    );
    assert!(restarted["html"]["journal"]
        .as_str()
        .unwrap()
        .contains("Отменена"));

    let stale = app.json("POST", "/ui/simulator", base("get")).await;
    assert_eq!(stale.status, 409);
    assert_eq!(stale.json()["needs_initialization"], true);
}

#[tokio::test]
async fn simulator_in_english_and_completed_session() {
    let mut app = TestApp::new().await;
    app.login_user().await;
    app.cookies.insert("trademind_language".into(), "en".into());
    let state = fragment(&mut app, json!({ "scenario_id": "panic-selloff" })).await;
    assert_eq!(state["balance_text"], "$25,000.00");
    assert!(state["stop_examples"]
        .as_str()
        .unwrap()
        .starts_with("Stop Buy:"));
    {
        let mut db = app.db();
        let live = db.live.values_mut().next().unwrap();
        live.tick = live.prices.len() - 2;
    }
    let session = state["session_id"].as_str().unwrap();
    let done = fragment(
        &mut app,
        json!({ "scenario_id": "panic-selloff", "session_id": session }),
    )
    .await;
    assert_eq!(done["completed"], true);
    assert!(
        done["html"]["status"]
            .as_str()
            .unwrap()
            .contains("Session complete")
            || done["html"]["status"]
                .as_str()
                .unwrap()
                .contains("Сеанс завершён")
    );
    let error = app.json("POST", "/ui/simulator", json!({ "action": "buy", "scenario_id": "panic-selloff", "session_id": session, "quantity": 1e8, "expected_price": 1 })).await;
    assert!(
        error.json()["error"]
            .as_str()
            .unwrap()
            .starts_with("Insufficient funds"),
        "{}",
        error.text
    );
}

#[tokio::test]
async fn simulator_rejects_unknown_scenario_from_database() {
    let mut app = TestApp::new().await;
    app.login_user().await;
    app.fail(
        "get_authenticated_live_state",
        200,
        "",
        r#"{"scenario_id":"mystery","session_id":"x"}"#,
    );
    let reply = app
        .json(
            "POST",
            "/ui/simulator",
            json!({ "scenario_id": "uptrend-basics" }),
        )
        .await;
    assert_eq!(reply.status, 502);
    assert_eq!(reply.json()["error"], "Сервер не вернул состояние рынка.");
}

#[tokio::test]
async fn simulator_forwards_renewed_session_cookie() {
    let mut app = TestApp::new().await;
    app.login_user().await;
    app.db().renew = true;
    let reply = app
        .json(
            "POST",
            "/ui/simulator",
            json!({ "scenario_id": "uptrend-basics" }),
        )
        .await;
    assert!(reply
        .set_cookies()
        .iter()
        .any(|c| c.starts_with("trademind_user=")));
}

#[tokio::test]
async fn edge_stops_are_listed() {
    let mut app = TestApp::new().await;
    app.login_user().await;
    let state = fragment(&mut app, json!({ "scenario_id": "uptrend-basics" })).await;
    let session = state["session_id"].as_str().unwrap().to_owned();
    let price = state["current_price"].as_f64().unwrap();
    for stop in [price * 0.5, price * 0.6] {
        fragment(&mut app, json!({ "action": "buy", "scenario_id": "uptrend-basics", "session_id": session, "quantity": 0.01, "stop_loss": stop, "expected_price": price })).await;
    }
    for stop in [price * 1.5, price * 1.6] {
        fragment(&mut app, json!({ "action": "sell", "scenario_id": "uptrend-basics", "session_id": session, "quantity": 0.01, "stop_loss": stop, "expected_price": price })).await;
    }
    let view = fragment(
        &mut app,
        json!({ "scenario_id": "uptrend-basics", "session_id": session }),
    )
    .await;
    let status = view["html"]["status"].as_str().unwrap();
    assert!(status.contains("Стопы за пределами графика"));
    assert!(status.contains("↓ Стоп") && status.contains("↑ Стоп"));
    assert!(view["html"]["chart"].as_str().unwrap().contains("· +1"));
}

// ---------------- обучение ----------------

#[tokio::test]
async fn learning_page_and_quiz() {
    let mut app = TestApp::new().await;
    let page = app.get("/obuchenie").await;
    assert_eq!(page.status, 200);
    assert!(page.text.contains("risk-basics ru"));
    assert!(!page.text.contains("draft ru"), "черновик скрыт");
    assert!(
        !page.text.contains("Потому что"),
        "объяснения не раскрываются заранее"
    );
    assert!(page.text.contains("2 · Вопросы для самопроверки"));
    assert!(app.cookies.contains_key("trademind_learner"));

    let url = format!("/obuchenie/{LESSON_ID}/quiz");
    let result = app
        .form(&url, &[("version", "1"), ("q:q1", "o2"), ("q:q2", "o1")])
        .await;
    assert_eq!(result.status, 200);
    assert!(
        result.text.contains("Результат теста: 2/2. Тест пройден."),
        "{}",
        result.text
    );
    assert!(result.text.contains("Верно. Потому что"));
    assert!(result.text.contains("Пройти ещё раз"));

    let failed = app
        .form(&url, &[("version", "1"), ("q:q1", "o1"), ("q:q2", "o1")])
        .await;
    assert!(failed.text.contains("Неверно."));
    assert!(failed
        .text
        .contains("Повторите материал и попробуйте ещё раз."));

    let again = app.get("/obuchenie").await;
    assert!(again.text.contains("Результат теста: 1/2"));

    let stale = app
        .form(&url, &[("version", "7"), ("q:q1", "o2"), ("q:q2", "o1")])
        .await;
    assert!(
        stale.text.contains("Урок обновился"),
        "ошибка показывается у теста"
    );
    let cross = app
        .send(
            "POST",
            &url,
            Some("application/x-www-form-urlencoded"),
            "version=1",
            Some("https://evil.example"),
        )
        .await;
    assert_eq!(cross.status, 403);
}

#[tokio::test]
async fn learning_page_variants() {
    let mut app = TestApp::new().await;
    app.cookies.insert("trademind_language".into(), "en".into());
    app.login_staff("moder").await;
    let page = app.get("/obuchenie").await;
    assert!(page.text.contains("risk-basics en"));
    assert!(page.text.contains("moder · Moderator"));

    let mut empty = seeded();
    empty.lessons.clear();
    let mut app = TestApp::with(empty).await;
    assert!(app
        .get("/obuchenie")
        .await
        .text
        .contains("Уроки скоро появятся."));

    let mut app = TestApp::new().await;
    app.fail("course_lessons", 500, "XX000", "secret");
    let broken = app.get("/obuchenie").await;
    assert!(broken
        .text
        .contains("Не удалось выполнить запрос. Повторите позже."));
    assert!(!broken.text.contains("secret"));
}

// ---------------- кабинет управления ----------------

#[tokio::test]
async fn staff_pages_flow() {
    let mut app = TestApp::new().await;
    assert_eq!(app.get("/admin").await.location(), "/admin/login");
    assert!(app
        .get("/admin/login")
        .await
        .text
        .contains("Вход для администратора и модераторов."));

    let wrong = app
        .form(
            "/admin/login",
            &[("username", "admin"), ("password", "bad")],
        )
        .await;
    assert_eq!(wrong.status, 401);
    assert!(
        wrong.text.contains("Неверный логин или пароль.")
            && wrong.text.contains(r#"value="admin""#)
    );
    let ok = app
        .form(
            "/admin/login",
            &[("username", "admin"), ("password", STAFF_PASSWORD)],
        )
        .await;
    assert_eq!(ok.location(), "/admin");
    assert_eq!(app.get("/admin/login").await.location(), "/admin");

    let dashboard = app.get("/admin").await;
    assert!(dashboard.text.contains("admin · Администратор"));
    assert!(dashboard.text.contains("Управление модераторами"));
    assert!(dashboard.text.contains("moder · Активен"));
    assert!(dashboard.text.contains("risk-basics ru") && dashboard.text.contains("Черновик"));

    let created = app
        .form(
            "/admin/moderators",
            &[
                ("username", "helper"),
                ("password", "очень-надёжный-пароль"),
            ],
        )
        .await;
    assert_eq!(created.location(), "/admin?notice=moderator");
    assert!(app
        .get("/admin?notice=moderator")
        .await
        .text
        .contains("Модератор создан."));
    let weak = app
        .form(
            "/admin/moderators",
            &[("username", "helper2"), ("password", "short")],
        )
        .await;
    assert_eq!(weak.status, 400);
    assert!(weak.text.contains("Логин: 3–32 латинских символа."));

    let toggled = app
        .form(
            &format!("/admin/moderators/{MOD_ID}"),
            &[("disabled", "true")],
        )
        .await;
    assert_eq!(toggled.location(), "/admin?notice=updated");
    assert!(app
        .get("/admin?notice=updated")
        .await
        .text
        .contains("moder · Отключён"));
    let missing = app
        .form(
            "/admin/moderators/00000000-0000-4000-8000-ffffffffffff",
            &[("disabled", "true")],
        )
        .await;
    assert_eq!(missing.status, 404);

    let out = app.form("/admin/logout", &[]).await;
    assert_eq!(out.location(), "/admin/login");
    assert_eq!(app.get("/admin").await.location(), "/admin/login");
    let cross = app
        .send(
            "POST",
            "/admin/logout",
            None,
            "",
            Some("https://evil.example"),
        )
        .await;
    assert_eq!(cross.status, 403);
}

#[tokio::test]
async fn moderator_sees_limited_dashboard() {
    let mut app = TestApp::new().await;
    app.login_staff("moder").await;
    let page = app.get("/admin").await;
    assert!(page.text.contains("moder · Модератор"));
    assert!(!page.text.contains("Управление модераторами"));
    let denied = app
        .form("/admin/moderators", &[("username", "x"), ("password", "y")])
        .await;
    assert_eq!(denied.status, 403);
    assert!(denied.text.contains("Доступно только администратору."));
    let cross = app
        .send(
            "POST",
            "/admin/login",
            Some("application/x-www-form-urlencoded"),
            "username=a",
            Some("https://evil.example"),
        )
        .await;
    assert_eq!(cross.status, 403);
}

#[tokio::test]
async fn password_form() {
    let mut app = TestApp::new().await;
    let anonymous = app
        .form("/admin/password", &[("currentPassword", "x")])
        .await;
    assert_eq!(anonymous.location(), "/admin/login");
    app.login_staff("moder").await;
    let mismatch = app
        .form(
            "/admin/password",
            &[
                ("currentPassword", STAFF_PASSWORD),
                ("newPassword", "совсем-новый-пароль"),
                ("confirmPassword", "другой-новый-пароль"),
            ],
        )
        .await;
    assert_eq!(mismatch.status, 400);
    assert!(mismatch.text.contains("Пароли не совпадают."));
    let done = app
        .form(
            "/admin/password",
            &[
                ("currentPassword", STAFF_PASSWORD),
                ("newPassword", "совсем-новый-пароль"),
                ("confirmPassword", "совсем-новый-пароль"),
            ],
        )
        .await;
    assert_eq!(done.status, 200);
    assert!(done.text.contains("Пароль сохранён в базе."));
    assert!(!app.cookies.contains_key("trademind_staff"));
}

fn editor_form(lesson: &Value, op: &str) -> Vec<(String, String)> {
    let mut form = vec![
        (
            "id".to_string(),
            lesson["id"].as_str().unwrap_or_default().to_string(),
        ),
        ("version".into(), lesson["version"].to_string()),
        ("slug".into(), lesson["slug"].as_str().unwrap().into()),
        ("position".into(), lesson["position"].to_string()),
        (
            "duration_minutes".into(),
            lesson["duration_minutes"].to_string(),
        ),
        ("published".into(), "on".into()),
        ("op".into(), op.into()),
    ];
    for code in ["ru", "en"] {
        let m = &lesson["content"][code];
        for key in ["title", "description", "goal", "example"] {
            form.push((format!("{code}.{key}"), m[key].as_str().unwrap().into()));
        }
        form.push((
            format!("{code}.sections"),
            "## Раздел\n\nАбзац\n\n- Пункт".into(),
        ));
        form.push((format!("{code}.exercise"), "Шаг 1\nШаг 2".into()));
        form.push((
            format!("{code}.sources"),
            "Источник | https://example.com".into(),
        ));
    }
    for (n, q) in lesson["quiz"].as_array().unwrap().iter().enumerate() {
        form.push((format!("q.{n}.id"), q["id"].as_str().unwrap().into()));
        form.push((
            format!("q.{n}.prompt.ru"),
            q["prompt"]["ru"].as_str().unwrap().into(),
        ));
        form.push((
            format!("q.{n}.prompt.en"),
            q["prompt"]["en"].as_str().unwrap().into(),
        ));
        form.push((
            format!("q.{n}.correct"),
            q["correct_option_id"].as_str().unwrap().into(),
        ));
        form.push((format!("q.{n}.explanation.ru"), "Объяснение".into()));
        form.push((format!("q.{n}.explanation.en"), "Explanation".into()));
        for (m, o) in q["options"].as_array().unwrap().iter().enumerate() {
            form.push((
                format!("q.{n}.opt.{m}.id"),
                o["id"].as_str().unwrap().into(),
            ));
            form.push((
                format!("q.{n}.opt.{m}.ru"),
                o["text"]["ru"].as_str().unwrap().into(),
            ));
            form.push((
                format!("q.{n}.opt.{m}.en"),
                o["text"]["en"].as_str().unwrap().into(),
            ));
        }
    }
    form
}

async fn post_form(app: &mut TestApp, url: &str, form: &[(String, String)]) -> common::Reply {
    let pairs: Vec<(&str, &str)> = form.iter().map(|(k, v)| (k.as_str(), v.as_str())).collect();
    app.form(url, &pairs).await
}

#[tokio::test]
async fn lesson_editor_flow() {
    let mut app = TestApp::new().await;
    app.login_staff("moder").await;
    let new = app.get("/admin?edit=new").await;
    assert!(new.text.contains("Новый урок"));
    let edit = app.get(&format!("/admin?edit={LESSON_ID}")).await;
    assert!(edit.text.contains("Редактировать урок") && edit.text.contains("## Раздел"));
    assert!(!app
        .get("/admin?edit=missing")
        .await
        .text
        .contains("id=\"editor\""));

    let lesson = app.db().lessons[0].clone();
    let added = post_form(&mut app, "/admin/lessons", &editor_form(&lesson, "add")).await;
    assert_eq!(added.status, 200);
    assert!(added.text.contains("Вопрос 3"), "добавлен вопрос");
    let removed = post_form(
        &mut app,
        "/admin/lessons",
        &editor_form(&lesson, "remove:0"),
    )
    .await;
    assert!(
        removed.text.contains(r#"name="q.0.id" value="q2""#)
            && !removed.text.contains(r#"name="q.1.id""#)
    );

    let saved = post_form(&mut app, "/admin/lessons", &editor_form(&lesson, "save")).await;
    assert_eq!(saved.location(), "/admin?notice=saved", "{}", saved.text);
    assert_eq!(app.db().lessons[0]["version"], 2);
    assert_eq!(
        app.db().lessons[0]["content"]["ru"]["exercise"],
        json!(["Шаг 1", "Шаг 2"])
    );
    assert!(app
        .get("/admin?notice=saved")
        .await
        .text
        .contains("Урок сохранён."));

    let stale = post_form(&mut app, "/admin/lessons", &editor_form(&lesson, "save")).await;
    assert_eq!(stale.status, 409);
    assert!(
        stale.text.contains("Урок изменился. Обновите страницу.")
            && stale.text.contains("id=\"editor\"")
    );

    let mut fresh = lesson.clone();
    fresh["id"] = json!("");
    fresh["slug"] = json!("brand-new");
    let created = post_form(&mut app, "/admin/lessons", &editor_form(&fresh, "save")).await;
    assert_eq!(created.location(), "/admin?notice=saved");
    assert_eq!(app.db().lessons.len(), 3);

    let mut invalid = editor_form(&fresh, "save");
    invalid.retain(|(k, _)| k != "ru.title");
    let rejected = post_form(&mut app, "/admin/lessons", &invalid).await;
    assert_eq!(rejected.status, 400);
    assert!(rejected
        .text
        .contains("Заполните материал урока на русском и английском."));

    app.form("/admin/logout", &[]).await;
    let anonymous = post_form(&mut app, "/admin/lessons", &editor_form(&lesson, "save")).await;
    assert_eq!(anonymous.location(), "/admin/login");
}

#[tokio::test]
async fn admin_page_database_failure() {
    let mut app = TestApp::new().await;
    app.login_staff("admin").await;
    app.fail("course_lessons", 500, "XX000", "x");
    let page = app.get("/admin").await;
    assert_eq!(page.status, 500);
    assert!(page.text.contains("Не удалось загрузить страницу"));
}
