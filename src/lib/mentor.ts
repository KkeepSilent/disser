import type { MentorFeedback, Trade } from "./types";

export function analyzeTrade(trade: Trade, previousTrades: Trade[], balance: number): MentorFeedback[] {
  const feedback: MentorFeedback[] = [];

  if (!trade.stopLoss) {
    feedback.push({
      title: "Нет стоп-лосса",
      message:
        "Сделка открыта без заранее заданного стоп-лосса. Для обучения это хороший момент: перед входом нужно понимать, где идея сделки станет неверной.",
      riskScore: 35,
      lessonSlug: "orders"
    });
  }

  if (trade.riskPercent > 3) {
    feedback.push({
      title: "Риск выше учебного лимита",
      message:
        "Риск на сделку выше 3% виртуального капитала. На раннем этапе полезнее тренировать дисциплину с риском около 1-2%.",
      riskScore: 45,
      lessonSlug: "risk-basics"
    });
  }

  const recentTrades = previousTrades.filter((item) => {
    const minutes =
      (Date.now() - new Date(item.createdAt).getTime()) / (1000 * 60);
    return minutes < 10;
  });

  if (recentTrades.length >= 2) {
    feedback.push({
      title: "Похоже на overtrading",
      message:
        "За короткое время открыто несколько сделок. Перед следующей сделкой сформулируй причину входа и максимальный убыток.",
      riskScore: 25,
      lessonSlug: "discipline"
    });
  }

  if (balance > 0 && trade.quantity * trade.entryPrice >= balance * 0.25) {
    feedback.push({
      title: "Крупная позиция",
      message:
        "Позиция занимает не меньше четверти капитала. Уменьшите размер — проверьте, соответствует ли он вашему плану риска.",
      riskScore: 20,
      lessonSlug: "risk-basics"
    });
  }

  if (feedback.length === 0) {
    feedback.push({
      title: "Сделка выглядит дисциплинированно",
      message:
        "Есть контроль размера позиции и риска. Следующий шаг: после выхода из сделки сравнить результат с первоначальным планом.",
      riskScore: 5,
      lessonSlug: "discipline"
    });
  }

  return feedback;
}
