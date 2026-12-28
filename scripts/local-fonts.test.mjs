import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

// The root layout must never depend on an external font request during compilation.
test("root typography uses bundled, valid-looking WOFF2 assets with OFL notices", () => {
  const layout = fs.readFileSync("src/app/layout.tsx", "utf8");
  const css = fs.readFileSync("src/app/fonts.css", "utf8");
  assert.doesNotMatch(layout, /next\/font\/google/);
  assert.match(layout, /import "\.\/fonts\.css"/);
  assert.doesNotMatch(css, /https?:\/\//);
  const urls = [...css.matchAll(/url\(\/fonts\/([^)]+)\)/g)].map(match => match[1]);
  assert.ok(urls.length >= 4);
  for (const name of urls) assert.equal(fs.readFileSync(`public/fonts/${name}`).subarray(0, 4).toString(), "wOF2");
  for (const name of ["inter", "playfair-display"]) {
    assert.match(fs.readFileSync(`public/fonts/licenses/${name}-OFL.txt`, "utf8"), /SIL OPEN FONT LICENSE/i);
    for (const subset of ["latin", "cyrillic"]) assert.ok(urls.includes(`${name}-${subset}-wght-normal.woff2`));
  }
});
