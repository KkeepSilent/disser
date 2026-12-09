//! Свечной график с объёмом, отрисованный на сервере в SVG.
//! Порт `getChartScale` и компонентов CandleShape/VolumeBar прежней версии.

use maud::{html, Markup};
use serde_json::Value;

use crate::{
    db::num,
    i18n::{number, t, Lang},
};

#[derive(Clone, Debug, PartialEq)]
pub struct Candle {
    pub time: String,
    pub open: f64,
    pub high: f64,
    pub low: f64,
    pub close: f64,
    pub volume: f64,
}

impl Candle {
    pub fn from_value(value: &Value) -> Option<Self> {
        let candle = Self {
            time: value["time"].as_str()?.to_owned(),
            open: num(&value["open"]),
            high: num(&value["high"]),
            low: num(&value["low"]),
            close: num(&value["close"]),
            volume: num(&value["volume"]),
        };
        [
            candle.open,
            candle.high,
            candle.low,
            candle.close,
            candle.volume,
        ]
        .iter()
        .all(|v| v.is_finite())
        .then_some(candle)
    }
}

pub struct OpenTrade {
    pub side: String,
    pub entry: f64,
    pub stop: Option<f64>,
}

#[derive(Debug, PartialEq)]
pub struct EdgeStops {
    pub up: bool,
    pub boundary: f64,
    pub prices: Vec<f64>,
}

#[derive(Debug)]
pub struct Scale {
    pub min: f64,
    pub max: f64,
    pub ticks: Vec<f64>,
    pub inside_stops: Vec<f64>,
    pub edge_stops: Vec<EdgeStops>,
    pub decimals: usize,
}

fn fmin(values: impl Iterator<Item = f64>) -> f64 {
    values.fold(f64::INFINITY, f64::min)
}
fn fmax(values: impl Iterator<Item = f64>) -> f64 {
    values.fold(f64::NEG_INFINITY, f64::max)
}

pub fn chart_scale(candles: &[Candle], current: f64, trades: &[OpenTrade]) -> Scale {
    let candle_prices: Vec<f64> = std::iter::once(current)
        .chain(candles.iter().flat_map(|c| [c.low, c.high]))
        .collect();
    let candle_min = fmin(candle_prices.iter().copied());
    let candle_max = fmax(candle_prices.iter().copied());
    let tolerance = current * 0.01;
    let mut stops: Vec<f64> = Vec::new();
    for stop in trades
        .iter()
        .filter_map(|t| t.stop)
        .filter(|p| p.is_finite() && *p > 0.0)
    {
        if !stops.contains(&stop) {
            stops.push(stop);
        }
    }
    let nearby: Vec<f64> = stops
        .iter()
        .copied()
        .filter(|p| *p >= candle_min - tolerance && *p <= candle_max + tolerance)
        .collect();
    let entries: Vec<f64> = trades
        .iter()
        .map(|t| t.entry)
        .filter(|p| p.is_finite() && *p > 0.0)
        .collect();
    let data_min = fmin(
        std::iter::once(candle_min)
            .chain(entries.iter().copied())
            .chain(nearby.iter().copied()),
    );
    let data_max = fmax(
        std::iter::once(candle_max)
            .chain(entries.iter().copied())
            .chain(nearby.iter().copied()),
    );
    let padding = match (data_max - data_min) * 0.08 {
        p if p != 0.0 && p.is_finite() => p,
        _ => current * 0.002,
    };
    let min = (data_min - padding).max(0.0);
    let max = data_max + padding;
    let raw_step = (max - min) / 5.0;
    let magnitude = 10f64.powf(raw_step.log10().floor());
    let normalized = raw_step / magnitude;
    let multiplier = if normalized <= 1.0 {
        1.0
    } else if normalized <= 2.0 {
        2.0
    } else if normalized <= 5.0 {
        5.0
    } else {
        10.0
    };
    let step = multiplier * magnitude;
    let first = (min / step).ceil();
    let count = ((max / step).floor() - first + 1.0).max(0.0) as usize;
    let decimals = (-(step.log10().floor())).clamp(0.0, 12.0) as usize;
    let ticks = (0..count)
        .map(|i| round_precision((first + i as f64) * step, 12))
        .collect();
    let mut below: Vec<f64> = stops.iter().copied().filter(|p| *p < min).collect();
    below.sort_by(|a, b| b.total_cmp(a));
    let mut above: Vec<f64> = stops.iter().copied().filter(|p| *p > max).collect();
    above.sort_by(|a, b| a.total_cmp(b));
    let edge_stops = [
        EdgeStops {
            up: false,
            boundary: min,
            prices: below,
        },
        EdgeStops {
            up: true,
            boundary: max,
            prices: above,
        },
    ]
    .into_iter()
    .filter(|e| !e.prices.is_empty())
    .collect();
    Scale {
        min,
        max,
        ticks,
        inside_stops: stops
            .into_iter()
            .filter(|p| *p >= min && *p <= max)
            .collect(),
        edge_stops,
        decimals,
    }
}

