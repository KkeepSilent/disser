import assert from "node:assert/strict";
import { randomBytes, createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { database, loadTs } from "./learning-tools.mjs";

const { encodeGoogleFlow,readGoogleFlow,GOOGLE_VERIFIER_KEY,GOOGLE_STORAGE_KEY,GOOGLE_FLOW_COOKIE }=loadTs("src/lib/google-oauth.ts");
const db=database(), base="http://127.0.0.1:3000", suffix=randomBytes(5).toString("hex");
const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const values=new Map();
const auth=createClient(process.env.SUPABASE_URL,key,{auth:{flowType:"pkce",storageKey:GOOGLE_STORAGE_KEY,persistSession:true,autoRefreshToken:false,detectSessionInUrl:false,
  storage:{getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)}}});
const state=randomBytes(32).toString("hex"), callback=`${base}/api/auth/google/callback?flow=${state}`;
const started=await auth.auth.signInWithOAuth({provider:"google",options:{redirectTo:callback,skipBrowserRedirect:true}});
assert.equal(started.error,null);
const verifier=values.get(GOOGLE_VERIFIER_KEY), now=Date.now();
assert.ok(verifier,"PKCE verifier must survive into the callback");
const target=new URL(started.data.url);
assert.equal(target.searchParams.get("code_challenge_method"),"s256");
assert.equal(target.searchParams.get("code_challenge"),createHash("sha256").update(JSON.parse(verifier)).digest("base64url"));
assert.equal(target.searchParams.get("redirect_to"),callback);
const cookie=encodeGoogleFlow({state,verifier,issuedAt:now});
assert.ok(readGoogleFlow(cookie,state,now));
assert.equal(readGoogleFlow(cookie,randomBytes(32).toString("hex"),now),null);
assert.equal(readGoogleFlow(undefined,state,now),null);
assert.equal(readGoogleFlow("invalid",state,now),null);
assert.equal(readGoogleFlow(cookie,state,now+601000),null);
assert.equal(readGoogleFlow(cookie,state,now-1000),null);
console.log("PASS: SDK PKCE S256 challenge, cookie verifier handoff, state binding, malformed/expired/future flows rejected.");

const address=`google-qa-${suffix}`, headers={Origin:base,"x-forwarded-for":address};
const noOrigin=await fetch(`${base}/api/auth/google/start`,{method:"POST",headers:{Origin:"https://example.invalid","x-forwarded-for":address}});
assert.equal(noOrigin.status,403);
const noState=await fetch(`${base}/api/auth/google/callback?code=not-a-code`,{redirect:"manual"});
assert.equal(noState.status,303); assert.match(noState.headers.get("location"),/auth_error=google_state/);
const cancelled=await fetch(`${base}/api/auth/google/callback?flow=${state}&error=access_denied`,{redirect:"manual",headers:{Cookie:`${GOOGLE_FLOW_COOKIE}=${cookie}`}});
assert.equal(cancelled.status,303); assert.match(cancelled.headers.get("location"),/google_cancelled/); assert.match(cancelled.headers.get("set-cookie"),/Max-Age=0/);
const noRegistration=await fetch(`${base}/api/auth/google/signup`,{method:"POST",headers:{...headers,"Content-Type":"application/json"},body:JSON.stringify({username:"test_google"})});
assert.equal(noRegistration.status,401);
const registrationCsrf=await fetch(`${base}/api/auth/google/signup`,{method:"POST",headers:{Origin:"https://example.invalid"}});
assert.equal(registrationCsrf.status,403);
const signupPage=await fetch(`${base}/auth/signup/google`,{redirect:"manual"});
assert.ok([200,307].includes(signupPage.status));
// App Router may stream the redirect in HTML after a parent layout starts rendering.
assert.match(signupPage.headers.get("location") || await signupPage.text(),/google_registration/);
const settings=await fetch(`${process.env.SUPABASE_URL}/auth/v1/settings`,{headers:{apikey:key,Authorization:`Bearer ${key}`}}).then(r=>r.json());
if(settings.external?.google!==true){
  const unavailable=await fetch(`${base}/api/auth/google/start`,{method:"POST",headers});
  assert.equal(unavailable.status,503); assert.equal(unavailable.headers.get("set-cookie"),null);
  console.log("PASS: disabled Google provider reports a clear setup error; CSRF and invalid callbacks rejected; cancelled flow clears cookie.");
}else{
  const response=await fetch(`${base}/api/auth/google/start`,{method:"POST",headers});
  assert.equal(response.status,200); assert.match(response.headers.get("set-cookie"),/HttpOnly/i);
  const body=await response.json(); assert.equal(new URL(body.url).searchParams.get("provider"),"google");
  console.log("PASS: configured Google provider starts OAuth with an httpOnly flow cookie. Interactive Google consent still requires manual verification.");
}
const rateHash=createHash("sha256").update(address).digest("hex");
const cleaned=await db.from("request_rate_limits").delete().eq("key_hash",`google-login:${rateHash}`);assert.equal(cleaned.error,null);
const signupCleaned=await db.from("request_rate_limits").delete().eq("key_hash",`google-signup:${rateHash}`);assert.equal(signupCleaned.error,null);
