//! Тонкий клиент PostgREST (Supabase REST API) с ключом service role.
//! Вся транзакционная логика по-прежнему живёт в SQL-функциях Supabase.

use reqwest::{header, Client, Method, StatusCode};
use serde::Deserialize;
use serde_json::Value;
use std::time::Duration;

#[derive(Debug, Clone, Deserialize, thiserror::Error)]
#[error("{message}")]
pub struct DbError {
    #[serde(default)]
    pub code: String,
    #[serde(default)]
    pub message: String,
}

impl DbError {
    fn new(message: impl Into<String>) -> Self {
        Self {
            code: String::new(),
            message: message.into(),
        }
    }
}

#[derive(Clone)]
pub struct Db {
    client: Client,
    base: String,
    key: String,
}

pub const NOT_CONFIGURED: &str =
    "Supabase не настроен. Добавьте SUPABASE_URL и SUPABASE_SECRET_KEY в .env.local.";

impl Db {
    pub fn new(url: &str, key: &str) -> Self {
        let client = Client::builder()
            .timeout(Duration::from_secs(20))
            .build()
            .expect("HTTP-клиент");
        Self {
            client,
            base: format!("{}/rest/v1", url.trim_end_matches('/')),
            key: key.to_owned(),
        }
    }

    async fn send(
        &self,
        method: Method,
        path: &str,
        prefer: Option<&str>,
        body: Option<&Value>,
    ) -> Result<Value, DbError> {
        let mut request = self
            .client
            .request(method, format!("{}/{}", self.base, path))
            .header("apikey", &self.key)
            .header(header::AUTHORIZATION, format!("Bearer {}", self.key))
            .header(header::ACCEPT, "application/json");
        if let Some(prefer) = prefer {
            request = request.header("Prefer", prefer);
        }
        if let Some(body) = body {
            request = request.json(body);
        }
        let response = request.send().await.map_err(|error| {
            tracing::warn!(%error, "запрос к Supabase не выполнен");
            DbError::new("Не удалось выполнить запрос к базе данных.")
        })?;
        let status = response.status();
        let text = response.text().await.unwrap_or_default();
        if !status.is_success() {
            return Err(serde_json::from_str::<DbError>(&text)
                .ok()
                .filter(|error| !error.message.is_empty())
                .unwrap_or_else(|| DbError::new("Не удалось выполнить запрос к базе данных.")));
        }
        if status == StatusCode::NO_CONTENT || text.trim().is_empty() {
            return Ok(Value::Null);
        }
        serde_json::from_str(&text)
            .map_err(|_| DbError::new("База данных вернула некорректный ответ."))
    }

    /// Вызов SQL-функции: `POST /rpc/<name>`.
    pub async fn rpc(&self, name: &str, args: Value) -> Result<Value, DbError> {
        self.send(Method::POST, &format!("rpc/{name}"), None, Some(&args))
            .await
    }

    /// `GET /<table>?<query>` — возвращает массив строк.
    pub async fn select(&self, table: &str, query: &str) -> Result<Vec<Value>, DbError> {
        as_rows(
            self.send(Method::GET, &format!("{table}?{query}"), None, None)
                .await?,
        )
    }

    pub async fn select_one(&self, table: &str, query: &str) -> Result<Option<Value>, DbError> {
        Ok(self.select(table, query).await?.into_iter().next())
    }

    pub async fn insert(
        &self,
        table: &str,
        query: &str,
        row: Value,
        prefer: &str,
    ) -> Result<Vec<Value>, DbError> {
        as_rows(
            self.send(
                Method::POST,
                &format!("{table}?{query}"),
                Some(prefer),
                Some(&row),
            )
            .await?,
        )
    }

    pub async fn update(
        &self,
        table: &str,
        query: &str,
        patch: Value,
    ) -> Result<Vec<Value>, DbError> {
        as_rows(
            self.send(
                Method::PATCH,
                &format!("{table}?{query}"),
                Some("return=representation"),
                Some(&patch),
            )
            .await?,
        )
    }

    pub async fn delete(&self, table: &str, query: &str) -> Result<Vec<Value>, DbError> {
        as_rows(
            self.send(
                Method::DELETE,
                &format!("{table}?{query}"),
                Some("return=representation"),
                None,
            )
            .await?,
        )
    }
}

fn as_rows(value: Value) -> Result<Vec<Value>, DbError> {
    match value {
        Value::Array(rows) => Ok(rows),
        Value::Null => Ok(Vec::new()),
        other => Ok(vec![other]),
    }
}

/// Значение для фильтра PostgREST (`eq.<value>`), безопасно закодированное для URL.
pub fn q(value: &str) -> String {
    url::form_urlencoded::byte_serialize(value.as_bytes()).collect()
}

/// PostgREST возвращает numeric как число или строку — приводим к f64.
pub fn num(value: &Value) -> f64 {
    match value {
        Value::Number(n) => n.as_f64().unwrap_or(f64::NAN),
        Value::String(s) => s.trim().parse().unwrap_or(f64::NAN),
        _ => f64::NAN,
    }
}

/// RPC, возвращающие `setof`, отдают массив; берём первую строку.
pub fn first(value: Value) -> Value {
    match value {
        Value::Array(mut rows) if !rows.is_empty() => rows.swap_remove(0),
        other => other,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn helpers() {
        assert_eq!(as_rows(json!({ "a": 1 })).unwrap(), vec![json!({ "a": 1 })]);
        assert!(as_rows(Value::Null).unwrap().is_empty());
        assert_eq!(num(&json!("12.5")), 12.5);
        assert_eq!(num(&json!(3)), 3.0);
        assert!(num(&json!(true)).is_nan());
        assert!(num(&json!("x")).is_nan());
        assert_eq!(first(json!([1, 2])), json!(1));
        assert_eq!(first(json!({ "a": 1 })), json!({ "a": 1 }));
        assert_eq!(first(json!([])), json!([]));
        assert_eq!(q("a b&c=ж"), "a+b%26c%3D%D0%B6");
    }
}
