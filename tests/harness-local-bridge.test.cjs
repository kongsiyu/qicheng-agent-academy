'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const http=require('node:http');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {createServer,PROTOCOL}=require('../harness/server/index.cjs');
const Crypto=require('../harness-crypto.js');
const Courses=require('../harness-course.js');
const course=Courses.getCourse('personal-site-delivery');
const webOrigin='https://learn.weavcloud.com',secondOrigin='https://academy-browser-fixture.example';
const keys=crypto.generateKeyPairSync('rsa',{modulusLength:3072}),publicKeyJwk=keys.publicKey.export({format:'jwk'}),privateKeyJwk=keys.privateKey.export({format:'jwk'}),fingerprint=crypto.createHash('sha256').update(keys.publicKey.export({type:'spki',format:'der'})).digest('hex');
const syntheticKey='EXPLICIT_SYNTHETIC_LOCAL_BRIDGE_UPSTREAM_KEY',uuid=()=>crypto.randomUUID(),sha=value=>crypto.createHash('sha256').update(value).digest('hex');

async function fixture(t,options={}){
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'academy-local-bridge-')),dataDir=path.join(root,'local-state'),identity={deviceId:uuid(),deviceToken:crypto.randomBytes(32).toString('base64url'),publicKeyJwk,fingerprint,name:'明确本机协议测试设备'};let clock=Date.now(),server,base;
  const settings={dataDir,origins:[webOrigin,secondOrigin],localBridge:identity,getCourse:Courses.getCourse,listCourses:Courses.listCourses,now:()=>clock,...options};
  async function start(){server=createServer(settings);await server.coordinator.ready;await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));base='http://127.0.0.1:'+server.address().port;}
  async function stop(){if(server?.listening)await new Promise(resolve=>server.close(resolve));await server?.coordinator.idle();}
  await start();t.after(async()=>{await stop();await fs.rm(root,{recursive:true,force:true});});
  async function request(route,{method='GET',body,origin=webOrigin,permit,device=false,headers={}}={}){
    const requestHeaders={...(origin===null?{}:{Origin:origin}),...(permit?{'X-Academy-Bridge':typeof permit==='string'?permit:permit.bridgeToken}:{}),...(device?{Authorization:'Bearer '+identity.deviceToken}:{}),...headers};if(body!==undefined)requestHeaders['Content-Type']='application/json';
    const response=await fetch(base+'/academy/v1'+route,{method,headers:requestHeaders,...(body===undefined?{}:{body:JSON.stringify(body)})}),bytes=Buffer.from(await response.arrayBuffer()),data=response.headers.get('content-type')?.includes('application/json')?JSON.parse(bytes.toString()):bytes;return {status:response.status,data,headers:response.headers};
  }
  async function bootstrap(origin=webOrigin){const response=await request('/bootstrap',{origin});assert.equal(response.status,200,JSON.stringify(response.data));return response.data;}
  async function hostileHost(route,host,permit){return new Promise((resolve,reject)=>{const req=http.request({hostname:'127.0.0.1',port:server.address().port,path:'/academy/v1'+route,headers:{Host:host,Origin:webOrigin,...(permit?{'X-Academy-Bridge':permit.bridgeToken}:{})}},response=>{let body='';response.setEncoding('utf8');response.on('data',chunk=>{body+=chunk;});response.on('end',()=>resolve({status:response.statusCode,data:JSON.parse(body)}));});req.on('error',reject);req.end();});}
  async function envelope(runId=uuid(),patch={}){const metadata={protocol:PROTOCOL,runId,courseId:course.id,courseVersion:course.version,deviceId:identity.deviceId,grantId:uuid(),expiresAt:new Date(clock+3600000).toISOString(),fingerprint};return Crypto.encryptAuthorization({baseUrl:'https://synthetic-model.example/v1',model:'explicit-local-fixture',key:syntheticKey,protocol:'openai-completions'},publicKeyJwk,{...metadata,...patch});}
  async function createRun(permit,patch={}){const encrypted=patch.envelope||await envelope(),body={requestId:uuid(),courseId:course.id,courseVersion:course.version,deviceId:identity.deviceId,goal:'明确协议测试：保留原域名配置，以本机桥接继续网站。',materials:[{path:'intro.md',content:'本人选择公开的手作材料。'}],envelope:encrypted,...patch},response=await request('/runs',{method:'POST',body,permit});assert.equal(response.status,200,JSON.stringify(response.data));return {body,run:response.data.run};}
  function artifact(filename,value,mime='text/plain'){const bytes=Buffer.isBuffer(value)?value:Buffer.from(value);return {path:filename,mime,sha256:sha(bytes),base64:bytes.toString('base64')};}
  return {root,dataDir,identity,settings,request,bootstrap,hostileHost,envelope,createRun,artifact,advance:ms=>{clock+=ms;},restart:async()=>{await stop();await start();},get server(){return server;},get base(){return base;}};
}

