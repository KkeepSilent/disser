//! Служебные команды: создание первого администратора и подготовка страниц документации.

use once_cell::sync::Lazy;
use regex::{Captures, Regex};
use serde_json::json;
use std::path::{Path, PathBuf};

use crate::{auth, db::Db};

/// Создаёт администратора `admin` со случайным паролем, если его ещё нет.
/// Пароль не печатается, а записывается в `<dir>/.local/admin-credentials.json` (права 0600).
pub async fn bootstrap_admin(db: &Db, dir: &Path) -> Result<String, String> {
    let existing = db
        .select_one("staff_accounts", "select=id&role=eq.admin")
        .await
        .map_err(|e| e.message)?;
    if existing.is_some() {
        return Ok("Administrator already exists in Supabase. To change its password, use /admin → Change my password. \
                   The local credentials file is only the initial handoff; editing it does not change the database."
            .into());
    }
    let local = dir.join(".local");
    let file = local.join("admin-credentials.json");
    if file.exists() {
        return Err("A credentials file already exists; refusing to overwrite it.".into());
    }
    let password = {
        use rand::RngCore;
        let mut bytes = [0u8; 18];
        rand::thread_rng().fill_bytes(&mut bytes);
        hex::encode(bytes)
    };
    let password_hash = auth::hash_staff_password(password.clone()).await;
    db.insert(
        "staff_accounts",
        "select=id",
        json!({ "username": "admin", "password_hash": password_hash, "role": "admin" }),
        "return=minimal",
    )
    .await
    .map_err(|e| e.message)?;
    std::fs::create_dir_all(&local).map_err(|e| e.to_string())?;
    let content = serde_json::to_string_pretty(&json!({ "username": "admin", "password": password, "login": "http://127.0.0.1:3000/admin/login" })).unwrap();
    let mut options = std::fs::OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
    std::io::Write::write_all(
        &mut options.open(&file).map_err(|e| e.to_string())?,
        content.as_bytes(),
    )
    .map_err(|e| e.to_string())?;
    Ok("Administrator created. Credentials saved locally to .local/admin-credentials.json; no password was printed.".into())
}

struct Entry {
    language: &'static str,
    source: &'static str,
    target: &'static str,
    title: &'static str,
    permalink: &'static str,
}

const ENTRIES: [Entry; 2] = [
    Entry {
        language: "ru",
        source: "docs/ru/README.md",
        target: "index.md",
        title: "Документация TradeMind Education",
        permalink: "/",
    },
    Entry {
        language: "en",
        source: "docs/en/README.md",
        target: "en/index.md",
        title: "TradeMind Education Documentation",
        permalink: "/en/",
    },
];

static FRONT_MATTER: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"^---\r?\n[\s\S]*?\r?\n---\r?\n").unwrap());
static LINK: Lazy<Regex> = Lazy::new(|| Regex::new(r"(\[[^\]]*\])\(([^)]+)\)").unwrap());
static ABSOLUTE: Lazy<Regex> = Lazy::new(|| Regex::new(r"(?i)^(?:[a-z]+:|/|#)").unwrap());

/// Нормализует путь без обращения к файловой системе (`a/b/../c` → `a/c`).
fn normalize(path: &Path) -> PathBuf {
    let mut out = PathBuf::new();
    for part in path.components() {
        match part {
            std::path::Component::ParentDir => {
                out.pop();
            }
            std::path::Component::CurDir => {}
            other => out.push(other),
        }
    }
    out
}

fn relative(from_dir: &Path, to: &Path) -> String {
    let from: Vec<_> = from_dir.components().collect();
    let target: Vec<_> = to.components().collect();
    let common = from.iter().zip(&target).take_while(|(a, b)| a == b).count();
    let mut parts: Vec<String> = vec!["..".into(); from.len() - common];
    parts.extend(
        target[common..]
            .iter()
            .map(|c| c.as_os_str().to_string_lossy().into_owned()),
    );
    parts.join("/")
}

