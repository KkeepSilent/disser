import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as crypto from 'node:crypto';

function load(file, deps) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    { exports, Response, require: name => { assert.ok(name in deps, name); return deps[name]; } });
  return exports;
}
const exporter = load('src/lib/research-export.ts', { 'node:crypto': crypto });
const rows = [
  { user_id: 'private-a', kind: 'pre', result: { score: 2, total: 6 }, username:'secret-user', completed_at:'private-date' },
  { user_id: 'private-a', kind: 'post', result: { score: 5, total: 6 } },
  { user_id: 'private-b', kind: 'pre', result: { score: 0, total: 6 } },
  { user_id: 'private-c', kind: 'post', result: { score: 1, total: 6 } },
  { user_id: 'private-d', kind: 'post', result: { score: 100, total: 6 } },
  { user_id: 'private-e', kind: 'quiz', result: { score: 6, total: 6 } },
];

test('CSV pairs independent assessments, includes incomplete participants and removes identifying fields', () => {
  const csv = exporter.researchCsv(rows);
  assert.doesNotMatch(csv, /private-|secret-user|username|completed_at/);
  const [header, ...records] = csv.trim().split('\r\n');
  assert.equal(header, 'participant_id,pair_status,pre_score,pre_total,post_score,post_total,score_change_pp');
  assert.equal(records.length, 3);
  const cells = records.map(r => r.split(','));
  assert.equal(new Set(cells.map(c => c[0])).size, 3);
  assert.deepEqual(cells.find(c => c[1] === 'paired').slice(2), ['2', '6', '5', '6', '50']);
  assert.deepEqual(cells.find(c => c[1] === 'pre_only').slice(2), ['0', '6', '', '', '']);
  assert.deepEqual(cells.find(c => c[1] === 'post_only').slice(2), ['', '', '1', '6', '']);
  assert.notEqual(exporter.researchCsv(rows), csv, 'identifiers are scoped to one download');
});

test('research route requires admin, same origin and explicit approved cohort; selects minimal data in batches', async () => {
  let authorized = false, calls = 0, checks = 0;
  const ids = Array.from({length:101}, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12,'0')}`);
  class HttpError extends Error { constructor(status, message){super(message);this.status=status;} }
  const route = load('src/app/api/staff/research-results/route.ts', {
    '@/lib/research-export': exporter,
    '@/lib/server/staff-auth': { HttpError, requireStaff: async admin => { assert.equal(admin,true); checks++; if (!authorized) throw new HttpError(403,'denied'); }, sameOrigin: req => { assert.equal(req.headers.get('Origin'),'http://localhost'); }, staffError: error => new Response('denied',{status:error.status??500}) },
    '@/lib/server/supabase-admin': { getSupabaseAdmin: () => ({ from: table => {
      assert.equal(table, 'learning_assessments'); calls++; let selected=[];
      const chain = { select: fields => { assert.equal(fields,'user_id,kind,result'); return chain; }, in: (field, values) => { assert.equal(field,'user_id'); assert.ok(values.length<=100); assert.ok(values.every(id=>ids.includes(id))); selected=values; return chain; }, lte: (field, cutoff) => { assert.equal(field,'completed_at'); assert.ok(!Number.isNaN(Date.parse(cutoff))); return chain; }, then: resolve => resolve({data:selected.map(user_id=>({user_id,kind:'pre',result:{score:1,total:6}}))}) }; return chain;
    } }) },
  });
  const req = (cohort, confirmed = true) => new Request('http://localhost/api/staff/research-results', {method:'POST', headers:{Origin:'http://localhost'},body:new URLSearchParams({cohort,authorized:confirmed?'yes':'no'})});
  assert.equal((await route.POST(req(ids[0]))).status,403);
  assert.equal(calls,0);
  authorized = true;
  assert.equal((await route.POST(req('',true))).status,400);
  assert.equal((await route.POST(req(ids[0],false))).status,400);
  assert.equal((await route.POST(req('not-a-uuid'))).status,400);
  assert.equal(calls,0);
  const response = await route.POST(req([...ids,ids[0]].join('\n')));
  assert.equal(response.status,200);
  assert.equal(response.headers.get('cache-control'),'private, no-store');
  assert.equal((await response.text()).trim().split('\r\n').length,102);
  assert.equal(checks,5);
  assert.equal(calls,2);
});

test('next step tracks current version and adapts to failed quiz or ready practice, never recommends a locked lesson', () => {
  const {nextCourseStep} = load('src/lib/course-next-step.ts',{});
  const lessons = [{id:'first',version:2,locked:false},{id:'second',version:1,locked:true}];
  const state = (overrides = {}) => ({lesson_id:'first',lesson_version:2,passed:false,score:2,total:3,...overrides});
  assert.equal(nextCourseStep(lessons, [], false, false).kind,'pre');
  assert.equal(nextCourseStep(lessons, [state({lesson_version:1,passed:true,practice_completed_at:'now'})], true, false).kind,'lesson');
  assert.equal(nextCourseStep(lessons, [state()], true, false).kind,'review');
  assert.equal(nextCourseStep(lessons, [state({passed:true})], true, false).kind,'practice');
  assert.equal(nextCourseStep(lessons, [state({passed:true,practice_completed_at:'now'})], true, false),null);
  assert.equal(nextCourseStep(lessons.slice(0,1), [state({passed:true,practice_completed_at:'now'})], true, false).kind,'post');
  assert.equal(nextCourseStep(lessons.slice(0,1), [state({passed:true,practice_completed_at:'now'})], true, true).kind,'complete');
});
