//! Интеграционные тесты JSON API против имитации Supabase.

mod common;

use common::*;
use serde_json::{json, Value};

// ---------------- вход пользователя ----------------

#[tokio::test]
async fn login_me_logout_flow() {
    let mut app = TestApp::new().await;
    assert_eq!(app.get("/api/auth/me").await.status, 401);

    let reply = app
        .json(
            "POST",
            "/api/auth/login",
            json!({ "username": " EDU ", "password": "123" }),
        )
        .await;
    assert_eq!(reply.status, 200);
    assert_eq!(reply.json()["user"]["username"], "edu");
    assert_eq!(reply.json()["user"]["balance"], 25000.0);
    let cookie = reply
        .set_cookies()
        .into_iter()
        .find(|c| c.starts_with("trademind_user="))
        .unwrap();
    assert!(
        cookie.contains("HttpOnly")
            && cookie.contains("SameSite=Lax")
            && cookie.contains("Max-Age=604800")
    );
    assert!(!cookie.contains("Secure"), "локально cookie без Secure");
    assert_eq!(reply.headers["cache-control"], "private, no-store");

    let me = app.get("/api/auth/me").await;
    assert_eq!(me.status, 200);
    assert_eq!(me.json()["user"]["id"], DEMO_ID);

    let out = app.json("POST", "/api/auth/logout", json!({})).await;
    assert_eq!(out.status, 200);
    assert_eq!(out.json(), json!({ "ok": true }));
    assert!(app.db().sessions.is_empty());
    assert_eq!(app.get("/api/auth/me").await.status, 401);
}

#[tokio::test]
async fn login_rejections() {
    let mut app = TestApp::new().await;
    let wrong = app
        .json(
            "POST",
            "/api/auth/login",
            json!({ "username": "edu", "password": "bad" }),
        )
        .await;
    assert_eq!(wrong.status, 401);
    assert_eq!(wrong.json()["error"], "Неверный логин или пароль.");

    for body in [
        json!({ "username": "e", "password": "1" }),
        json!({ "username": "edu", "password": "" }),
        json!({ "username": "edu", "password": "x".repeat(73) }),
    ] {
        let reply = app.json("POST", "/api/auth/login", body).await;
        assert_eq!(reply.status, 400);
        assert_eq!(
            reply.json()["error"],
            "Введите логин и пароль длиной до 72 байт."
        );
    }
    assert_eq!(
        app.raw("POST", "/api/auth/login", "{oops").await.json()["error"],
        "Некорректный JSON."
    );
    let cross = app
        .json_cross_site(
            "POST",
            "/api/auth/login",
            json!({ "username": "edu", "password": "123" }),
        )
        .await;
    assert_eq!(cross.status, 403);
    assert_eq!(cross.json()["error"], "Запрос с другого сайта запрещён.");
    assert_eq!(
        app.json_cross_site("POST", "/api/auth/logout", json!({}))
            .await
            .status,
        403
    );

    app.fail("login_app_session", 500, "XX000", "база недоступна");
    let broken = app
        .json(
            "POST",
            "/api/auth/login",
            json!({ "username": "edu", "password": "123" }),
        )
        .await;
    assert_eq!(broken.status, 500);
    assert_eq!(broken.json()["error"], "база недоступна");
}

#[tokio::test]
async fn secure_cookies_on_https_hosts() {
    let mut app = TestApp::new().await;
    app.host = "trademind.example".into();
    let reply = app
        .send(
            "POST",
            "/api/auth/login",
            Some("application/json"),
            json!({ "username": "edu", "password": "123" }).to_string(),
            Some("https://trademind.example"),
        )
        .await;
    assert_eq!(reply.status, 200);
    assert!(reply.set_cookies()[0].contains("; Secure"));
    // http-источник разрешён только локально.
    let insecure = app
        .send(
            "POST",
            "/api/auth/logout",
            Some("application/json"),
            "{}".to_string(),
            Some("http://trademind.example"),
        )
        .await;
    assert_eq!(insecure.status, 403);
}

#[tokio::test]
async fn session_renewal_sets_cookie() {
    let mut app = TestApp::new().await;
    app.login_user().await;
    app.db().renew = true;
    let me = app.get("/api/auth/me").await;
    assert!(me
        .set_cookies()
        .iter()
        .any(|c| c.starts_with("trademind_user=")));
    let live = app.get("/api/market/live?scenario_id=uptrend-basics").await;
    assert!(live
        .set_cookies()
        .iter()
        .any(|c| c.starts_with("trademind_user=")));
}

#[tokio::test]
async fn invalid_session_cookie_is_ignored() {
    let mut app = TestApp::new().await;
    app.cookies
        .insert("trademind_user".into(), "not-a-token".into());
    assert_eq!(app.get("/api/auth/me").await.status, 401);
    assert!(
        app.db().calls.is_empty(),
        "некорректный токен не уходит в базу"
    );
}

// ---------------- рынок и сделки ----------------

async fn start(app: &mut TestApp, scenario: &str) -> Value {
    let reply = app
        .get(&format!("/api/market/live?scenario_id={scenario}"))
        .await;
    assert_eq!(reply.status, 200, "{}", reply.text);
    assert_eq!(reply.headers["cache-control"], "no-store");
    reply.json()
}

