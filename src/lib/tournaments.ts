export type Tournament = { id: string; title: string; event_date: string; participants: number; registered: boolean };
export const tournamentTabs = [{ value: "active", title: "Действующие" }, { value: "upcoming", title: "Предстоящие" }, { value: "past", title: "Прошедшие" }] as const;
export function tournamentInput(value: unknown) {
  const data = value as { title?: unknown; event_date?: unknown } | null;
  const title = typeof data?.title === "string" ? data.title.trim() : "", date = typeof data?.event_date === "string" ? data.event_date : "";
  if (title.length < 3 || title.length > 120 || !/^20\d{2}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) throw new Error("Укажите название от 3 до 120 символов и корректную дату турнира.");
  return { title, event_date: date };
}
