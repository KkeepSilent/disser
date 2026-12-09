//! Совместимость с прежней реализацией на Node.js: эталоны в `tests/fixtures/node-reference.json`
//! получены исходным TypeScript-кодом (`price-path.ts`, `staff-password.ts`).

use serde_json::Value;
use trademind::{auth, market};

fn reference() -> Value {
    serde_json::from_str(include_str!("fixtures/node-reference.json")).unwrap()
}

#[test]
fn price_paths_match_node_bit_for_bit() {
    let reference = reference();
    let seed = reference["seed"].as_str().unwrap();
    for scenario in &market::SCENARIOS {
        let path = market::market_path_with_seed(seed, scenario);
        let expected_prices: Vec<f64> =
            serde_json::from_value(reference["paths"][scenario.id].clone()).unwrap();
        let expected_volumes: Vec<f64> =
            serde_json::from_value(reference["volumes"][scenario.id].clone()).unwrap();
        assert_eq!(path.prices, expected_prices, "цены {}", scenario.id);
        assert_eq!(path.volumes, expected_volumes, "объёмы {}", scenario.id);
    }
}

#[test]
fn noise_matches_node() {
    let reference = reference();
    let seed = reference["seed"].as_str().unwrap();
    for (index, value) in reference["noise"].as_array().unwrap().iter().enumerate() {
        assert_eq!(market::noise(seed, "price", index), value.as_f64().unwrap());
    }
}

#[tokio::test]
async fn staff_password_hashes_from_node_verify() {
    let reference = reference();
    let hash = reference["staff_hash"].as_str().unwrap().to_owned();
    let password = reference["staff_password"].as_str().unwrap().to_owned();
    assert!(auth::verify_staff_password(password.clone(), Some(hash.clone())).await);
    assert!(!auth::verify_staff_password(format!("{password}x"), Some(hash.clone())).await);
    assert!(!auth::verify_staff_password(password, Some("scrypt:bad".into())).await);
}

#[test]
fn random_paths_are_fresh() {
    let a = market::generate_market_path(&market::SCENARIOS[0]);
    let b = market::generate_market_path(&market::SCENARIOS[0]);
    assert_eq!(a.prices.len(), market::TOTAL_TICKS);
    assert_eq!(a.volumes.len(), market::TOTAL_TICKS);
    assert_ne!(a.prices, b.prices);
}
