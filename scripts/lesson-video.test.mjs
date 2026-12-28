import { test } from "node:test";
import assert from "node:assert/strict";
import { loadTs } from "./learning-tools.mjs";
const { youtubeVideoId, videoAspectFromDimensions, parseLessonVideo } = loadTs("src/lib/lesson-video.ts");
const id = "AbcdEF12_-3";

test("accepts HTTPS YouTube watch, share, Shorts and embed links", () => {
  for (const url of [`https://www.youtube.com/watch?v=${id}&t=20`, `https://youtu.be/${id}`, `https://m.youtube.com/shorts/${id}`, `https://www.youtube-nocookie.com/embed/${id}`]) assert.equal(youtubeVideoId(url), id);
});
test("rejects foreign hosts, playlists, userinfo, HTTP and malformed identifiers", () => {
  for (const url of [`https://youtube.com.example.org/watch?v=${id}`, `https://youtube.com@example.org/watch?v=${id}`, `https://a@youtube.com/watch?v=${id}`, `http://youtu.be/${id}`, `https://youtube.com/playlist?list=${id}`, `https://youtube.com/watch?v=${id}xyz`, `https://youtu.be/${id}/extra`, "javascript:alert(1)"]) assert.equal(youtubeVideoId(url), null);
});
test("detects the display ratio independent of file resolution", () => {
  for (const [w,h,expected] of [[1920,1080,"16:9"],[1280,720,"16:9"],[1080,1920,"9:16"],[720,1280,"9:16"],[0,1280,null],[400,400,null],[1440,1080,null]]) assert.equal(videoAspectFromDimensions(w,h), expected);
});
test("video metadata is normalized and file paths reject traversal or arbitrary sources", () => {
  const film = { kind: "file", path: "class/11111111-1111-1111-1111-111111111111/22222222-2222-2222-2222-222222222222.webm", aspect: "9:16" };
  assert.deepEqual({ ...parseLessonVideo(film) }, film);
  assert.deepEqual({ ...parseLessonVideo({ kind: "youtube", id, aspect: "16:9", url: "untrusted" }) }, { kind: "youtube", id, aspect: "16:9" });
  assert.equal(parseLessonVideo(null), null);
  for (const change of [{path:"../film.webm"}, {path:film.path.replace(".webm",".html")}, {aspect:"1:1"}, {kind:"iframe"}, {path:"https://site.test/video.mp4"}]) assert.throws(() => parseLessonVideo({ ...film, ...change }));
});

test("accessibility is backward-compatible, accepts normalized transcript and valid captions", () => {
  const film = { kind: "file", path: "class/11111111-1111-1111-1111-111111111111/22222222-2222-2222-2222-222222222222.webm", aspect: "9:16" };
  const vtt = "WEBVTT\r\n\r\n00:00.250 --> 00:02.500\r\nЦена < 5\r\n\r\n01:00:00.000 --> 01:00:01.000\r\nSecond line";
  const result = parseLessonVideo({...film, transcript:"  Доступный текст  ", captions:{language:"ru",vtt}});
  assert.equal(result.transcript, "Доступный текст");
  assert.equal(result.captions.language, "ru");
  assert.equal(result.captions.vtt, vtt.replace(/\r\n/g, "\n"));
  assert.equal(parseLessonVideo({kind:"youtube", id, aspect:"16:9", transcript:"Text"}).transcript, "Text");
  assert.equal(parseLessonVideo({...film, transcript:"  "}).transcript, undefined);
});

test("rejects malformed, oversized or non-file captions; does not accept external caption URLs", () => {
  const { parseCaptionCues, CAPTIONS_MAX_LENGTH, TRANSCRIPT_MAX_LENGTH } = loadTs("src/lib/lesson-video.ts");
  const film = { kind: "file", path: "class/11111111-1111-1111-1111-111111111111/22222222-2222-2222-2222-222222222222.webm", aspect: "9:16" };
  const vtt = "WEBVTT\n\n00:00.250 --> 00:02.500\nЦена < 5\n\n00:02.500 --> 00:03.100\nSecond line";
  assert.deepEqual(JSON.parse(JSON.stringify(parseCaptionCues(vtt))), [
    {start:0.25,end:2.5,text:"Цена < 5"}, {start:2.5,end:3.1,text:"Second line"}
  ]);
  for (const invalid of ["", "WEBVTT", "WEBVTT\n\n00:70.000 --> 01:20.000\nInvalid", "WEBVTT\n\n00:04.000 --> 00:03.000\nInvalid", "WEBVTT\n\n00:01.000 --> 00:02.000", "WEBVTT\n\nSTYLE\n::cue {color:red}", vtt + "x".repeat(CAPTIONS_MAX_LENGTH)]) assert.throws(() => parseCaptionCues(invalid));
  assert.throws(() => parseLessonVideo({...film, transcript:"x".repeat(TRANSCRIPT_MAX_LENGTH+1)}));
  for (const captions of [{language:"xx",vtt},{language:"ru",url:"https://bad.invalid/captions.vtt"},null,"https://bad.invalid/captions.vtt"]) assert.throws(() => parseLessonVideo({...film,captions}));
  assert.throws(() => parseLessonVideo({kind:"youtube", id, aspect:"16:9", captions:{language:"en",vtt}}));
});