test('local bootstrap exposes one confirmed device and origin-bound ephemeral authorization without a cookie or device bearer',async t=>{
  const f=await fixture(t),response=await f.request('/bootstrap'),boot=response.data;assert.equal(boot.mode,'local');assert.equal(boot.protocol,PROTOCOL);assert.equal(boot.devices.length,1);assert.equal(boot.devices[0].id,f.identity.deviceId);assert.equal(boot.devices[0].status,'confirmed');assert.equal(boot.devices[0].fingerprint,fingerprint);assert.ok(boot.bridgeId&&boot.bridgeToken&&Date.parse(boot.tokenExpiresAt)>Date.now());
  assert.equal(response.headers.has('set-cookie'),false);assert.equal(response.headers.has('access-control-allow-credentials'),false);assert.equal(response.headers.get('access-control-allow-origin'),webOrigin);assert.equal(JSON.stringify(boot).includes(f.identity.deviceToken),false);assert.equal('deviceToken' in f.server.coordinator,false);assert.equal(f.server.coordinator.deviceId,f.identity.deviceId);
  assert.equal((await f.request('/devices',{permit:boot})).status,200);assert.equal((await f.request('/runs',{permit:boot,headers:{Cookie:'academy_learner=ignored'}})).status,200);
  assert.equal((await f.request('/runs',{headers:{Cookie:'academy_learner=not-a-local-credential','X-Academy-CSRF':boot.csrfToken}})).status,401,'legacy cookies and CSRF cannot authenticate local bridge requests');
  const disk=await fs.readFile(path.join(f.dataDir,'state.json'),'utf8');assert.equal(disk.includes(boot.bridgeToken),false);assert.equal(disk.includes(f.identity.deviceToken),false);assert.equal(disk.includes('cookieName'),false);assert.equal((await fs.stat(path.join(f.dataDir,'state.json'))).mode&0o777,0o600);
  assert.equal(Object.hasOwn(boot,'pluginVersion'),false,'a bridge without supplied release metadata must not guess the repository version');assert.equal(Object.hasOwn(boot,'harnessVersion'),false);
});