#[tokio::test]
async fn market_requires_login_and_valid_input() {
    let mut app = TestApp::new().await;
    assert_eq!(
        app.get("/api/market/live?scenario_id=uptrend-basics")
            .await
            .status,
        401
    );
    app.login_user().await;
    let unknown = app.get("/api/market/live?scenario_id=nope").await;
    assert_eq!(
        (unknown.status.as_u16(), unknown.json()["error"].clone()),
        (400, json!("Сценарий не найден."))
    );

    let no_session = app
        .json(
            "POST",
            "/api/market/live",
            json!({ "action": "pause", "scenario_id": "uptrend-basics" }),
        )
        .await;
    assert_eq!(no_session.status, 409);
    assert_eq!(
        no_session.json()["error"],
        "Обновите экран: сеанс не найден."
    );

    let bad_action = app
        .json("POST", "/api/market/live", json!({ "action": "explode" }))
        .await;
    assert_eq!(bad_action.json()["error"], "Неизвестное действие.");
    let not_object = app
        .json("POST", "/api/trades", json!({ "side": "buy" }))
        .await;
    assert_eq!(not_object.status, 400);
    assert_eq!(
        app.raw("POST", "/api/trades", "[]").await.json()["error"],
        "Выберите Buy или Sell."
    );
    assert_eq!(
        app.raw("POST", "/api/simulations/restart", "[]")
            .await
            .json()["error"],
        "Некорректный запрос."
    );
    assert_eq!(
        app.raw("POST", "/api/market/live", "nope").await.status,
        400
    );
    assert_eq!(
        app.raw("POST", "/api/simulations/restart", "nope")
            .await
            .status,
        400
    );
    assert_eq!(
        app.raw("POST", "/api/trades/x/close", "nope").await.status,
        400
    );
}

#[tokio::test]
async fn full_trading_session() {
    let mut app = TestApp::new().await;
    app.login_user().await;
    let state = start(&mut app, "false-breakout").await;
    let session = state["session_id"].as_str().unwrap().to_owned();
    assert_eq!(state["scenario_id"], "false-breakout");
    assert!(
        state.get("session_renewed").is_none(),
        "служебное поле убирается"
    );
    let price = state["current_price"].as_f64().unwrap();

    // Повторный опрос с сеансом не генерирует новый путь.
    let again = app
        .get(&format!(
            "/api/trades?scenario_id=false-breakout&session_id={session}"
        ))
        .await
        .json();
    assert_eq!(again["session_id"], session);

    // Проверки ввода.
    for bad in [
        json!({ "quantity": 0 }),
        json!({ "quantity": 1, "expected_price": 0 }),
        json!({ "quantity": 1, "expected_price": price, "stop_loss": -1 }),
        json!({ "quantity": "abc", "expected_price": price }),
    ] {
        let mut body = json!({ "side": "buy", "scenario_id": "false-breakout", "session_id": session, "expected_price": price });
        for (k, v) in bad.as_object().unwrap() {
            body[k] = v.clone();
        }
        let reply = app.json("POST", "/api/trades", body).await;
        assert_eq!(reply.status, 400, "{}", reply.text);
        assert_eq!(
            reply.json()["error"],
            "Проверьте размер позиции, текущую цену и стоп-лосс."
        );
    }

    let buy = app.json("POST", "/api/trades", json!({ "side": "buy", "scenario_id": "false-breakout", "session_id": session, "quantity": 10, "stop_loss": price * 0.98, "expected_price": price })).await;
    assert_eq!(buy.status, 201, "{}", buy.text);
    let trade = buy.json()["trade"].clone();
    assert_eq!(trade["side"], "buy");
    assert_eq!(trade["asset_symbol"], "SOL");

    let sell = app.json("POST", "/api/trades", json!({ "side": "sell", "scenario_id": "false-breakout", "session_id": session, "quantity": "5", "stop_loss": "", "expected_price": price })).await;
    assert_eq!(sell.status, 201);
    assert!(sell.json()["trade"]["stop_loss"].is_null());

    let funds = app.json("POST", "/api/trades", json!({ "side": "buy", "scenario_id": "false-breakout", "session_id": session, "quantity": 1e8, "expected_price": price })).await;
    assert_eq!(funds.status, 409);
    assert!(funds.json()["error"]
        .as_str()
        .unwrap()
        .starts_with("Недостаточно средств"));

    let close_bad = app
        .json(
            "POST",
            "/api/trades/not-a-uuid/close",
            json!({ "scenario_id": "false-breakout", "session_id": session }),
        )
        .await;
    assert_eq!(close_bad.json()["error"], "Сделка не найдена.");
    let close = app
        .json(
            "POST",
            &format!("/api/trades/{}/close", trade["id"].as_str().unwrap()),
            json!({ "scenario_id": "false-breakout", "session_id": session }),
        )
        .await;
    assert_eq!(close.status, 200, "{}", close.text);
    let closed = close.json()["trades"]
        .as_array()
        .unwrap()
        .iter()
        .find(|t| t["id"] == trade["id"])
        .unwrap()
        .clone();
    assert_eq!(closed["status"], "closed");

    for (action, extra) in [
        ("pause", json!({})),
        ("resume", json!({})),
        ("speed", json!({ "candle_ticks": 5 })),
    ] {
        let mut body =
            json!({ "action": action, "scenario_id": "false-breakout", "session_id": session });
        for (k, v) in extra.as_object().unwrap() {
            body[k] = v.clone();
        }
        let reply = app.json("POST", "/api/market/live", body).await;
        assert_eq!(reply.status, 200, "{action}: {}", reply.text);
    }
    assert_eq!(app.db().live.values().next().unwrap().candle_ticks, 5);
    let bad_speed = app.json("POST", "/api/market/live", json!({ "action": "speed", "candle_ticks": 7, "scenario_id": "false-breakout", "session_id": session })).await;
    assert_eq!(bad_speed.status, 400);

    let restart = app
        .json(
            "POST",
            "/api/simulations/restart",
            json!({ "scenario_id": "false-breakout", "session_id": session }),
        )
        .await;
    assert_eq!(restart.status, 200);
    assert_ne!(restart.json()["session_id"], session);

    let stale = app
        .get(&format!(
            "/api/market/live?scenario_id=false-breakout&session_id={session}"
        ))
        .await;
    assert_eq!(stale.status, 409);
    assert_eq!(stale.json()["needs_initialization"], true);

    let cross = app
        .json_cross_site(
            "POST",
            "/api/market/live",
            json!({ "action": "pause", "scenario_id": "false-breakout", "session_id": session }),
        )
        .await;
    assert_eq!(cross.status, 403);
}

