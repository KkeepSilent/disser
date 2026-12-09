//! Настройки из переменных окружения (имена совпадают с прежней версией).

use crate::{db::Db, web::ApiError};

#[derive(Clone)]
pub struct Config {
    pub demo_username: String,
    pub demo_balance_raw: String,
    pub cron_secret: Option<String>,
}

impl Config {
    pub fn from_env() -> Self {
        let var = |name: &str| {
            std::env::var(name)
                .ok()
                .map(|v| v.trim().to_owned())
                .filter(|v| !v.is_empty())
        };
        Self {
            demo_username: var("DEMO_USERNAME")
                .unwrap_or_else(|| "edu".into())
                .to_lowercase(),
            demo_balance_raw: var("DEMO_BALANCE").unwrap_or_else(|| "25000".into()),
            cron_secret: var("CRON_SECRET"),
        }
    }

    pub fn demo_balance(&self) -> Result<f64, ApiError> {
        let value: f64 = self.demo_balance_raw.parse().unwrap_or(f64::NAN);
        let value = (value * 100.0).round() / 100.0;
        if !value.is_finite() || value <= 0.0 || value > 1_000_000_000_000.0 {
            return Err(ApiError::new(
                500,
                "DEMO_BALANCE должен быть положительным числом до 1 000 000 000 000.",
            ));
        }
        Ok(value)
    }
}

pub fn database_from_env() -> Option<Db> {
    let var = |name: &str| std::env::var(name).ok().filter(|v| !v.trim().is_empty());
    let url = var("SUPABASE_URL")?;
    let key = var("SUPABASE_SECRET_KEY").or_else(|| var("SUPABASE_SERVICE_ROLE_KEY"))?;
    Some(Db::new(url.trim(), key.trim()))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Один тест на все переменные окружения, чтобы параллельные тесты не мешали друг другу.
    #[test]
    fn reads_environment() {
        for name in [
            "DEMO_USERNAME",
            "DEMO_BALANCE",
            "CRON_SECRET",
            "SUPABASE_URL",
            "SUPABASE_SECRET_KEY",
            "SUPABASE_SERVICE_ROLE_KEY",
        ] {
            std::env::remove_var(name);
        }
        let defaults = Config::from_env();
        assert_eq!(defaults.demo_username, "edu");
        assert_eq!(defaults.demo_balance().unwrap(), 25000.0);
        assert!(defaults.cron_secret.is_none());
        assert!(database_from_env().is_none());

        std::env::set_var("DEMO_USERNAME", " Teacher ");
        std::env::set_var("DEMO_BALANCE", "1000.555");
        std::env::set_var("CRON_SECRET", "s");
        std::env::set_var("SUPABASE_URL", "https://x.supabase.co");
        assert!(database_from_env().is_none(), "без ключа база не настроена");
        std::env::set_var("SUPABASE_SERVICE_ROLE_KEY", "legacy");
        assert!(
            database_from_env().is_some(),
            "старое имя ключа тоже работает"
        );
        std::env::set_var("SUPABASE_SECRET_KEY", "sb_secret");
        assert!(database_from_env().is_some());
        let config = Config::from_env();
        assert_eq!(config.demo_username, "teacher");
        assert_eq!(config.demo_balance().unwrap(), 1000.56);
        assert_eq!(config.cron_secret.as_deref(), Some("s"));
        for bad in ["abc", "0", "2000000000000"] {
            let config = Config {
                demo_balance_raw: bad.into(),
                ..config.clone()
            };
            assert!(config.demo_balance().is_err(), "{bad}");
        }
        for name in [
            "DEMO_USERNAME",
            "DEMO_BALANCE",
            "CRON_SECRET",
            "SUPABASE_URL",
            "SUPABASE_SECRET_KEY",
            "SUPABASE_SERVICE_ROLE_KEY",
        ] {
            std::env::remove_var(name);
        }
    }
}
