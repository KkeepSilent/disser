//! HTML-страницы (серверный рендеринг через maud).

use maud::{html, Markup, PreEscaped, DOCTYPE};
use serde_json::Value;

use crate::{
    auth::{AppUser, StaffUser},
    chart::{self, Candle, OpenTrade},
    db::num,
    i18n::{money, percent, signed, signed_money, t, Lang},
    learning::{Lesson, Material},
    market::{Scenario, SCENARIOS},
    mentor::Feedback,
};

pub struct Page<'a> {
    pub lang: Lang,
    pub title: &'a str,
    pub path: &'a str,
}

pub fn layout(page: &Page, body: Markup) -> Markup {
    html! {
        (DOCTYPE)
        html lang=(page.lang.code()) {
            head {
                meta charset="utf-8";
                meta name="viewport" content="width=device-width, initial-scale=1";
                meta name="robots" content="noindex, nofollow";
                meta name="description" content=(t("Учебный симулятор рынка с движением цены по свечам, виртуальным балансом и наставником по управлению риском.", page.lang));
                title { (page.title) }
                link rel="icon" href="/assets/icon.svg" type="image/svg+xml";
                link rel="stylesheet" href="/assets/app.css";
                script src="/assets/app.js" defer {}
            }
            body { (body) }
        }
    }
}

pub fn language_toggle(lang: Lang, back: &str) -> Markup {
    let label = match lang {
        Lang::Ru => "Русский: переключить на английский",
        Lang::En => "English: switch to Russian",
    };
    let flag = match lang {
        Lang::Ru => PreEscaped(
            r##"<path fill="#fff" d="M0 0h30v20H0z"/><path fill="#0039a6" d="M0 6.667h30v6.666H0z"/><path fill="#d52b1e" d="M0 13.333h30V20H0z"/>"##,
        ),
        Lang::En => PreEscaped(
            r##"<path fill="#012169" d="M0 0h30v20H0z"/><path stroke="#fff" stroke-width="4" d="m0 0 30 20M30 0 0 20"/><path stroke="#c8102e" stroke-width="1.8" d="m0 0 30 20M30 0 0 20"/><path stroke="#fff" stroke-width="7" d="M15 0v20M0 10h30"/><path stroke="#c8102e" stroke-width="4" d="M15 0v20M0 10h30"/>"##,
        ),
    };
    html! {
        a.lang-toggle href={"/lang?to=" (lang.other().code()) "&back=" (back)} aria-label=(label) title=(label) {
            svg aria-hidden="true" viewBox="0 0 30 20" width="30" height="20" { (flag) }
        }
    }
}

fn logout_button(lang: Lang, staff_mode: bool) -> Markup {
    html! {
        form method="post" action=(if staff_mode { "/admin/logout" } else { "/logout" }) {
            button.btn.btn-outline type="submit" { "⎋ " (t("Выйти", lang)) }
        }
    }
}

fn staff_controls(staff: Option<&StaffUser>, lang: Lang) -> Markup {
    html! {
        div.row {
            @if let Some(staff) = staff {
                a.link.strong href="/admin" { (staff.username) " · " (t(role_name(&staff.role), lang)) }
            }
            (logout_button(lang, false))
        }
    }
}

fn role_name(role: &str) -> &'static str {
    if role == "admin" {
        "Администратор"
    } else {
        "Модератор"
    }
}

pub fn error_box(error: Option<&str>, lang: Lang) -> Markup {
    html! { @if let Some(error) = error { p.alert role="alert" { (t(error, lang)) } } }
}

// ---------------- вход ----------------

