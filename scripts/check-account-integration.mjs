import assert from "node:assert/strict";
import { randomBytes, createHash } from "node:crypto";
import { database } from "./learning-tools.mjs";
const db=database(), base="http://127.0.0.1:3000", suffix=randomBytes(5).toString("hex"), address=`qa-account-${suffix}`;
const users=[], jars=[{cookie:""},{cookie:""}], password=randomBytes(24).toString("base64url");
async function call(path,method="GET",body,jar={cookie:""},origin=base) {
  const response=await fetch(base+path,{method,headers:{Origin:origin,Cookie:jar.cookie,"Content-Type":"application/json","x-forwarded-for":address},body:body===undefined?undefined:JSON.stringify(body),redirect:"manual",signal:AbortSignal.timeout(120000)});
  for (const header of response.headers.getSetCookie()) if(header.startsWith("trademind_user=")) jar.cookie=header.split(";")[0];
  const raw=await response.text(); let data;try{data=JSON.parse(raw);}catch{data=raw;}
  return {status:response.status,data,headers:response.headers};
}
function ok(result){if(result.error)throw result.error;return result.data;}
try {
  console.log("Checking account route guards...");
  for(const path of ["/api/account/stats","/api/account/achievements","/api/account/streak","/api/account/daily-rewards","/api/account/preferences","/api/exchange-rates"])assert.equal((await call(path)).status,401,path);
  const anonymous=await call("/account"); assert.ok([200,307].includes(anonymous.status));assert.ok(anonymous.headers.get("location")?.includes("/login")||String(anonymous.data).includes("NEXT_REDIRECT"));
  for(let i=0;i<2;i++){
    const username=`qa_account_${i}_${suffix}`;
    users.push(ok(await db.rpc("create_app_user",{p_username:username,p_password:password,p_balance:25000,p_role:"user"})).id);
    assert.equal((await call("/api/auth/login","POST",{username,password},jars[i])).status,200);
  }
  console.log("Checking isolated profiles and account blocks...");
  for(const [path,key] of [["stats","stats"],["achievements","achievements"],["streak","streak"],["daily-rewards","daily_rewards"]]){
    const result=await call(`/api/account/${path}`,"GET",undefined,jars[0]);assert.equal(result.status,200);assert.ok(result.data[key]);
    if(path==="achievements"){assert.equal(result.data[key].length,10);assert.equal(result.data[key].filter(item=>item.unlocked).length,1);}
    if(path==="daily-rewards")assert.equal(result.data[key][0].reward_type,"chart_frame");
  }
  assert.equal((await call("/account","GET",undefined,jars[0])).status,200);
  const locked=await call("/api/market/live?scenario_id=trend-reversal-reward","GET",undefined,jars[0]);assert.equal(locked.status,403,JSON.stringify(locked.data));
  const prefs={currency:"EUR",theme:"dark",date_range:"1D",refresh_interval:"5s"};
  console.log("Checking settings and repeat sign-in...");
  assert.equal((await call("/api/account/preferences","PUT",prefs,jars[0],"https://example.invalid")).status,403);
  for(const value of [null,{},[],{...prefs,user_id:users[1]},{...prefs,currency:"BTC"},{...prefs,refresh_interval:"0s"}])assert.equal((await call("/api/account/preferences","PUT",value,jars[0])).status,400);
  assert.equal((await call("/api/account/preferences","PUT",prefs,jars[0])).status,200);
  assert.deepEqual((await call("/api/account/preferences","GET",undefined,jars[0])).data.preferences,prefs);
  assert.equal((await call("/api/account/preferences","GET",undefined,jars[1])).data.preferences.currency,"USD");
  assert.equal((await call("/api/account/stats","GET",undefined,jars[0])).data.history.length,1);
  assert.equal((await call("/api/account/stats","GET",undefined,jars[1])).data.history.length,7);
  assert.equal((await call("/account/settings","GET",undefined,jars[0])).status,200);
  await call("/api/auth/logout","POST",{},jars[0]);
  const username=`qa_account_0_${suffix}`;assert.equal((await call("/api/auth/login","POST",{username,password},jars[0])).status,200);
  assert.deepEqual((await call("/api/account/preferences","GET",undefined,jars[0])).data.preferences,prefs);
  const yesterday=new Date(Date.now()-86400000).toISOString().slice(0,10);
  ok(await db.from("user_streak").update({current_streak:6,best_streak:6,last_active_date:yesterday}).eq("user_id",users[0]));
  const concurrent=await Promise.all(Array.from({length:6},()=>call("/api/auth/me","GET",undefined,jars[0])));assert.ok(concurrent.every(result=>result.status===200));
  console.log("Checking concurrent rewards and exchange-rate cache...");
  assert.equal(Number(ok(await db.from("app_users").select("balance").eq("id",users[0]).single()).balance),25100);
  assert.equal(ok(await db.from("user_daily_rewards").select("day_number").eq("user_id",users[0]).eq("day_number",7)).length,1);
  assert.equal((await call("/api/account/streak","GET",undefined,jars[0])).data.streak.current_streak,7);
  assert.equal(Number(ok(await db.from("app_users").select("balance").eq("id",users[1]).single()).balance),25000);
  assert.equal((await call("/api/exchange-rates?base=BTC","GET",undefined,jars[0])).status,400);
  const usd=await call("/api/exchange-rates?base=USD","GET",undefined,jars[0]);assert.equal(usd.status,200,JSON.stringify(usd.data));assert.equal(usd.data.rates.USD,1);
  const eur=await call("/api/exchange-rates?base=EUR","GET",undefined,jars[0]);assert.equal(eur.status,200);assert.equal(eur.data.rates.EUR,1);assert.equal(eur.data.fetched_at,usd.data.fetched_at);
  console.log("PASS: account API guards/isolation, all achievement states, real frame reward, locked scenario, persisted preferences after logout/login, date range, CSRF/validation, concurrent day-seven reward exactly once, actual FX provider and shared cache.");
} finally {
  for(const jar of jars)if(jar.cookie)try{await call("/api/auth/logout","POST",{},jar);}catch{/* DB fixture cleanup must still run if the local server stopped. */}
  for(const id of users)ok(await db.from("app_users").delete().eq("id",id).like("username",`qa_account_%_${suffix}`));
  const hash=createHash("sha256").update(address).digest("hex");ok(await db.from("request_rate_limits").delete().in("key_hash",["login","account-preferences"].map(scope=>`${scope}:${hash}`)));
}