#[tokio::test]
async fn market_maps_database_errors() {
    let mut app = TestApp::new().await;
    app.login_user().await;
    for (code, message, status) in [
        ("P0401", "x", 401),
        ("40001", "serialization", 409),
        ("XX000", "Недостаточно средств", 409),
        ("22000", "other", 400),
    ] {
        app.fail("get_authenticated_live_state", 400, code, message);
        let reply = app.get("/api/market/live?scenario_id=panic-selloff").await;
        assert_eq!(reply.status, status, "{code}");
    }
}

// ---------------- демо-счёт ----------------

#[tokio::test]
async fn demo_reset_by_cron_and_admin() {
    let mut app = TestApp::new().await;
    assert_eq!(app.get("/api/demo/reset").await.status, 403);
    let reply = app
        .send(
            "GET",
            "/api/demo/reset",
            None,
            axum::body::Body::empty(),
            None,
        )
        .await;
    assert_eq!(
        reply.json()["error"],
        "Недостаточно прав для этого действия."
    );

    let cron = {
        use tower::ServiceExt;
        let request = axum::http::Request::get("/api/demo/reset")
            .header("host", "localhost:3000")
            .header("authorization", "Bearer cron-secret")
            .body(axum::body::Body::empty())
            .unwrap();
        app.app.clone().oneshot(request).await.unwrap()
    };
    assert_eq!(cron.status(), 200);

    app.db().users[0]["balance"] = json!(10.0);
    assert_eq!(
        app.json("POST", "/api/demo/reset", json!({})).await.status,
        403
    );
    app.login_staff("moder").await;
    assert_eq!(
        app.json("POST", "/api/demo/reset", json!({})).await.status,
        403
    );
    app.login_staff("admin").await;
    let reset = app.json("POST", "/api/demo/reset", json!({})).await;
    assert_eq!(reset.status, 200, "{}", reset.text);
    assert_eq!(reset.json(), json!({ "ok": true, "balance": 25000.0 }));
}

#[tokio::test]
async fn demo_user_is_created_when_missing() {
    let mut db = seeded();
    db.users.clear();
    let mut app = TestApp::with(db).await;
    app.login_staff("admin").await;
    let reset = app.json("POST", "/api/demo/reset", json!({})).await;
    assert_eq!(reset.status, 200, "{}", reset.text);
    assert_eq!(app.db().users[0]["username"], "edu");
}

#[tokio::test]
async fn demo_user_creation_race_and_failure() {
    let mut db = seeded();
    db.users.clear();
    let mut app = TestApp::with(db).await;
    app.login_staff("admin").await;
    app.fail("create_app_user", 409, "23505", "duplicate");
    let race = app.json("POST", "/api/demo/reset", json!({})).await;
    assert_eq!(race.status, 500, "пользователь так и не нашёлся");
    app.fail("create_app_user", 500, "XX000", "boom");
    assert_eq!(
        app.json("POST", "/api/demo/reset", json!({})).await.json()["error"],
        "boom"
    );
    app.fail("create_app_user", 200, "", "[]");
    assert_eq!(
        app.json("POST", "/api/demo/reset", json!({})).await.json()["error"],
        "Не удалось создать демо-счёт."
    );
    app.heal("create_app_user");
    app.fail("app_users", 500, "XX000", "select failed");
    assert_eq!(
        app.json("POST", "/api/demo/reset", json!({})).await.json()["error"],
        "select failed"
    );
}

