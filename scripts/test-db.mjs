import { pathToFileURL } from "node:url";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { prepareSchema } from "./prepare-schema.mjs";

const root = new URL("../", import.meta.url);
const read = file => readFile(new URL(file, root), "utf8");
const schema = prepareSchema(); // Validates the snapshot boundary, checksums and ordering.
const tests = "supabase/tests/";
const fixture = await read(tests + "security-fixture.sql");
const cases = [
  ...(await readdir(new URL(tests, root))).sort()
    .filter(name => name.endsWith(".sql") && name !== "security-fixture.sql")
    .map(name => tests + name),
  ...(await readdir(new URL("scripts/", root))).sort()
    .filter(name => /^check-.*\.sql$/.test(name)).map(name => "scripts/" + name)
];

// Keep application functions and triggers. Skip the scheduler and the bundled
// demo login in the in-memory copy only. Never rewrite the deployment snapshot.
function isolatedSchema(sql) {
  const demo = /^insert into public\.app_users\(username,password_hash,balance,role\)\r?\nvalues\('edu',.*\r?\non conflict\(username\) do update [^;]+;$/m;
  return sql.replace(demo, "").replace(/^create extension if not exists pg_cron;\r?\nselect cron\.schedule\('trademind-daily-economy'.*;$/m, "");
}

async function setup(db, upgrade, broad) {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema extensions;
    grant usage on schema extensions to service_role;
    create schema auth;
    create table auth.users (
      id uuid primary key, aud text, role text, email text, email_confirmed_at timestamptz,
      deleted_at timestamptz, banned_until timestamptz, raw_user_meta_data jsonb, raw_app_meta_data jsonb
    );
    create table auth.identities (user_id uuid, provider text, provider_id text, identity_data jsonb);
    create schema storage;
    create table storage.buckets (
      id text primary key, name text unique not null, public boolean not null default false,
      file_size_limit bigint, allowed_mime_types text[]
    );
    set plpgsql.check_asserts = on;
  `);
  if (broad) await db.exec(`
    alter default privileges in schema public grant all on tables to anon,authenticated,service_role;
    alter default privileges in schema public grant all on sequences to anon,authenticated,service_role;
    alter default privileges in schema public grant execute on functions to anon,authenticated,service_role;
  `);

  if (!upgrade) {
    await db.exec(isolatedSchema(schema.sql));
    return;
  }
  // Start before the verbatim tail of the snapshot, then apply actual migration
  // files one at a time. No Git history or second hand-maintained cutoff needed.
  const snapshot = await read("supabase-schema.sql");
  const { verbatimSections } = JSON.parse(await read("supabase/schema-snapshot.json"));
  const marker = "-- BEGIN included migration: " + verbatimSections[0];
  const boundary = verbatimSections.length ? snapshot.indexOf(marker) : snapshot.length;
  if (boundary < 0) throw Error("Missing migration boundary");
  await db.exec(isolatedSchema(snapshot.slice(0, boundary)));
  await db.exec(`
    insert into public.app_users(username,password_hash,balance) values ('upgrade_fixture','disabled',1234.56);
    insert into public.trades(user_id,asset_symbol,side,entry_price,quantity,status,exit_price)
      select id,'BTC','buy',100,1,'closed',110 from public.app_users where username='upgrade_fixture';
  `);
  for (const name of [...verbatimSections, ...schema.pending]) {
    try { await db.exec(await read("supabase/migrations/" + name)); }
    catch (error) { throw Error(name + ": " + error.message); }
  }
  await db.exec(`
    do $$ begin
      assert exists (select from public.app_users u join public.trades t on t.user_id=u.id
        where u.username='upgrade_fixture' and u.balance=1234.56 and t.exit_price=110),
        'Upgrade lost historical data';
    end $$;
    delete from public.app_users where username='upgrade_fixture';
  `);
}

async function runCase(db, file) {
  const sql = await read(file);
  // Preserve standalone tests' own transaction boundaries and role switches.
  if (/^begin;\s*$/im.test(sql)) {
    if (!/^rollback;\s*$/im.test(sql)) throw Error("Missing rollback in " + file);
    try { await db.exec(sql); }
    catch (error) {
      await db.exec("rollback");
      throw error;
    }
    return;
  }
  await db.exec("begin");
  try {
    if (file !== tests + "rls-permissions.sql") {
      await db.exec(fixture);
      await db.exec("set local role service_role");
    }
    await db.exec(sql);
  } finally {
    await db.exec("rollback");
  }
}

const httpCases = ["class-market", "learning-path", "learning-path-legacy", "learning-integration", "lesson-translation"];

export async function run(upgrade, broad, { sql = true, http = false, single } = {}) {
  const label = (upgrade ? "upgrade" : "fresh") + (broad ? " / broad defaults" : " / standard defaults");
  const db = new PGlite({ extensions: { pgcrypto } });
  let passed = 0;
  try {
    console.log(label, "snapshot", schema.snapshotThrough, "pending", schema.pending.length);
    await setup(db, upgrade, broad);
    const users = await db.query("select count(*) as n from public.app_users");
    if (Number(users.rows[0].n) !== 0) throw Error("Unexpected user seed in isolated schema");
    const { rows } = await db.query(`
      select current_setting('server_version') as pg, count(*) as tables,
        count(*) filter (where relrowsecurity) as rls,
        count(*) filter (where has_table_privilege('service_role',oid,'delete')) as service_delete,
        count(*) filter (where has_table_privilege('service_role',oid,'truncate')) as service_truncate,
        (select count(*) from pg_proc where pronamespace in ('public'::regnamespace,'app_private'::regnamespace)) as routines
      from pg_class where relnamespace='public'::regnamespace and relkind in ('r','p')
    `);
    console.table(rows);
    if (sql) for (const file of cases) {
      try {
        await runCase(db, file);
        passed++;
        console.log("PASS", file);
      } catch (error) {
        process.exitCode = 1;
        console.error("FAIL", file, error.code, error.message, error.where ?? "");
      }
    }
    if (sql) console.log(label, "SQL", passed + "/" + cases.length);
    if (http || single) {
      const { runHttpCase } = await import("./http-harness.mjs");
      const selected = single ? [single] : httpCases;
      let completed = 0;
      for (const entry of selected) {
        try {
          const legacyLessons = entry === "learning-path-legacy";
          const file = legacyLessons ? "learning-path" : entry;
          const check = single ?? (await import("./check-" + file + ".mjs")).default;
          await runHttpCase(db, check, { legacyLessons });
          completed++;
        } catch (error) {
          process.exitCode = 1;
          console.error("FAIL HTTP", single ? "standalone" : entry, error.stack ?? error.message);
        }
      }
      console.log(label, "HTTP", completed + "/" + selected.length);
    }
  } catch (error) {
    console.error(label, error.code, error.message, error.where ?? "");
    process.exitCode = 1;
  } finally { await db.close(); }
}

if (pathToFileURL(process.argv[1]).href === import.meta.url) {
  const args = process.argv.slice(2);
  if (args.some(arg => !["--upgrade", "--broad-defaults", "--all", "--http", "--http-only"].includes(arg))) {
    throw Error("Usage: node scripts/test-db.mjs [--upgrade] [--broad-defaults] [--all] [--http | --http-only]");
  }
  const options = { sql: !args.includes("--http-only"), http: args.includes("--http") || args.includes("--http-only") };
  if (args.includes("--all")) {
    for (const broad of [false, true]) for (const upgrade of [false, true]) await run(upgrade, broad, options);
  } else {
    await run(args.includes("--upgrade"), args.includes("--broad-defaults"), options);
  }
}
