import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadTs } from './learning-tools.mjs';
const { deliveryOutcome } = loadTs('src/lib/server/telegram-dispatch.ts');
const now = Date.parse('2026-12-28T00:00:00Z');
const response = (status, body) => Response.json(body, { status });
test('only a confirmed success or terminal chat failure completes delivery', async () => {
  for (const [status, body] of [[200,{ok:true}], [400,{ok:false}], [403,{ok:false}]]) assert.equal((await deliveryOutcome(response(status,body),now)).nextTry,null);
  for (const [status, body] of [[200,{ok:false}], [500,{ok:false}], [401,{ok:false}], [429,{ok:false}]]) assert.equal(await deliveryOutcome(response(status,body),now),null);
  assert.equal(await deliveryOutcome(new Response('broken'),now),null);
});
test('rate limit honors Telegram retry_after without reducing existing lease', async () => {
  for (const [seconds,expected] of [[60,300],[600,600]]) {
    const result = await deliveryOutcome(response(429,{parameters:{retry_after:seconds}}),now);
    assert.equal(result.nextTry,new Date(now+expected*1000).toISOString());
  }
  for (const seconds of [-1,0,1.5,'100',Infinity,1e15]) assert.equal(await deliveryOutcome(response(429,{parameters:{retry_after:seconds}}),now),null);
});

import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
function routeHarness({live=true, status=200, body={ok:true}, auth=true}={}) {
  const exports = {}, calls=[];
  const lease = '2026-12-28T00:05:00Z';
  const db = { async rpc(name,args){calls.push([name,args]);if(name==='telegram_claim')return {data:[{id:7,chat:8,user_id:'fixture-user',kind:'alerts',body:'synthetic',next_try:lease}]};if(name==='telegram_delivery_live')return {data:live};return {};},from(table){assert.equal(table,'telegram_delivery');const row={};return {update(value){row.value=value;return this;},eq(key,value){row[key]=value;if(key==='next_try'){calls.push(['update',row]);return Promise.resolve({});}return this;}};}};
  const imports={'@/lib/server/auth':{matchesSecret:(a,b)=>a===b},'@/lib/server/supabase-admin':{getSupabaseAdmin:()=>db},'@/lib/server/storage':{refreshStorageQuotes:async()=>false},'@/lib/server/telegram-dispatch':{deliveryOutcome}};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/app/api/telegram/dispatch/route.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports,require:n=>imports[n],Response,AbortSignal,process:{env:{CRON_SECRET:'test',TELEGRAM_BOT_TOKEN:'fixture-token'}},fetch:async()=>{calls.push(['send']);return response(status,body);}});
  return {calls,post:()=>exports.POST(new Request('https://fixture.invalid/api/telegram/dispatch',{method:'POST',headers:{authorization:auth?'Bearer test':'bad'}}))};
}
test('dispatch rejects unauthorized cron and avoids sending revoked or reclaimed leases',async()=>{
  const denied=routeHarness({auth:false});assert.equal((await denied.post()).status,403);assert.equal(denied.calls.length,0);
  const revoked=routeHarness({live:false});assert.equal((await revoked.post()).status,204);assert.equal(revoked.calls.some(c=>c[0]==='send'),false);
});
test('dispatch fences completion by original lease and leaves ambiguous send pending',async()=>{
  const sent=routeHarness();assert.equal((await sent.post()).status,204);const update=sent.calls.find(c=>c[0]==='update')[1];assert.equal(update.id,7);assert.equal(update.next_try,'2026-12-28T00:05:00Z');assert.equal(update.value.next_try,null);
  const fail=routeHarness({status:200,body:{ok:false}});assert.equal((await fail.post()).status,204);assert.equal(fail.calls.some(c=>c[0]==='update'),false);
});