#[tokio::test]
async fn demo_config_errors() {
    let (mock, url) = spawn_mock(seeded()).await;
    let mut config = config();
    config.demo_balance_raw = "-5".into();
    let mut app = TestApp {
        mock,
        app: trademind::app(trademind::AppState {
            db: Some(trademind::db::Db::new(&url, "k")),
            config,
        }),
        cookies: Default::default(),
        host: "localhost:3000".into(),
    };
    app.login_staff("admin").await;
    let reply = app.json("POST", "/api/demo/reset", json!({})).await;
    assert_eq!(reply.status, 500);
    assert!(reply.json()["error"]
        .as_str()
        .unwrap()
        .starts_with("DEMO_BALANCE"));

    let (mock, url) = spawn_mock(seeded()).await;
    let mut config = common::config();
    config.demo_username = "bad name".into();
    let mut app = TestApp {
        mock,
        app: trademind::app(trademind::AppState {
            db: Some(trademind::db::Db::new(&url, "k")),
            config,
        }),
        cookies: Default::default(),
        host: "localhost:3000".into(),
    };
    app.login_staff("admin").await;
    assert!(
        app.json("POST", "/api/demo/reset", json!({})).await.json()["error"]
            .as_str()
            .unwrap()
            .starts_with("DEMO_USERNAME")
    );
}

// ---------------- пользователи (админ) ----------------

#[tokio::test]
async fn users_admin_api() {
    let mut app = TestApp::new().await;
    assert_eq!(app.get("/api/users").await.status, 401);
    app.login_user().await;
    assert_eq!(
        app.get("/api/users").await.status,
        403,
        "обычный пользователь"
    );
    app.login_staff("moder").await;
    assert_eq!(app.get("/api/users").await.status, 403, "модератор");
    app.login_staff("admin").await;

    let list = app.get("/api/users").await;
    assert_eq!(list.status, 200);
    assert_eq!(list.json()["users"].as_array().unwrap().len(), 1);

    let checks = [
        (
            json!({ "username": "x", "password": "p", "balance": 1, "role": "user" }),
            "Логин: 2–32 буквы, цифры, дефис или подчёркивание.",
        ),
        (
            json!({ "username": "ann", "password": "", "balance": 1, "role": "user" }),
            "Укажите пароль длиной до 72 символов.",
        ),
        (
            json!({ "username": "ann", "password": "p", "balance": -1, "role": "user" }),
            "Баланс должен быть числом от 0 до 1 000 000 000 000.",
        ),
        (
            json!({ "username": "ann", "password": "p", "balance": 1, "role": "root" }),
            "Укажите роль пользователя.",
        ),
    ];
    for (body, error) in checks {
        let reply = app.json("POST", "/api/users", body).await;
        assert_eq!(
            (
                reply.status.as_u16(),
                reply.json()["error"].as_str().unwrap().to_owned()
            ),
            (400, error.to_owned())
        );
    }
    let created = app
        .json(
            "POST",
            "/api/users",
            json!({ "username": "анна", "password": "secret", "balance": 100, "role": "user" }),
        )
        .await;
    assert_eq!(created.status, 201);
    let id = created.json()["user"]["id"].as_str().unwrap().to_owned();
    let duplicate = app
        .json(
            "POST",
            "/api/users",
            json!({ "username": "анна", "password": "secret", "balance": 100, "role": "admin" }),
        )
        .await;
    assert_eq!(duplicate.status, 409);
    assert_eq!(
        app.json_cross_site("POST", "/api/users", json!({}))
            .await
            .status,
        403
    );

    let updated = app
        .json(
            "PATCH",
            &format!("/api/users/{id}"),
            json!({ "balance": 500, "role": "admin", "password": "" }),
        )
        .await;
    assert_eq!(updated.status, 200, "{}", updated.text);
    assert_eq!(updated.json()["user"]["balance"].as_f64(), Some(500.0));
    for (body, status) in [
        (json!({ "username": "!" }), 400),
        (json!({ "password": "x".repeat(80) }), 400),
        (json!({ "balance": "nan" }), 400),
        (json!({ "role": "root" }), 400),
        (json!({ "username": "edu" }), 409),
        (json!({ "password": 5 }), 400),
    ] {
        assert_eq!(
            app.json("PATCH", &format!("/api/users/{id}"), body)
                .await
                .status,
            status
        );
    }
    let renamed = app
        .json(
            "PATCH",
            &format!("/api/users/{id}"),
            json!({ "username": "anna2", "password": "new" }),
        )
        .await;
    assert_eq!(renamed.json()["user"]["username"], "anna2");
    let demo_rename = app
        .json(
            "PATCH",
            &format!("/api/users/{DEMO_ID}"),
            json!({ "username": "other" }),
        )
        .await;
    assert_eq!(demo_rename.status, 409);
    assert_eq!(
        demo_rename.json()["error"],
        "Логин демо-счёта задаётся через DEMO_USERNAME."
    );
    let missing = app
        .json(
            "PATCH",
            "/api/users/00000000-0000-4000-8000-ffffffffffff",
            json!({ "balance": 1 }),
        )
        .await;
    assert_eq!(missing.status, 404);
    app.fail("update_app_user", 500, "XX000", "boom");
    assert_eq!(
        app.json(
            "PATCH",
            &format!("/api/users/{id}"),
            json!({ "balance": 1 })
        )
        .await
        .status,
        500
    );
    app.heal("update_app_user");

    assert_eq!(
        app.json("DELETE", &format!("/api/users/{DEMO_ID}"), json!({}))
            .await
            .status,
        409
    );
    assert_eq!(
        app.json("DELETE", &format!("/api/users/{id}"), json!({}))
            .await
            .json(),
        json!({ "ok": true })
    );
    assert_eq!(
        app.json("DELETE", &format!("/api/users/{id}"), json!({}))
            .await
            .status,
        404
    );

    app.fail("create_app_user", 500, "XX000", "boom");
    assert_eq!(
        app.json(
            "POST",
            "/api/users",
            json!({ "username": "bob", "password": "p", "balance": 1, "role": "user" })
        )
        .await
        .status,
        500
    );
    app.fail("app_users", 500, "XX000", "boom");
    assert_eq!(app.get("/api/users").await.status, 500);
}

