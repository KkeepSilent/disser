import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const entries = [
  { language: "ru", source: "docs/ru/README.md", target: "index.md", title: "Документация TradeMind Education", permalink: "/" },
  { language: "en", source: "docs/en/README.md", target: "en/index.md", title: "TradeMind Education Documentation", permalink: "/en/" }
];

for (const entry of entries) {
  const content = fs.readFileSync(path.join(root, entry.source), "utf8")
    .replace(/^\uFEFF/, "").replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "")
    .replace(/(\[[^\]]*\])\(([^)]+)\)/g, (link, label, href) => {
      if (/^(?:[a-z]+:|\/|#)/i.test(href)) return link;
      const [file, fragment] = href.split("#");
      const absolute = path.resolve(root, path.dirname(entry.source), file);
      if (!fs.existsSync(absolute)) throw new Error(`Broken documentation link: ${entry.source} → ${href}`);
      const home = entries.find(item => path.resolve(root, item.source) === absolute);
      const destination = home ? path.resolve(root, home.target) : absolute;
      const relative = path.relative(path.dirname(path.resolve(root, entry.target)), destination).replaceAll("\\", "/");
      return `${label}(${relative}${fragment ? `#${fragment}` : ""})`;
    });
  const output = `---\nlayout: default\ntitle: ${entry.title}\nlang: ${entry.language}\npermalink: ${entry.permalink}\n---\n\n<!-- Generated from ${entry.source}; run node scripts/prepare-pages.mjs after updating it. -->\n\n${content.trim()}\n`;
  fs.mkdirSync(path.dirname(path.join(root, entry.target)), { recursive: true });
  fs.writeFileSync(path.join(root, entry.target), output);
  console.log(`Prepared ${entry.target} from ${entry.source}`);
}
