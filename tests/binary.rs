//! Запуск собранного сервера: чтение настроек, ответ по HTTP и корректная остановка по SIGINT.

use std::{process::Command, time::Duration};

#[tokio::test]
async fn server_binary_starts_and_stops() {
    let port = std::net::TcpListener::bind("127.0.0.1:0")
        .unwrap()
        .local_addr()
        .unwrap()
        .port();
    let mut child = Command::new(env!("CARGO_BIN_EXE_trademind"))
        .env("PORT", port.to_string())
        .env("HOST", "127.0.0.1")
        .env_remove("SUPABASE_URL")
        .env_remove("SUPABASE_SECRET_KEY")
        .env_remove("SUPABASE_SERVICE_ROLE_KEY")
        .current_dir(std::env::temp_dir())
        .spawn()
        .unwrap();
    let mut body = String::new();
    for _ in 0..100 {
        if let Ok(response) = reqwest::get(format!("http://127.0.0.1:{port}/robots.txt")).await {
            body = response.text().await.unwrap();
            break;
        }
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
    assert_eq!(body, "User-Agent: *\nDisallow: /\n");
    let lessons = reqwest::get(format!("http://127.0.0.1:{port}/api/lessons"))
        .await
        .unwrap();
    assert_eq!(
        lessons.status(),
        503,
        "без Supabase API сообщает о настройке"
    );

    Command::new("kill")
        .args(["-INT", &child.id().to_string()])
        .status()
        .unwrap();
    let status = child.wait().unwrap();
    assert!(status.success(), "сервер завершился штатно: {status:?}");
}

#[path = "common/mod.rs"]
mod common;

fn bootstrap(dir: &std::path::Path, url: Option<&str>) -> std::process::Output {
    let mut command = Command::new(env!("CARGO_BIN_EXE_trademind"));
    command
        .arg("bootstrap-admin")
        .current_dir(dir)
        .env_remove("SUPABASE_SERVICE_ROLE_KEY");
    match url {
        Some(url) => command
            .env("SUPABASE_URL", url)
            .env("SUPABASE_SECRET_KEY", "k"),
        None => command
            .env_remove("SUPABASE_URL")
            .env_remove("SUPABASE_SECRET_KEY"),
    };
    command.output().unwrap()
}

// Многопоточный рантайм: процесс ждёт ответа имитации базы, пока тест блокирован на `output()`.
// Под tarpaulin (ptrace) дочерний процесс со scrypt падает; эту же логику покрывает
// `bootstrap_admin_in_process` ниже.
#[cfg_attr(tarpaulin, ignore)]
#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn bootstrap_admin_command() {
    let dir = std::env::temp_dir().join(format!("trademind-bootstrap-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&dir).unwrap();
    let mut db = common::seeded();
    db.staff.clear();
    let (mock, url) = common::spawn_mock(db).await;

    let created = bootstrap(&dir, Some(&url));
    assert!(created.status.success(), "{created:?}");
    assert!(String::from_utf8_lossy(&created.stdout).contains("Administrator created."));
    let file = dir.join(".local/admin-credentials.json");
    let credentials: serde_json::Value =
        serde_json::from_str(&std::fs::read_to_string(&file).unwrap()).unwrap();
    let hash = mock.lock().unwrap().staff[0]["password_hash"]
        .as_str()
        .unwrap()
        .to_owned();
    assert!(
        trademind::auth::verify_staff_password(
            credentials["password"].as_str().unwrap().into(),
            Some(hash)
        )
        .await
    );
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        assert_eq!(
            std::fs::metadata(&file).unwrap().permissions().mode() & 0o777,
            0o600
        );
    }

    let again = bootstrap(&dir, Some(&url));
    assert!(String::from_utf8_lossy(&again.stdout).contains("already exists"));

    mock.lock().unwrap().staff.clear();
    let refused = bootstrap(&dir, Some(&url));
    assert!(!refused.status.success());
    assert!(String::from_utf8_lossy(&refused.stderr).contains("refusing to overwrite"));

    std::fs::remove_file(&file).unwrap();
    mock.lock().unwrap().fail.insert(
        "staff_accounts".into(),
        (500, "XX000".into(), "insert failed".into()),
    );
    let failed = bootstrap(&dir, Some(&url));
    assert!(String::from_utf8_lossy(&failed.stderr).contains("insert failed"));

    let unconfigured = bootstrap(&dir, None);
    assert!(!unconfigured.status.success());
    assert!(String::from_utf8_lossy(&unconfigured.stderr).contains("SUPABASE_URL"));
    std::fs::remove_dir_all(&dir).unwrap();
}

#[test]
fn prepare_pages_command() {
    let dir = std::env::temp_dir().join(format!("trademind-pages-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(dir.join("docs/ru")).unwrap();
    std::fs::create_dir_all(dir.join("docs/en")).unwrap();
    let run = || {
        Command::new(env!("CARGO_BIN_EXE_prepare-pages"))
            .current_dir(&dir)
            .output()
            .unwrap()
    };
    let failed = run();
    assert!(!failed.status.success());
    std::fs::write(dir.join("docs/ru/README.md"), "# RU").unwrap();
    std::fs::write(dir.join("docs/en/README.md"), "# EN").unwrap();
    let ok = run();
    assert!(ok.status.success());
    assert!(String::from_utf8_lossy(&ok.stdout).contains("Prepared en/index.md"));
    std::fs::remove_dir_all(&dir).unwrap();
}

#[tokio::test]
async fn cli_dispatches_bootstrap_command() {
    for name in [
        "SUPABASE_URL",
        "SUPABASE_SECRET_KEY",
        "SUPABASE_SERVICE_ROLE_KEY",
    ] {
        std::env::remove_var(name);
    }
    let args = vec!["trademind".to_string(), "bootstrap-admin".to_string()];
    let original = std::env::current_dir().unwrap();
    let dir = std::env::temp_dir().join(format!("trademind-run-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&dir).unwrap();
    std::env::set_current_dir(&dir).unwrap();
    let code = trademind::cli::run(&args).await;
    std::env::set_current_dir(original).unwrap();
    assert_eq!(code, 1, "без Supabase команда завершается с ошибкой");
    std::fs::remove_dir_all(&dir).unwrap();
}

#[tokio::test]
async fn bootstrap_admin_in_process() {
    let dir = std::env::temp_dir().join(format!("trademind-cli-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&dir).unwrap();
    let mut db = common::seeded();
    db.staff.clear();
    let (mock, url) = common::spawn_mock(db).await;
    assert_eq!(trademind::cli::bootstrap(None, &dir).await, 1);
    let db = || Some(trademind::db::Db::new(&url, "k"));
    assert_eq!(trademind::cli::bootstrap(db(), &dir).await, 0);
    assert_eq!(mock.lock().unwrap().staff[0]["role"], "admin");
    assert!(dir.join(".local/admin-credentials.json").exists());
    assert_eq!(
        trademind::cli::bootstrap(db(), &dir).await,
        0,
        "администратор уже есть"
    );
    mock.lock().unwrap().staff.clear();
    assert_eq!(
        trademind::cli::bootstrap(db(), &dir).await,
        1,
        "файл не перезаписывается"
    );
    std::fs::remove_dir_all(&dir).unwrap();
}
