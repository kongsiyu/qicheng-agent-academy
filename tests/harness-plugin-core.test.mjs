/* Actual coordinator HTTP, RSA3072/AES-GCM, disk permissions and file bytes.
 * launchSession here is an explicit protocol fixture. A separate suite starts
 * the installed official DSH runtime; these callbacks do not prove DSH runs. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {AcademyCoordinator} from '../harness/plugin/core/coordinator.mjs';
import {collectArtifacts,sha256} from '../harness/plugin/core/safe-files.mjs';
import {RunVault} from '../harness/plugin/core/vault.mjs';
import Crypto from '../harness-crypto.js';
import Courses from '../harness-course.js';
const require=createRequire(import.meta.url),{createServer}=require('../harness/server/index.cjs'),course=Courses.getCourse('personal-site-delivery');
const secret='EXPLICIT_SYNTHETIC_PER_RUN_KEY_NEVER_SAVE';
function requestOptions(sessionId,model='synthetic-fixture',purpose){return {provider:'qicheng-academy',model,sessionId,...(purpose?{purpose}:{}),messages:[{role:'system',content:[{type:'text',text:course.instruction+'\n'+course.instructionHash}]}]};}
async function fixture(t,{launchBarrier,getCourse=Courses.getCourse}={}){
  const directory=await fs.mkdtemp(path.join(os.tmpdir(),'qicheng-plugin-'));await fs.mkdir(path.join(directory,'site'),{recursive:true});const server=createServer({dataDir:path.join(directory,'server'),staticRoot:path.join(directory,'site'),origins:[]});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin='http://127.0.0.1:'+server.address().port,base=origin+'/academy/v1';
  let coordinator,launches=[],stops=[],captured=[];
  const response=await fetch(base+'/bootstrap'),owner=await response.json(),cookie=response.headers.get('set-cookie').split(';')[0];
  async function web(route,body){const r=await fetch(base+route,{method:body?'POST':'GET',headers:{Cookie:cookie,...(body?{Origin:origin,'X-Academy-CSRF':owner.csrfToken,'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});const value=await r.json();assert.equal(r.status,200,JSON.stringify(value));return value;}
  async function makeCoordinator(){coordinator=new AcademyCoordinator({baseURL:origin,stateDirectory:path.join(directory,'identity'),workspaceRoot:path.join(directory,'workspaces'),cryptoAPI:Crypto,getCourse,fetchImpl:async(url,init)=>{captured.push({url,body:init.body||''});return fetch(url,init);},launchSession:async args=>{launches.push(args);await args.bindWorkspace('actual-protocol-fixture-workspace');if(launchBarrier)await launchBarrier(args);await coordinator.actualStatus(args.mapping.sessionId,'running');return {sessionId:args.mapping.sessionId,workspaceRef:'actual-protocol-fixture-workspace'};},stopSession:async id=>{stops.push(id);}});await coordinator.initialize();return coordinator;}
  await makeCoordinator();t.after(async()=>{await coordinator?.close();await new Promise(resolve=>server.close(resolve));await fs.rm(directory,{recursive:true,force:true});});
  const pairing=await web('/pairings',{});await coordinator.pair(pairing.code,'明确的协议测试设备');const identity=coordinator.publicState().device;assert.equal(coordinator.publicState().paired,true);await coordinator.pollOnce();assert.match(coordinator.publicState().error,/确认/);await web('/pairings/'+pairing.pairingId+'/confirm',{deviceId:identity.deviceId,fingerprint:identity.fingerprint});
  async function envelope(runId=randomUUID(),key=secret,grantId=randomUUID(),model='synthetic-fixture',definition=course){return Crypto.encryptAuthorization({baseUrl:'https://synthetic-model.invalid/v1',model,key,protocol:'openai-completions'},identity.publicKeyJwk,{protocol:'qicheng-harness/1',runId,courseId:definition.id,courseVersion:definition.version,deviceId:identity.deviceId,grantId,expiresAt:new Date(Date.now()+3600000).toISOString(),fingerprint:identity.fingerprint});}
  async function start(model='synthetic-fixture',definition=course){const e=await envelope(randomUUID(),secret,randomUUID(),model,definition);const value=await web('/runs',{requestId:randomUUID(),courseId:definition.id,courseVersion:definition.version,deviceId:identity.deviceId,goal:'明确合成资料：展示手作，只本地练习，未实际发布。',materials:[{path:'draft.md',content:'合成公开材料，不是模型配置。'}],envelope:e});await coordinator.pollOnce();assert.equal(coordinator.publicState().error,'');return value.run;}
  return {directory,server,web,envelope,start,makeCoordinator,launches,stops,captured,get coordinator(){return coordinator;}};
}

test('real pairing confirmation, task claim, private RSA decrypt and exact session/purpose/teaching admission',async t=>{
  const f=await fixture(t),run=await f.start(),c=f.coordinator,view=c.publicState().runs[0],options=requestOptions(view.sessionId);
  assert.equal(f.launches.length,1);assert.equal(f.launches[0].course.instructionHash,course.instructionHash);assert.equal(f.launches[0].renewal,false);assert.equal(c.vault.authorize(options).config.key,secret);
  for(const bad of [{...options,sessionId:randomUUID()},{...options,sessionId:undefined},{...options,purpose:'session-title'},{...options,model:'another-model'},{...options,provider:'openai'},{...options,messages:[{role:'system',content:[{type:'text',text:'ordinary agent'}]}]}])assert.throws(()=>c.vault.authorize(bad));
  assert.equal(c.vault.authorize(requestOptions(view.sessionId,'synthetic-fixture','compaction')).runId,run.id);await c.pollOnce();assert.equal(f.launches.length,1,'polling cannot launch duplicate teaching sessions');
  const state=await fs.readFile(path.join(f.directory,'identity/device.json'),'utf8');assert.equal(state.includes(secret),false);assert.equal(state.includes('synthetic-model.invalid'),false);assert.equal(state.includes('synthetic-fixture'),false);assert.equal((await fs.stat(path.join(f.directory,'identity/device.json'))).mode&0o777,0o600);assert.equal((await fs.stat(path.join(f.directory,'identity'))).mode&0o777,0o700);assert.equal(JSON.stringify(c.publicState()).includes(secret),false);assert.equal(f.captured.some(x=>x.body.includes(secret)),false);
});

test('idle automatically uploads actual bytes without asking a model to call MCP or claiming acceptance',async t=>{
  const f=await fixture(t),run=await f.start(),c=f.coordinator,launch=f.launches[0];
  await fs.writeFile(path.join(launch.directory,'project/index.html'),'<!doctype html><h1>实际字节</h1>');await fs.writeFile(path.join(launch.directory,'outputs/delivery.md'),'# 交付草稿\n尚未发布，需要本人核查。');await fs.writeFile(path.join(launch.directory,'evidence/checks.json'),JSON.stringify(course.checkpoints.map(x=>({id:x.id,status:'passed',source:'tool',detail:'MODEL_CLAIM_NOT_A_RECEIPT'}))));
  await c.actualStatus(launch.mapping.sessionId,'idle');const result=await f.web('/runs/'+run.id);assert.equal(result.run.status,'awaiting_review');assert.ok(result.result);assert.ok(result.result.checks.every(x=>x.status==='not_run'),'model-authored passed/tool declarations never become program evidence');assert.equal(result.result.artifacts.find(x=>x.path==='project/index.html').sha256,sha256(Buffer.from('<!doctype html><h1>实际字节</h1>')));assert.equal(result.result.artifacts.some(x=>x.path.startsWith('materials/')),false);
  assert.equal(result.result.summary,'# 交付草稿\n尚未发布，需要本人核查。','the real delivery Markdown becomes the highlighted review summary');
  const revision=result.result.revision;await c.actualStatus(launch.mapping.sessionId,'idle');assert.equal((await f.web('/runs/'+run.id)).result.revision,revision,'unchanged idle notifications cannot duplicate uploads');
  await c.pollOnce();assert.equal(c.publicState().error,'','submission keeps this live actor lease usable');await fs.writeFile(path.join(launch.directory,'project/index.html'),'<!doctype html><h1>本人要求的第二版</h1>');await c.actualStatus(launch.mapping.sessionId,'running');await c.actualStatus(launch.mapping.sessionId,'idle');const second=await f.web('/runs/'+run.id);assert.equal(second.result.revision,revision+1);assert.equal(second.run.sessionId,launch.mapping.sessionId);assert.equal(f.launches.length,1,'a second actual modification needs neither a new Web grant nor another session launch');assert.equal(second.result.artifacts.find(x=>x.path==='project/index.html').sha256,sha256(Buffer.from('<!doctype html><h1>本人要求的第二版</h1>')));
});

test('rental archives keep structure observations separate from optional mentor judgments across versions',async t=>{
  const f=await fixture(t),rental=Courses.getCourse('rental-home-setup'),run=await f.start('synthetic-rental',rental),c=f.coordinator,launch=f.launches[0],session=launch.mapping.sessionId;
  // Public-shaped source descriptors are explicit offline fixtures, never fetched.
  const sources=count=>({schemaVersion:1,listings:Array.from({length:count},(_,i)=>({id:'fixture-'+i,platform:'公开结构描述',sourceUrl:'https://housing.academy.cn/fixture/'+i,listingId:'unit-'+i,availability:'unknown',facts:[]}))});
  await fs.writeFile(path.join(launch.directory,'evidence/listing-sources.json'),JSON.stringify(sources(1)));
  await fs.writeFile(path.join(launch.directory,'outputs/project-notes.md'),'月租、首笔押金、通勤、生活取舍和风险待核。');
  await fs.writeFile(path.join(launch.directory,'outputs/delivery.md'),'# 当前草稿\n这是模型的阶段说明，非验收。');
  await fs.writeFile(path.join(launch.directory,'evidence/academy-execution.json'),'{"rentalReview":{"stage":"complete","score":100}}');
  const sample=await c.refreshRentalReview(session);assert.equal(sample.stage,'unassessed');assert.equal(sample.observed.listingCount,1);assert.ok(sample.findings.some(f=>f.code==='comparison_html_missing'));sample.stage='forged';assert.equal((await c.refreshRentalReview(session)).stage,'unassessed','cached context cannot be mutated through a returned report');
  assert.match(c.rentalReviewContext(session),/带教判断原则/);assert.equal(c.rentalReviewContext(session).includes('single_listing_sample'),false);assert.equal(c.rentalReviewContext(randomUUID()),'');assert.equal(c.publicState().error,'');
  await c.actualStatus(session,'idle');const first=await f.web('/runs/'+run.id);assert.match(first.result.summary,/^资料概况：本次来源记录包含1套候选/);assert.match(first.result.summary,/\n导师进度：\{"status":"missing"\}/);assert.match(first.result.summary,/# 当前草稿/);assert.ok(first.result.checks.every(check=>check.status==='not_run'));
  const archived=JSON.parse(await fs.readFile(path.join(launch.directory,'evidence/academy-execution.json'),'utf8'));assert.equal(archived.rentalReview.stage,'unassessed');assert.equal('score' in archived.rentalReview,false);assert.equal(archived.runId,run.id);assert.equal(archived.sessionId,session);
  await c.actualStatus(session,'idle');assert.equal((await f.web('/runs/'+run.id)).result.revision,first.result.revision,'program diagnostics do not create duplicate business revisions');
  await fs.writeFile(path.join(launch.directory,'evidence/listing-sources.json'),JSON.stringify(sources(3)));
  await fs.writeFile(path.join(launch.directory,'project/index.html'),'<!doctype html><h1>Three offline fixture candidates</h1><p>月租、押金、首笔现金、通勤、生活空间取舍和风险仍待核。</p>');
  await fs.writeFile(path.join(launch.directory,'outputs/rental-comparison.md'),'# 待核比较\n三套月租、首笔现金与通勤口径；适合不同生活空间取舍，仍有未知费用风险。');
  const draft=await c.refreshRentalReview(session);assert.equal(draft.stage,'unassessed');assert.equal(draft.observed.listingCount,3);assert.ok(draft.findings.some(f=>f.code==='no_linked_photo'),'three text candidates cannot imply photos or visual review passed');
  await c.actualStatus(session,'idle');const second=await f.web('/runs/'+run.id);assert.equal(second.result.revision,first.result.revision+1);assert.match(second.result.summary,/^资料概况：本次来源记录包含3套候选/);assert.equal(second.run.sessionId,session);assert.ok(second.result.checks.every(check=>check.status==='not_run'));assert.equal((await c.refreshRentalReview(session)).stage,'unassessed');
  await c.actualStatus(session,'idle');assert.equal((await f.web('/runs/'+run.id)).result.revision,second.result.revision);
  const htmlPath=path.join(launch.directory,'project/index.html'),hash=sha256(await fs.readFile(htmlPath)),mentor={schemaVersion:1,stage:'已选定，讨论布置用途',agreedScope:'本人已经选定房间，这次先判断如何安排工作区。',remaining:['书桌尺寸在选规格前实测。'],nextAction:'根据本人选择做条件示意，再检查通道。',learnerDecision:'更在意活动空间，还是工作台面？',pauseReason:'本轮已有资料可用于表达这个取舍。',reviewedArtifacts:[{path:'project/index.html',sha256:hash}]};
  await fs.writeFile(path.join(launch.directory,'evidence/mentor-review.json'),JSON.stringify(mentor));await c.actualStatus(session,'idle');const third=await f.web('/runs/'+run.id);assert.equal(third.result.revision,second.result.revision+1);assert.ok(third.result.summary.includes('"stage":"已选定，讨论布置用途"'));assert.ok(third.result.checks.every(check=>check.status==='not_run'));assert.equal((await c.refreshRentalReview(session)).mentorProgress.status,'current');
  await fs.writeFile(htmlPath,'<!doctype html><h1>Changed after mentor review</h1>');await c.actualStatus(session,'idle');const changed=await f.web('/runs/'+run.id);assert.ok(changed.result.summary.includes('导师进度：{"status":"stale"}'));assert.equal(changed.result.summary.includes(mentor.learnerDecision),false,'old prose is not promoted after its explicit file basis changes');assert.equal((await c.refreshRentalReview(session)).stage,'unassessed');
});

test('rental structural diagnostic failures stay unknown and do not block a live lesson or expose sensitive files',async t=>{
  const f=await fixture(t),rental=Courses.getCourse('rental-home-setup'),run=await f.start('synthetic-rental',rental),c=f.coordinator,launch=f.launches[0],session=launch.mapping.sessionId;
  await fs.writeFile(path.join(launch.directory,'outputs/private.txt'),secret);const report=await c.refreshRentalReview(session);assert.equal(report.stage,'unassessed');assert.equal(JSON.stringify(report).includes(secret),false);assert.match(c.rentalReviewContext(session),/review_unavailable/);assert.equal(c.publicState().runs[0].ready,true);assert.equal(c.publicState().error,'');
  await fs.unlink(path.join(launch.directory,'outputs/private.txt'));await fs.writeFile(path.join(launch.directory,'evidence/listing-sources.json'),'{broken');const retry=await c.refreshRentalReview(session);assert.equal(retry.stage,'unassessed');assert.ok(retry.findings.some(f=>f.code==='listing_evidence_unknown'));assert.equal(c.vault.has(run.id),true);
  const siteRun=await f.start(),siteSession=f.launches.at(-1).mapping.sessionId;assert.equal(await c.refreshRentalReview(siteSession),null);assert.equal(c.rentalReviewContext(siteSession),'');assert.equal(c.vault.has(siteRun.id),true);
});

test('renewal resumes the same durable run/session mapping while Host restart loses the BYOK authorization',async t=>{
  const f=await fixture(t),run=await f.start(),first=f.coordinator.publicState().runs[0];await f.coordinator.close();await f.makeCoordinator();assert.equal(f.coordinator.readiness().ready,false);assert.throws(()=>f.coordinator.vault.authorize(requestOptions(first.sessionId)));await f.coordinator.pollOnce();assert.match(f.coordinator.publicState().error,/Web续做/,'a restarted Host cannot decrypt the old queued ciphertext again without a fresh grant');
  const e=await f.envelope(run.id,'SYNTHETIC_RENEWED_SECRET');await f.web('/runs/'+run.id+'/authorize',{envelope:e});await f.coordinator.pollOnce();assert.equal(f.coordinator.publicState().error,'');const resumed=f.coordinator.publicState().runs[0];assert.equal(resumed.sessionId,first.sessionId);assert.equal(f.launches.at(-1).renewal,true);assert.equal(f.coordinator.vault.authorize(requestOptions(first.sessionId)).config.key,'SYNTHETIC_RENEWED_SECRET');assert.equal((await fs.readFile(path.join(f.directory,'identity/device.json'),'utf8')).includes('SYNTHETIC_RENEWED_SECRET'),false);
});

test('artifact collector rejects symlinks, path escapes, excluded files and known raw credentials',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'academy-files-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));for(const d of ['project','outputs','evidence'])await fs.mkdir(path.join(root,d));const external=path.join(root,'outside.txt');await fs.writeFile(external,'outside');await fs.symlink(external,path.join(root,'project/link.txt'));await fs.writeFile(path.join(root,'project/secret.txt'),secret);await fs.writeFile(path.join(root,'project/index.html'),'<h1>真实网站文件</h1>');
  for(const file of ['project/link.txt','../outside.txt','project/.env','materials/source.md','project/secret.txt'])await assert.rejects(collectArtifacts(root,[file],course.artifactPolicy,[secret]));const valid=await collectArtifacts(root,['project/index.html'],course.artifactPolicy,[secret]);assert.equal(Buffer.from(valid[0].base64,'base64').toString(),'<h1>真实网站文件</h1>');assert.equal(valid[0].mime,'text/html');
});

test('after restart an old grant still needs renewal without starving a later valid run of another course',async t=>{
  const f=await fixture(t),old=await f.start(),oldSession=f.launches[0].mapping.sessionId;await f.coordinator.close();const before=(await f.web('/runs/'+old.id)).run,offset=f.captured.length;await f.makeCoordinator();const fresh=await f.start('synthetic-new-album',Courses.getCourse('family-memory-album')),c=f.coordinator;
  assert.equal(c.publicState().runs.find(r=>r.id===fresh.id)?.ready,true);assert.equal(c.vault.has(old.id),false);assert.throws(()=>c.vault.authorize(requestOptions(oldSession)));assert.match(c.publicState().taskErrors.find(e=>e.runId===old.id)?.message,/Web续做/);assert.equal(f.launches.length,2);
  await c.pollOnce();assert.equal(c.publicState().runs.find(r=>r.id===fresh.id)?.ready,true);assert.deepEqual((await f.web('/runs/'+old.id)).run,before,'old run state/grant/progress is not rewritten to clear the queue');assert.equal(f.captured.slice(offset).some(r=>r.url.endsWith('/runs/'+old.id+'/claim')||r.url.endsWith('/runs/'+old.id+'/progress')),false);assert.ok(f.captured.slice(offset).filter(r=>r.url.endsWith('/runs/'+fresh.id+'/heartbeat')).length>=2,'new live lease keeps receiving heartbeats');
});

test('a rejected old course hash cannot prevent a later canonical course run from launching',async t=>{
  let definition=course;const f=await fixture(t,{getCourse:id=>id===course.id?definition:Courses.getCourse(id)}),old=await f.start();await f.coordinator.close();const before=(await f.web('/runs/'+old.id)).run,offset=f.captured.length;const instruction=course.instruction+'\nExplicit future fixture teaching identity.';definition={...course,instruction,instructionHash:sha256(Buffer.from(instruction))};await f.makeCoordinator();const fresh=await f.start('synthetic-canonical-album',Courses.getCourse('family-memory-album')),c=f.coordinator;
  assert.equal(c.publicState().runs.find(r=>r.id===fresh.id)?.ready,true);assert.equal(c.vault.has(old.id),false);assert.match(c.publicState().taskErrors.find(e=>e.runId===old.id)?.message,/课程版本或教学指令校验失败/);assert.equal(f.launches.length,2);await c.pollOnce();assert.deepEqual((await f.web('/runs/'+old.id)).run,before);assert.equal(f.captured.slice(offset).some(r=>r.url.endsWith('/runs/'+old.id+'/claim')||r.url.endsWith('/runs/'+old.id+'/progress')),false,'hash rejection remains before server claim/progress');assert.ok(f.captured.slice(offset).filter(r=>r.url.endsWith('/runs/'+fresh.id+'/heartbeat')).length>=2);
});

test('authorization expiry revokes the exact run and never falls back to other model credentials',()=>{
  let now=Date.now();const v=new RunVault(()=>now),runId=randomUUID(),sessionId=randomUUID();v.grant(runId,sessionId,{baseUrl:'https://synthetic.invalid',model:'synthetic-fixture',key:secret},{runId,courseId:course.id,courseVersion:course.version,expiresAt:new Date(now+1000).toISOString()},course);assert.equal(v.authorize(requestOptions(sessionId)).config.key,secret);now+=1001;assert.equal(v.has(runId),false);assert.throws(()=>v.authorize(requestOptions(sessionId)));v.clear();assert.deepEqual(v.models(),[]);
});
test('execution model settings cannot mutate a grant or become a directly reusable session credential',()=>{
 const v=new RunVault(),runId=randomUUID(),sessionId=randomUUID(),settings={baseUrl:'https://synthetic.invalid',model:'gpt-6-luna',key:secret,contextWindow:524288,maxTokens:16384,executionModel:{model:'gpt-6.1-terra',contextWindow:262144,maxTokens:8192,vision:true}};
 v.grant(runId,sessionId,settings,{runId,courseId:course.id,courseVersion:course.version,expiresAt:new Date(Date.now()+60000).toISOString()},course);settings.executionModel.model='not-authorized';
 const options=requestOptions(sessionId,'gpt-6-luna'),permit=v.authorize(options);assert.equal(permit.config.executionModel.model,'gpt-6.1-terra');permit.config.executionModel.model='mutated-return';assert.equal(v.authorize(options).config.executionModel.model,'gpt-6.1-terra');
 assert.throws(()=>v.authorize({...options,model:'gpt-6.1-terra'}));assert.throws(()=>v.authorize({...options,sessionId:randomUUID()}));assert.deepEqual(v.models(),['gpt-6-luna']);const descriptor=v.modelConfig('gpt-6-luna');assert.equal(descriptor.contextWindow,262144);assert.equal(descriptor.maxTokens,8192);assert.equal(JSON.stringify(descriptor).includes(secret),false);assert.equal(descriptor.key,undefined);
});

test('two live runs select their own models and cannot borrow each other’s authorization',async t=>{
  const f=await fixture(t),first=await f.start('synthetic-first'),second=await f.start('synthetic-second'),c=f.coordinator;
  assert.equal(f.launches.length,2);assert.equal(c.vault.modelForRun(first.id),'synthetic-first');assert.equal(c.vault.modelForRun(second.id),'synthetic-second');
  const a=c.publicState().runs.find(x=>x.id===first.id),b=c.publicState().runs.find(x=>x.id===second.id);assert.notEqual(a.sessionId,b.sessionId);
  assert.equal(c.vault.authorize(requestOptions(a.sessionId,'synthetic-first')).runId,first.id);assert.equal(c.vault.authorize(requestOptions(b.sessionId,'synthetic-second')).runId,second.id);assert.throws(()=>c.vault.authorize(requestOptions(b.sessionId,'synthetic-first')));
});

test('execution manifest is generated from real event callbacks rather than a model-authored receipt file',async t=>{
  const f=await fixture(t),run=await f.start(),c=f.coordinator,launch=f.launches[0];await fs.writeFile(path.join(launch.directory,'project/index.html'),'<h1>事件清单测试作品</h1>');await fs.writeFile(path.join(launch.directory,'evidence/academy-execution.json'),'{"events":[{"name":"FORGED_TOOL","outcome":"passed"}]}');
  c.observeEvent(launch.mapping.sessionId,{type:'tool/call',seq:7,time:Date.now(),data:{name:'bash',arguments:secret}});c.observeEvent(launch.mapping.sessionId,{type:'tool/result',seq:8,time:Date.now(),data:{message:{name:'bash',isError:false,content:[{type:'text',text:secret}]}}});await c.actualStatus(launch.mapping.sessionId,'idle');const result=await f.web('/runs/'+run.id),saved=result.result.artifacts.find(x=>x.path==='evidence/academy-execution.json');assert.ok(saved);const bytes=await fs.readFile(path.join(launch.directory,'evidence/academy-execution.json'),'utf8');assert.equal(bytes.includes('FORGED_TOOL'),false);assert.equal(bytes.includes(secret),false);const manifest=JSON.parse(bytes);assert.deepEqual(manifest.events.map(x=>[x.seq,x.type,x.name]),[[7,'tool/call','bash'],[8,'tool/result','bash']]);assert.ok(result.result.checks.every(x=>x.status==='not_run'));
  c.observeEvent(launch.mapping.sessionId,{type:'tool/result',seq:9,time:Date.now(),data:{message:{name:'academy_sync',isError:false}}});c.observeEvent(launch.mapping.sessionId,{type:'turn/end',seq:10,time:Date.now(),data:{reason:{kind:'completed'}}});await c.actualStatus(launch.mapping.sessionId,'idle');assert.equal((await f.web('/runs/'+run.id)).result.revision,result.result.revision,'execution observations alone do not manufacture a second business-file revision after academy_sync');assert.equal(await fs.readFile(path.join(launch.directory,'evidence/academy-execution.json'),'utf8'),bytes,'observation-only idle preserves the exact first-archive local evidence fragment as well');
});

test('decrypted authorization cannot advertise a navigable Session before actual launch acknowledgment',async t=>{
  let release,entered;const gate=new Promise(r=>{release=r;});const f=await fixture(t,{launchBarrier:async args=>{entered=args;await gate;}}),starting=f.start();
  for(let i=0;i<100&&!entered;i++)await new Promise(r=>setTimeout(r,10));assert.ok(entered,'the actual launch callback has started');assert.equal(f.coordinator.vault.has(entered.run.id),true,'authorization has already been decrypted');assert.equal(f.coordinator.publicState().runs[0].ready,false,'Client must not consume a navigation id for an uncreated Session');assert.equal(f.coordinator.readiness().ready,false,'Desktop readiness also waits for launch acknowledgment');release();await starting;assert.equal(f.coordinator.publicState().runs[0].ready,true);assert.equal(f.coordinator.readiness().ready,true);
});
