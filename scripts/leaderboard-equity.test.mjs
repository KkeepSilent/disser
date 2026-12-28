import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function harness(token='session-token') {
  const calls=[];
  const exports={};
  const json=(data,status=200)=>Response.json(data,{status});
  const imports={
    '@/lib/server/auth': {getSessionToken:async()=>token,hashSessionToken:t=>'hash-'+t,unauthorized:()=>json({},401)},
    '@/lib/server/staff-auth': {json,staffError:e=>json({error:e.message},500)},
    '@/lib/server/supabase-admin': {getSupabaseAdmin:()=>({rpc:async (...args)=>{calls.push(args);return {data:{leaders:[{rank:1,username:'a',equity:0},{rank:null,username:'b',equity:null}],total:2},error:null};}})}
  };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/app/api/leaderboard/route.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports,URL,Request,Response,require:n=>imports[n]});
  return {calls, get:(query='')=>exports.GET(new Request('https://app.invalid/api/leaderboard'+query))};
}
test('legacy leaderboard client receives refresh notice and cannot query cash',async()=>{
 const h=harness();const response=await h.get('?page=1');
 assert.equal(response.status,409);
 assert.match((await response.json()).error,/Обновите страницу/);
 assert.equal(h.calls.length,0);
});
test('only versioned signed-in requests get new equity; null and zero differ',async()=>{
 assert.equal((await harness(null).get('?valuation=equity')).status,401);
 const h=harness();assert.equal((await h.get('?valuation=equity&page=0')).status,400);
 const response=await h.get('?valuation=equity&page=2');
 assert.equal(response.status,200);
 assert.equal(h.calls[0][0],'get_equity_leaderboard');
 assert.equal(h.calls[0][1].p_page,2);
 const {leaders}=await response.json();
 assert.equal(leaders[0].equity,0);assert.equal(leaders[1].equity,null);
 assert.ok(leaders.every(row=>!('balance' in row)));
});