fn round_precision(value: f64, digits: i32) -> f64 {
    if value == 0.0 || !value.is_finite() {
        return value;
    }
    let magnitude = value.abs().log10().floor() as i32;
    let factor = 10f64.powi(digits - 1 - magnitude);
    (value * factor).round() / factor
}

pub fn quote(value: f64, lang: Lang) -> String {
    number(value, 2, 2, lang)
}

pub fn edge_stop_label(edge: &EdgeStops, price: f64, current: f64, lang: Lang) -> String {
    let distance = (price - current) / current * 100.0;
    let distance_text = number(distance.abs(), 1, 1, lang);
    let sign = if distance > 0.0 && distance_text != "0,0" && distance_text != "0.0" {
        "+"
    } else if distance < 0.0 {
        "−"
    } else {
        ""
    };
    format!(
        "{} {} {} ({sign}{distance_text} %)",
        if edge.up { "↑" } else { "↓" },
        t("Стоп", lang),
        quote(price, lang)
    )
}

const UP: &str = "#0d9e6f";
const DOWN: &str = "#e04b45";

/// SVG-график. `candles` — последние закрытые свечи (не более 120).
pub fn render(
    candles: &[Candle],
    current: f64,
    current_time: &str,
    trades: &[OpenTrade],
    lang: Lang,
) -> Markup {
    let scale = chart_scale(candles, current.max(f64::MIN_POSITIVE), trades);
    let slot = 14.0;
    let axis = 78.0;
    let plot_width = (candles.len() as f64 * slot).max(280.0);
    let width = plot_width + axis;
    let height = 300.0;
    let (top, bottom) = (20.0, height - 24.0);
    let span = (scale.max - scale.min).max(f64::MIN_POSITIVE);
    let y = |price: f64| top + (scale.max - price) / span * (bottom - top);
    let max_volume = fmax(candles.iter().map(|c| c.volume)).max(1.0);
    let volume_height = |v: f64| v / (max_volume * 4.0) * (bottom - top);
    let label_every = ((candles.len() as f64 / 4.0).ceil() as usize).max(1);
    let body = slot * 0.9 * 0.78;
    let y_current = y(current);

    html! {
        svg class="chart-svg" xmlns="http://www.w3.org/2000/svg" viewBox={"0 0 " (width) " " (height)}
            width=(width) height=(height) role="presentation" {
            // сетка и ось цены
            @for tick in &scale.ticks {
                line x1="0" x2=(plot_width) y1=(y(*tick)) y2=(y(*tick)) stroke="#e5e0d5" stroke-dasharray="3 3" {}
                text x=(plot_width + 6.0) y=(y(*tick) + 4.0) class="axis" { (number(*tick, 0, scale.decimals, lang)) }
            }
            // объём
            @for (i, c) in candles.iter().enumerate() {
                @let x = i as f64 * slot + (slot - body) / 2.0;
                @let h = volume_height(c.volume).max(1.0);
                rect x=(x) y=(bottom - h) width=(body) height=(h)
                    fill=(if c.close >= c.open { UP } else { DOWN }) fill-opacity="0.45" {}
            }
            // свечи с подсказкой
            @for (i, c) in candles.iter().enumerate() {
                @let center = i as f64 * slot + slot / 2.0;
                @let color = if c.close >= c.open { UP } else { DOWN };
                @let body_top = y(c.open.max(c.close));
                @let body_h = (y(c.open.min(c.close)) - body_top).max(1.0);
                g class="candle" {
                    title { (candle_title(c, lang)) }
                    rect x=(center - slot / 2.0) y=(top) width=(slot) height=(bottom - top) fill="transparent" {}
                    line x1=(center) x2=(center) y1=(y(c.high)) y2=(y(c.low)) stroke=(color) stroke-width="1.25" {}
                    rect x=(center - body / 2.0) y=(body_top) width=(body) height=(body_h) fill=(color) {}
                }
                @if i % label_every == 0 {
                    text x=(center) y=(height - 6.0) text-anchor="middle" class="axis time" { (c.time) }
                }
            }
            // уровни входа и стопов
            @for trade in trades {
                line x1="0" x2=(plot_width) y1=(y(trade.entry)) y2=(y(trade.entry)) stroke="#7158a5" stroke-dasharray="3 4" {}
                text x="4" y=(y(trade.entry) - 3.0) class="level entry" { (t("Вход", lang)) " " (trade.side.to_uppercase()) }
            }
            @for stop in &scale.inside_stops {
                line x1="0" x2=(plot_width) y1=(y(*stop)) y2=(y(*stop)) stroke="#a83b32" stroke-dasharray="4 3" {}
                text x="4" y=(y(*stop) + 11.0) class="level stop" { (t("Стоп", lang)) }
            }
            @for edge in &scale.edge_stops {
                @let at = y(edge.boundary);
                line x1="0" x2=(plot_width) y1=(at) y2=(at) stroke="#a83b32" stroke-dasharray="4 3" {}
                text x="4" y=(if edge.up { at + 11.0 } else { at - 3.0 }) class="level stop" {
                    (edge_stop_label(edge, edge.prices[0], current, lang))
                    @if edge.prices.len() > 1 { " · +" (edge.prices.len() - 1) }
                }
            }
            // текущая цена
            line x1="0" x2=(plot_width) y1=(y_current) y2=(y_current) stroke="#49627a" stroke-dasharray="5 4" {}
            g transform={"translate(" (plot_width + 3.0) "," (y_current - 17.0) ")"} {
                rect width="72" height="34" rx="3" fill="#49627a" {}
                text x="4" y="13" fill="#fff" font-size="9" font-weight="700" { (quote(current, lang)) }
                text x="4" y="26" fill="#fff" font-size="8" { (current_time) }
            }
        }
    }
}

