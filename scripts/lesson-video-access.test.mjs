import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { randomUUID } from 'node:crypto';
import { loadTs } from './learning-tools.mjs';

// Run the actual route handlers with an isolated in-memory authorization/DB/storage double.
const id='11111111-1111-1111-1111-111111111111', otherId='22222222-2222-2222-2222-222222222222';
const file={kind:'file',aspect:'16:9',path:`course/${id}/${otherId}.mp4`};
const classFile={...file,path:`class/${id}/${otherId}.mp4`};
const {parseLessonVideo,VIDEO_MIME,LESSON_VIDEO_BUCKET,LESSON_VIDEO_MAX_BYTES}=loadTs('src/lib/lesson-video.ts');
class HttpError extends Error {constructor(status,message){super(message);this.status=status;}}
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
const staffError=e=>json({error:e.message},e.status??500);
const uuid=v=>{if(typeof v!=='string'||!/^([a-f0-9]{8})-([a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(v))throw new HttpError(400,'uuid');return v;};
const object=v=>{if(!v||typeof v!=='object'||Array.isArray(v))throw new HttpError(400,'object');return v;};
function moduleFrom(filePath,imports){const exports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync(filePath,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports,URL,Request,Response,require:n=>{assert.ok(n in imports,`unexpected import ${n}`);return imports[n];}});return exports;}
function harness(options={}){
 const o={user:true,staff:true,teacher:true,courseAccess:true,membership:true,owned:true,published:true,rate:true,...options};const calls=[];
 const db={from(table){const filters={};return {select(){return this;},eq(key,val){filters[key]=val;return this;},async maybeSingle(){calls.push({table,filters});if(table==='class_members')return {data:o.membership?{class_id:otherId}:null,error:null};if(filters.published&&!o.published||filters['teaching_classes.teacher_id']&&!o.owned||filters.id!==id)return {data:null,error:null};return {data:{id,video:o.video??(table==='course_lessons'?file:classFile),class_id:otherId},error:null};}};}};
 const storage={async createSignedUploadUrl(path,opts){calls.push({upload:path,opts});return {data:{signedUrl:'https://storage.invalid/signed'},error:null};},async createSignedUrl(path,ttl){calls.push({sign:path,ttl});return {data:{signedUrl:'https://storage.invalid/read'},error:null};}};
 const route=moduleFrom('src/app/api/lessons/video/route.ts',{
  'node:crypto':{randomUUID},'@/lib/lesson-video':{LESSON_VIDEO_MAX_BYTES,VIDEO_MIME,parseLessonVideo},
  '@/lib/server/auth':{requireUser:async()=>o.user?{id:otherId}:null,unauthorized:()=>json({},401)},
  '@/lib/server/classes':{uuid,object,classUser:async()=>{if(!o.user)throw new HttpError(401,'login');return {id:otherId};},teacherAccess:async()=>{if(!o.teacher)throw new HttpError(403,'role');return {user:{id:otherId}};}},
  '@/lib/server/course':{assertCourseAccess:async()=>{if(!o.courseAccess)throw new HttpError(403,'locked');}},'@/lib/server/lesson-video':{lessonVideoStorage:()=>storage},
  '@/lib/server/rate-limit':{enforceRequestLimit:async()=>{if(!o.rate)throw new HttpError(429,'rate');}},
  '@/lib/server/staff-auth':{HttpError,json,staffError,requireStaffRoles:async()=>{if(!o.staff)throw new HttpError(403,'role');},sameOrigin:req=>{if(req.headers.get('origin')!=='https://app.invalid')throw new HttpError(403,'origin');}},
  '@/lib/server/supabase-admin':{getSupabaseAdmin:()=>db}
 });
 return {calls,get:(scope='course',lessonId=id)=>route.GET(new Request(`https://app.invalid/api/lessons/video?scope=${scope}&lessonId=${lessonId}`)),post:(scope='course',extra={},origin='https://app.invalid')=>route.POST(new Request('https://app.invalid/api/lessons/video',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({scope,lessonId:id,mime:'video/mp4',size:128,...extra})}))};
}
const signed=calls=>calls.some(x=>x.sign||x.upload);
test('course read only signs published unlocked lessons for signed-in learners',async()=>{
 for(const options of [{user:false},{courseAccess:false},{published:false},{video:{...file,path:`course/${otherId}/${id}.mp4`}}]){const h=harness(options);assert.ok((await h.get()).status>=400);assert.equal(signed(h.calls),false);}
 const h=harness();const r=await h.get();assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'private, no-store');assert.deepEqual(h.calls.at(-1),{sign:file.path,ttl:1800});
});
test('class read only signs for members of exact published class',async()=>{
 for(const opt of [{membership:false},{published:false},{user:false},{video:file}]){const h=harness(opt);assert.ok((await h.get('class')).status>=400);assert.equal(signed(h.calls),false);}
 const h=harness();assert.equal((await h.get('class')).status,200);assert.deepEqual(h.calls.find(x=>x.table==='class_members').filters,{class_id:otherId,student_id:otherId});assert.equal(h.calls.at(-1).sign,classFile.path);
});
test('upload tickets require origin, role, valid scope and size, exact teacher ownership, rate slot',async()=>{
 for(const [opt,scope,extra,origin] of [[{staff:false},'course'],[{teacher:false},'class'],[{owned:false},'class'],[{rate:false},'course'],[{},'course',{size:LESSON_VIDEO_MAX_BYTES+1}],[{},'course',{mime:'text/html'}],[{},'course',{},'https://foreign.invalid'],[{},'other']]){const h=harness(opt);assert.ok((await h.post(scope,extra,origin)).status>=400);assert.equal(signed(h.calls),false);}
 const h=harness();const r=await h.post('class');assert.equal(r.status,200);const body=await r.json();assert.match(body.path,new RegExp(`^class/${id}/[a-f0-9-]+[.]mp4$`));assert.equal(h.calls.at(-1).opts.upsert,false);
});
test('file validation requires matching lesson scope, real object metadata and extension',async()=>{
 let info={contentType:'video/mp4',size:10};let reads=0;
 const {validateLessonVideo}=moduleFrom('src/lib/server/lesson-video.ts',{'server-only':{},'@/lib/lesson-video':{LESSON_VIDEO_BUCKET,LESSON_VIDEO_MAX_BYTES,VIDEO_MIME,parseLessonVideo},'./staff-auth':{HttpError},'./supabase-admin':{getSupabaseAdmin:()=>({storage:{from:()=>({info:async()=>{reads++;return {data:info,error:null};}})}})}});
 await assert.rejects(validateLessonVideo(file,'class',id),e=>e.status===400);assert.equal(reads,0);
 assert.equal((await validateLessonVideo(file,'course',id)).path,file.path);
 for(const invalid of [{contentType:'text/html',size:10},{contentType:'video/webm',size:10},{contentType:'video/mp4',size:0},{contentType:'video/mp4',size:LESSON_VIDEO_MAX_BYTES+1},null]){info=invalid;await assert.rejects(validateLessonVideo(file,'course',id),e=>e.status===400);}
});
