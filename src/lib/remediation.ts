import { shuffle, type EditableQuestion, type LocalizedText, type QuizQuestion } from "./learning";

export type Remediation = { id: string; lesson_id: string; topic: string; mistake_round: number; review: LocalizedText; tasks: QuizQuestion[] };
const text = (ru: string, en: string) => ({ ru, en });
export function remediationQuestions(topic: string, round: number): EditableQuestion[] {
  return Array.from({ length: Math.min(3, Math.max(1, round)) }, (_, index) => {
    const entry = 100 + index * 10 + Math.floor(Math.random() * 5), gap = 5 + index, quantity = 2 + index;
    let prompt: LocalizedText, choices: LocalizedText[], explanation: LocalizedText;
    if (topic === "orders") {
      prompt = text(`Sell по $${entry}. Какой защитный стоп расположен по правильную сторону?`, `Sell at $${entry}. Which protective stop is on the correct side?`);
      choices = [entry + gap, entry - gap, entry - gap * 2, entry - gap * 3].map(value => text(`$${value}`, `$${value}`));
      explanation = text("Для short рост цены создаёт убыток: защитный стоп выше входа.", "A short loses when price rises: its protective stop belongs above entry.");
    } else if (topic === "trend") {
      prompt = text(`Максимумы: ${entry}, ${entry + 2}, ${entry + 4}; минимумы тоже повышаются. Что описывает эта структура?`, `Highs: ${entry}, ${entry + 2}, ${entry + 4}; lows also rise. What does this structure describe?`);
      choices = [text("Восходящий тренд", "An upward trend"), text("Гарантию следующей зелёной свечи", "A guaranteed next green candle"), text("Нисходящий тренд", "A downward trend"), text("Отсутствие риска", "Zero risk")];
      explanation = text("Повышающиеся максимумы и минимумы описывают восходящую структуру, но не гарантируют продолжение.", "Higher highs and lows describe an upward structure, but do not guarantee continuation.");
    } else if (topic === "discipline") {
      prompt = text(`За ${index + 2} минуты вы открыли несколько сделок без плана. Что сделать перед следующей?`, `You opened several trades in ${index + 2} minutes without a plan. What should you do before the next one?`);
      choices = [text("Остановиться, записать причину входа и предел риска", "Pause and write down the entry reason and risk limit"), text("Удвоить количество", "Double the quantity"), text("Убрать стоп", "Remove the stop"), text("Догонять движение любой ценой", "Chase the move at any price")];
      explanation = text("Пауза и проверяемый план помогают заметить импульсивное решение. Прибыль не является критерием дисциплины.", "A pause and an explicit plan help detect impulsive decisions. Profit is not the criterion for discipline.");
    } else {
      const risk = gap * quantity;
      prompt = text(`Buy: вход $${entry}, стоп $${entry - gap}, количество ${quantity}. Планируемый убыток без издержек?`, `Buy: entry $${entry}, stop $${entry - gap}, quantity ${quantity}. Planned loss before costs?`);
      choices = [risk, risk + gap, risk / 2, risk * 2].map(value => text(`$${value}`, `$${value}`));
      explanation = text(`Расстояние до стопа $${gap} × ${quantity} = $${risk}. Издержки увеличивают итоговый убыток.`, `Stop distance $${gap} × ${quantity} = $${risk}. Costs increase the final loss.`);
    }
    const options = choices.map(value => ({ id: crypto.randomUUID(), text: value }));
    return { id: crypto.randomUUID(), prompt, options, correct_option_id: options[0].id, explanation };
  });
}
export function publicRemediation(value: Remediation & { tasks: EditableQuestion[] }): Remediation {
  return { ...value, tasks: value.tasks.map(({ id, prompt, options }) => ({ id, prompt, options: shuffle(options) })) };
}