fn candle_title(c: &Candle, lang: Lang) -> String {
    let change = c.close - c.open;
    let percent = if c.open == 0.0 {
        0.0
    } else {
        change / c.open * 100.0
    };
    let money = |v: f64| crate::i18n::money(v, lang);
    format!(
        "{}\n{}: {}\n{}: {}\n{}: {}\n{}: {}\n{}: {}\n{}: {} ({}%)",
        c.time,
        t("Открытие", lang),
        money(c.open),
        t("Максимум", lang),
        money(c.high),
        t("Минимум", lang),
        money(c.low),
        t("Закрытие", lang),
        money(c.close),
        t("Объём", lang),
        number(c.volume, 0, 3, lang),
        t("Изменение", lang),
        crate::i18n::signed(change, 2, lang),
        crate::i18n::signed(percent, 2, lang),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn candle(low: f64, high: f64) -> Candle {
        Candle {
            time: "00:00".into(),
            open: low,
            high,
            low,
            close: high,
            volume: 1.0,
        }
    }

    #[test]
    fn nice_ticks() {
        let scale = chart_scale(&[candle(95.0, 105.0)], 100.0, &[]);
        assert!(scale.min < 95.0 && scale.max > 105.0);
        assert_eq!(scale.ticks, vec![95.0, 100.0, 105.0]);
        assert_eq!(scale.decimals, 0);
    }

    #[test]
    fn far_stops_go_to_edges() {
        let trades = [
            OpenTrade {
                side: "buy".into(),
                entry: 100.0,
                stop: Some(50.0),
            },
            OpenTrade {
                side: "buy".into(),
                entry: 100.0,
                stop: Some(99.0),
            },
        ];
        let scale = chart_scale(&[candle(95.0, 105.0)], 100.0, &trades);
        assert_eq!(scale.inside_stops, vec![99.0]);
        assert_eq!(scale.edge_stops.len(), 1);
        assert!(!scale.edge_stops[0].up);
        assert_eq!(scale.edge_stops[0].prices, vec![50.0]);
        assert_eq!(
            edge_stop_label(&scale.edge_stops[0], 50.0, 100.0, Lang::En),
            "↓ Stop 50.00 (−50.0 %)"
        );
    }

    #[test]
    fn flat_market_and_rounding() {
        let scale = chart_scale(&[], 100.0, &[]);
        assert!(
            (scale.max - scale.min - 0.4).abs() < 1e-9,
            "диапазон 0,2% от цены"
        );
        assert_eq!(round_precision(0.0, 12), 0.0);
        assert_eq!(round_precision(0.1 + 0.2, 12), 0.3);
        assert_eq!(
            edge_stop_label(
                &EdgeStops {
                    up: true,
                    boundary: 1.0,
                    prices: vec![]
                },
                100.0,
                100.0,
                Lang::Ru
            ),
            "↑ Стоп 100,00 (0,0 %)"
        );
    }

    #[test]
    fn tick_steps() {
        // Шаг сетки всегда 1, 2, 5 или 10 × 10^n.
        let exact = chart_scale(&[], 1250.0, &[]);
        assert_eq!(exact.ticks[1] - exact.ticks[0], 1.0);
        let mut seen = std::collections::BTreeSet::new();
        for high in 101..300 {
            let scale = chart_scale(&[candle(100.0, high as f64)], 100.0, &[]);
            let step = scale.ticks[1] - scale.ticks[0];
            seen.insert((step / 10f64.powf(step.log10().floor())).round() as u32);
        }
        assert_eq!(seen.into_iter().collect::<Vec<_>>(), vec![1, 2, 5]);
        let wide = chart_scale(&[candle(100.0, 143.0)], 100.0, &[]);
        assert_eq!(
            wide.ticks[1] - wide.ticks[0],
            10.0,
            "normalized > 5 → шаг 10"
        );
    }

    #[test]
    fn zero_open_candle_title() {
        let flat = Candle {
            time: "t".into(),
            open: 0.0,
            high: 1.0,
            low: 0.0,
            close: 1.0,
            volume: 2.0,
        };
        assert!(candle_title(&flat, Lang::En).ends_with("(+0%)"));
    }

    #[test]
    fn renders_svg() {
        let svg = render(&[candle(95.0, 105.0)], 100.0, "12:00", &[], Lang::Ru).into_string();
        assert!(svg.starts_with("<svg"));
        assert!(svg.contains("12:00"));
    }
}
