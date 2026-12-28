import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, rmSync, writeFileSync, readFileSync, appendFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { prepareSchema } from "./prepare-schema.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const withCopy = fn => {
  const temp = mkdtempSync(path.join(tmpdir(), "marketlab-schema-"));
  try {
    cpSync(path.join(root, "supabase"), path.join(temp, "supabase"), { recursive: true });
    cpSync(path.join(root, "supabase-schema.sql"), path.join(temp, "supabase-schema.sql"));
    fn(temp);
  } finally { rmSync(temp, { recursive: true, force: true }); }
};

test("snapshot includes Telegram, storage minimum and class practice exactly as in the migrations", () => {
  const { sql, snapshotThrough, pending } = prepareSchema(root);
  const manifest = JSON.parse(readFileSync(path.join(root, "supabase/schema-snapshot.json"), "utf8"));
  assert.equal(snapshotThrough, manifest.snapshotThrough);
  for (const name of manifest.verbatimSections) {
    const begin = `-- BEGIN included migration: ${name}`;
    assert.equal(sql.split(begin).length, 2);
    assert.ok(!pending.includes(name));
  }
});

test("offline generation appends newer migrations once and in chronological order", () => withCopy(temp => {
  const directory = path.join(temp, "supabase/migrations");
  const first = "29990101000001_future_first.sql", second = "29990101000002_future_second.sql";
  writeFileSync(path.join(directory, second), "-- future second\n");
  writeFileSync(path.join(directory, first), "-- future first\n");
  const { sql, pending } = prepareSchema(temp);
  assert.deepEqual(pending.slice(-2), [first, second]);
  assert.equal(sql.split("-- future first").length, 2);
  assert.ok(sql.indexOf("-- future first") < sql.indexOf("-- future second"));
}));

test("a historical edit or newly inserted migration is rejected", () => withCopy(temp => {
  const directory = path.join(temp, "supabase/migrations");
  const file = path.join(directory, "20261222000100_storage_minimum.sql");
  appendFileSync(file, "-- changed\n");
  assert.throws(() => prepareSchema(temp), /Snapshotted migration changed/);
  writeFileSync(file, readFileSync(path.join(root, "supabase/migrations/20261222000100_storage_minimum.sql")));
  writeFileSync(path.join(directory, "20261222000101_backdated.sql"), "-- new historical file\n");
  assert.throws(() => prepareSchema(temp), /Migration history through the snapshot changed/);
}));

test("missing SQL section in the snapshot is rejected", () => withCopy(temp => {
  const file = path.join(temp, "supabase-schema.sql");
  writeFileSync(file, readFileSync(file, "utf8").replace("-- BEGIN included migration: 20261222152805_isolated_class_practice.sql", "-- missing marker"));
  assert.throws(() => prepareSchema(temp), /Missing or changed migration in the snapshot/);
}));