test('a real no-cookie HTTPS-origin request can create an encrypted task and archive, download, resume and cancel actual bytes through the loopback coordinator',async t=>{
  const f=await fixture(t),boot=await f.bootstrap(),created=await f.createRun(boot),runId=created.run.id;
  const tasks=await f.request('/device/tasks',{device:true,origin:null});assert.equal(tasks.status,200);assert.equal(tasks.data.tasks.length,1);assert.equal(tasks.data.tasks[0].course.instructionHash,course.instructionHash);
  const decrypted=await Crypto.decryptAuthorization(tasks.data.tasks[0].envelope,privateKeyJwk,tasks.data.tasks[0].envelope.metadata);assert.equal(decrypted.key,syntheticKey);assert.equal(JSON.stringify((await f.request('/runs/'+runId,{permit:boot})).data).includes('ciphertext'),false);
  const claimId=uuid(),claimed=(await f.request('/runs/'+runId+'/claim',{method:'POST',device:true,origin:null,body:{claimId}})).data,sessionId='fixture-local-session',workspaceRef='fixture-local-workspace';assert.ok(claimed.leaseToken);
  const progress=await f.request('/runs/'+runId+'/progress',{method:'POST',device:true,origin:null,body:{leaseToken:claimed.leaseToken,eventId:uuid(),status:'running',sessionId,workspaceRef}});assert.equal(progress.status,200,'API fixture acknowledgment is not a claim that Harness was actually launched');
  const html=f.artifact('project/index.html','<!doctype html><h1>明确本机HTTP实际字节</h1>','text/html'),body={leaseToken:claimed.leaseToken,submissionId:uuid(),sessionId,courseVersion:course.version,status:'awaiting_review',summary:'此为实际HTTP归档协议测试，未执行模型、浏览器或公开部署。',checks:[{id:'local-run',status:'not_run',source:'source',detail:'本测试不把API fixture当成真实Harness执行。'}],artifacts:[html,f.artifact('outputs/delivery.md','# 实际协议文件\n仍待本人检查。','text/markdown')]},submitted=await f.request('/runs/'+runId+'/submissions',{method:'POST',device:true,origin:null,body});assert.equal(submitted.status,200);assert.equal(submitted.data.result.revision,1);assert.equal(submitted.data.run.status,'awaiting_review');assert.equal('completed' in submitted.data.run,false);
  const file=submitted.data.result.artifacts[0],route=file.url.slice('/academy/v1'.length),download=await f.request(route,{permit:boot});assert.equal(download.status,200);assert.equal(sha(download.data),html.sha256);assert.equal(download.headers.get('content-type'),'application/octet-stream');assert.match(download.headers.get('content-disposition'),/^attachment/);assert.equal((await f.request(route)).status,401);
  const otherBrowser=await f.bootstrap();assert.equal(otherBrowser.learnerId,boot.learnerId);assert.equal(otherBrowser.bridgeId,boot.bridgeId);assert.equal((await f.request('/runs/'+runId,{permit:otherBrowser})).data.result.id,submitted.data.result.id,'another same-computer browser sees the fixed local owner without sharing browser storage');
  const approvedOrigin=await f.bootstrap(secondOrigin);assert.equal(approvedOrigin.learnerId,boot.learnerId);assert.equal((await f.request('/runs/'+runId,{permit:approvedOrigin,origin:secondOrigin})).data.result.id,submitted.data.result.id,'another explicitly approved origin gets its own token for the same local history');
  const renewed=await f.envelope(runId);assert.equal((await f.request('/runs/'+runId+'/authorize',{method:'POST',permit:otherBrowser,body:{envelope:renewed}})).status,200);const heartbeat=await f.request('/runs/'+runId+'/heartbeat',{method:'POST',device:true,origin:null,body:{leaseToken:claimed.leaseToken}});assert.equal(heartbeat.data.authorizationChanged,true);assert.equal(heartbeat.data.run.sessionId,sessionId);
  const refreshed=await f.request('/runs/'+runId+'/claim',{method:'POST',device:true,origin:null,body:{claimId}});assert.equal(refreshed.data.leaseToken,claimed.leaseToken);assert.equal(refreshed.data.run.workspaceRef,workspaceRef);
  await f.restart();assert.equal((await f.request('/runs',{permit:boot})).status,401,'process restart invalidates only the in-memory browser transport token');const after=await f.bootstrap();assert.equal(after.bridgeId,boot.bridgeId);assert.equal(after.learnerId,boot.learnerId);assert.equal((await f.request('/runs/'+runId,{permit:after})).data.result.revision,1);assert.equal((await f.request('/runs/'+runId,{permit:after})).data.run.sessionId,sessionId);assert.equal((await f.request('/device/tasks',{device:true,origin:null})).status,200);
  assert.equal((await f.request('/runs/'+runId+'/cancel',{method:'POST',permit:after,body:{}})).data.run.status,'cancel_requested');assert.equal((await f.request('/runs/'+runId+'/heartbeat',{method:'POST',device:true,origin:null,body:{leaseToken:claimed.leaseToken}})).data.cancelRequested,true);assert.equal((await f.request('/runs/'+runId+'/progress',{method:'POST',device:true,origin:null,body:{leaseToken:claimed.leaseToken,eventId:uuid(),status:'cancelled'}})).data.run.status,'cancelled');
  const disk=await fs.readFile(path.join(f.dataDir,'state.json'),'utf8');for(const secret of [syntheticKey,boot.bridgeToken,otherBrowser.bridgeToken,after.bridgeToken,f.identity.deviceToken])assert.equal(disk.includes(secret),false,secret);assert.equal((await f.request('/runs',{permit:after})).data.runs.length,1);
});

