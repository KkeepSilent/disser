"use client";
import { useEffect, useRef, useState } from "react";
import { useLanguage } from "./LanguageProvider";
import { LESSON_VIDEO_MAX_BYTES, VIDEO_MIME, TRANSCRIPT_MAX_LENGTH, CAPTIONS_MAX_LENGTH, parseCaptionCues, parseLessonVideo, videoAspectFromDimensions, youtubeVideoId, type LessonVideo, type VideoAspect, type VideoScope, type CaptionLanguage, type VideoCaptions } from "@/lib/lesson-video";
import { staffRequest } from "@/lib/staff-request";

export type VideoDraft = { kind: "none" | "youtube" | "file"; aspect: VideoAspect; url: string; path?: string; file?: File; transcript: string; captions: string; captionLanguage: CaptionLanguage };
export const initialVideo = (video?: LessonVideo | null): VideoDraft => ({
  kind: video?.kind ?? "none", aspect: video?.aspect ?? "16:9",
  url: video?.kind === "youtube" ? `https://www.youtube.com/watch?v=${video.id}` : "",
  path: video?.kind === "file" ? video.path : undefined,
  transcript: video?.transcript ?? "", captions: video?.captions?.vtt ?? "", captionLanguage: video?.captions?.language ?? "ru",
});

async function dimensions(file: File): Promise<VideoAspect | null> {
  const video = document.createElement("video");
  const source = URL.createObjectURL(file);
  try {
    return await new Promise((resolve, reject) => {
      const bad = () => reject(new Error("Браузер не смог открыть этот файл. Проверьте кодек: MP4 (H.264) или WebM."));
      const timer = setTimeout(bad, 10000);
      video.preload = "metadata";
      video.onloadedmetadata = () => { clearTimeout(timer); resolve(videoAspectFromDimensions(video.videoWidth, video.videoHeight)); };
      video.onerror = () => { clearTimeout(timer); bad(); };
      video.src = source;
    });
  } finally { video.onloadedmetadata = video.onerror = null; video.removeAttribute("src"); video.load(); URL.revokeObjectURL(source); }
}

export async function finishVideo(draft: VideoDraft, scope: VideoScope, lessonId?: string): Promise<LessonVideo | null> {
  if (draft.kind === "none") return null;
  const accessibility = {
    ...(draft.transcript.trim() ? { transcript: draft.transcript } : {}),
    ...(draft.kind === "file" && draft.captions.trim() ? { captions: { language: draft.captionLanguage, vtt: draft.captions } } : {})
  };
  if (accessibility.captions) parseCaptionCues(accessibility.captions.vtt);
  if (draft.transcript.length > TRANSCRIPT_MAX_LENGTH) throw new Error("Расшифровка видео должна содержать не более 20 000 символов.");
  if (draft.kind === "youtube") {
    const id = youtubeVideoId(draft.url);
    if (!id) throw new Error("Вставьте действительную HTTPS-ссылку на видео YouTube.");
    return parseLessonVideo({ kind: "youtube", id, aspect: draft.aspect, ...accessibility });
  }
  if (!draft.file) {
    if (!draft.path) throw new Error("Выберите видеофайл.");
    return parseLessonVideo({ kind: "file", path: draft.path, aspect: draft.aspect, ...accessibility });
  }
  if (!lessonId) throw new Error("Сначала сохраните урок, затем загрузите файл.");
  const file = draft.file;
  if (!Object.hasOwn(VIDEO_MIME, file.type) || file.size < 1 || file.size > LESSON_VIDEO_MAX_BYTES) {
    throw new Error("Допустимы MP4 и WebM до 50 МБ.");
  }
  const aspect = await dimensions(file);
  if (!aspect) throw new Error("Файл должен иметь пропорции 16:9 или 9:16.");
  const ticket = await staffRequest("/api/lessons/video", "POST", { scope, lessonId, mime: file.type, size: file.size });
  const form = new FormData();
  form.set("cacheControl", "0");
  form.set("", file);
  const response = await fetch(ticket.uploadUrl, { method: "PUT", headers: { "x-upsert": "false" }, body: form, signal: AbortSignal.timeout(180000) });
  if (!response.ok) throw new Error("Не удалось загрузить видео. Проверьте размер файла и соединение.");
  return parseLessonVideo({ kind: "file", path: ticket.path, aspect, ...accessibility });
}

