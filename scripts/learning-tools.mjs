import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import { createRequire } from "node:module";
import { createClient } from "@supabase/supabase-js";

const require = createRequire(import.meta.url);
export function loadTs(path) {
  const source = fs.readFileSync(path, "utf8").replace('import "server-only";', "");
  const exports = {};
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { exports, require, Buffer, structuredClone, Set, URL, URLSearchParams, crypto: globalThis.crypto });
  return exports;
}
export function database() {
  createRequire(require.resolve("next/package.json"))("@next/env").loadEnvConfig(process.cwd(), false, { info() {}, error() {} });
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw Error("Configure the server Supabase URL and key in .env.local.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