/// Порт `scripts/prepare-pages.mjs`: копирует индексы документации в страницы GitHub Pages
/// и переписывает относительные ссылки. Возвращает список подготовленных файлов.
pub fn prepare_pages(root: &Path) -> Result<Vec<String>, String> {
    let mut prepared = Vec::new();
    for entry in &ENTRIES {
        let source = std::fs::read_to_string(root.join(entry.source))
            .map_err(|e| format!("{}: {e}", entry.source))?;
        let source = source.trim_start_matches('\u{feff}');
        let source = FRONT_MATTER.replace(source, "");
        let source_dir = Path::new(entry.source).parent().unwrap();
        let target_dir = Path::new(entry.target).parent().unwrap();
        let mut broken = None;
        let content = LINK.replace_all(&source, |caps: &Captures| {
            let (label, href) = (&caps[1], &caps[2]);
            if ABSOLUTE.is_match(href) {
                return caps[0].to_string();
            }
            let (file, fragment) = match href.split_once('#') {
                Some((file, fragment)) => (file, Some(fragment)),
                None => (href, None),
            };
            let absolute = normalize(&source_dir.join(file));
            if !root.join(&absolute).exists() {
                broken.get_or_insert_with(|| {
                    format!("Broken documentation link: {} → {href}", entry.source)
                });
                return caps[0].to_string();
            }
            let destination = ENTRIES
                .iter()
                .find(|item| Path::new(item.source) == absolute)
                .map(|item| PathBuf::from(item.target))
                .unwrap_or(absolute);
            let link = relative(target_dir, &destination);
            match fragment {
                Some(fragment) => format!("{label}({link}#{fragment})"),
                None => format!("{label}({link})"),
            }
        });
        if let Some(error) = broken {
            return Err(error);
        }
        let output = format!(
            "---\nlayout: default\ntitle: {}\nlang: {}\npermalink: {}\n---\n\n<!-- Generated from {}; run cargo run --bin prepare-pages after updating it. -->\n\n{}\n",
            entry.title,
            entry.language,
            entry.permalink,
            entry.source,
            content.trim()
        );
        let target = root.join(entry.target);
        std::fs::create_dir_all(target.parent().unwrap()).map_err(|e| e.to_string())?;
        std::fs::write(&target, output).map_err(|e| e.to_string())?;
        prepared.push(format!("Prepared {} from {}", entry.target, entry.source));
    }
    Ok(prepared)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_root(name: &str) -> PathBuf {
        let root = std::env::temp_dir().join(format!("trademind-{name}-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(root.join("docs/ru")).unwrap();
        std::fs::create_dir_all(root.join("docs/en")).unwrap();
        root
    }

    #[test]
    fn prepares_pages_and_rewrites_links() {
        let root = temp_root("pages");
        std::fs::write(root.join("docs/ru/api.md"), "api").unwrap();
        std::fs::write(
            root.join("docs/ru/README.md"),
            "\u{feff}---\ntitle: x\n---\n# Документация\n[API](api.md#маршруты) [EN](../en/README.md) [сайт](https://x.dev) [якорь](#a) [./](./api.md)\n",
        )
        .unwrap();
        std::fs::write(
            root.join("docs/en/README.md"),
            "# Docs\n[RU](../ru/README.md)\n",
        )
        .unwrap();
        let done = prepare_pages(&root).unwrap();
        assert_eq!(
            done,
            vec![
                "Prepared index.md from docs/ru/README.md",
                "Prepared en/index.md from docs/en/README.md"
            ]
        );
        let ru = std::fs::read_to_string(root.join("index.md")).unwrap();
        assert!(ru.starts_with("---\nlayout: default\ntitle: Документация TradeMind Education\nlang: ru\npermalink: /\n---"));
        assert!(ru.contains("[API](docs/ru/api.md#маршруты)"));
        assert!(ru.contains("[EN](en/index.md)"));
        assert!(ru.contains("[сайт](https://x.dev) [якорь](#a) [./](docs/ru/api.md)"));
        assert!(!ru.contains("title: x"));
        let en = std::fs::read_to_string(root.join("en/index.md")).unwrap();
        assert!(en.contains("[RU](../index.md)"));
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn reports_broken_links_and_missing_files() {
        let root = temp_root("broken");
        assert!(prepare_pages(&root)
            .unwrap_err()
            .contains("docs/ru/README.md"));
        std::fs::write(root.join("docs/ru/README.md"), "[x](missing.md)").unwrap();
        assert_eq!(
            prepare_pages(&root).unwrap_err(),
            "Broken documentation link: docs/ru/README.md → missing.md"
        );
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn path_helpers() {
        assert_eq!(
            normalize(Path::new("docs/ru/./../en/a.md")),
            PathBuf::from("docs/en/a.md")
        );
        assert_eq!(
            relative(Path::new("en"), Path::new("docs/en/a.md")),
            "../docs/en/a.md"
        );
        assert_eq!(relative(Path::new(""), Path::new("index.md")), "index.md");
    }
}
