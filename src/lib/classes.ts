import type { LessonVideo } from "./lesson-video";

export type ClassQuestion = { prompt: string; options: string[] };
export type TeacherQuestion = ClassQuestion & { correct: number };
export type PrivateLesson = { id: string; title: string; material: string; questions: TeacherQuestion[]; published: boolean; version: number; video?: LessonVideo | null };
export type Assignment = Omit<PrivateLesson, "questions" | "published"> & { questions: ClassQuestion[]; class_name: string; score: number | null; total: number | null };
export type StudentResult = { title: string; read: boolean; score: number | null; total: number | null };
export type ClassReport = { id: string; name: string; invite_code: string; students: { id: string; username: string; results: StudentResult[] }[]; lessons: PrivateLesson[] };
export type ClassTrade = { id: string; asset_symbol: string; side: string; entry_price: number; exit_price: number | null; quantity: number; created_at: string; note: string | null };
export type TradeNote = { trade_id: string; note: string; trades: { asset_symbol: string; side: string; created_at: string } };

export type ClassSummary = {
  id: string; name: string; available: number; reserved: number; result: number;
  lessons: number; read: number; submitted: number; trades: number;
};
export type ClassPracticeState = {
  available: number; count: number;
  quotes: Pick<import("./storage").StorageAsset, "symbol" | "quoted_at" | "price_usd">[];
  positions: (ClassTrade & { collateral: number; realized_pnl: number | null; closed_at: string | null })[];
};
