export const LESSON_VIDEO_BUCKET = "lesson-videos";
export const LESSON_VIDEO_MAX_BYTES = 50 * 1024 * 1024;
export const VIDEO_MIME = { "video/mp4": "mp4", "video/webm": "webm" } as const;
export type VideoAspect = "16:9" | "9:16";
export type VideoScope = "course" | "class";
export const TRANSCRIPT_MAX_LENGTH = 20000;
export const CAPTIONS_MAX_LENGTH = 32000;
export type CaptionLanguage = "ru" | "en" | "kk";
export type VideoCaptions = { language: CaptionLanguage; vtt: string };
export type CaptionCue = { start: number; end: number; text: string };
export type VideoAccessibility = { transcript?: string; captions?: VideoCaptions };
export type LessonVideo = VideoAccessibility & (
  | { kind: "youtube"; aspect: VideoAspect; id: string }
  | { kind: "file"; aspect: VideoAspect; path: string }
);

const captionError = () => new Error("Проверьте субтитры: WEBVTT, время начала и конца, текст каждого фрагмента.");
function cueTime(value: string) {
  const match = /^(?:(\d{2,3}):)?([0-5]\d):([0-5]\d)\.(\d{3})$/.exec(value);
  if (!match) throw captionError();
  return Number(match[1] ?? 0) * 3600 + Number(match[2]) * 60 + Number(match[3]) + Number(match[4]) / 1000;
}

// A plain-text subset of WebVTT: header, blank lines, timing lines and text.
// Reject styling, regions, cue IDs and malformed timing instead of silently dropping captions.
export function parseCaptionCues(vtt: string): CaptionCue[] {
  if (typeof vtt !== "string" || vtt.length > CAPTIONS_MAX_LENGTH) throw captionError();
  const normalized = vtt.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").trim();
  const blocks = normalized.split(/\n[ \t]*\n+/);
  if (blocks.shift() !== "WEBVTT" || blocks.length < 1 || blocks.length > 500) throw captionError();
  let previous = -1;
  return blocks.map(block => {
    const [timing, ...lines] = block.split("\n");
    const match = /^(\S+) +--> +(\S+) *$/.exec(timing);
    if (!match) throw captionError();
    const start = cueTime(match[1]), end = cueTime(match[2]);
    const text = lines.join("\n").trim();
    if (start < previous || end <= start || !text || text.includes("-->") || /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(text)) throw captionError();
    previous = start;
    return { start, end, text };
  });
}

function parseVideoAccessibility(data: Record<string, unknown>): VideoAccessibility {
  const value: VideoAccessibility = {};
  if (data.transcript !== undefined) {
    if (typeof data.transcript !== "string" || data.transcript.length > TRANSCRIPT_MAX_LENGTH) throw new Error("Расшифровка видео должна содержать не более 20 000 символов.");
    if (data.transcript.trim()) value.transcript = data.transcript.trim();
  }
  if (data.captions !== undefined) {
    if (data.kind !== "file" || !data.captions || typeof data.captions !== "object" || Array.isArray(data.captions)) throw captionError();
    const { language, vtt } = data.captions as Record<string, unknown>;
    if ((language !== "ru" && language !== "en" && language !== "kk") || typeof vtt !== "string") throw captionError();
    parseCaptionCues(vtt);
    value.captions = { language, vtt: vtt.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").trim() };
  }
  return value;
}

export const youtubeIdPattern = /^[A-Za-z0-9_-]{11}$/;
const uuid = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
const lessonPath = new RegExp(`^(course|class)/${uuid}/${uuid}\\.(?:mp4|webm)$`);

export function youtubeVideoId(input: string): string | null {
  if (input.length > 2000) return null;
  try {
    const url = new URL(input.trim());
    if (url.protocol !== "https:" || url.port || url.username || url.password) return null;
    const host = url.hostname;
    const parts = url.pathname.split("/").filter(Boolean);
    let id: string | null = null;
    if (host === "youtu.be" && parts.length === 1) id = parts[0];
    if (["youtube.com", "www.youtube.com", "m.youtube.com"].includes(host)) {
      if (url.pathname === "/watch") id = url.searchParams.get("v");
      if (parts.length === 2 && ["shorts", "embed", "live"].includes(parts[0])) id = parts[1];
    }
    if (host === "www.youtube-nocookie.com" && parts.length === 2 && parts[0] === "embed") id = parts[1];
    return id && youtubeIdPattern.test(id) ? id : null;
  } catch { return null; }
}

export function parseLessonVideo(value: unknown): LessonVideo | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== "object" || Array.isArray(value)) throw new Error("Проверьте параметры видео.");
  const data = value as Record<string, unknown>;
  if (data.aspect !== "16:9" && data.aspect !== "9:16") throw new Error("Выберите формат 16:9 или 9:16.");
  if (data.kind === "youtube" && typeof data.id === "string" && youtubeIdPattern.test(data.id)) return { kind: "youtube", id: data.id, aspect: data.aspect, ...parseVideoAccessibility(data) };
  if (data.kind === "file" && typeof data.path === "string" && lessonPath.test(data.path)) return { kind: "file", path: data.path, aspect: data.aspect, ...parseVideoAccessibility(data) };
  throw new Error("Проверьте ссылку или файл видео.");
}

// Common 1080/1088 encodings are allowed, but square videos do not match either ratio.
export function videoAspectFromDimensions(width: number, height: number): VideoAspect | null {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null;
  const ratio = width / height;
  if (Math.abs(ratio / (16 / 9) - 1) <= 0.02) return "16:9";
  if (Math.abs(ratio / (9 / 16) - 1) <= 0.02) return "9:16";
  return null;
}