// ---------------- курс ----------------

#[tokio::test]
async fn public_lessons_hide_answers_and_track_progress() {
    let mut app = TestApp::new().await;
    let reply = app.get("/api/lessons").await;
    assert_eq!(reply.status, 200);
    let lessons = reply.json()["lessons"].as_array().unwrap().clone();
    assert_eq!(lessons.len(), 1, "черновики скрыты");
    assert!(lessons[0]["quiz"][0].get("correct_option_id").is_none());
    assert!(lessons[0]["quiz"][0].get("explanation").is_none());
    let learner = reply
        .set_cookies()
        .into_iter()
        .find(|c| c.starts_with("trademind_learner="))
        .unwrap();
    assert!(learner.contains("Max-Age=31536000"));

    let read = app
        .json(
            "POST",
            &format!("/api/lessons/{LESSON_ID}/progress"),
            json!({}),
        )
        .await;
    assert_eq!(read.json(), json!({ "ok": true }));
    let again = app
        .json(
            "POST",
            &format!("/api/lessons/{LESSON_ID}/progress"),
            json!({}),
        )
        .await;
    assert_eq!(again.status, 200, "повторная отметка игнорируется");
    assert_eq!(app.db().progress.len(), 1);
    assert_eq!(
        app.json(
            "POST",
            "/api/lessons/00000000-0000-4000-8000-00000000d00d/progress",
            json!({})
        )
        .await
        .status,
        404
    );
    assert_eq!(
        app.json_cross_site(
            "POST",
            &format!("/api/lessons/{LESSON_ID}/progress"),
            json!({})
        )
        .await
        .status,
        403
    );

    let progress = app.get("/api/lessons").await.json()["progress"].clone();
    assert_eq!(progress.as_array().unwrap().len(), 1);
}

#[tokio::test]
async fn quiz_attempts() {
    let mut app = TestApp::new().await;
    let url = format!("/api/lessons/{LESSON_ID}/attempts");
    let answers = json!([{ "question_id": "q1", "option_id": "o2" }, { "question_id": "q2", "option_id": "o4" }]);
    let reply = app
        .json("POST", &url, json!({ "version": 1, "answers": answers }))
        .await;
    assert_eq!(reply.status, 200, "{}", reply.text);
    assert_eq!(reply.json()["score"], 1);
    assert_eq!(reply.json()["passed"], false);

    for body in [
        json!({ "answers": answers }),
        json!({ "version": 1, "answers": [{ "question_id": 1 }] }),
        json!({ "version": 1, "answers": vec![json!({ "question_id": "a", "option_id": "b" }); 21] }),
    ] {
        assert_eq!(
            app.json("POST", &url, body).await.json()["error"],
            "Проверьте ответы на вопросы."
        );
    }
    assert_eq!(
        app.json("POST", &url, json!({ "version": 9, "answers": answers }))
            .await
            .status,
        409
    );
    assert_eq!(
        app.json(
            "POST",
            "/api/lessons/00000000-0000-4000-8000-00000000d00d/attempts",
            json!({ "version": 1, "answers": answers })
        )
        .await
        .status,
        404
    );
    assert_eq!(
        app.json("POST", &url, json!({ "version": 1, "answers": [] }))
            .await
            .status,
        400
    );
    assert_eq!(app.raw("POST", &url, "{").await.status, 400);
}

#[tokio::test]
async fn lesson_database_errors_are_hidden() {
    let mut app = TestApp::new().await;
    app.fail("course_lessons", 500, "XX000", "secret internal detail");
    let reply = app.get("/api/lessons").await;
    assert_eq!(reply.status, 500);
    assert_eq!(
        reply.json()["error"],
        "Не удалось выполнить запрос. Повторите позже."
    );
    app.heal("course_lessons");
    app.get("/api/lessons").await;
    app.fail("course_progress", 500, "XX000", "secret");
    assert_eq!(app.get("/api/lessons").await.status, 500);
    assert_eq!(
        app.json(
            "POST",
            &format!("/api/lessons/{LESSON_ID}/progress"),
            json!({})
        )
        .await
        .status,
        500
    );
}

// ---------------- сотрудники ----------------

