//! Сценарии и генератор случайного пути цены (HMAC-SHA-256), а также вызов
//! транзакционной функции `get_authenticated_live_state`.

use hmac::{Hmac, Mac};
use rand::RngCore;
use serde_json::{json, Value};
use sha2::Sha256;

use crate::{
    auth,
    db::{Db, DbError},
    web::ApiError,
};

#[derive(Clone, Copy, Debug)]
pub struct EventProfile {
    pub probability: f64,
    pub amplitude: f64,
    pub reversion: f64,
}

#[derive(Clone, Copy, Debug)]
pub struct Scenario {
    pub id: &'static str,
    pub title: &'static str,
    pub asset: &'static str,
    pub description: &'static str,
    pub lesson_focus: &'static str,
    pub start_price: f64,
    pub drift: f64,
    pub volatility: f64,
    pub base_volume: f64,
    pub candle_ticks: u32,
    pub event_profile: Option<EventProfile>,
}

pub const SCENARIOS: [Scenario; 3] = [
    Scenario {
        id: "uptrend-basics",
        title: "Растущий рынок",
        asset: "BTC",
        description: "Случайные колебания с умеренной вероятностью роста.",
        lesson_focus: "Не входить импульсивно после сильной свечи.",
        start_price: 67000.0,
        drift: 0.000015,
        volatility: 0.0007,
        base_volume: 12.0,
        candle_ticks: 15,
        event_profile: None,
    },
    Scenario {
        id: "false-breakout",
        title: "Ложный пробой",
        asset: "SOL",
        description:
            "Случайные всплески могут сменяться откатами. Момент пробоя заранее неизвестен.",
        lesson_focus: "Проверять риск до входа и не догонять пробой.",
        start_price: 76.0,
        drift: 0.0,
        volatility: 0.0012,
        base_volume: 90.0,
        candle_ticks: 15,
        event_profile: Some(EventProfile {
            probability: 0.008,
            amplitude: 0.008,
            reversion: 0.12,
        }),
    },
    Scenario {
        id: "panic-selloff",
        title: "Паническая распродажа",
        asset: "ETH",
        description:
            "Высокая волатильность и отрицательный дрейф без гарантированного движения вниз.",
        lesson_focus: "Ограничивать убыток и не увеличивать позицию на эмоциях.",
        start_price: 1900.0,
        drift: -0.00002,
        volatility: 0.002,
        base_volume: 45.0,
        candle_ticks: 15,
        event_profile: None,
    },
];

pub fn scenario(id: &str) -> Option<&'static Scenario> {
    SCENARIOS.iter().find(|item| item.id == id)
}

pub const TOTAL_TICKS: usize = 1800;

/// Псевдослучайное число в [0, 1): первые 4 байта HMAC-SHA-256(seed, "stream:index").
/// Совпадает побайтно с прежней реализацией на Node.js.
pub fn noise(seed: &str, stream: &str, index: usize) -> f64 {
    let mut mac =
        Hmac::<Sha256>::new_from_slice(seed.as_bytes()).expect("HMAC принимает ключ любой длины");
    mac.update(format!("{stream}:{index}").as_bytes());
    let digest = mac.finalize().into_bytes();
    u32::from_be_bytes([digest[0], digest[1], digest[2], digest[3]]) as f64 / 4_294_967_296.0
}

fn round6(value: f64) -> f64 {
    (value * 1e6).round() / 1e6
}

pub fn generate_price_path(
    seed: &str,
    scenario: &Scenario,
    total_ticks: usize,
) -> Result<Vec<f64>, String> {
    let Scenario {
        start_price,
        drift,
        volatility,
        event_profile,
        ..
    } = *scenario;
    if seed.is_empty()
        || !start_price.is_finite()
        || start_price <= 0.0
        || !drift.is_finite()
        || !volatility.is_finite()
        || !(0.0..=0.1).contains(&volatility)
        || drift.abs() > 0.1
        || !(2..=1800).contains(&total_ticks)
    {
        return Err("Некорректные параметры генератора рынка.".into());
    }
    let mut path = Vec::with_capacity(total_ticks);
    path.push(start_price);
    let mut impulse = 0.0;
    for index in 1..total_ticks {
        let mut event = 0.0;
        if let Some(profile) = event_profile {
            event = -impulse * profile.reversion;
            impulse += event;
            if noise(seed, "event", index) < profile.probability {
                let jump = (noise(seed, "direction", index) * 2.0 - 1.0) * profile.amplitude;
                impulse += jump;
                event += jump;
            }
        }
        let change = drift + (noise(seed, "price", index) * 2.0 - 1.0) * volatility + event;
        let price = (path[index - 1] * (1.0 + change))
            .min(start_price * 10.0)
            .max(start_price * 0.1);
        path.push(round6(price));
    }
    Ok(path)
}

pub struct MarketPath {
    pub prices: Vec<f64>,
    pub volumes: Vec<f64>,
}

pub fn market_path_with_seed(seed: &str, scenario: &Scenario) -> MarketPath {
    let prices =
        generate_price_path(seed, scenario, TOTAL_TICKS).expect("параметры сценариев корректны");
    let volumes = (0..TOTAL_TICKS)
        .map(|index| {
            ((scenario.base_volume * (0.25 + noise(seed, "volume", index) * 1.5)) * 1e4).round()
                / 1e4
        })
        .collect();
    MarketPath { prices, volumes }
}

/// Новый путь со случайным 256-битным зерном.
pub fn generate_market_path(scenario: &Scenario) -> MarketPath {
    let mut bytes = [0u8; 32];
    rand::thread_rng().fill_bytes(&mut bytes);
    market_path_with_seed(&hex::encode(bytes), scenario)
}

