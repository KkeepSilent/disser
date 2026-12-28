import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

// Exercise the real Next.js route and service together with local in-memory boundaries.
function load(path, imports) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText,
    { exports, URL, Request, Response, setTimeout: fn => fn(), require(name) { assert.ok(name in imports, `unexpected import ${name}`); return imports[name]; } });
  return exports;
}
const order = {
  request_id: '11111111-1111-1111-1111-111111111111', scenario_id: 'uptrend-basics',
  session_id: '22222222-2222-2222-2222-222222222222', lesson_id: null,
  entry_reason: 'trade plan', side: 'buy', quantity: 1, stop_loss: 90, expected_price: 100
};
const tradeId = '33333333-3333-3333-3333-333333333333';
const harness = ({token='abc', sameOrigin=true, data={trade_id:tradeId,request_id:order.request_id,replayed:false}, error=null} = {}) => {
  const calls = [];
  const next = { NextResponse: { json:(v, options)=>Response.json(v,options) } };
  const auth = { getSessionToken:async()=>token, hashSessionToken:t=>`hash:${t}`, setSessionCookie:async()=>{}, unauthorized:()=>Response.json({}, {status:401}), errorResponse:()=>Response.json({}, {status:500}) };
  const live = load('src/lib/server/live-market.ts', {
    'server-only': {}, 'node:crypto': { randomInt:()=>250 }, 'next/server': next,
    '@/data/scenarios': { scenarios:[{id:order.scenario_id,asset:'BTC'}] }, '@/lib/server/auth':auth,
    '@/lib/server/staff-auth': {isSameOrigin:()=>sameOrigin}, '@/lib/server/price-path': {generateMarketPath:()=>{throw new Error('must not regenerate a market path when replaying an order');}},
    '@/lib/server/supabase-admin': {getSupabaseAdmin:()=>({rpc:async(name, args)=>{calls.push({name,args:JSON.parse(JSON.stringify(args))});return {data,error};}})},
    '@/lib/server/rate-limit': { requestAddressHash:()=> 'isolated-address' }
  });
  const route=load('src/app/api/trades/route.ts',{'next/server':next,'@/lib/server/auth':auth,'@/lib/server/live-market':live});
  return {calls,post:(value=order)=>route.POST(new Request('https://app.invalid/api/trades',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(value)}))};
};

test('scenario order route requires valid authenticated, same-origin request with explicit idempotency key', async()=>{
  for(const [opts,input,status] of [[{token:null},order,401],[{sameOrigin:false},order,403],[{}, {...order, request_id:null},400],[{}, {...order, quantity:-1},400],[{}, {...order, side:'hold'},400]]){
    const h=harness(opts); assert.equal((await h.post(input)).status,status); assert.equal(h.calls.length,0);
  }
});
test('scenario opens by one dedicated RPC, forwards exact original payload and returns replay status without a second mutation',async()=>{
  const first=harness();const response=await first.post();assert.equal(response.status,201);assert.equal((await response.json()).request_id,order.request_id);
  const expected={name:'open_learning_trade',args:{p_token_hash:'hash:abc',p_scenario_id:order.scenario_id,p_action:'buy',p_session_id:order.session_id,p_asset:'BTC',p_quantity:1,p_stop:90,p_expected_price:100,p_rate_key:'isolated-address',p_lesson_id:null,p_entry_reason:'trade plan',p_request_id:order.request_id}};
  assert.deepEqual(first.calls,[expected]);
  const replay=harness({data:{request_id:order.request_id,trade_id:tradeId,replayed:true}}); const repeated=await replay.post();assert.equal(repeated.status,200);assert.equal((await repeated.json()).replayed,true);assert.deepEqual(replay.calls,[expected]);
});
test('scenario conflicts, rate limits and connection failures never fall back to the old mutation', async()=>{
  for(const [params,status] of [[{error:{code:'P0409',message:'conflicting payload'}},409],[{data:{api_error:'rate',api_status:429}},429],[{error:{message:'fetch failed'}},503]]){
    const h=harness(params); const response=await h.post(); assert.equal(response.status,status);assert.equal(h.calls.length,1);assert.equal(h.calls[0].name,'open_learning_trade');
  }
});