pub fn login_page(lang: Lang, username: &str, error: Option<&str>) -> Markup {
    let page = Page {
        lang,
        title: &t("Вход в симулятор", lang),
        path: "/login",
    };
    layout(
        &page,
        html! {
            main.narrow { section.panel.card {
                div.between {
                    div { p.eyebrow { "TradeMind Education" } h1 { (t("Вход в симулятор", lang)) } }
                    (language_toggle(lang, "/login"))
                }
                p.muted { (t("Введите логин и пароль. Баланс и сделки сохраняются в базе.", lang)) }
                form.stack method="post" action="/login" data-pending=(t("Проверяем…", lang)) {
                    label { (t("Логин", lang)) input name="username" autocomplete="username" required minlength="2" maxlength="32" value=(username); }
                    label { (t("Пароль", lang)) input name="password" type="password" autocomplete="current-password" required maxlength="72"; }
                    (error_box(error, lang))
                    button.btn.btn-dark.wide type="submit" { (t("Войти", lang)) }
                }
                div.between.small {
                    a.link href="/obuchenie" { (t("Обучение", lang)) }
                    a.link href="/admin/login" { (t("Кабинет управления", lang)) }
                }
            } }
        },
    )
}

pub fn staff_login_page(lang: Lang, username: &str, error: Option<&str>) -> Markup {
    let page = Page {
        lang,
        title: &t("Кабинет управления", lang),
        path: "/admin/login",
    };
    layout(
        &page,
        html! {
            main.narrow { section.panel.card {
                div.between { h1 { (t("Кабинет управления", lang)) } (language_toggle(lang, "/admin/login")) }
                p.muted { (t("Вход для администратора и модераторов.", lang)) }
                form.stack method="post" action="/admin/login" {
                    label { (t("Логин", lang)) input name="username" autocomplete="username" required minlength="3" maxlength="32" value=(username); }
                    label { (t("Пароль", lang)) input name="password" type="password" autocomplete="current-password" required maxlength="128"; }
                    (error_box(error, lang))
                    button.btn.btn-dark.wide type="submit" { (t("Войти", lang)) }
                }
                a.link.small href="/" { (t("Назад к симулятору", lang)) }
            } }
        },
    )
}

// ---------------- симулятор ----------------

