import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { database } from "./learning-tools.mjs";

const db = database();
const base = "http://127.0.0.1:3000";
const run = randomBytes(5).toString("hex");
const orgName = "QA-class-" + run;
const accounts = [];
let adminId;
const hash = input => createHash("sha256").update(input).digest("hex");
function ok(result) { if (result.error) throw result.error; return result.data; }
async function call(actor, path, body, expected = 200) {
  const res = await fetch(base + path, { method: body === undefined ? "GET" : "POST", redirect: "manual",
    headers: { cookie: actor?.cookie ?? "", origin: base, "content-type": "application/json", "x-forwarded-for": "class-" + run },
    body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(45000) });
  const raw = await res.text();
  assert.equal(res.status, expected, path + " " + raw.slice(0,200));
  return raw ? JSON.parse(raw) : null;
}
async function user(index) {
  const username = "qa_cls_" + run + index;
  const id = ok(await db.rpc("create_app_user", { p_username:username, p_password:randomUUID(), p_balance:25000,p_role:"user" })).id;
  accounts.push(id);
  const token=randomBytes(32).toString("hex");
  ok(await db.from("app_sessions").insert({user_id:id,token_hash:hash(token),expires_at:new Date(Date.now()+3600000).toISOString()}));
  return { id, username, cookie:"trademind_user="+token };
}
const manage = "/api/classes/manage", assignments="/api/classes/assignments", adminPath="/api/staff/organizations";
try {
  const teacher=await user(0), otherTeacher=await user(1), alice=await user(2), bob=await user(3);
  const token=randomBytes(32).toString("hex");
  adminId=ok(await db.from("staff_accounts").insert({username:"qa_cls_"+run,password_hash:"scrypt:"+randomBytes(16).toString("hex")+":"+randomBytes(64).toString("hex"),role:"admin"}).select("id").single()).id;
  ok(await db.from("staff_sessions").insert({staff_id:adminId,token_hash:hash(token),expires_at:new Date(Date.now()+3600000).toISOString()}));
  const admin={cookie:"trademind_staff="+token};
  await call(null,manage,undefined,401);
  for(const person of [teacher,otherTeacher]) await call(admin,adminPath,{name:orgName,seats:1,teacher:person.username});
  const org=(await call(admin,adminPath)).find(o=>o.name===orgName);
  const create=(who,name)=>call(who,manage,{action:"create",organization:org.id,name},201);
  const room=(await create(teacher,"Alpha")).id;
  const second=(await create(otherTeacher,"Beta")).id;
  const report=()=>call(teacher,manage+"?room="+room);
  const code=(await report()).invite_code;
  const joined = await Promise.all([alice,bob].map(async student=>{
    const r=await fetch(base+assignments,{method:"POST",headers:{origin:base,cookie:student.cookie,"content-type":"application/json","x-forwarded-for":"class-"+run},body:JSON.stringify({action:"join",code})});
    return {student,status:r.status};
  }));
  assert.deepEqual(joined.map(r=>r.status).sort(),[200,409]);
  const member=joined.find(r=>r.status===200).student;
  const outsider=joined.find(r=>r.status===409).student;
  await call(member,manage+"?room="+room,undefined,403);
  await call(otherTeacher,manage+"?room="+room,undefined,403);
  await call(otherTeacher,manage+"?room="+second+"&student="+member.id,undefined,403);
  const lesson={action:"lesson",room,id:null,version:0,title:"Fixture",material:"Example",questions:[{prompt:"Pick B",options:["A","B","C","D"],correct:1}],published:true};
  await call(teacher,manage,lesson);
  const item=(await call(member,assignments))[0];
  assert.equal(item.questions[0].correct,undefined);
  assert.deepEqual(await call(outsider,assignments),[]);
  await call(outsider,assignments,{lesson:item.id,version:1,answers:[1]},403);
  const submitted=await call(member,assignments,{lesson:item.id,version:1,answers:[1]});
  assert.equal(submitted[0].score,1);
  await call(member,assignments,{lesson:item.id,version:1,answers:[0]},409);
  assert.equal((await report()).students[0].results[0].score,1);
  await call(teacher,manage,{...lesson,id:item.id,version:1,published:false});
  assert.deepEqual(await call(member,assignments),[]);
  const trade=ok(await db.from("trades").insert({user_id:member.id,asset_symbol:"BTC",side:"buy",entry_price:100,quantity:1,status:"closed",exit_price:110}).select("id").single());
  const review=()=>call(teacher,manage+"?room="+room+"&student="+member.id);
  assert.deepEqual(await review(),[]);
  await call(teacher,manage,{action:"note",room,trade:trade.id,note:"Personal"},403);
  const practice="/api/classes/practice";
  const personalBalance=async()=> (await call(member,"/api/storage")).balance;
  const before=await personalBalance();
  const start=await call(member,practice+"?room="+room);
  assert.equal(start.available,25000);
  assert.equal(start.count,0);
  await call(outsider,practice+"?room="+room,undefined,403);
  const buy={action:"buy",room,quantity:"0.001",request_id:randomUUID(),symbol:"BTC"};
  const opened=await call(member,practice,buy);
  assert.ok(opened.available<25000);
  assert.equal((await call(member,practice,buy)).count,1);
  const position=opened.positions[0].id;
  await call(outsider,practice,{action:"close",room,trade:position},403);
  await call(teacher,manage,{action:"note",room,trade:position,note:"Fixture note"});
  const notes=await review();
  assert.equal(notes.length,1);
  assert.equal(notes[0].note,"Fixture note");
  assert.equal((await call(member,practice+"?room="+room)).positions[0].note,"Fixture note");
  const closed=await call(member,practice,{action:"close",room,trade:position});
  assert.ok(closed.positions[0].closed_at);
  assert.equal(await personalBalance(),before);
  const enrollAgain=(await call(otherTeacher,manage+"?room="+second)).invite_code;
  await call(member,assignments,{action:"join",code:enrollAgain});
  assert.equal((await call(admin,adminPath)).find(o=>o.id===org.id).used,1);
  assert.deepEqual(await call(otherTeacher,manage+"?room="+second+"&student="+member.id),[]);
  await call(otherTeacher,manage,{action:"note",room:second,trade:position,note:"Wrong class"},403);
  assert.equal((await call(member,practice+"?room="+second)).available,25000);
  console.log("PASS class scope, concurrent seat cap, unique seats, test results, unpublish and private notes");

  const storage="/api/storage", market=storage+"/market?symbol=LTC";
  const state=()=>call(member,storage);
  const wallet=await state();
  const asset=wallet.assets.find(a=>a.symbol==="LTC");
  const journal=await call(member,market);
  assert.equal(journal.count,0);
  if (!asset.quoted_at || Date.now()-Date.parse(asset.quoted_at)>360000) {
    await call(member,storage,{symbol:"LTC",action:"buy",quantity:"0.1",request_id:randomUUID()},409);
    throw new Error("Live LTC quote unavailable; stale order correctly blocked.");
  }
  const order=(action,quantity,key=randomUUID(),status=200)=>call(member,storage,{symbol:"LTC",action,quantity,request_id:key},status);
  const key=randomUUID();
  await Promise.all([order("buy","1",key),order("buy","1",key)]);
  assert.equal((await state()).assets.find(a=>a.symbol==="LTC").available,1);
  assert.equal((await call(member,market)).trades[0].quantity,1);
  await order("stake","0.5");
  await order("sell","1",randomUUID(),409);
  const sell=()=>fetch(base+storage,{method:"POST",headers:{origin:base,cookie:member.cookie,"content-type":"application/json","x-forwarded-for":"class-"+run},body:JSON.stringify({symbol:"LTC",action:"sell",quantity:"0.5",request_id:randomUUID()})});
  assert.deepEqual((await Promise.all([sell(),sell()])).map(r=>r.status).sort(),[200,409]);
  const after=(await state()).assets.find(a=>a.symbol==="LTC");
  assert.equal(after.available,0);assert.equal(after.staked,0.5);
  assert.equal((await call(member,market)).count,2);assert.equal((await call(outsider,market)).count,0);
  console.log("PASS shared wallet, spot journal, idempotent buy, concurrent sales, Earn lock and persisted balances");
} finally {
  ok(await db.from("teaching_organizations").delete().eq("name",orgName));
  for(const id of accounts) ok(await db.from("app_users").delete().eq("id",id));
  if(adminId) ok(await db.from("staff_accounts").delete().eq("id",adminId));
  ok(await db.from("request_rate_limits").delete().in("key_hash",["class-join","class-practice","storage-order"].map(k=>k+":"+hash("class-"+run))));
}
