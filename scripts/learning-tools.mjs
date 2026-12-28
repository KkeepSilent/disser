import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";
import { createRequire } from "node:module";
import { createClient } from "@supabase/supabase-js";

const require = createRequire(import.meta.url);
// Resolves "./x", "../x" and "@/x" imports between project TypeScript files.
export function localModule(from, specifier) {
  if (!/^(\.{1,2}\/|@\/)/.test(specifier)) return null;
  const base = specifier.startsWith("@/") ? path.join("src", specifier.slice(2)) : path.join(path.dirname(from), specifier);
  return [`${base}.ts`, `${base}.tsx`, path.join(base, "index.ts")].find(file => fs.existsSync(file)) ?? null;
}
export function loadTs(file) {
  const source = fs.readFileSync(file, "utf8").replace('import "server-only";', "");
  const exports = {};
  const load = specifier => { const local = localModule(file, specifier); return local ? loadTs(local) : require(specifier); };
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { exports, require: load, Buffer, URL, structuredClone, Set, crypto: globalThis.crypto });
  return exports;
}
export function database() {
  createRequire(require.resolve("next/package.json"))("@next/env").loadEnvConfig(process.cwd(), false, { info() {}, error() {} });
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw Error("Configure the server Supabase URL and key in .env.local.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
