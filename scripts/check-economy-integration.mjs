import assert from 'node:assert/strict';
import {randomBytes,createHash} from 'node:crypto';
import {database,loadTs} from './learning-tools.mjs';
const db=database(),base='http://127.0.0.1:3000',suffix=randomBytes(5).toString('hex'),password='Qa9!'+randomBytes(20).toString('hex'),users=[],staff=[],events=[],authIds=[],jars=[{cookie:''},{cookie:''}],rateKeys=[];let seq=0;
const ok=r=>{if(r.error)throw r.error;return r.data;};
async function call(path,method='GET',body,jar={cookie:''},origin=base){const address='qa-economy-'+suffix+'-'+seq++;rateKeys.push(address);const r=await fetch(base+path,{method,headers:{origin,cookie:jar.cookie,'content-type':'application/json','x-forwarded-for':address},body:body===undefined?undefined:JSON.stringify(body),redirect:'manual',signal:AbortSignal.timeout(60000)});for(const h of r.headers.getSetCookie())if(h.startsWith('trademind_user='))jar.cookie=h.split(';')[0];const raw=await r.text();let data;try{data=JSON.parse(raw);}catch{data=raw;}return {status:r.status,data};}
function order(symbol,action,quantity,key=crypto.randomUUID()){return {symbol,action,quantity,request_id:key};}
try{
 for(const path of ['/api/storage','/api/notifications'])assert.equal((await call(path)).status,401);
 for(let i=0;i<2;i++){const name='qa_econ_'+suffix+'_'+i;users.push(ok(await db.rpc('create_app_user',{p_username:name,p_password:password,p_balance:25000,p_role:'user'})).id);assert.equal((await call('/api/auth/login','POST',{username:name,password},jars[i])).status,200);}
 let state=await call('/api/storage','GET',undefined,jars[0]);assert.equal(state.status,200,JSON.stringify(state.data));assert.equal(state.data.assets.length,10);assert.ok(state.data.quotes_available,'live quotes unavailable');
 const nativeHoldings=(await call('/api/storage','GET',undefined,jars[1])).data;
 const symbol='LTC',quantity='0.1',before=Number(state.data.balance),price=Number(state.data.assets.find(a=>a.symbol===symbol).price_usd),body=order(symbol,'buy',quantity);
 assert.equal((await call('/api/storage','POST',body,jars[0],'https://example.invalid')).status,403);
 for(const invalid of [{...body,quantity:'-1'},{...body,quantity:'NaN'},{...body,quantity:'0'},{...body,quantity:'0.0000000000001'},{...body,symbol:'FAKE'}])assert.equal((await call('/api/storage','POST',invalid,jars[0])).status,400);
 const duplicate=await Promise.all(Array.from({length:5},()=>call('/api/storage','POST',body,jars[0])));assert.ok(duplicate.every(r=>r.status===200),JSON.stringify(duplicate));
 state=(await call('/api/storage','GET',undefined,jars[0])).data;assert.equal(Number(state.balance),before-Math.ceil(price*0.1*100)/100);assert.equal(Number(state.assets.find(a=>a.symbol===symbol).available),0.1);
 assert.equal((await call('/api/storage','POST',{...body,quantity:'0.2'},jars[0])).status,409);
 assert.equal((await call('/api/storage','POST',order(symbol,'sell','0.1'),jars[1])).status,409);
 assert.equal((await call('/api/storage','POST',order(symbol,'stake','0.04'),jars[0])).status,200);
 assert.equal((await call('/api/storage','POST',order(symbol,'sell','0.07'),jars[0])).status,409);
 assert.equal((await call('/api/storage','POST',order(symbol,'unstake','0.02'),jars[0])).status,200);
 assert.equal((await call('/api/storage','POST',order(symbol,'sell','0.02'),jars[0])).status,200);
 assert.equal(Number((await call('/api/storage','GET',undefined,jars[1])).data.balance),Number(nativeHoldings.balance));
 console.log('PASS: all ten live quotes, CSRF/negative/precision guards, five concurrent identical buys debit once, holdings isolation, sell/stake/unstake saved.');
 const notice=await call('/api/notifications','GET',undefined,jars[0]);assert.equal(notice.status,200);assert.ok(notice.data.items.some(n=>n.kind==='reward'));assert.equal((await call('/api/notifications','PATCH',{},jars[0],'https://example.invalid')).status,403);assert.equal((await call('/api/notifications','PATCH',{},jars[0])).data.unread,0);assert.ok((await call('/api/notifications','GET',undefined,jars[1])).data.unread>0);
 const staffToken=randomBytes(32).toString('hex'),staffId=ok(await db.from('staff_accounts').insert({username:'qa_econ_org_'+suffix,password_hash:await loadTs('src/lib/server/staff-password.ts').hashStaffPassword(password),role:'organizer'}).select('id').single()).id;staff.push(staffId);ok(await db.from('staff_sessions').insert({staff_id:staffId,token_hash:createHash('sha256').update(staffToken).digest('hex'),expires_at:new Date(Date.now()+3600000).toISOString()}));const organizer={cookie:'trademind_staff='+staffToken};
 const event={title:'QA Economy '+suffix,event_date:new Date(Date.now()+86400000).toISOString().slice(0,10),description:'Temporary tournament',participant_limit:1,prize_type:'virtual',prize_pool:150,prizes:[100,50]};
 const created=await call('/api/staff/tournaments','POST',event,organizer);assert.equal(created.status,201,JSON.stringify(created.data));const eid=created.data.tournament.id;events.push(eid);assert.equal(Number(created.data.tournament.prize_pool),150);assert.equal((await call('/api/staff/tournaments','POST',{...event,prizes:[151]},organizer)).status,400);
 const joined=await Promise.all(jars.map(jar=>call('/api/tournaments/'+eid+'/register','POST',undefined,jar)));assert.deepEqual(joined.map(r=>r.status).sort(),[200,409]);
 console.log('PASS: notifications belong to the current account, organizer saves description/pool/places, concurrent capacity enforced by DB.');
 const target=jars[0],oldCookie=target.cookie;
 assert.equal((await call('/api/account/password','POST',{currentPassword:password,newPassword:'New-pass-123!',confirmPassword:'New-pass-123!'},target,'https://example.invalid')).status,403);
 assert.equal((await call('/api/account/password','POST',{currentPassword:'wrong',newPassword:'New-pass-123!',confirmPassword:'New-pass-123!'},target)).status,403);
 const changed=await call('/api/account/password','POST',{currentPassword:password,newPassword:'New-pass-123!',confirmPassword:'New-pass-123!'},target);assert.equal(changed.status,200,JSON.stringify(changed.data));assert.equal((await call('/api/auth/me','GET',undefined,{cookie:oldCookie})).status,401);
 assert.equal((await call('/api/auth/login','POST',{username:'qa_econ_'+suffix+'_0',password},target)).status,401);assert.equal((await call('/api/auth/login','POST',{username:'qa_econ_'+suffix+'_0',password:'New-pass-123!'},target)).status,200);
 console.log('PASS: changed legacy password persists, old cookie/password rejected, new password signs in.');
 // Native email Auth fixture: reserve a server signup ticket, generate a link without sending mail.
 const email='qa_economy_'+suffix+'@example.com',name='qa_native_'+suffix,ticket=randomBytes(32).toString('hex'),ticketHash=createHash('sha256').update(ticket).digest('hex');
 ok(await db.rpc('reserve_email_signup',{p_username:name,p_email:email,p_ticket_hash:ticketHash,p_source_hash:createHash('sha256').update(suffix).digest('hex')}));
 const generated=ok(await db.auth.admin.generateLink({type:'signup',email,password,options:{data:{signup_ticket:ticket}}}));authIds.push(generated.user.id);users.push(ok(await db.from('app_users').select('id').eq('auth_user_id',generated.user.id).single()).id);
 const nativeJar={cookie:''};assert.equal((await call('/api/auth/verify','POST',{email,code:generated.properties.email_otp},nativeJar)).status,200);
 const nativeOldCookie=nativeJar.cookie;const newPass='Native9!'+randomBytes(16).toString('hex');const updated=await call('/api/account/password','POST',{currentPassword:password,newPassword:newPass,confirmPassword:newPass},nativeJar);assert.equal(updated.status,200,JSON.stringify(updated.data));assert.equal((await call('/api/auth/me','GET',undefined,{cookie:nativeOldCookie})).status,401);
 assert.equal((await call('/api/auth/login','POST',{email,password},nativeJar)).status,401);assert.equal((await call('/api/auth/login','POST',{email,password:newPass},nativeJar)).status,200);
 const codeLink=ok(await db.auth.admin.generateLink({type:'magiclink',email}));
 const emailPass='Otp9!'+randomBytes(16).toString('hex');
 const codeChanged=await call('/api/account/password','POST',{mode:'email',code:codeLink.properties.email_otp,newPassword:emailPass,confirmPassword:emailPass},nativeJar);assert.equal(codeChanged.status,200,JSON.stringify(codeChanged.data));
 assert.equal((await call('/api/auth/login','POST',{email,password:emailPass},nativeJar)).status,200);
 console.log('PASS: Supabase email password actually changes remotely; old app session/password rejected; both current-password and email-OTP verification allow a new persisted password.');
}finally{
 for(const eid of events){ok(await db.from('tournament_results').delete().eq('tournament_id',eid));ok(await db.from('tournaments').delete().eq('id',eid));}
 for(const id of authIds)await db.auth.admin.deleteUser(id);
 for(const id of users)ok(await db.from('app_users').delete().eq('id',id));for(const id of staff)ok(await db.from('staff_accounts').delete().eq('id',id));
 const hashes=rateKeys.flatMap(a=>['login','storage-order','account-password','tournaments-manage','tournament-register'].map(k=>k+':'+createHash('sha256').update(a).digest('hex'))).concat(users.map(id=>'password-user:'+id));for(let i=0;i<hashes.length;i+=100)ok(await db.from('request_rate_limits').delete().in('key_hash',hashes.slice(i,i+100)));
}
