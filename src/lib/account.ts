export const achievementCatalog = [
  { id: "first_login", title: "Первый вход", description: "Начать обучение" },
  { id: "first_lesson", title: "Первый урок", description: "Прочитать первый урок" },
  { id: "first_test", title: "Первый тест", description: "Ответить правильно на все вопросы теста" },
  { id: "first_trade_success", title: "Первая прибыль", description: "Закрыть учебную сделку с положительным результатом" },
  { id: "trades_10", title: "10 сделок", description: "Открыть 10 учебных сделок" },
  { id: "trades_50", title: "50 сделок", description: "Открыть 50 учебных сделок" },
  { id: "streak_7", title: "Неделя практики", description: "Заниматься 7 дней подряд" },
  { id: "streak_30", title: "Месяц практики", description: "Заниматься 30 дней подряд" },
  { id: "lessons_3", title: "Три урока", description: "Прочитать 3 урока" },
  { id: "tests_5", title: "Пять тестов", description: "Успешно пройти 5 тестов, включая повторные попытки" }
] as const;
export const rewardCatalog = [
  { id: "first_login", title: "Приветственная рамка", description: "Особая рамка свечного графика", type: "chart_frame", mark: "◇" },
  { id: "first_lesson", title: "Закладка ученика", description: "Значок первого урока в коллекции профиля", type: "cosmetic", mark: "Ⅰ" },
  { id: "first_test", title: "Печать точности", description: "Значок первого успешного теста в профиле", type: "cosmetic", mark: "✓" },
  { id: "first_trade_success", title: "Печать первой прибыли", description: "Памятный знак учебной сделки в профиле", type: "cosmetic", mark: "+" },
  { id: "trades_10", title: "Бронзовая плашка", description: "Бронзовое оформление логина в кабинете", type: "cosmetic", mark: "Ⅹ" },
  { id: "trades_50", title: "Серебряная плашка", description: "Серебряное оформление логина в кабинете", type: "cosmetic", mark: "Ⅼ" },
  { id: "streak_7", title: "+$100 к демо-балансу", description: "Виртуальный бонус за неделю практики", type: "demo_balance", mark: "$" },
  { id: "streak_30", title: "Новый сценарий", description: "Доступ к сценарию «Смена тренда»", type: "scenario", mark: "↗" },
  { id: "lessons_3", title: "Книжный знак", description: "Знак трёх изученных уроков в коллекции", type: "cosmetic", mark: "Ⅲ" },
  { id: "tests_5", title: "Знак самопроверки", description: "Значок пяти успешных тестов в профиле", type: "cosmetic", mark: "Ⅴ" }
] as const;
export type AccountDashboard = {
  user: { id: string; username: string; balance: number; role: "user" | "admin" };
  stats: { total_trades: number; winning_trades: number; total_pnl: number; lessons_completed: number; tests_passed: number; last_active_date: string | null; created_at: string };
  streak: { current_streak: number; best_streak: number; last_active_date: string | null };
  achievements: { achievement_id: string; unlocked_at: string }[];
  daily_rewards: { day_number: number | null; reward_key: string; reward_type: string; unlocked_at: string }[];
  history: { day: string; pnl: number; trades: number }[];
};