#[tokio::test]
async fn staff_login_rules() {
    let mut app = TestApp::new().await;
    let bad = app
        .json(
            "POST",
            "/api/staff/login",
            json!({ "username": "Ad", "password": "x" }),
        )
        .await;
    assert_eq!(bad.json()["error"], "Проверьте логин и пароль.");
    assert_eq!(
        app.json(
            "POST",
            "/api/staff/login",
            json!({ "username": "admin", "password": "x".repeat(129) })
        )
        .await
        .status,
        400
    );
    let wrong = app
        .json(
            "POST",
            "/api/staff/login",
            json!({ "username": "admin", "password": "wrong" }),
        )
        .await;
    assert_eq!(wrong.status, 401);
    assert_eq!(
        app.json(
            "POST",
            "/api/staff/login",
            json!({ "username": "ghost", "password": "x" })
        )
        .await
        .status,
        401
    );
    assert_eq!(
        app.json_cross_site("POST", "/api/staff/login", json!({}))
            .await
            .status,
        403
    );

    let ok = app
        .json(
            "POST",
            "/api/staff/login",
            json!({ "username": "ADMIN", "password": STAFF_PASSWORD }),
        )
        .await;
    assert_eq!(ok.status, 200);
    assert_eq!(
        ok.json()["staff"],
        json!({ "id": ADMIN_ID, "username": "admin", "role": "admin" })
    );
    let cookie = ok
        .set_cookies()
        .into_iter()
        .find(|c| c.starts_with("trademind_staff="))
        .unwrap();
    assert!(cookie.contains("SameSite=Strict") && cookie.contains("Max-Age=28800"));

    let mut refused = TestApp::new().await;
    refused.fail("create_staff_session", 200, "", "false");
    assert_eq!(
        refused
            .json(
                "POST",
                "/api/staff/login",
                json!({ "username": "admin", "password": STAFF_PASSWORD })
            )
            .await
            .status,
        401
    );

    // Ограничение частоты: guard разрешает 5 попыток на ключ.
    for _ in 0..3 {
        app.json(
            "POST",
            "/api/staff/login",
            json!({ "username": "admin", "password": "wrong" }),
        )
        .await;
    }
    let limited = app
        .json(
            "POST",
            "/api/staff/login",
            json!({ "username": "admin", "password": STAFF_PASSWORD }),
        )
        .await;
    assert_eq!(limited.status, 429);

    let mut fresh = TestApp::new().await;
    fresh.fail("create_staff_session", 500, "XX000", "detail");
    let hidden = fresh
        .json(
            "POST",
            "/api/staff/login",
            json!({ "username": "admin", "password": STAFF_PASSWORD }),
        )
        .await;
    assert_eq!(
        hidden.json()["error"],
        "Не удалось выполнить запрос. Повторите позже."
    );
}

#[tokio::test]
async fn disabled_staff_cannot_sign_in() {
    let mut db = seeded();
    db.staff[1]["disabled"] = json!(true);
    let mut app = TestApp::with(db).await;
    assert_eq!(
        app.json(
            "POST",
            "/api/staff/login",
            json!({ "username": "moder", "password": STAFF_PASSWORD })
        )
        .await
        .status,
        401
    );
    let mut db = seeded();
    db.staff[1]["password_hash"] = json!("broken");
    let mut app = TestApp::with(db).await;
    assert_eq!(
        app.json(
            "POST",
            "/api/staff/login",
            json!({ "username": "moder", "password": STAFF_PASSWORD })
        )
        .await
        .status,
        401
    );
}

#[tokio::test]
async fn staff_logout_and_password_change() {
    let mut app = TestApp::new().await;
    assert_eq!(
        app.json("POST", "/api/staff/password", json!({}))
            .await
            .status,
        401
    );
    app.login_staff("moder").await;
    let url = "/api/staff/password";
    let new = "совсем-новый-пароль-42";
    let cases = [
        (
            json!({ "currentPassword": "", "newPassword": new, "confirmPassword": new }),
            "Введите текущий пароль.",
        ),
        (
            json!({ "currentPassword": "x", "newPassword": "short", "confirmPassword": "short" }),
            "Пароль: 14–128 символов, минимум 6 разных.",
        ),
        (
            json!({ "currentPassword": "x", "newPassword": new, "confirmPassword": "other" }),
            "Пароли не совпадают.",
        ),
        (
            json!({ "currentPassword": new, "newPassword": new, "confirmPassword": new }),
            "Новый пароль должен отличаться от текущего.",
        ),
    ];
    for (body, error) in cases {
        assert_eq!(app.json("POST", url, body).await.json()["error"], error);
    }
    let wrong = app
        .json(
            "POST",
            url,
            json!({ "currentPassword": "wrong", "newPassword": new, "confirmPassword": new }),
        )
        .await;
    assert_eq!(
        (wrong.status.as_u16(), wrong.json()["error"].clone()),
        (401, json!("Неверный текущий пароль."))
    );
    app.fail("change_staff_password", 200, "", "false");
    let raced = app.json("POST", url, json!({ "currentPassword": STAFF_PASSWORD, "newPassword": new, "confirmPassword": new })).await;
    assert_eq!(
        (raced.status.as_u16(), raced.json()["error"].clone()),
        (409, json!("Сессия или пароль изменились. Войдите заново."))
    );
    app.heal("change_staff_password");
    let ok = app.json("POST", url, json!({ "currentPassword": STAFF_PASSWORD, "newPassword": new, "confirmPassword": new })).await;
    assert_eq!(ok.status, 200, "{}", ok.text);
    assert!(app.db().staff_sessions.is_empty(), "все сессии завершены");
    assert!(!app.cookies.contains_key("trademind_staff"));
    let relogin = app
        .json(
            "POST",
            "/api/staff/login",
            json!({ "username": "moder", "password": new }),
        )
        .await;
    assert_eq!(relogin.status, 200);

    let out = app.json("POST", "/api/staff/logout", json!({})).await;
    assert_eq!(out.json(), json!({ "ok": true }));
    assert!(app.db().staff_sessions.is_empty());
    assert_eq!(
        app.json("POST", "/api/staff/logout", json!({}))
            .await
            .status,
        200,
        "повторный выход безопасен"
    );
    assert_eq!(
        app.json_cross_site("POST", "/api/staff/logout", json!({}))
            .await
            .status,
        403
    );
}

