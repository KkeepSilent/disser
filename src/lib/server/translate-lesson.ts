import "server-only";
import { splitTranslationText, type LessonLanguage, type TranslationTarget } from "@/lib/lesson-translation";
import { HttpError } from "@/lib/server/staff-auth";

function decodeEntities(text: string) {
  const named: Record<string, string> = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " " };
  return text.replace(/&(#x[\da-f]+|#\d+|amp|quot|apos|lt|gt|nbsp);/gi, (original, entity: string) => {
    if (!entity.startsWith("#")) return named[entity.toLowerCase()] ?? original;
    const code = entity[1].toLowerCase() === "x" ? parseInt(entity.slice(2), 16) : Number(entity.slice(1));
    return code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : original;
  });
}

export async function translateTexts(texts: string[], source: LessonLanguage, target: TranslationTarget): Promise<string[]> {
  const controller = new AbortController();
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(45000)]);
  try {
    const key = process.env.GOOGLE_TRANSLATE_API_KEY?.trim();
    if (key) {
      const translated: string[] = [];
      for (let start = 0; start < texts.length; start += 100) {
        const batch = texts.slice(start, start + 100);
        const response = await fetch("https://translation.googleapis.com/language/translate/v2", {
          method: "POST", headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key },
          body: JSON.stringify({ q: batch, source, target, format: "text" }), cache: "no-store", signal
        });
        if (response.status === 429) throw new HttpError(429, "Лимит автоперевода исчерпан. Повторите позже или заполните вторую версию вручную.");
        if (!response.ok) throw new Error("Translation provider unavailable");
        const data = await response.json();
        if (!Array.isArray(data.data?.translations) || data.data.translations.length !== batch.length) throw new Error("Incomplete translation");
        translated.push(...data.data.translations.map((item: { translatedText: string }) => decodeEntities(item.translatedText)));
      }
      return translated;
    }

    const segments = texts.map(splitTranslationText);
    const queue = Array.from(new Set(segments.flat()));
    const translated = new Map<string, string>();
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(4, queue.length) }, async () => {
      while (next < queue.length) {
        signal.throwIfAborted();
        const text = queue[next++];
        if (/^[\d\s.,%$€+−×÷=()/-]+$/.test(text)) { translated.set(text, text); continue; }
        const url = new URL("https://api.mymemory.translated.net/get");
        url.searchParams.set("q", text); url.searchParams.set("langpair", `${source}|${target}`);
        const response = await fetch(url, { cache: "no-store", signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]) });
        if (response.status === 429) throw new HttpError(429, "Лимит автоперевода исчерпан. Повторите позже или заполните вторую версию вручную.");
        if (!response.ok) throw new Error("Translation provider unavailable");
        const data = await response.json();
        if (data.quotaFinished || Number(data.responseStatus) === 429 || Number(data.responseStatus) === 403) throw new HttpError(429, "Лимит автоперевода исчерпан. Повторите позже или заполните вторую версию вручную.");
        if (Number(data.responseStatus) !== 200 || typeof data.responseData?.translatedText !== "string" || !data.responseData.translatedText.trim()) throw new Error("Incomplete translation");
        translated.set(text, decodeEntities(data.responseData.translatedText));
      }
    }));
    return segments.map(parts => parts.map(part => translated.get(part)!).join(" "));
  } catch (error) {
    controller.abort();
    if (error instanceof HttpError) throw error;
    throw new HttpError(503, "Автоперевод временно недоступен. Данные не потеряны: повторите попытку или заполните вторую версию вручную.");
  }
}
