import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";

const walk = root => fs.readdirSync(root, { withFileTypes: true }).flatMap(item => item.isDirectory() ? walk(path.join(root, item.name)) : [path.join(root, item.name)]);
const documents = ["README.md", ...walk("docs").filter(file => file.endsWith(".md"))];
const slug = text => text.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/[^\p{L}\p{N}\s_\-]/gu, "").toLowerCase().replace(/ /g, "-");
const issues = [];
for (const file of documents) {
  const text = fs.readFileSync(file, "utf8");
  if ((text.match(/^```/gm) ?? []).length % 2) issues.push(`${file}: unclosed code fence`);
  for (const match of text.matchAll(/\[[^\]]+\]\(([^\s)]+)\)/g)) {
    const link = match[1];
    if (/^(https?:|mailto:|data:)/.test(link)) continue;
    const [target, anchor] = decodeURIComponent(link).split("#");
    const resolved = target ? path.resolve(path.dirname(file), target) : path.resolve(file);
    if (!fs.existsSync(resolved)) { issues.push(`${file}: missing ${link}`); continue; }
    if (anchor && resolved.endsWith(".md")) {
      const headings = Array.from(fs.readFileSync(resolved, "utf8").matchAll(/^#{1,6} (.+)$/gm), heading => slug(heading[1]));
      if (!headings.includes(anchor)) issues.push(`${file}: missing anchor ${link}`);
    }
  }
}
assert.equal(issues.length, 0, issues.join("\n"));
console.log(`PASS: ${documents.length} Markdown files, local links/anchors and code fences.`);
