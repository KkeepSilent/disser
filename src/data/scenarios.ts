import type { Scenario } from "@/lib/types";

export const scenarios: Scenario[] = [
  {
    id: "uptrend-basics", title: "Растущий рынок", asset: "BTC",
    description: "Случайные колебания с умеренной вероятностью роста.",
    lessonFocus: "Не входить импульсивно после сильной свечи.",
    startPrice: 67000, drift: 0.000015, volatility: 0.0007, baseVolume: 12, candleTicks: 15
  },
  {
    id: "false-breakout", title: "Ложный пробой", asset: "SOL",
    description: "Случайные всплески могут сменяться откатами. Момент пробоя заранее неизвестен.",
    lessonFocus: "Проверять риск до входа и не догонять пробой.",
    startPrice: 76, drift: 0, volatility: 0.0012, baseVolume: 90, candleTicks: 15,
    eventProfile: { probability: 0.008, amplitude: 0.008, reversion: 0.12 }
  },
  {
    id: "panic-selloff", title: "Паническая распродажа", asset: "ETH",
    description: "Высокая волатильность и отрицательный дрейф без гарантированного движения вниз.",
    lessonFocus: "Ограничивать убыток и не увеличивать позицию на эмоциях.",
    startPrice: 1900, drift: -0.00002, volatility: 0.002, baseVolume: 45, candleTicks: 15
  },
  {
    id: "trend-reversal-reward", title: "Смена тренда", asset: "BTC", requiredReward: 30,
    description: "Импульсы и возвраты меняют направление движения. Доступно за 30 дней практики.",
    lessonFocus: "Пересматривать план при изменении структуры рынка.",
    startPrice: 67000, drift: 0, volatility: 0.0014, baseVolume: 18, candleTicks: 15,
    eventProfile: { probability: 0.025, amplitude: 0.012, reversion: 0.07 }
  }
];
