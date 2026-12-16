import assert from "node:assert/strict";
import fs from "node:fs";
import { randomBytes,randomUUID,createHash } from "node:crypto";
import { database } from "./learning-tools.mjs";

const file=".local/google-registration-qa.json", digest=value=>createHash("sha256").update(value).digest("hex");
if(process.argv[2]==="prepare"){
  const suffix=randomBytes(5).toString("hex");
  const fixture={id:randomUUID(),email:`qa_google_reg_${suffix}@example.invalid`,taken:`qa_taken_${suffix}`,username:`qa_google_${suffix}`,proof:randomBytes(32).toString("hex"),address:`google-reg-qa-${suffix}`};
  fs.mkdirSync(".local",{recursive:true});fs.writeFileSync(file,JSON.stringify(fixture));
  console.log(`begin;
insert into auth.users(id,instance_id,aud,role,email,email_confirmed_at,raw_app_meta_data) values('${fixture.id}','00000000-0000-0000-0000-000000000000','authenticated','authenticated','${fixture.email}',now(),'{"provider":"google"}');
insert into auth.identities(provider_id,user_id,identity_data,provider) values('${fixture.id}','${fixture.id}','{"email_verified":true}','google');
select public.prepare_google_registration('${fixture.id}','${digest(fixture.proof)}');
select public.create_app_user('${fixture.taken}',encode(extensions.gen_random_bytes(32),'hex'),25000,'user');
commit;`);
}else{
  const db=database(), fixture=JSON.parse(fs.readFileSync(file,"utf8")), base="http://127.0.0.1:3000";
  assert.match(fixture.email,/^qa_google_reg_[a-f0-9]+@example\.invalid$/);
  const proofCookie=`trademind_google_signup=${fixture.proof}`;
  let sessionCookie="";
  async function call(path,body,cookie=proofCookie){
    const r=await fetch(base+path,{method:body===undefined?"GET":"POST",headers:{Origin:base,Cookie:cookie,"Content-Type":"application/json","x-forwarded-for":fixture.address},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(30000)});
    for(const c of r.headers.getSetCookie())if(c.startsWith("trademind_user="))sessionCookie=c.split(";")[0];
    return{status:r.status,data:await r.json(),cookies:r.headers.getSetCookie().join(";")};
  }
  try{
    if(process.argv[2]!=="cleanup"){
    const before=await db.rpc("complete_google_login",{p_auth_user_id:fixture.id,p_token_hash:randomBytes(32).toString("hex"),p_source_hash:digest(fixture.address)});
    assert.equal(before.error,null);assert.equal(before.data.requires_registration,true);
    assert.equal((await call("/api/auth/me")).status,401);
    const page=await fetch(base+"/auth/signup/google",{headers:{Cookie:proofCookie},redirect:"manual"});assert.equal(page.status,200);
    assert.equal((await call("/api/auth/google/signup",{username:"short"})).status,400);
    assert.equal((await call("/api/auth/google/signup",{username:fixture.taken})).status,409);
    assert.ok((await db.rpc("get_google_registration",{p_registration_hash:digest(fixture.proof)})).data);
    const created=await call("/api/auth/google/signup",{username:` ${fixture.username.toUpperCase()} `,email:"forged@example.invalid",role:"admin",balance:99999999});
    assert.equal(created.status,201,JSON.stringify(created.data));assert.equal(created.data.user.username,fixture.username);
    assert.equal(created.data.user.role,"user");assert.equal(Number(created.data.user.balance),25000);
    assert.match(created.cookies,/HttpOnly/i);assert.match(created.cookies,/trademind_google_signup=.*Max-Age=0/);
    const profile=await db.from("app_users").select("id,username").eq("auth_user_id",fixture.id).single();assert.equal(profile.data.id,created.data.user.id);
    assert.equal((await call("/api/auth/me",undefined,sessionCookie)).data.user.id,profile.data.id);
    assert.equal((await call("/api/auth/google/signup",{username:fixture.username})).status,401);
    assert.equal((await call("/api/auth/logout",{},sessionCookie)).status,200);
    const again=await db.rpc("complete_google_login",{p_auth_user_id:fixture.id,p_token_hash:randomBytes(32).toString("hex"),p_source_hash:digest(fixture.address)});
    assert.equal(again.error,null);assert.equal(again.data.user.id,profile.data.id);assert.equal(again.data.requires_registration,undefined);
    console.log("PASS: new Google user sees signup with no access; invalid/taken names preserve proof; completion creates one profile and session; forged identity/role/balance ignored; proof cannot replay; existing account logs in immediately.");
    }
  }finally{
    if(sessionCookie)await call("/api/auth/logout",{},sessionCookie);
    // Synthetic Auth rows were inserted by SQL, so remove them through the same SQL
    // connection rather than GoTrue's Admin API, which expects its full user model.
    const cleanup=`begin;\ndelete from auth.users where id='${fixture.id}' and email='${fixture.email}';\ndelete from public.app_users where username='${fixture.taken}';\ndelete from public.request_rate_limits where key_hash in (${["google-signup","signup-created-hour","signup-created-day"].map(scope=>`'${scope}:${digest(fixture.address)}'`).join(",")});\ncommit;`;
    fs.writeFileSync(".local/google-registration-cleanup.sql",cleanup);
    console.log("Run .local/google-registration-cleanup.sql using the database SQL tool, then remove the two task-local fixture files.");
  }
}
