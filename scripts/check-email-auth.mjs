import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { database } from "./learning-tools.mjs";

const db=database(), base="http://127.0.0.1:3000", suffix=randomBytes(5).toString("hex");
const username=`qa_email_${suffix}`, email=`qa_email_${suffix}@example.com`, password=`Aa9!${randomBytes(24).toString("base64url")}`;
const publicKey=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const publicAuth=createClient(process.env.SUPABASE_URL,publicKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
const hashes=new Set(), ticketHashes=new Set(), ownedUsers=new Set(), addresses=new Set();
let sequence=0;
const digest=value=>createHash("sha256").update(value).digest("hex");
const jar={cookie:""};
const legacyUsername=`qa_legacy_${suffix}`;
async function call(path,body,session=jar,options={}){
  const address=options.address ?? `qa-email-${suffix}-${sequence++}`; addresses.add(address);
  const response=await fetch(base+path,{method:body===undefined?"GET":"POST",headers:{Origin:options.origin??base,"Content-Type":"application/json",Cookie:session.cookie,"x-forwarded-for":address},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(30000)});
  for(const cookie of response.headers.getSetCookie()) if(cookie.startsWith("trademind_user="))session.cookie=cookie.split(";")[0];
  return{status:response.status,data:await response.json(),cookie:response.headers.get("set-cookie")};
}
async function reserve(name,address=`reserve-${suffix}`,addressEmail=email){
  const token=randomBytes(32).toString("hex"), hash=digest(token), source=digest(address);
  ticketHashes.add(hash); hashes.add(source);
  const result=await db.rpc("reserve_email_signup",{p_username:name,p_email:addressEmail,p_ticket_hash:hash,p_source_hash:source});
  return{...result,token,hash};
}
try{
  // generateLink does not send mail; its one-time code is kept in process memory only.
  const bypass=await db.auth.admin.createUser({email:`qa_bypass_${suffix}@example.com`,password,email_confirm:false});
  if(bypass.data?.user)ownedUsers.add(bypass.data.user.id);
  assert.ok(bypass.error,"Auth user insertion without a server-issued ticket must fail");
  const reserved=await reserve(username);
  assert.equal(reserved.error,null); assert.equal(reserved.data.ok,true);
  const generated=await db.auth.admin.generateLink({type:"signup",email,password,options:{data:{signup_ticket:reserved.token,role:"admin",balance:99999999}}});
  assert.equal(generated.error,null,generated.error?.message);
  const authUser=generated.data.user; ownedUsers.add(authUser.id);
  assert.equal(Boolean(authUser.email_confirmed_at),false);
  const profile=await db.from("app_users").select("id,username,role,balance,password_hash").eq("auth_user_id",authUser.id).single();
  assert.equal(profile.error,null); assert.equal(profile.data.username,username);
  assert.equal(profile.data.role,"user"); assert.equal(Number(profile.data.balance),25000);
  assert.notEqual(profile.data.password_hash,password);
  assert.equal((await db.from("email_signup_tickets").select("token_hash",{count:"exact",head:true}).eq("token_hash",reserved.hash)).count,0);
  const forbiddenSession=await db.rpc("create_verified_email_session",{p_auth_user_id:authUser.id,p_token_hash:randomBytes(32).toString("hex")});
  assert.equal(forbiddenSession.error?.code,"P0401");
  assert.equal((await publicAuth.from("app_users").select("id")).data?.length ?? 0,0);
  const anonymousRpc=await publicAuth.rpc("reserve_email_signup",{p_username:username,p_email:email,p_ticket_hash:randomBytes(32).toString("hex"),p_source_hash:digest(suffix)});
  assert.ok(anonymousRpc.error);
  assert.ok((await db.rpc("register_app_session",{p_username:username,p_password:password,p_token_hash:randomBytes(32).toString("hex"),p_source_hash:digest(suffix)})).error,"Old unverified signup RPC must be removed");
  console.log("PASS: direct Auth bypass blocked; server ticket single-use; unconfirmed email cannot create an app session; metadata cannot grant role/balance.");

  const valid={username:`qa_new_${suffix}`,email:`qa_new_${suffix}@example.com`,password,password_confirmation:password};
  assert.equal((await call("/api/auth/signup",valid,undefined,{origin:"https://example.invalid"})).status,403);
  for(const body of [null,[],{...valid,email:undefined},{...valid,email:"not-an-email"},{...valid,email:"почта@example.com"},{...valid,username:"abcde"},{...valid,password:"Пароль123",password_confirmation:"Пароль123"},{...valid,website:"https://example.invalid"}])assert.equal((await call("/api/auth/signup",body)).status,400);
  for(let i=0;i<6;i++)assert.equal((await call("/api/auth/signup",{},undefined,{address:`minute-limit-${suffix}`})).status,i<5?400:429);
  const unconfirmed=await call("/api/auth/login",{email,password});
  assert.equal(unconfirmed.status,403); assert.equal(jar.cookie,"");
  assert.equal((await call("/api/auth/login",{username,password})).status,403);
  const wrongCode=await call("/api/auth/verify",{email,code:"000000"});
  assert.equal(wrongCode.status,400); assert.equal(jar.cookie,"");
  const confirmed=await call("/api/auth/verify",{email,code:generated.data.properties.email_otp});
  assert.equal(confirmed.status,200,JSON.stringify(confirmed.data));
  assert.equal(confirmed.data.user.id,profile.data.id);
  assert.match(confirmed.cookie,/HttpOnly/i); assert.match(confirmed.cookie,/SameSite=lax/i);
  assert.equal(/access_token|refresh_token|password|hash/.test(JSON.stringify(confirmed.data)),false);
  assert.equal((await call("/api/auth/me")).data.user.username,username);
  assert.equal((await call("/api/users")).status,403);
  assert.equal((await call("/api/auth/verify",{email,code:generated.data.properties.email_otp},{cookie:""})).status,400);
  const original=jar.cookie;
  assert.equal((await call("/api/auth/logout",{})).status,200);
  assert.equal((await call("/api/auth/me")).status,401);
  assert.equal((await call("/api/auth/me",undefined,{cookie:original})).status,401);
  assert.equal((await db.from("app_users").select("id").eq("auth_user_id",authUser.id).single()).data.id,profile.data.id);
  assert.equal((await call("/api/auth/login",{email,password:"WrongPassword123!"})).status,401);
  const loggedIn=await call("/api/auth/login",{email,password});
  assert.equal(loggedIn.status,200,JSON.stringify(loggedIn.data)); assert.equal(loggedIn.data.user.id,profile.data.id);
  assert.equal((await call("/api/auth/logout",{})).status,200);
  assert.equal((await call("/api/auth/login",{username,password:"WrongPassword123!"})).status,401);
  const aliasLogin=await call("/api/auth/login",{username:` ${username.toUpperCase()} `,password});
  assert.equal(aliasLogin.status,200,JSON.stringify(aliasLogin.data)); assert.equal(aliasLogin.data.user.id,profile.data.id);
  assert.equal(JSON.stringify(aliasLogin.data).includes(email),false,"Alias login must not reveal the linked email");
  assert.equal((await call("/api/market/live?scenario_id=uptrend-basics")).status,200);
  assert.equal((await db.auth.admin.updateUserById(authUser.id,{ban_duration:"1h"})).error,null);
  assert.equal((await call("/api/auth/me")).status,401);
  assert.equal((await db.auth.admin.updateUserById(authUser.id,{ban_duration:"none"})).error,null);
  assert.equal((await call("/api/auth/me")).status,200);
  const legacy=await db.rpc("create_app_user",{p_username:legacyUsername,p_password:password,p_balance:25000,p_role:"user"});
  assert.equal(legacy.error,null);
  const legacyLogin=await call("/api/auth/login",{username:legacyUsername,password},{cookie:""});
  assert.equal(legacyLogin.status,200); assert.equal(legacyLogin.data.user.username,legacyUsername);
  console.log("PASS: OTP -> same account -> logout -> email login -> logout -> username login; wrong passwords rejected; linked email remains private; unconfirmed email blocked for either identifier; legacy login preserved; ban revokes access.");

  const limited=await Promise.all(Array.from({length:4},(_,i)=>reserve(`qa_quota_${suffix}_${i}`,`quota-${suffix}`,`qa_quota_${suffix}_${i}@example.com`)));
  assert.deepEqual(limited.map(r=>r.data?.status??200).sort(),[200,200,200,429]);
  for(const name of ["abcde","тестовый","Kelvin"]){const result=await reserve(name,`invalid-${suffix}`); assert.equal(result.error?.code,"22023");}
  const dayHash=digest(`day-${suffix}`); hashes.add(dayHash);
  assert.equal((await db.from("request_rate_limits").upsert({key_hash:`signup-created-day:${dayHash}`,hits:10,window_started_at:new Date().toISOString()})).error,null);
  const day=await reserve(`qa_day_${suffix}`,`day-${suffix}`,`qa_day_${suffix}@example.com`);
  assert.equal(day.data.status,429); assert.equal(day.data.retry_after,86400);
  const cooldownEmail=`qa_cooldown_${suffix}@example.com`; hashes.add(digest(cooldownEmail));
  assert.equal((await db.from("request_rate_limits").upsert({key_hash:`email-send:${digest(cooldownEmail)}`,hits:1,window_started_at:new Date().toISOString()})).error,null);
  assert.equal((await call("/api/auth/resend",{email:cooldownEmail})).status,429);
  const otpAddress=digest(email); hashes.add(otpAddress);
  assert.equal((await db.from("request_rate_limits").upsert({key_hash:`email-verify:${otpAddress}`,hits:5,window_started_at:new Date().toISOString()})).error,null);
  assert.equal((await call("/api/auth/verify",{email,code:"123456"})).status,429);
  assert.equal((await db.from("request_rate_limits").upsert({key_hash:`email-login:${digest(email)}`,hits:10,window_started_at:new Date().toISOString()})).error,null);
  assert.equal((await call("/api/auth/login",{username,password})).status,429);
  assert.equal((await call("/api/auth/login",{email,password})).status,429);
  const feedback=await call("/api/contact",{name:"Email QA",email,message:`Isolated QA enquiry ${suffix}. Please ignore.`});
  assert.equal(feedback.status,201);
  assert.equal((await db.from("contact_messages").select("id",{count:"exact",head:true}).eq("email",email)).count,1);
  assert.equal((await call("/api/contact",undefined,{cookie:""})).status,401);
  console.log("PASS: IP minute/hour/day quotas; concurrent reservations; email resend cooldown and OTP guessing limit; feedback persisted. No real emails sent.");
}finally{
  if(jar.cookie)await call("/api/auth/logout",{});
  for(const id of ownedUsers){const removed=await db.auth.admin.deleteUser(id);if(removed.error)throw removed.error;}
  const legacy=await db.from("app_users").delete().eq("username",legacyUsername);if(legacy.error)throw legacy.error;
  const messages=await db.from("contact_messages").delete().eq("email",email);if(messages.error)throw messages.error;
  if(ticketHashes.size){const removed=await db.from("email_signup_tickets").delete().in("token_hash",Array.from(ticketHashes));if(removed.error)throw removed.error;}
  addresses.forEach(address=>hashes.add(digest(address))); hashes.add(digest(email));
  const scopes=["signup","signup-hour","signup-created-hour","signup-created-day","login","email-login","email-send","email-verify","trades","contact"];
  const keys=Array.from(hashes).flatMap(hash=>scopes.map(scope=>`${scope}:${hash}`));
  for(let i=0;i<keys.length;i+=25){const removed=await db.from("request_rate_limits").delete().in("key_hash",keys.slice(i,i+25));if(removed.error)throw removed.error;}
}
