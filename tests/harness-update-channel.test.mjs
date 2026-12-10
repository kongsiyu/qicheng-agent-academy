/* Actual loopback HTTP with an explicit updater fixture. No plugin is installed
 * or replaced here; the real updater and Host lifecycle have separate tests. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import {generateKeyPairSync,createHash,randomBytes,randomUUID} from 'node:crypto';
import Server from '../harness/server/index.cjs';
import Courses from '../harness-course.js';
import Crypto from '../harness-crypto.js';
import {startLocalBridge} from '../harness/plugin/core/local-bridge.mjs';

const origin='https://learn.weavcloud.com',secondOrigin='https://second-explicit-updater.invalid',prefix='/academy/update/v1';
const {publicKey}=generateKeyPairSync('rsa',{modulusLength:3072}),publicKeyJwk=publicKey.export({format:'jwk'}),fingerprint=createHash('sha256').update(publicKey.export({type:'spki',format:'der'})).digest('hex');
const releaseId='a'.repeat(64),service=()=>({bootstrap:()=>({pluginVersion:'0.5.0',harnessVersion:'0.2.2-rc.5',available:true}),status:()=>({state:'idle'}),check:async()=>({state:'available',releaseId}),apply:async request=>({state:'applying',requestId:request.requestId,releaseId:request.releaseId})});
async function fixture(t,options={}){
  const directory=await fs.mkdtemp(path.join(os.tmpdir(),'academy-update-channel-')),identity={deviceId:randomUUID(),deviceToken:randomBytes(32).toString('base64url'),name:'Explicit update channel fixture',publicKeyJwk,fingerprint};let clock=Date.now();
  const server=Server.createServer({dataDir:path.join(directory,'state'),origins:[origin,secondOrigin],localBridge:identity,getCourse:Courses.getCourse,listCourses:Courses.listCourses,pluginVersion:'0.5.0',now:()=>clock,updateService:service(),...options});
  await server.coordinator.ready;await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port;
  t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await server.coordinator.idle();await fs.rm(directory,{recursive:true,force:true});});
  async function request(route,{method='GET',body,token,courseToken,webOrigin=origin,headers={},timeout=3000}={}){
    const response=await fetch(base+route,{method,headers:{...(webOrigin===null?{}:{Origin:webOrigin}),...(token?{'X-Academy-Update':token}:{}),...(courseToken?{'X-Academy-Bridge':courseToken}:{}),...(body===undefined?{}:{'Content-Type':'application/json'}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(timeout)});
    return {status:response.status,data:response.status===204?null:await response.json(),headers:response.headers};
  }
  async function bootstrap(){const response=await request(prefix+'/bootstrap');assert.equal(response.status,200,JSON.stringify(response.data));return response.data;}
  return {server,request,bootstrap,directory,identity,advance:ms=>{clock+=ms;}};
}

test('independent updater bootstrap bypasses course compatibility and does not expose or persist course credentials',async t=>{
  let courseReads=0;const f=await fixture(t,{getCourse:id=>{courseReads++;return Courses.getCourse(id);}}),response=await f.request(prefix+'/bootstrap'),boot=response.data;
  assert.equal(response.status,200);assert.equal(boot.protocol,'qicheng-academy-update/1');assert.equal(boot.updaterVersion,1);assert.equal(boot.pluginVersion,'0.5.0');assert.match(boot.updateToken,/^[A-Za-z0-9_-]{43}$/);assert.ok(Date.parse(boot.tokenExpiresAt)>Date.now());assert.equal(courseReads,0,'update admission does not read courses or require modelConfigVersion 3');
  for(const key of ['courses','bridgeToken','devices','learnerId','key','csrfToken'])assert.equal(Object.hasOwn(boot,key),false,key);
  assert.equal(response.headers.has('set-cookie'),false);assert.equal(response.headers.get('access-control-allow-origin'),origin);
  assert.deepEqual((await f.request(prefix+'/status',{token:boot.updateToken})).data,{state:'idle'});
  const checked=await f.request(prefix+'/check',{method:'POST',body:{},token:boot.updateToken});assert.equal(checked.status,200);assert.equal(checked.data.releaseId,releaseId);
  const requestId=randomUUID(),applied=await f.request(prefix+'/apply',{method:'POST',body:{requestId,releaseId},token:boot.updateToken});assert.equal(applied.status,200);assert.deepEqual(applied.data,{state:'applying',requestId,releaseId});assert.equal(courseReads,0);
  const course=await f.request('/academy/v1/bootstrap');assert.equal(course.status,200);assert.equal(Object.hasOwn(course.data,'modelConfigVersion'),false);assert.ok(courseReads>0);
  const disk=await fs.readFile(path.join(f.directory,'state','state.json'),'utf8');assert.equal(disk.includes(boot.updateToken),false);assert.equal(disk.includes(course.data.bridgeToken),false);
});

test('update authorization is exact-origin, short-lived, separate from course tokens and strict about request bodies',async t=>{
  const f=await fixture(t,{bridgeTokenMs:1000}),boot=await f.bootstrap(),course=(await f.request('/academy/v1/bootstrap')).data,token=boot.updateToken;
  assert.equal((await f.request(prefix+'/bootstrap',{webOrigin:null})).status,403);assert.equal((await f.request(prefix+'/bootstrap',{webOrigin:'https://untrusted.invalid'})).status,403);
  assert.equal((await f.request(prefix+'/status')).status,401);assert.equal((await f.request(prefix+'/status',{courseToken:course.bridgeToken})).status,401);assert.equal((await f.request(prefix+'/status',{token:course.bridgeToken})).status,401);
  assert.equal((await f.request('/academy/v1/runs',{courseToken:token})).status,401);assert.equal((await f.request('/academy/v1/runs',{token})).status,401);
  assert.equal((await f.request(prefix+'/status',{token,webOrigin:secondOrigin})).status,401);assert.equal((await f.request(prefix+'/status',{token,webOrigin:null})).status,403);
  const hostileHostStatus=await new Promise((resolve,reject)=>{const request=http.get({hostname:'127.0.0.1',port:f.server.address().port,path:prefix+'/status',headers:{Host:'hostile.invalid',Origin:origin,'X-Academy-Update':token}},response=>{response.resume();response.on('end',()=>resolve(response.statusCode));});request.on('error',reject);});assert.equal(hostileHostStatus,421);
  for(const body of [{url:'https://untrusted.invalid/plugin.zip'},{command:'install'},[],null])assert.equal((await f.request(prefix+'/check',{method:'POST',token,body})).status,400);
  for(const body of [{requestId:'not-a-uuid',releaseId},{requestId:randomUUID(),releaseId:'../plugin.zip'},{requestId:randomUUID(),releaseId,url:'https://untrusted.invalid/plugin.zip'}])assert.equal((await f.request(prefix+'/apply',{method:'POST',token,body})).status,400);
  const cors=await f.request(prefix+'/check',{method:'OPTIONS',headers:{'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'content-type,x-academy-update','Access-Control-Request-Private-Network':'true'}});
  assert.equal(cors.status,204);assert.match(cors.headers.get('access-control-allow-headers'),/X-Academy-Update/);assert.equal(cors.headers.get('access-control-allow-private-network'),'true');
  f.advance(1001);const expired=await f.request(prefix+'/status',{token});assert.equal(expired.status,401);assert.equal(expired.data.error.code,'update_token_expired');assert.equal(expired.data.protocol,'qicheng-academy-update/1');
});

test('a pending update check does not block update status or ordinary bridge bootstrap',async t=>{
  let release,entered;const waiting=new Promise(resolve=>{release=resolve;}),started=new Promise(resolve=>{entered=resolve;}),updates={...service(),check:async()=>{entered();await waiting;return {state:'available',releaseId};}};
  const f=await fixture(t,{updateService:updates}),boot=await f.bootstrap(),pending=f.request(prefix+'/check',{method:'POST',body:{},token:boot.updateToken});
  try{await started;assert.equal((await f.request(prefix+'/status',{token:boot.updateToken,timeout:1000})).status,200);assert.equal((await f.request('/academy/v1/bootstrap',{timeout:1000})).status,200);}finally{release();}
  assert.equal((await pending).status,200);
});

test('an active update blocks new runs and grants while existing work can drain and updater APIs remain available',async t=>{
  let blocked=false;const f=await fixture(t,{updateService:{...service(),blocksCourseRequests:()=>blocked}}),update=await f.bootstrap(),courseBoot=(await f.request('/academy/v1/bootstrap')).data,courseToken=courseBoot.bridgeToken,course=Courses.getCourse('personal-site-delivery'),runId=randomUUID();
  const makeEnvelope=id=>Crypto.encryptAuthorization({baseUrl:'https://explicit-updater-model.invalid/v1',model:'synthetic-model',key:'EXPLICIT_SYNTHETIC_UPDATE_TEST_KEY'},publicKeyJwk,{protocol:'qicheng-harness/1',runId:id,courseId:course.id,courseVersion:course.version,deviceId:f.identity.deviceId,grantId:randomUUID(),expiresAt:new Date(Date.now()+3600000).toISOString(),fingerprint});
  const body={requestId:randomUUID(),courseId:course.id,courseVersion:course.version,deviceId:f.identity.deviceId,goal:'Explicit update admission fixture',materials:[],envelope:await makeEnvelope(runId)},created=await f.request('/academy/v1/runs',{method:'POST',body,courseToken});assert.equal(created.status,200);
  const deviceHeaders={Authorization:'Bearer '+f.identity.deviceToken},runRoute='/academy/v1/runs/'+runId,claimed=await f.request(runRoute+'/claim',{method:'POST',body:{claimId:randomUUID()},headers:deviceHeaders});assert.equal(claimed.status,200);const leaseToken=claimed.data.leaseToken,sessionId='explicit-update-session',workspaceRef='explicit-update-workspace';
  assert.equal((await f.request(runRoute+'/progress',{method:'POST',body:{leaseToken,eventId:randomUUID(),status:'running',sessionId,workspaceRef},headers:deviceHeaders})).status,200);
  blocked=true;
  for(const [route,value]of [['/academy/v1/runs',{...body,requestId:randomUUID(),envelope:await makeEnvelope(randomUUID())}],[runRoute+'/authorize',{envelope:await makeEnvelope(runId)}]]){const rejected=await f.request(route,{method:'POST',body:value,courseToken});assert.equal(rejected.status,409);assert.equal(rejected.data.error.code,'update_in_progress');}
  assert.equal((await f.request(runRoute+'/heartbeat',{method:'POST',body:{leaseToken},headers:deviceHeaders})).status,200);
  assert.equal((await f.request(runRoute+'/progress',{method:'POST',body:{leaseToken,eventId:randomUUID(),status:'needs_input',sessionId,workspaceRef},headers:deviceHeaders})).status,200);
  const bytes=Buffer.from('Explicit fixture archive during update'),artifact={path:'outputs/delivery.md',mime:'text/markdown',sha256:createHash('sha256').update(bytes).digest('hex'),base64:bytes.toString('base64')};
  assert.equal((await f.request(runRoute+'/submissions',{method:'POST',body:{leaseToken,submissionId:randomUUID(),sessionId,courseVersion:course.version,status:'awaiting_review',summary:'Explicit drain fixture, not a real Host installation',checks:[],artifacts:[artifact]},headers:deviceHeaders})).status,200);
  for(const route of ['/academy/v1/bootstrap','/academy/v1/runs'])assert.equal((await f.request(route,{courseToken})).status,200);
  assert.equal((await f.request(prefix+'/status',{token:update.updateToken})).status,200);assert.equal((await f.request(prefix+'/check',{method:'POST',body:{},token:update.updateToken})).status,200);
  blocked=false;assert.equal((await f.request(runRoute+'/authorize',{method:'POST',body:{envelope:await makeEnvelope(runId)},courseToken})).status,200);
});

test('update routes require a local update service and local-bridge passes the service unchanged',async t=>{
  const unavailable=await fixture(t,{updateService:undefined}),missing=await unavailable.request(prefix+'/bootstrap');assert.equal(missing.status,404);assert.equal(missing.data.error.code,'update_unavailable');assert.match(missing.data.error.message,/下载并安装/);
  const remote=await fixture(t,{localBridge:undefined}),remoteReply=await remote.request(prefix+'/bootstrap');assert.equal(remoteReply.status,404);assert.equal(remoteReply.data.error.code,'update_unavailable');
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'academy-update-bridge-'));let bridge;
  t.after(async()=>{await bridge?.close();await fs.rm(root,{recursive:true,force:true});});
  bridge=await startLocalBridge({stateRoot:root,port:0,origins:[origin],cryptoAPI:Crypto,getCourse:Courses.getCourse,listCourses:Courses.listCourses,createServer:Server.createServer,pluginVersion:'0.5.0',updateService:service()});
  const response=await fetch(bridge.baseURL+prefix+'/bootstrap',{headers:{Origin:origin}});assert.equal(response.status,200);assert.equal((await response.json()).updaterVersion,1);
});

test('restart is separately authenticated and accepts only a fresh operation identifier, never commands or paths',async t=>{
 const calls=[],updater={...service(),restart:async body=>{calls.push(body);return {state:'restarting'};}},f=await fixture(t,{updateService:updater}),boot=await f.bootstrap(),requestId=randomUUID();
 assert.equal((await f.request(prefix+'/restart',{method:'POST',body:{requestId}})).status,401);
 const course=(await f.request('/academy/v1/bootstrap')).data;assert.equal((await f.request(prefix+'/restart',{method:'POST',body:{requestId},courseToken:course.bridgeToken})).status,401);
 for(const body of [{requestId,command:'quit'},{requestId,appPath:'/arbitrary'},{requestId:'invalid'}])assert.equal((await f.request(prefix+'/restart',{method:'POST',body,token:boot.updateToken})).status,400);
 const restarted=await f.request(prefix+'/restart',{method:'POST',body:{requestId},token:boot.updateToken});assert.equal(restarted.status,200);assert.equal(restarted.data.state,'restarting');assert.deepEqual(calls,[{requestId}]);
 assert.equal((await f.request(prefix+'/restart',{token:boot.updateToken})).status,405);
});