export function LessonVideoField({ draft, onChange, existing }: { draft: VideoDraft; onChange: (draft: VideoDraft) => void; existing: boolean }) {
  const { t } = useLanguage();
  return <section className="space-y-3 rounded-md border border-ink/20 p-3">
    <h3 className="font-bold">{t("Видео урока")}</h3>
    <label className="block text-sm">{t("Источник видео")}
      <select className="mt-1 block min-h-11 w-full rounded-md border border-ink/20 bg-white px-3" value={draft.kind} onChange={event => {
        const kind = event.target.value as VideoDraft["kind"];
        onChange({ ...draft, kind, transcript: "", captions: "" });
      }}>
        <option value="none">{t("Без видео")}</option><option value="youtube">YouTube</option>
        <option value="file" disabled={!existing}>{t("Видеофайл")}</option>
      </select>
    </label>
    {!existing && <p className="text-sm text-muted">{t("Чтобы загрузить файл, сохраните урок как черновик и снова откройте его. Ссылку YouTube можно добавить сразу.")}</p>}
    {draft.kind === "youtube" && <>
      <label className="block text-sm">{t("Ссылка YouTube")}
        <input type="url" required maxLength={2000} value={draft.url} onChange={event => onChange({ ...draft, url: event.target.value, transcript: youtubeVideoId(event.target.value) === youtubeVideoId(draft.url) ? draft.transcript : "", aspect: /\/shorts\//.test(event.target.value) ? "9:16" : draft.aspect })}
          placeholder="https://www.youtube.com/watch?v=…" className="mt-1 block min-h-11 w-full rounded-md border border-ink/20 bg-white px-3" />
      </label>
      <label className="block text-sm">{t("Пропорции кадра")}
        <select value={draft.aspect} onChange={event => onChange({ ...draft, aspect: event.target.value as VideoAspect })} className="ml-2 min-h-11 rounded-md border border-ink/20 bg-white px-3">
          <option value="16:9">16:9</option><option value="9:16">9:16</option>
        </select>
      </label>
      <p className="text-sm text-muted">{t("Видео должно разрешать встраивание. Участники с доступом к уроку могут поделиться ссылкой YouTube.")}</p>
    </>}
    {draft.kind === "file" && <>
      <label className="block text-sm">{t("Выбрать MP4 или WebM до 50 МБ")}
        <input type="file" accept="video/mp4,video/webm" className="mt-1 block w-full" onChange={event => onChange({ ...draft, file: event.target.files?.[0], ...(event.target.files?.[0] ? { transcript: "", captions: "" } : {}) })} />
      </label>
      {draft.path && !draft.file && <p className="text-sm text-muted">{t("Загруженное видео")} · {draft.aspect}</p>}
      <p className="text-sm text-muted">{t("Пропорции 16:9 или 9:16 определяются при загрузке. Файл отправляется при сохранении урока.")}</p>
    </>}
    {draft.kind !== "none" && <label className="block text-sm">{t("Текстовая расшифровка видео (необязательно)")}
      <textarea rows={4} maxLength={TRANSCRIPT_MAX_LENGTH} value={draft.transcript} onChange={event => onChange({ ...draft, transcript: event.target.value })} className="mt-1 block w-full rounded-md border border-ink/20 bg-white p-2" />
    </label>}
    {draft.kind === "file" && <>
      <label className="block text-sm">{t("Язык субтитров")}
        <select value={draft.captionLanguage} onChange={event => onChange({ ...draft, captionLanguage: event.target.value as CaptionLanguage })} className="ml-2 min-h-11 rounded-md border border-ink/20 bg-white px-3">
          <option value="ru">Русский</option><option value="en">English</option><option value="kk">Қазақша</option>
        </select>
      </label>
      <label className="block text-sm">{t("Субтитры WebVTT (необязательно)")}
        <textarea rows={6} maxLength={CAPTIONS_MAX_LENGTH} value={draft.captions} onChange={event => onChange({ ...draft, captions: event.target.value })} placeholder={"WEBVTT\n\n00:00.000 --> 00:04.000\n" + t("Текст субтитров")} className="mt-1 block w-full rounded-md border border-ink/20 bg-white p-2 font-mono" />
      </label>
      <p className="text-sm text-muted">{t("Укажите начало и конец каждого фрагмента и текст. Разделяйте фрагменты пустой строкой.")}</p>
    </>}
    {draft.kind === "youtube" && <p className="text-sm text-muted">{t("Субтитры YouTube включаются в самом плеере, если автор их добавил.")}</p>}
  </section>;
}

function CaptionedVideo({ source, label, captions, onError }: { source: string; label: string; captions?: VideoCaptions; onError: () => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  const trackRef = useRef<TextTrack | null>(null);
  useEffect(() => {
    if (!ref.current || !captions || typeof VTTCue === "undefined") return;
    let cues;
    try { cues = parseCaptionCues(captions.vtt); } catch { return; }
    const names = { ru: "Русский", en: "English", kk: "Қазақша" };
    const track = trackRef.current ?? ref.current.addTextTrack("captions", names[captions.language], captions.language);
    trackRef.current = track;
    // Browser-native captions without an extra public URL or a CORS-dependent remote text track.
    const nativeCues = cues.map(cue => new VTTCue(cue.start, cue.end, cue.text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")));
    track.mode = "showing";
    for (const cue of nativeCues) track.addCue(cue);
    return () => { for (const cue of nativeCues) track.removeCue(cue); track.mode = "disabled"; };
  }, [captions]);
  return <video ref={ref} className="h-full w-full object-contain" title={label} aria-label={label} src={source} controls playsInline preload="metadata" onError={onError} />;
}

type PlayerProps = { video: LessonVideo; scope: VideoScope; lessonId: string; title: string };
export function LessonVideoPlayer(props: PlayerProps) {
  const { video, scope, lessonId } = props;
  // Playback URLs must never survive a lesson or source change, even if the caller reuses the component.
  return <LessonPlayback key={JSON.stringify([scope, lessonId, video])} {...props} />;
}
function LessonPlayback({ video, scope, lessonId, title }: PlayerProps) {
  const { t } = useLanguage();
  const [source, setSource] = useState("");
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const label = `${t("Видео урока")}: ${title}`;
  async function play() {
    setFailed(false);
    if (video.kind === "youtube") { setSource(`https://www.youtube-nocookie.com/embed/${video.id}`); return; }
    setLoading(true);
    try {
      const params = new URLSearchParams({ scope, lessonId });
      const { src } = await staffRequest(`/api/lessons/video?${params}`);
      setSource(src);
    } catch { setFailed(true); }
    finally { setLoading(false); }
  }
  return <section className="space-y-2" aria-label={label}>
    <h4 className="font-bold">{t("Видео урока")}</h4>
    {!source && <button className="min-h-11 rounded-md bg-accent px-4 font-semibold text-white" type="button" disabled={loading} onClick={() => void play()}>
      {t(loading ? "Загрузка…" : video.kind === "youtube" ? "Открыть видео YouTube" : "Смотреть видео")}
    </button>}
    {source && <div className={video.aspect === "9:16" ? "mx-auto w-full max-w-[330px] overflow-hidden rounded-md bg-black" : "mx-auto w-full overflow-hidden rounded-md bg-black"}
      style={{ aspectRatio: video.aspect === "9:16" ? "9 / 16" : "16 / 9" }}>
      {video.kind === "youtube"
        ? <iframe className="h-full w-full border-0" title={label} src={source} allow="encrypted-media; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
        : <CaptionedVideo source={source} label={label} captions={video.captions} onError={() => { setSource(""); setFailed(true); }} />}
    </div>}
    {source && video.kind === "youtube" && <a className="text-steel underline" href={`https://www.youtube.com/watch?v=${video.id}`} target="_blank" rel="noopener noreferrer">{t("Смотреть на YouTube")}</a>}
    {video.transcript && <details className="rounded-md border border-ink/20 p-3">
      <summary className="cursor-pointer font-semibold">{t("Текстовая расшифровка видео")}</summary>
      <p className="mt-2 whitespace-pre-wrap break-words">{video.transcript}</p>
    </details>}
    {failed && <p role="alert" className="text-coral-deep">{t("Не удалось открыть видео. Повторите попытку.")}</p>}
  </section>;
}