test('wrong origins, missing Origin, cross-origin token reuse, expired tokens and hostile Host headers are rejected',async t=>{
  const f=await fixture(t,{bridgeTokenMs:1000}),boot=await f.bootstrap();
  assert.equal((await f.request('/bootstrap',{origin:null})).status,403);assert.equal((await f.request('/bootstrap',{origin:'null'})).status,403);const denied=await f.request('/bootstrap',{origin:'https://learn.weavcloud.com.evil.example'});assert.equal(denied.status,403);assert.equal(denied.headers.has('access-control-allow-origin'),false);
  assert.equal((await f.request('/runs',{permit:boot,origin:null})).status,403);assert.equal((await f.request('/runs',{permit:boot,origin:secondOrigin})).status,401);assert.equal((await f.request('/runs',{permit:'invalid'})).status,401);assert.equal((await f.hostileHost('/runs','localhost:'+f.server.address().port,boot)).status,421);assert.equal((await f.hostileHost('/bootstrap','attacker.example')).status,421);
  assert.equal((await f.request('/runs?bridgeToken='+boot.bridgeToken)).status,401,'URL parameters never authenticate the browser');
  assert.equal((await f.request('/bootstrap',{origin:f.base})).status,403,'a loopback page is not trusted unless its exact Origin was configured');f.advance(1001);assert.equal((await f.request('/runs',{permit:boot})).data.error.code,'bridge_token_expired');const fresh=await f.bootstrap();assert.equal((await f.request('/runs',{permit:fresh})).status,200);
  for(const [route,method,body] of [['/pairings','POST',{}],['/devices/pair','POST',{}],['/pairings/unused','GET',undefined]]){const response=await f.request(route,{method,body,permit:fresh});assert.equal(response.status,404);assert.equal(response.data.error.code,'pairing_disabled');}
});

test('preflight permits the explicit bridge header and approved legacy private-network probe without implying a browser permission grant',async t=>{
  const f=await fixture(t),allowed=await f.request('/runs',{method:'OPTIONS',headers:{'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'content-type,x-academy-bridge','Access-Control-Request-Private-Network':'true'}});assert.equal(allowed.status,204);assert.equal(allowed.headers.get('access-control-allow-origin'),webOrigin);assert.match(allowed.headers.get('access-control-allow-headers'),/X-Academy-Bridge/i);assert.equal(allowed.headers.get('access-control-allow-private-network'),'true');assert.equal(allowed.headers.has('set-cookie'),false);
  const denied=await f.request('/runs',{method:'OPTIONS',origin:'https://unconfigured.example',headers:{'Access-Control-Request-Private-Network':'true'}});assert.equal(denied.status,403);assert.equal(denied.headers.has('access-control-allow-private-network'),false);assert.equal(denied.headers.has('location'),false);
});

test('local mode refuses old remote data and changed device identity instead of silently importing or overwriting a learner space',async t=>{
  const f=await fixture(t),boot=await f.bootstrap();await f.server.coordinator.idle();const before=await fs.readFile(path.join(f.dataDir,'state.json'),'utf8');
  assert.throws(()=>createServer({...f.settings,localBridge:{...f.identity,deviceId:uuid()}}),/身份/);assert.throws(()=>createServer({...f.settings,localBridge:{...f.identity,deviceToken:crypto.randomBytes(32).toString('base64url')}}),/凭据/);assert.throws(()=>createServer({dataDir:f.dataDir}),/不同数据目录/);assert.equal(await fs.readFile(path.join(f.dataDir,'state.json'),'utf8'),before);
  const remoteDir=path.join(f.root,'remote-pilot'),remote=createServer({dataDir:remoteDir});await new Promise(resolve=>remote.listen(0,'127.0.0.1',resolve));await fetch('http://127.0.0.1:'+remote.address().port+'/academy/v1/bootstrap');await new Promise(resolve=>remote.close(resolve));const old=await fs.readFile(path.join(remoteDir,'state.json'),'utf8');assert.throws(()=>createServer({...f.settings,dataDir:remoteDir}),/不能覆盖/);assert.equal(await fs.readFile(path.join(remoteDir,'state.json'),'utf8'),old);assert.ok(boot.bridgeId);
  assert.throws(()=>createServer({...f.settings,dataDir:path.join(f.root,'bad-origins'),origins:[]}),/明确配置/);assert.throws(()=>createServer({...f.settings,dataDir:path.join(f.root,'bad-key'),localBridge:{...f.identity,fingerprint:'0'.repeat(64)}}),/指纹/);
});

test('a server accidentally bound beyond loopback refuses all local bridge requests',async t=>{
  const f=await fixture(t),directory=path.join(f.root,'wrong-listener'),other=createServer({...f.settings,dataDir:directory});await other.coordinator.ready;await new Promise(resolve=>other.listen(0,'0.0.0.0',resolve));t.after(()=>new Promise(resolve=>other.close(resolve)));
  const response=await fetch('http://127.0.0.1:'+other.address().port+'/academy/v1/bootstrap',{headers:{Origin:webOrigin}});assert.equal(response.status,503);assert.equal((await response.json()).error.code,'local_bind_required');
});