#[tokio::test]
async fn password_change_rate_limit_and_conflict() {
    let mut app = TestApp::new().await;
    app.login_staff("admin").await;
    let new = "совсем-новый-пароль-42";
    let body =
        json!({ "currentPassword": STAFF_PASSWORD, "newPassword": new, "confirmPassword": new });
    // Функция смены пароля отказала (сессия или пароль изменились параллельно) → 409.
    app.fail("change_staff_password", 200, "", "");
    {
        let mut db = app.db();
        db.fail.remove("change_staff_password");
    }
    let reply = app.json("POST", "/api/staff/password", body.clone()).await;
    assert_eq!(reply.status, 200, "{}", reply.text);
    app.login_staff_with("admin", new).await;
    let back = json!({ "currentPassword": new, "newPassword": STAFF_PASSWORD, "confirmPassword": STAFF_PASSWORD });
    app.db().staff[0]["password_hash"] =
        json!("scrypt:00000000000000000000000000000000:".to_string() + &"0".repeat(128));
    let conflict = app.json("POST", "/api/staff/password", back.clone()).await;
    assert_eq!(conflict.status, 401, "хеш в базе сменился");
    // Функция смены вернула false: сессия или пароль изменились параллельно.
    app.fail("change_staff_password", 200, "", "false");
    let conflict = app.json("POST", "/api/staff/password", json!({ "currentPassword": new, "newPassword": "ещё-один-новый-пароль", "confirmPassword": "ещё-один-новый-пароль" })).await;
    assert_eq!(
        conflict.status, 401,
        "хеш в базе подменён выше — сначала срабатывает проверка пароля"
    );
    app.heal("change_staff_password");
    for _ in 0..6 {
        app.json(
            "POST",
            "/api/staff/password",
            json!({ "currentPassword": "bad", "newPassword": new, "confirmPassword": new }),
        )
        .await;
    }
    assert_eq!(
        app.json("POST", "/api/staff/password", body).await.status,
        429
    );
}

#[tokio::test]
async fn moderator_management() {
    let mut app = TestApp::new().await;
    app.login_staff("moder").await;
    assert_eq!(app.get("/api/staff/accounts").await.status, 403);
    app.login_staff("admin").await;
    let list = app.get("/api/staff/accounts").await.json();
    assert_eq!(list["accounts"].as_array().unwrap().len(), 2);
    assert!(list["accounts"][0].get("password_hash").is_none());

    let bad = app
        .json(
            "POST",
            "/api/staff/accounts",
            json!({ "username": "Новый", "password": "x" }),
        )
        .await;
    assert_eq!(bad.status, 400);
    let strong = "очень-надёжный-пароль";
    assert_eq!(
        app.json(
            "POST",
            "/api/staff/accounts",
            json!({ "username": "newmod", "password": strong, "role": "admin" })
        )
        .await
        .status,
        403
    );
    let created = app
        .json(
            "POST",
            "/api/staff/accounts",
            json!({ "username": "NewMod", "password": strong }),
        )
        .await;
    assert_eq!(created.status, 201, "{}", created.text);
    assert_eq!(created.json()["account"]["role"], "moderator");
    assert_eq!(
        app.json(
            "POST",
            "/api/staff/accounts",
            json!({ "username": "newmod", "password": strong })
        )
        .await
        .status,
        409
    );

    let url = format!("/api/staff/accounts/{MOD_ID}");
    assert_eq!(
        app.json("PATCH", &url, json!({ "disabled": true, "role": "admin" }))
            .await
            .status,
        400
    );
    assert_eq!(
        app.json("PATCH", &url, json!({ "disabled": "yes" }))
            .await
            .status,
        400
    );
    app.db().staff_sessions.push(
        json!({ "token_hash": "x", "staff_id": MOD_ID, "expires_at": "2999-01-01T00:00:00Z" }),
    );
    let disabled = app.json("PATCH", &url, json!({ "disabled": true })).await;
    assert_eq!(disabled.json()["account"]["disabled"], true);
    assert!(!app
        .db()
        .staff_sessions
        .iter()
        .any(|s| s["staff_id"] == MOD_ID));
    assert_eq!(
        app.json("PATCH", &url, json!({ "disabled": false }))
            .await
            .status,
        200
    );
    assert_eq!(
        app.json(
            "PATCH",
            &format!("/api/staff/accounts/{ADMIN_ID}"),
            json!({ "disabled": true })
        )
        .await
        .status,
        404,
        "администратора не отключить"
    );

    app.fail("staff_accounts", 500, "XX000", "x");
    assert_eq!(
        app.json(
            "POST",
            "/api/staff/accounts",
            json!({ "username": "zzz", "password": strong })
        )
        .await
        .status,
        500
    );
}