pub fn trade_app(
    lang: Lang,
    user: &AppUser,
    staff: Option<&StaffUser>,
    scenario: &Scenario,
) -> Markup {
    let page = Page {
        lang,
        title: &t("TradeMind Education — тренажёр торговых решений", lang),
        path: "/",
    };
    let step = match scenario.asset {
        "BTC" => "0.0001",
        "ETH" => "0.001",
        _ => "0.01",
    };
    layout(
        &page,
        html! {
            main.wide {
                header.panel.header {
                    div {
                        h1.brand { "TradeMind Education" }
                        nav.row {
                            a.nav href="/" { (t("Симулятор", lang)) }
                            a.nav.active href="/obuchenie" { (t("Обучение", lang)) }
                        }
                    }
                    div.row {
                        (language_toggle(lang, "/"))
                        span.chip { (user.username) " · " span #header-balance { (money(user.balance, lang)) } }
                        (staff_controls(staff, lang))
                    }
                }
                section.features {
                    (feature("📈", &t("Симулятор", lang), &t("Сделки и баланс сохраняются в базе.", lang)))
                    (feature("🗄", "Supabase", &t("Доступ к данным идёт через сервер.", lang)))
                    (feature("🛡", &t("Рыночные данные", lang), &t("Случайный рынок с обновлением раз в секунду.", lang)))
                    (feature("🎓", &t("Наставник", lang), &t("Правила риска без платного ИИ.", lang)))
                }
                div.app-grid {
                    section.panel.card {
                        div.between {
                            div { h2 { (t("Rule-based наставник", lang)) } p.muted { (t("Бесплатная экспертная логика вместо платного LLM.", lang)) } }
                            span aria-hidden="true" { "🧠" }
                        }
                        div #mentor { div.dashed { (t("Открой учебную сделку, и наставник оценит риск, стоп-лосс и дисциплину.", lang)) } }
                    }
                    section.panel.card #simulator data-scenario=(scenario.id) data-lang=(lang.code()) {
                        div.between.top {
                            div {
                                p.eyebrow { (t("Симулятор без платных API", lang)) }
                                h2 { (t(scenario.title, lang)) }
                                p.muted { (t(scenario.description, lang)) " " (t("Фокус урока:", lang)) " " (t(scenario.lesson_focus, lang)) }
                            }
                            form method="get" action="/" {
                                select name="scenario" aria-label=(t("Сценарий", lang)) data-autosubmit {
                                    @for item in &SCENARIOS {
                                        option value=(item.id) selected[item.id == scenario.id] { (t(item.title, lang)) " · " (item.asset) }
                                    }
                                }
                                noscript { button.btn.btn-outline type="submit" { "OK" } }
                            }
                        }
                        div.sim-grid {
                            div.chart-box #chart role="img" { div.placeholder role="status" { (t("Загружаем котировки…", lang)) } }
                            div.side {
                                div #status { div.metrics { (metric(&t("Баланс", lang), &money(user.balance, lang))) (metric(&t("Цена", lang), "—")) } }
                                form #trade-form.stack novalidate {
                                    label { (t("Размер позиции", lang)) input #quantity name="quantity" type="number" min="0.01" step=(step); }
                                    label { "Stop-loss" input #stop name="stop_loss" type="number" placeholder=(t("Уровень стоп-лосса", lang)); }
                                    p.hint #stop-examples {}
                                    div #hints {}
                                    div.two {
                                        button.btn.btn-buy type="submit" name="side" value="buy" disabled { "↑ Buy" }
                                        button.btn.btn-sell type="submit" name="side" value="sell" disabled { "↓ Sell" }
                                    }
                                    p.hint { (t("Случайный рынок · демонстрационные данные", lang)) }
                                    p #message aria-live="polite" {}
                                }
                            }
                        }
                        div.journal #journal { div.journal-head { h3 { (t("Журнал сделок", lang)) " · " (scenario.asset) } } div.pad.muted { (t("Загружаем журнал…", lang)) } }
                    }
                }
            }
        },
    )
}

fn feature(icon: &str, title: &str, text: &str) -> Markup {
    html! { article.feature { div.icon aria-hidden="true" { (icon) } h2 { (title) } p.muted { (text) } } }
}

fn metric(label: &str, value: &str) -> Markup {
    html! { div.metric { p.label { (label) } p.value { (value) } } }
}

pub fn mentor_cards(items: &[Feedback], lang: Lang) -> Markup {
    html! {
        @for item in items {
            article.mentor-card {
                h3 { "⚠ " (t(item.title, lang)) }
                p.muted { (t(item.message, lang)) }
                div.bar role="progressbar" aria-label={(t("Риск", lang)) ": " (item.risk_score) " / 100"}
                    aria-valuemin="0" aria-valuemax="100" aria-valuenow=(item.risk_score) {
                    div style={"width:" (item.risk_score.min(100)) "%"} {}
                }
            }
        }
    }
}

/// Части экрана симулятора, обновляемые каждую секунду.
pub struct SimulatorParts {
    pub chart: Markup,
    pub status: Markup,
    pub journal: Markup,
    pub stop_examples: String,
}

pub fn snapshot_time(state: &Value) -> String {
    state["snapshot_at"]
        .as_str()
        .and_then(|s| chrono::DateTime::parse_from_rfc3339(s).ok())
        .map(|d| d.with_timezone(&chrono::Utc).format("%H:%M:%S").to_string())
        .unwrap_or_else(|| "—".into())
}

pub fn simulator_parts(
    state: &Value,
    scenario: &Scenario,
    lang: Lang,
    page: usize,
    connected: bool,
) -> SimulatorParts {
    let candles: Vec<Candle> = state["candles"]
        .as_array()
        .map(|a| a.iter().filter_map(Candle::from_value).collect())
        .unwrap_or_default();
    let visible = &candles[candles.len().saturating_sub(120)..];
    let forming = Candle::from_value(&state["forming_candle"]);
    let price = num(&state["current_price"]);
    let balance = num(&state["balance"]);
    let trades: Vec<Value> = state["trades"].as_array().cloned().unwrap_or_default();
    let open: Vec<OpenTrade> = trades
        .iter()
        .filter(|tr| tr["status"] == "open")
        .map(|tr| OpenTrade {
            side: tr["side"].as_str().unwrap_or_default().into(),
            entry: num(&tr["entry_price"]),
            stop: if tr["stop_loss"].is_null() {
                None
            } else {
                Some(num(&tr["stop_loss"]))
            },
        })
        .collect();
    let time = forming
        .as_ref()
        .map(|c| c.time.clone())
        .unwrap_or_else(|| "—".into());
    let legend = forming.clone().unwrap_or(Candle {
        time: "—".into(),
        open: 1.0,
        high: 1.0,
        low: 1.0,
        close: 1.0,
        volume: 0.0,
    });
    let change = legend.close - legend.open;
    let change_pct = if legend.open == 0.0 {
        0.0
    } else {
        change / legend.open * 100.0
    };
    let completed = state["status"] == "completed";
    let paused = state["paused"].as_bool().unwrap_or(false);
    let candle_ticks = state["candle_ticks"].as_i64().unwrap_or(15);
    let ohlc = |label: &str, value: f64| html! { span { (t(label, lang)) " " (crate::i18n::number(value, 0, 2, lang)) } };
    let scale = chart::chart_scale(visible, price, &open);

    let chart = html! {
        div.legend {
            strong { (legend.time) }
            (ohlc("ОТКР", legend.open)) (ohlc("МАКС", legend.high)) (ohlc("МИН", legend.low)) (ohlc("ЗАКР", legend.close))
            span class=(if change >= 0.0 { "up" } else { "down" }) { (signed(change, 2, lang)) " (" (signed(change_pct, 2, lang)) "%)" }
        }
        div.chart-scroll aria-label={(t("Свечной график", lang)) " " (scenario.asset) ". " (t("Цена", lang)) ": " (money(price, lang)) " · " (time) " UTC."} {
            (chart::render(visible, price, &time, &open, lang))
        }
    };

    let disabled = !connected || completed;
    let status = html! {
        div.metrics { (metric(&t("Баланс", lang), &money(balance, lang))) (metric(&t("Цена", lang), &money(price, lang))) }
        div.status-box {
            div.between {
                span.muted { (t("Рыночное время", lang)) " (UTC)" }
                strong { (time) " · " (num(&state["candle_index"]) as i64 + 1) "/" (num(&state["total_candles"]) as i64) }
            }
            p class={"live " (if connected { "ok" } else { "bad" })} role="status" {
                @if completed { (t("Сеанс завершён", lang)) }
                @else {
                    (if !connected { t("○ нет данных", lang) } else if paused { t("● Пауза", lang) } else { "● Live".to_string() })
                    " · " (if connected { t("обновлено", lang) } else { t("последняя цена от", lang) }) " " (snapshot_time(state))
                }
            }
            div.row {
                button.btn.btn-dark.grow type="button" data-action=(if paused { "resume" } else { "pause" }) disabled[disabled] {
                    (if paused { t("Продолжить", lang) } else { t("Пауза", lang) })
                }
                select data-action="speed" aria-label=(t("Длительность свечи", lang)) disabled[disabled] {
                    @for (value, label) in [(1, "1 с"), (3, "3 с"), (5, "5 с"), (15, "15 с")] {
                        option value=(value) selected[candle_ticks == value] { (t(label, lang)) }
                    }
                }
            }
            button.btn.btn-outline.wide type="button" data-action="restart" disabled[!connected] { (t("Начать заново", lang)) }
            p.hint { (t("Пауза и скорость общие для всех посетителей. Перезапуск закроет открытые позиции.", lang)) }
        }
        @if scale.edge_stops.iter().any(|e| e.prices.len() > 1) {
            ul.stops aria-label=(t("Стопы за пределами графика", lang)) {
                @for edge in &scale.edge_stops { @for p in &edge.prices { li { (chart::edge_stop_label(edge, *p, price, lang)) } } }
            }
        }
    };

    let page_count = trades.len().div_ceil(10).max(1);
    let current_page = page.clamp(1, page_count);
    let shown = trades.iter().skip((current_page - 1) * 10).take(10);
    let journal = html! {
        div.journal-head { h3 { (t("Журнал сделок", lang)) " · " (scenario.asset) } }
        @if trades.is_empty() {
            div.pad.muted { "▷ " (t("Сделок в этом сценарии пока нет.", lang)) }
        } @else {
            div.table-wrap { table {
                thead { tr {
                    th { (t("Сторона", lang)) } th { (t("Вход / выход", lang)) } th { (t("Кол-во", lang)) } th { "Stop" }
                    th { (t("Риск", lang)) } th { (t("Статус", lang)) } th { (t("Результат", lang)) } th { (t("Действие", lang)) }
                } }
                tbody { @for tr in shown {
                    @let status = tr["status"].as_str().unwrap_or_default();
                    tr {
                        td.strong { (tr["side"].as_str().unwrap_or_default().to_uppercase()) " · " (tr["asset_symbol"].as_str().unwrap_or_default()) }
                        td { (money(num(&tr["entry_price"]), lang)) @if !tr["exit_price"].is_null() { " → " (money(num(&tr["exit_price"]), lang)) } }
                        td { (num(&tr["quantity"])) }
                        td { @if tr["stop_loss"].is_null() { (t("нет", lang)) } @else { (money(num(&tr["stop_loss"]), lang)) } }
                        td { (percent(num(&tr["risk_percent"]), 2, lang)) }
                        td { (t(match status { "open" => "Открыта", "closed" => "Закрыта", _ => "Отменена" }, lang)) }
                        td { @if tr["realized_pnl"].is_null() { "—" } @else { (signed_money(num(&tr["realized_pnl"]), lang)) } }
                        td { @if status == "open" {
                            button.btn.btn-small type="button" data-close=(tr["id"].as_str().unwrap_or_default()) { (t("Закрыть", lang)) }
                        } }
                    }
                } }
            } }
            nav.between.pad aria-label=(t("Навигация по журналу", lang)) {
                span aria-live="polite" {
                    (t("Страница", lang)) " " (current_page) " " (t("из", lang)) " " (page_count) " · "
                    ((current_page - 1) * 10 + 1) "–" ((current_page * 10).min(trades.len())) " / " (trades.len())
                }
                div.row {
                    button.btn.btn-outline type="button" data-page=(current_page.saturating_sub(1)) disabled[current_page == 1] { (t("Назад", lang)) }
                    button.btn.btn-outline type="button" data-page=(current_page + 1) disabled[current_page == page_count] { (t("Далее", lang)) }
                }
            }
        }
    };

    let stop_examples = format!(
        "{} Buy: {} ({}) · {} Sell: {} ({})",
        t("Стоп", lang),
        chart::quote(price * 0.98, lang),
        t("ниже входа", lang),
        t("Стоп", lang),
        chart::quote(price * 1.02, lang),
        t("выше входа", lang),
    );
    SimulatorParts {
        chart,
        status,
        journal,
        stop_examples,
    }
}

// ---------------- обучение ----------------

pub struct QuizView {
    pub lesson_id: String,
    pub result: Value,
    pub answers: std::collections::HashMap<String, String>,
    pub version: Option<i64>,
}

impl QuizView {
    /// Тело для `submit_course_quiz` в формате прежнего API.
    pub fn payload(&self) -> Value {
        let mut answers: Vec<(&String, &String)> = self.answers.iter().collect();
        answers.sort();
        serde_json::json!({
            "version": self.version,
            "answers": answers.iter().map(|(q, o)| serde_json::json!({ "question_id": q, "option_id": o })).collect::<Vec<_>>(),
        })
    }
}

pub fn learning_page(
    lang: Lang,
    staff: Option<&StaffUser>,
    lessons: &[Lesson],
    progress: &[Value],
    quiz: Option<&QuizView>,
    error: Option<&str>,
) -> Markup {
    let page = Page {
        lang,
        title: &t("Обучение", lang),
        path: "/obuchenie",
    };
    layout(
        &page,
        html! {
            main.wide {
                header.panel.header {
                    div { h1.brand { (t("Обучение", lang)) } p.muted { (t("Лекции и тесты для осознанных торговых решений.", lang)) } }
                    div.row {
                        (language_toggle(lang, "/obuchenie"))
                        (staff_controls(staff, lang))
                        a.btn.btn-outline href="/" { "← " (t("Назад к симулятору", lang)) }
                    }
                }
                section.panel.card {
                    div.between { div { h2 { (t("Учебный маршрут", lang)) } p.muted { (t("Изучите материал и проверьте себя.", lang)) } } span aria-hidden="true" { "📖" } }
                    @if let Some(error) = error {
                        div.alert role="alert" { (t(error, lang)) " " a.link href="/obuchenie" { (t("Повторить", lang)) } }
                    } @else if lessons.is_empty() {
                        p { (t("Уроки скоро появятся.", lang)) }
                    }
                    div.lessons {
                        @for (index, lesson) in lessons.iter().enumerate() {
                            @let saved = progress.iter().find(|p| p["lesson_id"] == lesson.id.as_str() && num(&p["lesson_version"]) as i64 == lesson.version);
                            @let quiz = quiz.filter(|q| q.lesson_id == lesson.id);
                            (lesson_card(lesson, index, saved, quiz, lang))
                        }
                    }
                }
            }
        },
    )
}

fn lesson_card(
    lesson: &Lesson,
    index: usize,
    saved: Option<&Value>,
    quiz: Option<&QuizView>,
    lang: Lang,
) -> Markup {
    let material: &Material = lesson.content.get(lang);
    let saved_score = saved.filter(|s| !s["score"].is_null());
    html! {
        details.lesson id={"lesson-" (lesson.id)} open[quiz.is_some()] data-progress={"/api/lessons/" (lesson.id) "/progress"} {
            summary {
                p.eyebrow { (t("Модуль", lang)) " " (index + 1) " · " (lesson.duration_minutes) " " (t("мин", lang)) }
                h3 { (material.title) }
                p.muted { (material.description) }
                p.eyebrow {
                    @if let Some(s) = saved_score { (t("Результат теста", lang)) ": " (num(&s["score"])) "/" (num(&s["total"])) }
                    @else { (lesson.quiz.len()) " · " (t("Вопросы для самопроверки", lang)) }
                }
            }
            div.lesson-body aria-label={(t("Лекционный материал", lang)) ": " (material.title)} {
                p.goal { (material.goal) }
                @for section in &material.sections {
                    section {
                        h4 { (section.title) }
                        @for p in &section.paragraphs { p { (p) } }
                        @if let Some(points) = &section.points { ul { @for p in points { li { (p) } } } }
                    }
                }
                section.goal { h4 { (t("Учебный пример", lang)) } p { (material.example) } }
                section { h4 { (t("Практика в симуляторе", lang)) } ol { @for step in &material.exercise { li { (step) } } } }
                @if let Some(sources) = material.sources.as_ref().filter(|s| !s.is_empty()) {
                    section { h4 { (t("Источники и дополнительное чтение", lang)) }
                        @for s in sources { p { a.link href=(s.href) target="_blank" rel="noreferrer" { (s.title) } } } }
                }
                (quiz_form(lesson, saved_score, quiz, lang))
            }
        }
    }
}

fn shuffled<T: Clone>(items: &[T]) -> Vec<T> {
    use rand::seq::SliceRandom;
    let mut items = items.to_vec();
    items.shuffle(&mut rand::thread_rng());
    items
}

fn quiz_form(
    lesson: &Lesson,
    saved: Option<&Value>,
    quiz: Option<&QuizView>,
    lang: Lang,
) -> Markup {
    let result = quiz
        .map(|q| &q.result)
        .filter(|r| r.get("feedback").is_some());
    let error = quiz.and_then(|q| q.result["error"].as_str());
    // Без результата — перемешиваем вопросы и варианты; после проверки — исходный порядок.
    let questions = if result.is_some() {
        lesson.quiz.clone()
    } else {
        shuffled(&lesson.quiz)
    };
    html! {
        form.quiz method="post" action={"/obuchenie/" (lesson.id) "/quiz#lesson-" (lesson.id)} {
            input type="hidden" name="version" value=(lesson.version);
            h4 { (t("Проверьте себя", lang)) }
            @if let (Some(s), None) = (saved, result) { p.muted { (t("Сохранённый результат", lang)) ": " (num(&s["score"])) "/" (num(&s["total"])) } }
            @for (index, q) in questions.iter().enumerate() {
                @let feedback = result.and_then(|r| r["feedback"].as_array()).and_then(|f| f.iter().find(|f| f["question_id"] == q.id.as_str()));
                @let options = if result.is_some() { q.options.clone() } else { shuffled(&q.options) };
                @let chosen = quiz.and_then(|v| v.answers.get(&q.id));
                fieldset disabled[result.is_some()] {
                    legend { (index + 1) ". " (q.prompt.get(lang)) }
                    div.options {
                        @for option in &options {
                            label.option {
                                input type="radio" name={"q:" (q.id)} value=(option.id) required checked[chosen == Some(&option.id)];
                                span { (option.text.get(lang)) }
                            }
                        }
                    }
                    @if let Some(f) = feedback {
                        @let correct = f["correct"].as_bool().unwrap_or(false);
                        p class=(if correct { "notice" } else { "alert" }) {
                            (t(if correct { "Верно." } else { "Неверно." }, lang)) " "
                            (f["explanation"][lang.code()].as_str().unwrap_or_default())
                        }
                    }
                }
            }
            @if let Some(error) = error { p.alert role="alert" { (t(error, lang)) } }
            @if let Some(r) = result {
                div role="status" {
                    p.strong { (t("Результат теста", lang)) ": " (num(&r["score"])) "/" (num(&r["total"])) ". "
                        (t(if r["passed"].as_bool() == Some(true) { "Тест пройден." } else { "Повторите материал и попробуйте ещё раз." }, lang)) }
                    a.btn.btn-outline href={"/obuchenie#lesson-" (lesson.id)} { (t("Пройти ещё раз", lang)) }
                }
            } @else {
                button.btn.btn-dark type="submit" { (t("Проверить ответы", lang)) }
            }
        }
    }
}

// ---------------- 404 и ошибки ----------------

pub fn message_page(lang: Lang, code: &str, title: &str, text: &str) -> Markup {
    let page = Page {
        lang,
        title: &t(title, lang),
        path: "/",
    };
    layout(
        &page,
        html! {
            main.narrow.center {
                p.eyebrow { (code) }
                h1 { (t(title, lang)) }
                p.muted { (t(text, lang)) }
                a.btn.btn-dark href="/" { (t("На главную", lang)) }
            }
        },
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn simulator_parts_tolerate_odd_states() {
        let state = json!({
            "forming_candle": { "time": "00:00:00", "open": 0, "high": 1, "low": 0, "close": 1, "volume": 0 },
            "current_price": 1, "balance": "10", "status": "active", "snapshot_at": "bad"
        });
        let parts = simulator_parts(&state, &SCENARIOS[1], Lang::Ru, 1, false);
        let chart = parts.chart.into_string();
        assert!(chart.contains("+1 (+0%)"), "{chart}");
        let status = parts.status.into_string();
        assert!(
            status.contains("○ нет данных") && status.contains("последняя цена от —"),
            "{status}"
        );
        let empty = simulator_parts(&json!({}), &SCENARIOS[0], Lang::En, 3, true);
        assert!(empty.chart.into_string().contains("—"));
    }
}
