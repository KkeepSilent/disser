import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import { createRequire } from "node:module";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadTs } from "./learning-tools.mjs";
const require = createRequire(import.meta.url);
const videoLib = loadTs("src/lib/lesson-video.ts");

// Render the actual component with a controlled playback state and isolated media-track double.
function render(video, source) {
  const effects = [], cues = [], track = {
    mode: "disabled",
    addCue(cue) { cues.push(cue); },
    removeCue(cue) { cues.splice(cues.indexOf(cue), 1); }
  };
  const tracks = [];
  const media = { addTextTrack(kind, label, lang) { tracks.push({kind,label,lang}); return track; } };
  const react = {
    useState(initial) { return [initial === "" ? source : initial, () => {}]; },
    useEffect(effect) { effects.push(effect); }
  };
  // CommonJS transpilation invokes hooks as unbound imports, so don't depend on 'this'.
  let refCreated = false;
  react.useRef = initial => ({current: initial === null && !refCreated ? (refCreated = true,media) : initial});
  const imports = {react, "react/jsx-runtime":require("react/jsx-runtime"), "./LanguageProvider":{useLanguage:()=>({t:s=>s})}, "@/lib/lesson-video":videoLib, "@/lib/staff-request":{staffRequest:()=>{throw new Error("No external calls");}}};
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync("src/components/LessonVideo.tsx","utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText,{exports,require:name=>imports[name],VTTCue:class {constructor(startTime,endTime,text){Object.assign(this,{startTime,endTime,text});}}});
  const markup = renderToStaticMarkup(createElement(exports.LessonVideoPlayer,{video,scope:"course",lessonId:"lesson",title:"Lesson"}));
  return {markup, effects, tracks, cues, track};
}
const vtt = "WEBVTT\n\n00:00.000 --> 00:02.500\nЦена < 5 & > 3";
test("actual JSX preserves both responsive ratios, inline playback and YouTube iframe permissions", () => {
  for (const aspect of ["16:9","9:16"]) {
    const file = render({kind:"file", aspect, path:"mock"}, "https://storage.invalid/signed");
    assert.match(file.markup,new RegExp("aspect-ratio:"+aspect.replace(":", " / ")));
    assert.match(file.markup,/object-contain/);
    assert.match(file.markup,/playsInline=""|playsinline=""/i);
    assert.equal(file.markup.includes("max-w-[330px]"),aspect==="9:16");
    const youtube = render({kind:"youtube", aspect, id:"AbcdEF12_-3"},"https://www.youtube-nocookie.com/embed/AbcdEF12_-3");
    assert.match(youtube.markup,new RegExp("aspect-ratio:"+aspect.replace(":", " / ")));
    assert.match(youtube.markup,/allowFullScreen=""|allowfullscreen=""/i);
    assert.match(youtube.markup,/youtube-nocookie\.com\/embed\/AbcdEF12_-3/);
  }
});
test("transcript is independently readable and escaped; native cue text is escaped and track recreated safely", () => {
  const opened = render({kind:"file",aspect:"9:16",path:"mock",transcript:"<script>alert(1)</script>",captions:{language:"ru",vtt}},"https://storage.invalid/signed");
  assert.match(opened.markup,/&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(opened.markup,/<script>/);
  assert.equal(opened.effects.length,1);
  const cleanup = opened.effects[0]();
  assert.equal(opened.track.mode,"showing");
  assert.equal(opened.cues[0].text,"Цена &lt; 5 &amp; &gt; 3");
  assert.equal(opened.tracks[0].kind,"captions");
  assert.equal(opened.tracks[0].lang,"ru");
  cleanup();
  assert.equal(opened.cues.length,0);
  assert.equal(opened.track.mode,"disabled");
  // Mimic development StrictMode effect setup–cleanup–setup.
  opened.effects[0]();
  assert.equal(opened.tracks.length,1);
  assert.equal(opened.cues.length,1);
  const unopened = render({kind:"youtube",aspect:"16:9",id:"AbcdEF12_-3",transcript:"Readable before playback"}, "");
  assert.match(unopened.markup,/<details/);
  assert.match(unopened.markup,/Readable before playback/);
  assert.doesNotMatch(unopened.markup,/<iframe/);
});