fn is_uuid(value: &str) -> bool {
    uuid::Uuid::try_parse(value).is_ok() && value.len() == 36
}

fn as_number(value: &Value) -> f64 {
    match value {
        Value::Number(n) => n.as_f64().unwrap_or(f64::NAN),
        Value::String(s) if s.trim().is_empty() => 0.0,
        Value::String(s) => s.trim().parse().unwrap_or(f64::NAN),
        Value::Null => 0.0,
        Value::Bool(b) => f64::from(u8::from(*b)),
        _ => f64::NAN,
    }
}

/// Результат вызова живого рынка: состояние и признак продления сессии.
pub struct LiveResult {
    pub state: Value,
    pub renewed: bool,
}

/// Порт `liveResponse`: валидация ввода и вызов `get_authenticated_live_state`.
/// `token` — значение cookie сессии пользователя.
pub async fn live(
    db: &Db,
    token: &str,
    input: &Value,
    action: &str,
) -> Result<LiveResult, ApiError> {
    if !input.is_object() {
        return Err(ApiError::new(400, "Некорректный запрос."));
    }
    let Some(scenario) = input["scenario_id"].as_str().and_then(scenario) else {
        return Err(ApiError::new(400, "Сценарий не найден."));
    };
    let session_id = input["session_id"].as_str().filter(|id| is_uuid(id));
    if action != "get" && session_id.is_none() {
        return Err(ApiError::new(409, "Обновите экран: сеанс не найден."));
    }
    let trade_id = input["trade_id"].as_str().filter(|id| is_uuid(id));
    if action == "close" && trade_id.is_none() {
        return Err(ApiError::new(400, "Сделка не найдена."));
    }
    let trading = action == "buy" || action == "sell";
    let quantity = as_number(&input["quantity"]);
    let stop = match &input["stop_loss"] {
        Value::Null => None,
        Value::String(s) if s.is_empty() => None,
        other => Some(as_number(other)),
    };
    let expected = as_number(&input["expected_price"]);
    if trading
        && (!quantity.is_finite()
            || !(0.01..=1e9).contains(&quantity)
            || !expected.is_finite()
            || expected <= 0.0
            || stop.is_some_and(|stop| !stop.is_finite() || stop <= 0.0))
    {
        return Err(ApiError::new(
            400,
            "Проверьте размер позиции, текущую цену и стоп-лосс.",
        ));
    }
    let proposal =
        (session_id.is_none() || action == "restart").then(|| generate_market_path(scenario));
    let args = json!({
        "p_token_hash": auth::digest(token),
        "p_scenario_id": scenario.id,
        "p_prices": proposal.as_ref().map(|p| &p.prices),
        "p_volumes": proposal.as_ref().map(|p| &p.volumes),
        "p_action": action,
        "p_session_id": session_id,
        "p_candle_ticks": if action == "speed" { json!(as_number(&input["candle_ticks"])) } else { Value::Null },
        "p_asset": scenario.asset,
        "p_quantity": if trading { json!(quantity) } else { Value::Null },
        "p_stop": if trading { json!(stop) } else { Value::Null },
        "p_expected_price": if trading { json!(expected) } else { Value::Null },
        "p_trade_id": trade_id,
    });
    match db.rpc("get_authenticated_live_state", args).await {
        Ok(mut state) => {
            let renewed = state
                .get("session_renewed")
                .and_then(Value::as_bool)
                .unwrap_or(false);
            if let Some(object) = state.as_object_mut() {
                object.remove("session_renewed");
            }
            Ok(LiveResult { state, renewed })
        }
        Err(error) => Err(live_error(error)),
    }
}

fn live_error(error: DbError) -> ApiError {
    if error.code == "P0401" {
        return ApiError::unauthorized();
    }
    let conflict = ["40001", "P0409", "P0002"].contains(&error.code.as_str())
        || error.message.contains("Недостаточно");
    let mut api = ApiError::new(if conflict { 409 } else { 400 }, error.message.clone());
    api.body["needs_initialization"] = json!(error.code == "P0002");
    api
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn path_is_deterministic_and_bounded() {
        let a = generate_price_path("seed", &SCENARIOS[1], 1800).unwrap();
        let b = generate_price_path("seed", &SCENARIOS[1], 1800).unwrap();
        assert_eq!(a, b);
        assert_eq!(a.len(), 1800);
        assert_eq!(a[0], 76.0);
        assert!(a.iter().all(|p| *p >= 7.6 && *p <= 760.0));
        assert!(generate_price_path("", &SCENARIOS[0], 10).is_err());
        assert!(generate_price_path("s", &SCENARIOS[0], 1801).is_err());
    }

    #[test]
    fn numbers_from_json() {
        assert_eq!(as_number(&json!(" 2.5 ")), 2.5);
        assert_eq!(as_number(&json!("")), 0.0);
        assert_eq!(as_number(&Value::Null), 0.0);
        assert_eq!(as_number(&json!(true)), 1.0);
        assert!(as_number(&json!([1])).is_nan());
        assert!(as_number(&json!("x")).is_nan());
        assert!(is_uuid("00000000-0000-4000-8000-000000000001"));
        assert!(!is_uuid("00000000000040008000000000000001"));
        assert_eq!(scenario("panic-selloff").unwrap().asset, "ETH");
    }

    #[test]
    fn noise_is_in_unit_interval() {
        for index in 0..500 {
            let value = noise("abc", "price", index);
            assert!((0.0..1.0).contains(&value));
        }
    }
}
