import Link from "next/link";
import { LessonList } from "@/components/LessonList";

export const dynamic = "force-dynamic";

export default function LearningPage() {
  return (
    <main className="mx-auto min-h-screen w-full max-w-7xl px-4 py-5 sm:px-6 lg:px-8">
      <header className="mb-8 flex items-start justify-between gap-4 rounded-lg border border-ink/10 bg-white/72 px-5 py-4 shadow-panel">
        <div>
          <h1 className="text-2xl font-black sm:text-3xl">Обучение</h1>
          <p className="mt-1 text-sm text-ink/70">Короткие модули для первого MVP.</p>
        </div>
        <Link
          href="/"
          className="inline-flex h-11 items-center justify-center rounded-md border border-ink/15 bg-white px-4 text-sm font-semibold transition hover:bg-paper focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-steel"
        >
          ← Назад к симулятору
        </Link>
      </header>
      <LessonList />
    </main>
  );
}
