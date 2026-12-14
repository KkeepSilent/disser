import fs from "node:fs/promises";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const sharp = createRequire(require.resolve("next/package.json"))("sharp");
const source = await fs.readFile("src/app/icon.svg");
await fs.mkdir("public/icons", { recursive: true });
for (const size of [180, 192, 512]) await sharp(source).resize(size, size).png().toFile(`public/icons/icon-${size}.png`);
