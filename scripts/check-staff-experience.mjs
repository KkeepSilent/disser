import assert from "node:assert/strict";
import { randomBytes,createHash } from "node:crypto";
import { database,loadTs } from "./learning-tools.mjs";
const db=database(),base="http://127.0.0.1:3000",suffix=randomBytes(4).toString("hex"),password=`Aa!9${randomBytes(24).toString("base64url")}`;
const staffIds=[],userIds=[],eventIds=[],jars={},addresses=new Set(),names=new Set();let messageId,sequence=0;
function ok(r){if(r.error)throw r.error;return r.data;}
async function call(path,method="GET",body,jar={cookie:""},options={}){
  const address=`qa-exp-${suffix}-${sequence++}`;addresses.add(address);
  const r=await fetch(base+path,{method,headers:{Origin:options.origin??base,Cookie:jar.cookie,"Content-Type":"application/json","x-forwarded-for":address,...(options.key?{"x-admin-key":options.key}:{})},body:body===undefined?undefined:JSON.stringify(body),redirect:"manual",signal:AbortSignal.timeout(120000)});
  for(const cookie of r.headers.getSetCookie())if(/^(trademind_staff|trademind_user)=/.test(cookie))jar.cookie=cookie.split(";")[0];
  const raw=await r.text();let data;try{data=JSON.parse(raw);}catch{data=raw;}
  return{status:r.status,data};
}
async function login(role,name){jars[role]={cookie:""};names.add(name);const result=await call("/api/staff/login","POST",{username:name,password},jars[role]);assert.equal(result.status,200,JSON.stringify(result.data));return jars[role];}
const title=`QA ${suffix} MiXeD`;
try{
  const hash=await loadTs("src/lib/server/staff-password.ts").hashStaffPassword(password),adminName=`qa_exp_${suffix}_root`;
  const actor=ok(await db.from("staff_accounts").insert({username:adminName,password_hash:hash,role:"admin"}).select("id").single());staffIds.push(actor.id);
  await login("admin",adminName);
  for(const role of ["admin","moderator","organizer","support"]){
    const username=`qa_exp_${suffix}_${role}`;names.add(username);
    const result=await call("/api/staff/accounts","POST",{username,password,role},jars.admin);assert.equal(result.status,201,JSON.stringify(result.data));staffIds.push(result.data.account.id);
    await login(role==="admin"?"other_admin":role,username);
  }
  console.log("PASS: all four staff roles can be created and sign in.");
  for(const role of ["support","organizer"]){assert.equal((await call("/api/staff/lessons","GET",undefined,jars[role])).status,403);assert.equal((await call("/api/staff/accounts","POST",{},jars[role])).status,403);}
  assert.equal((await call("/api/staff/accounts","DELETE",{},jars.admin)).status,405);
  assert.equal((await call(`/api/staff/accounts/${actor.id}`,"DELETE",undefined,jars.admin)).status,409);
  assert.equal((await call("/api/users","GET",undefined,jars.admin)).status,403);
  assert.ok(process.env.ADMIN_API_KEY,"ADMIN_API_KEY must be configured locally");
  assert.equal((await call("/api/users","GET",undefined,jars.admin,{key:process.env.ADMIN_API_KEY})).status,200);
  assert.equal((await call("/api/users","GET",undefined,jars.moderator)).status,200);
  assert.equal((await call("/api/users","POST",{},jars.moderator)).status,403);
  for(let i=0;i<2;i++){
    const username=`qa_exp_user_${suffix}_${i}`,created=ok(await db.rpc("create_app_user",{p_username:username,p_password:password,p_balance:25000,p_role:"user"}));userIds.push(created.id);jars[`user${i}`]={cookie:""};
    assert.equal((await call("/api/auth/login","POST",{username,password},jars[`user${i}`])).status,200);
  }
  assert.equal((await call(`/api/users/${userIds[1]}`,"PATCH",{balance:26000},jars.moderator)).status,403);
  assert.equal((await call(`/api/users/${userIds[1]}`,"PATCH",{balance:26000},jars.admin,{key:process.env.ADMIN_API_KEY})).status,200);
  assert.equal((await call(`/api/users/${userIds[0]}`,"DELETE",undefined,{cookie:`${jars.admin.cookie}; ${jars.user0.cookie}`},{key:process.env.ADMIN_API_KEY})).status,409);
  const message=ok(await db.from("contact_messages").insert({name:"QA support",email:`qa_exp_${suffix}@example.invalid`,message:`Disposable QA enquiry ${suffix} for role checks.`}).select("id").single());messageId=message.id;
  assert.equal((await call("/api/contact","GET",undefined,jars.moderator)).status,403);
  assert.equal((await call("/api/contact","GET",undefined,jars.organizer)).status,403);
  const active=await call("/api/contact?status=active","GET",undefined,jars.support);assert.equal(active.status,200);assert.ok(active.data.messages.some(item=>item.id===messageId));
  assert.equal((await call("/api/contact","PATCH",{id:messageId},jars.support)).status,200);
  assert.ok((await call("/api/contact?status=closed","GET",undefined,jars.admin)).data.messages.some(item=>item.id===messageId));
  console.log("PASS: administrator key, moderator read-only access, restricted lesson rights, support can close enquiries, self deletion blocked.");
  assert.equal((await call("/api/tournaments")).status,401);assert.equal((await call("/api/leaderboard")).status,401);
  assert.equal((await call("/api/leaderboard","GET",undefined,jars.user0)).status,409);
  assert.equal((await call("/api/leaderboard?valuation=equity","GET",undefined,jars.user0)).status,200);
  const dates=[-1,0,1].map(offset=>new Date(Date.now()+offset*86400000).toISOString().slice(0,10));
  for(const event_date of dates){const result=await call("/api/staff/tournaments","POST",{title,event_date},jars.organizer);assert.equal(result.status,201,JSON.stringify(result.data));eventIds.push(result.data.tournament.id);}
  assert.equal((await call("/api/staff/tournaments","POST",{title,event_date:dates[1]},jars.support)).status,403);
  assert.equal((await call("/api/staff/tournaments","POST",{title,event_date:"2026-02-30"},jars.organizer)).status,400);
  for(const status of ["past","active","upcoming"]){const result=await call(`/api/tournaments?status=${status}&q=${suffix.toUpperCase()}`,"GET",undefined,jars.user0);assert.equal(result.status,200);assert.equal(result.data.total,1);}
  const id=eventIds[1];
  assert.equal((await call(`/api/tournaments/${id}/register`,"POST")).status,401);
  assert.equal((await call(`/api/tournaments/${id}/register`,"POST",undefined,jars.user0,{origin:"https://example.invalid"})).status,403);
  const registrations=await Promise.all(Array.from({length:4},()=>call(`/api/tournaments/${id}/register`,"POST",undefined,jars.user0)));assert.ok(registrations.every(result=>result.status===200));
  assert.equal(ok(await db.from("tournament_registrations").select("user_id").eq("tournament_id",id)).length,1);
  const other=await call(`/api/tournaments?status=active&q=${suffix}`,"GET",undefined,jars.user1);assert.equal(other.data.tournaments[0].registered,false);
  assert.equal((await call(`/api/tournaments/${eventIds[0]}/register`,"POST",undefined,jars.user0)).status,409);
  assert.equal((await call(`/api/tournaments/${id}/register`,"DELETE",undefined,jars.user0)).status,200);
  assert.equal((await call("/tournaments","GET",undefined,jars.user0)).status,200);
  const support=staffIds[4];assert.equal((await call(`/api/staff/accounts/${support}`,"PATCH",{disabled:true},jars.admin)).status,200);
  assert.equal((await call("/api/contact","GET",undefined,jars.support)).status,401);
  assert.equal((await call(`/api/staff/tournaments/${id}`,"DELETE",undefined,jars.organizer)).status,200);
  console.log("PASS: authenticated leaderboard/tournaments, UTC groups, literal case-insensitive search, organiser creates events, concurrent registration is unique, CSRF/anonymous/past-event guards, own registration state and staff session revocation.");
}finally{
  for(const [role,jar] of Object.entries(jars))if(jar.cookie)await call(role.startsWith("user")?"/api/auth/logout":"/api/staff/logout","POST",{},jar);
  if(eventIds.length)ok(await db.from("tournaments").delete().in("id",eventIds).like("title",`QA ${suffix}%`));
  if(messageId)ok(await db.from("contact_messages").delete().eq("id",messageId));
  if(userIds.length)ok(await db.from("app_users").delete().in("id",userIds));
  if(staffIds.length)ok(await db.from("staff_accounts").delete().in("id",staffIds));
  const digest=value=>createHash("sha256").update(value).digest("hex"),keys=[...addresses].flatMap(address=>["login","tournament-registration","tournaments-manage"].map(scope=>`${scope}:${digest(address)}`));
  for(let i=0;i<keys.length;i+=50)ok(await db.from("request_rate_limits").delete().in("key_hash",keys.slice(i,i+50)));
  const loginKeys=[...[...addresses].map(address=>digest(`ip:${address}`)),...[...names].map(name=>digest(`user:${name}`))];
  for(let i=0;i<loginKeys.length;i+=50)ok(await db.from("staff_login_limits").delete().in("key_hash",loginKeys.slice(i,i+50)));
}