#[tokio::test]
async fn expired_or_disabled_staff_session() {
    let mut app = TestApp::new().await;
    app.login_staff("moder").await;
    app.db().staff_sessions[0]["expires_at"] = json!("2000-01-01T00:00:00Z");
    assert_eq!(app.get("/api/staff/lessons").await.status, 401);
    app.db().staff_sessions[0]["expires_at"] = json!("2999-01-01T00:00:00Z");
    app.db().staff[1]["disabled"] = json!(true);
    assert_eq!(app.get("/api/staff/lessons").await.status, 401);
}

#[tokio::test]
async fn staff_lesson_editing() {
    let mut app = TestApp::new().await;
    assert_eq!(app.get("/api/staff/lessons").await.status, 401);
    app.login_staff("moder").await;
    let all = app.get("/api/staff/lessons").await.json();
    assert_eq!(
        all["lessons"].as_array().unwrap().len(),
        2,
        "черновики видны сотрудникам"
    );
    assert_eq!(all["lessons"][0]["quiz"][0]["correct_option_id"], "o2");

    let mut lesson = sample_lesson("", "new-lesson", 5, false);
    lesson.as_object_mut().unwrap().remove("id");
    lesson.as_object_mut().unwrap().remove("version");
    let created = app.json("POST", "/api/staff/lessons", lesson.clone()).await;
    assert_eq!(created.status, 201, "{}", created.text);
    let id = created.json()["lesson"]["id"].as_str().unwrap().to_owned();
    assert_eq!(
        app.json("POST", "/api/staff/lessons", lesson.clone())
            .await
            .status,
        409,
        "код занят"
    );
    let mut invalid = lesson.clone();
    invalid["slug"] = json!("Плохой код");
    assert_eq!(
        app.json("POST", "/api/staff/lessons", invalid).await.json()["error"],
        "Проверьте код, порядок и длительность урока."
    );

    let url = format!("/api/staff/lessons/{id}");
    assert_eq!(
        app.json("PUT", &url, lesson.clone()).await.json()["error"],
        "Обновите редактор урока."
    );
    lesson["version"] = json!(1);
    let saved = app.json("PUT", &url, lesson.clone()).await;
    assert_eq!(saved.status, 200, "{}", saved.text);
    assert_eq!(saved.json()["lesson"]["version"], 2);
    let stale = app.json("PUT", &url, lesson.clone()).await;
    assert_eq!(
        (stale.status.as_u16(), stale.json()["error"].clone()),
        (409, json!("Урок изменился. Обновите страницу."))
    );
    lesson["version"] = json!(2);
    lesson["slug"] = json!("risk-basics");
    app.fail("course_lessons", 409, "23505", "dup");
    assert_eq!(
        app.json("PUT", &url, lesson.clone()).await.json()["error"],
        "Код урока уже занят."
    );
    app.heal("course_lessons");
    lesson["slug"] = json!("x");
    assert_eq!(app.json("PUT", &url, lesson.clone()).await.status, 400);
    lesson["slug"] = json!("another");
    app.fail("course_lessons", 500, "XX000", "secret");
    assert_eq!(
        app.json("PUT", &url, lesson).await.json()["error"],
        "Не удалось выполнить запрос. Повторите позже."
    );
    assert_eq!(
        app.json_cross_site("PUT", &url, json!({})).await.status,
        403
    );
}

// ---------------- общее ----------------

#[tokio::test]
async fn unknown_api_route_and_headers() {
    let mut app = TestApp::new().await;
    let reply = app.get("/api/nope").await;
    assert_eq!(reply.status, 404);
    assert_eq!(reply.json()["error"], "Не найдено.");
    for (name, value) in [
        ("x-content-type-options", "nosniff"),
        ("x-frame-options", "DENY"),
        ("referrer-policy", "strict-origin-when-cross-origin"),
        (
            "permissions-policy",
            "camera=(), microphone=(), geolocation=()",
        ),
    ] {
        assert_eq!(reply.headers[name], value);
    }
}

#[tokio::test]
async fn missing_database_configuration() {
    let mut app = TestApp::without_database();
    app.cookies.insert("trademind_user".into(), "a".repeat(64));
    for reply in [
        app.get("/api/lessons").await,
        app.get("/api/auth/me").await,
        app.get("/api/market/live?scenario_id=uptrend-basics").await,
    ] {
        assert_eq!(reply.status, 503);
        assert!(reply.json()["error"]
            .as_str()
            .unwrap()
            .contains("SUPABASE_URL"));
    }
}

#[tokio::test]
async fn unreachable_database() {
    let app_state = trademind::AppState {
        db: Some(trademind::db::Db::new("http://127.0.0.1:9", "k")),
        config: config(),
    };
    let mut app = TestApp {
        mock: std::sync::Arc::new(std::sync::Mutex::new(MockDb::default())),
        app: trademind::app(app_state),
        cookies: Default::default(),
        host: "localhost:3000".into(),
    };
    let reply = app
        .json(
            "POST",
            "/api/auth/login",
            json!({ "username": "edu", "password": "123" }),
        )
        .await;
    assert_eq!(reply.status, 500);
    assert_eq!(
        reply.json()["error"],
        "Не удалось выполнить запрос к базе данных."
    );
}
