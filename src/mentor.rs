//! Rule-based наставник: проверка риска, стопа и дисциплины после сделки.

use chrono::{DateTime, Utc};
use serde_json::Value;

use crate::db::num;

#[derive(Clone, Debug, PartialEq)]
pub struct Feedback {
    pub title: &'static str,
    pub message: &'static str,
    pub risk_score: u8,
}

/// Сделка из базы в виде, нужном наставнику.
pub struct TradeView {
    pub entry_price: f64,
    pub quantity: f64,
    pub stop_loss: Option<f64>,
    pub risk_percent: f64,
    pub created_at: Option<DateTime<Utc>>,
}

impl TradeView {
    pub fn from_row(row: &Value) -> Self {
        Self {
            entry_price: num(&row["entry_price"]),
            quantity: num(&row["quantity"]),
            stop_loss: if row["stop_loss"].is_null() {
                None
            } else {
                Some(num(&row["stop_loss"]))
            },
            risk_percent: num(&row["risk_percent"]),
            created_at: row["created_at"]
                .as_str()
                .and_then(|s| DateTime::parse_from_rfc3339(s).ok())
                .map(|d| d.with_timezone(&Utc)),
        }
    }
}

pub fn analyze_trade(
    trade: &TradeView,
    previous: &[TradeView],
    balance: f64,
    now: DateTime<Utc>,
) -> Vec<Feedback> {
    let mut feedback = Vec::new();
    if trade.stop_loss.is_none_or(|stop| stop == 0.0) {
        feedback.push(Feedback {
            title: "Нет стоп-лосса",
            message: "Сделка открыта без заранее заданного стоп-лосса. Для обучения это хороший момент: перед входом нужно понимать, где идея сделки станет неверной.",
            risk_score: 35,
        });
    }
    if trade.risk_percent > 3.0 {
        feedback.push(Feedback {
            title: "Риск выше учебного лимита",
            message: "Риск на сделку выше 3% виртуального капитала. На раннем этапе полезнее тренировать дисциплину с риском около 1-2%.",
            risk_score: 45,
        });
    }
    let recent = previous
        .iter()
        .filter(|item| {
            item.created_at
                .is_some_and(|created| (now - created).num_milliseconds() < 10 * 60 * 1000)
        })
        .count();
    if recent >= 2 {
        feedback.push(Feedback {
            title: "Похоже на overtrading",
            message: "За короткое время открыто несколько сделок. Перед следующей сделкой сформулируй причину входа и максимальный убыток.",
            risk_score: 25,
        });
    }
    if balance > 0.0 && trade.quantity * trade.entry_price >= balance * 0.25 {
        feedback.push(Feedback {
            title: "Крупная позиция",
            message: "Позиция занимает не меньше четверти капитала. Уменьшите размер — проверьте, соответствует ли он вашему плану риска.",
            risk_score: 20,
        });
    }
    if feedback.is_empty() {
        feedback.push(Feedback {
            title: "Сделка выглядит дисциплинированно",
            message: "Есть контроль размера позиции и риска. Следующий шаг: после выхода из сделки сравнить результат с первоначальным планом.",
            risk_score: 5,
        });
    }
    feedback
}

#[cfg(test)]
mod tests {
    use super::*;

    fn trade(stop: Option<f64>, risk: f64, quantity: f64) -> TradeView {
        TradeView {
            entry_price: 100.0,
            quantity,
            stop_loss: stop,
            risk_percent: risk,
            created_at: Some(Utc::now()),
        }
    }

    #[test]
    fn disciplined_trade() {
        let result = analyze_trade(&trade(Some(95.0), 1.0, 1.0), &[], 25_000.0, Utc::now());
        assert_eq!(result.len(), 1);
        assert_eq!(result[0].risk_score, 5);
    }

    #[test]
    fn risky_trade_collects_all_warnings() {
        let previous = [trade(None, 1.0, 1.0), trade(None, 1.0, 1.0)];
        let result = analyze_trade(&trade(None, 5.0, 100.0), &previous, 25_000.0, Utc::now());
        let scores: Vec<u8> = result.iter().map(|f| f.risk_score).collect();
        assert_eq!(scores, vec![35, 45, 25, 20]);
    }
}
