//! TradeMind Education — учебный торговый симулятор на Rust.
//!
//! Сервер на Axum: HTML-страницы рендерятся на сервере (maud), данные хранятся
//! в Supabase и читаются через PostgREST с ключом service role.

pub mod admin;
pub mod auth;
pub mod chart;
pub mod cli;
pub mod config;
pub mod db;
pub mod i18n;
pub mod learning;
pub mod market;
pub mod mentor;
pub mod pages;
pub mod routes;
pub mod tools;
pub mod web;

use axum::{
    http::{header, HeaderMap, HeaderName, HeaderValue},
    response::{IntoResponse, Response},
    routing::get,
    Router,
};
use std::sync::Arc;
use tower_http::set_header::SetResponseHeaderLayer;

pub struct AppState {
    pub db: Option<db::Db>,
    pub config: config::Config,
}

pub type SharedState = Arc<AppState>;

const APP_CSS: &str = include_str!("../assets/app.css");
const APP_JS: &str = include_str!("../assets/app.js");
const ICON: &str = include_str!("../assets/icon.svg");

fn asset(content_type: &'static str, body: &'static str) -> Response {
    let mut response = body.into_response();
    let headers = response.headers_mut();
    headers.insert(header::CONTENT_TYPE, HeaderValue::from_static(content_type));
    headers.insert(
        header::CACHE_CONTROL,
        HeaderValue::from_static("public, max-age=3600"),
    );
    response
}

const PERMISSIONS: &str = "camera=(), microphone=(), geolocation=()";
const SECURITY_HEADERS: [(&str, &str); 4] = [
    ("x-content-type-options", "nosniff"),
    ("x-frame-options", "DENY"),
    ("referrer-policy", "strict-origin-when-cross-origin"),
    ("permissions-policy", PERMISSIONS),
];

async fn fallback(uri: axum::http::Uri, headers: HeaderMap) -> Response {
    if uri.path().starts_with("/api/") {
        routes::api::not_found()
    } else {
        routes::ui::not_found(i18n::Lang::from_headers(&headers))
    }
}

/// Полное приложение с маршрутами и заголовками безопасности.
pub fn app(state: AppState) -> Router {
    let mut router = Router::new()
        .merge(routes::api::router())
        .merge(routes::ui::router())
        .route(
            "/assets/app.css",
            get(|| async { asset("text/css; charset=utf-8", APP_CSS) }),
        )
        .route(
            "/assets/app.js",
            get(|| async { asset("text/javascript; charset=utf-8", APP_JS) }),
        )
        .route(
            "/assets/icon.svg",
            get(|| async { asset("image/svg+xml", ICON) }),
        )
        .fallback(fallback)
        .with_state(Arc::new(state));
    for (name, value) in SECURITY_HEADERS {
        router = router.layer(SetResponseHeaderLayer::overriding(
            HeaderName::from_static(name),
            HeaderValue::from_static(value),
        ));
    }
    router
}
