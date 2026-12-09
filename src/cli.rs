//! Точка входа исполняемого файла: сервер или служебная команда `bootstrap-admin`.

use std::path::Path;

use crate::{app, config, db::Db, tools, AppState};

/// Создание первого администратора. Возвращает код завершения процесса.
pub async fn bootstrap(db: Option<Db>, dir: &Path) -> i32 {
    let Some(db) = db else {
        eprintln!("{}", crate::db::NOT_CONFIGURED);
        return 1;
    };
    match tools::bootstrap_admin(&db, dir).await {
        Ok(message) => {
            println!("{message}");
            0
        }
        Err(error) => {
            eprintln!("{error}");
            1
        }
    }
}

/// Запуск: `trademind` — веб-сервер, `trademind bootstrap-admin` — первый администратор.
pub async fn run(args: &[String]) -> i32 {
    let _ = dotenvy::from_filename(".env.local");
    let _ = dotenvy::dotenv();
    let _ = tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env().unwrap_or_else(|_| "info".into()),
        )
        .try_init();

    let db = config::database_from_env();
    if args.get(1).map(String::as_str) == Some("bootstrap-admin") {
        return bootstrap(db, &std::env::current_dir().expect("текущая папка")).await;
    }
    if db.is_none() {
        tracing::warn!("{}", crate::db::NOT_CONFIGURED);
    }
    let state = AppState {
        db,
        config: config::Config::from_env(),
    };
    let host = std::env::var("HOST").unwrap_or_else(|_| "127.0.0.1".into());
    let port = std::env::var("PORT").unwrap_or_else(|_| "3000".into());
    let listener = tokio::net::TcpListener::bind(format!("{host}:{port}"))
        .await
        .expect("не удалось открыть порт");
    tracing::info!("TradeMind Education: http://{host}:{port}");
    axum::serve(listener, app(state))
        .with_graceful_shutdown(async {
            let _ = tokio::signal::ctrl_c().await;
        })
        .await
        .expect("сервер остановлен с ошибкой");
    0
}
