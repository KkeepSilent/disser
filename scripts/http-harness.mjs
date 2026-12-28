import assert from "node:assert/strict";
import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { buffer } from "node:stream/consumers";
import { pathToFileURL } from "node:url";
import { compileFunction } from "node:vm";
import ts from "typescript";
import { localModule } from "./learning-tools.mjs";
import { localTransport } from "./http-postgrest.mjs";

const require = createRequire(import.meta.url);
const { NextRequest, NextResponse } = require("next/server");
const jars = new AsyncLocalStorage();
const compiled = new Map();

// Load the real route handlers with a per-case module cache. No Next dev server,
// project .env files, remote API keys or production fetch targets are needed.
function loadRoutes(transport, translationFixture) {
  const modules = new Map();
  const env = {
    SUPABASE_URL: "https://database.invalid",
    SUPABASE_SECRET_KEY: randomUUID(),
    GOOGLE_TRANSLATE_API_KEY: "local-fixture"
  };
  async function offlineFetch(input, init) {
    const url = new URL(input);
    if (url.origin === env.SUPABASE_URL) return transport(input, init);
    if (url.href === "https://translation.googleapis.com/language/translate/v2") {
      const { source, target, q } = JSON.parse(init.body);
      assert.equal(source, "ru");
      assert.equal(target, "en");
      const translations = q.map(text => {
        const translatedText = translationFixture[text];
        assert.equal(typeof translatedText, "string", "Missing translation fixture for " + text);
        return { translatedText };
      });
      return Response.json({ data: { translations } });
    }
    throw Error("Unexpected external request to " + url.origin);
  }
  function load(file) {
    if (modules.has(file)) return modules.get(file);
    const exports = {};
    modules.set(file, exports);
    const resolve = name => {
      if (name === "server-only") return {};
      if (name === "next/headers") return { cookies: async () => jars.getStore() };
      const local = localModule(file, name);
      return local ? load(local) : require(name);
    };
    if (!compiled.has(file)) {
      const { outputText } = ts.transpileModule(readFileSync(file, "utf8"), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true }
      });
      compiled.set(file, compileFunction(outputText, ["exports", "require", "process", "fetch"], { filename: file }));
    }
    compiled.get(file)(exports, resolve, { env }, offlineFetch);
    return exports;
  }
  return load;
}

async function serve(database, check) {
  const key = randomUUID();
  const load = loadRoutes(localTransport(database), check.translations ?? {});
  const db = load("src/lib/server/supabase-admin.ts").getSupabaseAdmin();
  let base;
  const server = createServer(async (req, res) => {
    try {
      if (req.headers["x-local-check"] !== key) return res.writeHead(403).end();
      const url = new URL(req.url, base);
      const id = url.pathname.match(/\/([0-9a-f-]{36})(?:\/|$)/)?.[1];
      const route = id ? url.pathname.replace(id, "[id]") : url.pathname;
      assert.match(route, /^\/api\/(?:[a-z-]+|\[id\])(?:\/(?:[a-z-]+|\[id\]))*$/);
      const handler = load("src/app" + route + "/route.ts")[req.method];
      const request = new NextRequest(url, {
        method: req.method, headers: req.headers, body: req.method === "GET" ? undefined : await buffer(req)
      });
      const output = new NextResponse();
      const jar = {
        get: name => output.cookies.get(name) ?? request.cookies.get(name),
        set: (...args) => output.cookies.set(...args)
      };
      const response = await jars.run(jar, () => handler(request, { params: Promise.resolve({ id }) }));
      const cookies = [...response.headers.getSetCookie(), ...output.headers.getSetCookie()];
      res.statusCode = response.status;
      if (cookies.length) res.setHeader("set-cookie", cookies);
      res.setHeader("content-type", response.headers.get("content-type") ?? "application/json");
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch (error) {
      console.error(req.method, req.url, error.stack);
      res.writeHead(500).end("{}");
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  base = "http://127.0.0.1:" + server.address().port;
  const localFetch = (url, init) => {
    assert.equal(new URL(url).origin, base);
    return fetch(url, { signal: AbortSignal.timeout(30000), ...init, redirect: "error",
      headers: { ...init.headers, "x-local-check": key } });
  };
  try {
    await check({ db, base, fetch: localFetch });
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}

export async function runHttpCase(template, check, { legacyLessons = false } = {}) {
  // A long outer transaction would freeze now() across the entire course.
  // Discard the whole private database even when a check fails.
  const database = await template.clone();
  try {
    // Exercise the pre-video schema only in this throwaway clone.
    if (legacyLessons) await database.exec("alter table public.course_lessons rename column video to unused_video");
    await database.exec(readFileSync(new URL("../supabase/seed-learning.sql", import.meta.url), "utf8"));
    await database.exec(`
      insert into public.asset_quotes(symbol,price_usd,quoted_at,provider)
        select symbol,case when symbol='BTC' then 60000 else 100 end,clock_timestamp(),'CoinGecko'
        from public.storage_assets;
      set role service_role;
      do $$ begin
        assert current_user='service_role';
        assert not has_table_privilege(current_user,'public.trades','insert');
        assert not has_table_privilege(current_user,'public.course_attempts','delete');
        assert not has_table_privilege(current_user,'public.course_progress','delete');
        assert not has_table_privilege(current_user,'public.course_lessons','delete');
        assert not has_table_privilege(current_user,'public.teaching_organizations','delete');
      end $$;
    `);
    await serve(database, check);
  } finally {
    await database.close();
  }
}

export async function standalone(url, check) {
  if (pathToFileURL(process.argv[1]).href !== url) return;
  const { run } = await import("./test-db.mjs");
  await run(false, true, { sql: false, single: check });
}
