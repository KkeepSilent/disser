import type { CourseProgress } from './learning';

export type NextCourseStep = { kind: 'pre' | 'post' | 'complete' } | { kind: 'lesson' | 'review' | 'practice'; lessonId: string };

/** A recommendation only: lesson access and practice are still enforced by API and database. */
export function nextCourseStep(lessons: { id: string; version: number; locked?: boolean }[], progress: CourseProgress[], hasPre: boolean, hasPost: boolean): NextCourseStep | null {
  if (!hasPre) return { kind: 'pre' };
  if (!lessons.length) return null;
  for (const lesson of lessons) {
    const saved = progress.find(p => p.lesson_id === lesson.id && p.lesson_version === lesson.version);
    if (saved?.passed && saved.practice_completed_at) continue;
    if (lesson.locked) return null;
    return { kind: saved?.passed ? 'practice' : saved?.score != null ? 'review' : 'lesson', lessonId: lesson.id };
  }
  return { kind: hasPost ? 'complete' : 'post' };
}
