'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {createServer,PROTOCOL}=require('../harness/server/index.cjs');
const {getCourse,listCourses}=require('../harness-course.js');
const course=getCourse('personal-site-delivery');
const keys=crypto.generateKeyPairSync('rsa',{modulusLength:3072});
const jwk=keys.publicKey.export({format:'jwk'}),fingerprint=crypto.createHash('sha256').update(keys.publicKey.export({type:'spki',format:'der'})).digest('hex');
const id=()=>crypto.randomUUID();
const sha=value=>crypto.createHash('sha256').update(value).digest('hex');
const canonical=value=>JSON.stringify(Object.fromEntries(Object.keys(value).sort().map(key=>[key,value[key]])));

async function fixture(t,options={}){
  const directory=await fs.mkdtemp(path.join(os.tmpdir(),'academy-coordinator-')),dataDir=path.join(directory,'private-state'),staticRoot=path.join(directory,'site');await fs.mkdir(staticRoot);await fs.writeFile(path.join(staticRoot,'index.html'),'<h1>真实静态课程入口</h1>');await fs.writeFile(path.join(staticRoot,'app.js'),'globalThis.courseLoaded=true;');
  let server,base,origin,clock=Date.now();
  const settings={dataDir,staticRoot,now:()=>clock,...options};
  async function start(){server=createServer(settings);await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));origin='http://127.0.0.1:'+server.address().port;base=origin+'/academy/v1';}
  async function stop(){if(server?.listening)await new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()));await server?.coordinator.idle();}
  await start();t.after(async()=>{await stop();await fs.rm(directory,{recursive:true,force:true});});
  async function request(route,{method='GET',body,owner,device,headers={}}={}){
    const init={method,headers:{...headers}};if(body!==undefined){init.body=JSON.stringify(body);init.headers['Content-Type']='application/json';}
    if(owner){init.headers.Cookie=owner.cookie;if(method==='POST'){init.headers.Origin=origin;init.headers['X-Academy-CSRF']=owner.csrfToken;}}
    if(device)init.headers.Authorization='Bearer '+device.deviceToken;
    const response=await fetch(base+route,init),type=response.headers.get('content-type')||'',raw=await response.arrayBuffer(),data=type.includes('application/json')?JSON.parse(Buffer.from(raw).toString()):Buffer.from(raw);
    return {status:response.status,headers:response.headers,data};
  }
  async function owner(){const result=await request('/bootstrap');assert.equal(result.status,200);return {...result.data,cookie:result.headers.get('set-cookie').split(';')[0]};}
  async function pair(ownerValue,{confirm=true,name='HTTP测试设备'}={}){
    const opened=await request('/pairings',{method:'POST',body:{},owner:ownerValue});assert.equal(opened.status,200);
    const paired=await request('/devices/pair',{method:'POST',body:{code:opened.data.code,name,publicKeyJwk:jwk,fingerprint}});assert.equal(paired.status,200);
    const device={...paired.data,fingerprint,publicKeyJwk:jwk,pairingId:opened.data.pairingId};
    if(confirm)assert.equal((await request('/pairings/'+device.pairingId+'/confirm',{method:'POST',body:{deviceId:device.deviceId,fingerprint},owner:ownerValue})).status,200);
    return device;
  }
  function envelope(device,{runId=id(),grantId=id(),expiresAt=new Date(clock+60*60*1000).toISOString(),metadata={},settings={baseUrl:'https://model.example.test/v1',model:'fixture-model',key:'PRIVATE_MODEL_KEY_DO_NOT_PERSIST',protocol:'openai-completions'}}={}){
    const info={protocol:PROTOCOL,runId,courseId:course.id,courseVersion:course.version,deviceId:device.deviceId,grantId,expiresAt,fingerprint:device.fingerprint,...metadata},secret=crypto.randomBytes(32),iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',secret,iv);cipher.setAAD(Buffer.from(canonical(info)));const ciphertext=Buffer.concat([cipher.update(JSON.stringify(settings)),cipher.final(),cipher.getAuthTag()]),wrappedKey=crypto.publicEncrypt({key:keys.publicKey,padding:crypto.constants.RSA_PKCS1_OAEP_PADDING,oaepHash:'sha256'},secret);
    return {algorithm:'RSA-OAEP-256+A256GCM',metadata:info,iv:iv.toString('base64url'),wrappedKey:wrappedKey.toString('base64url'),ciphertext:ciphertext.toString('base64url')};
  }
  async function run(ownerValue,device,patch={}){
    const encrypted=patch.envelope||envelope(device),body={requestId:id(),courseId:course.id,courseVersion:course.version,deviceId:device.deviceId,goal:'让朋友读到本人愿意公开的手作内容。',materials:[{path:'draft.md',content:'只展示手作，不要联系入口。'}],envelope:encrypted,...patch};const response=await request('/runs',{method:'POST',owner:ownerValue,body});assert.equal(response.status,200,JSON.stringify(response.data));return {body,run:response.data.run,envelope:encrypted};
  }
  async function claim(runId,device,claimId=id()){const result=await request('/runs/'+runId+'/claim',{method:'POST',device,body:{claimId}});assert.equal(result.status,200,JSON.stringify(result.data));return {...result.data,claimId};}
  async function registerSession(runId,device,leaseValue){
    // These are explicit protocol fixtures, not evidence that a real Harness
    // client has executed. Real Host startup is verified by the plugin suite.
    const event={leaseToken:leaseValue.leaseToken,eventId:id(),status:'running',workspaceRef:'fixture-workspace-'+runId,sessionId:'fixture-session-'+runId};assert.equal((await request('/runs/'+runId+'/progress',{method:'POST',device,body:event})).status,200);return event;
  }
  function artifact(filename,content,mime='text/plain'){const bytes=Buffer.isBuffer(content)?content:Buffer.from(content);return {path:filename,mime,sha256:sha(bytes),base64:bytes.toString('base64')};}
  function submission(leaseValue,session,patch={}){return {leaseToken:leaseValue.leaseToken,submissionId:id(),sessionId:session.sessionId,courseVersion:course.version,status:'awaiting_review',summary:'本次归档为HTTP协议测试，尚未验证真实Harness启动或本人交付。',checks:[{id:'purpose',status:'not_run',source:'source',detail:'本测试不把模拟会话编号当作真实教学成果。'}],artifacts:[artifact('project/index.html','<!doctype html><h1>可核对的真实字节</h1>','text/html'),artifact('outputs/delivery.md','# 当前范围\n仍需本人实际核查。','text/markdown')],...patch};}
  return {request,owner,pair,envelope,run,claim,registerSession,artifact,submission,dataDir,staticRoot,directory,get origin(){return origin;},get base(){return base;},get clock(){return clock;},advance:ms=>{clock+=ms;},restart:async()=>{await stop();await start();}};
}

test('anonymous browser sessions are HttpOnly, owner scoped, CSRF protected and exact-origin bound',async t=>{
  const f=await fixture(t),bootstrap=await f.request('/bootstrap');assert.equal(bootstrap.data.protocol,PROTOCOL);assert.match(bootstrap.headers.get('set-cookie'),/HttpOnly/);assert.match(bootstrap.headers.get('set-cookie'),/SameSite=Strict/);assert.deepEqual(bootstrap.data.courses,listCourses().map(({id,version,title})=>({id,version,title})));
  assert.match(bootstrap.headers.get('set-cookie'),/Max-Age=31536000/);
  const owner=await f.owner();
  assert.equal((await f.request('/pairings',{method:'POST',body:{},headers:{Cookie:owner.cookie}})).status,403);
  assert.equal((await f.request('/pairings',{method:'POST',body:{},headers:{Cookie:owner.cookie,Origin:f.origin,'X-Academy-CSRF':'wrong'}})).status,403);
  assert.equal((await f.request('/pairings',{method:'POST',body:{},headers:{Cookie:owner.cookie,Origin:f.origin,'X-Academy-CSRF':'é'.repeat(owner.csrfToken.length)}})).status,403);
  const blocked=await f.request('/bootstrap',{headers:{Origin:'https://unconfigured.example'}});assert.equal(blocked.status,403);assert.equal(blocked.headers.has('access-control-allow-origin'),false);
  const approved=await f.request('/bootstrap',{headers:{Cookie:owner.cookie,Origin:f.origin}});assert.equal(approved.data.learnerId,owner.learnerId);assert.equal(approved.headers.get('access-control-allow-origin'),f.origin);
  const file=await fetch(f.origin+'/app.js');assert.equal(file.status,200);assert.match(file.headers.get('content-type'),/javascript/);assert.equal(await file.text(),'globalThis.courseLoaded=true;');
  assert.equal((await fetch(f.origin+'/.git/config')).status,404);await fs.symlink(path.join(f.dataDir,'state.json'),path.join(f.staticRoot,'stolen.json'));assert.equal((await fetch(f.origin+'/stolen.json')).status,404);
  assert.equal((await fs.stat(path.join(f.dataDir,'state.json'))).mode&0o777,0o600);assert.equal((await fs.stat(f.dataDir)).mode&0o777,0o700);
});

test('persistent anonymous cookies survive restart and distinct data directories do not overwrite a shared same-host cookie jar',async t=>{
  const a=await fixture(t),b=await fixture(t),jar=new Map();
  async function visit(f){const response=await f.request('/bootstrap',{headers:{Cookie:[...jar].map(([name,value])=>name+'='+value).join('; ')}}),header=response.headers.get('set-cookie');assert.equal(response.status,200);assert.match(header,/Max-Age=31536000/);const pair=header.split(';')[0],offset=pair.indexOf('=');jar.set(pair.slice(0,offset),pair.slice(offset+1));return response.data;}
  const first=await visit(a),second=await visit(b);assert.notEqual(first.learnerId,second.learnerId);assert.equal(jar.size,2);assert.ok([...jar.keys()].every(name=>/^academy_learner_[a-f0-9]{16}$/.test(name)));
  assert.equal((await visit(a)).learnerId,first.learnerId);assert.equal((await visit(b)).learnerId,second.learnerId);await a.restart();await b.restart();assert.equal((await visit(a)).learnerId,first.learnerId);assert.equal((await visit(b)).learnerId,second.learnerId);assert.equal(jar.size,2,'ports are not cookie scopes, so only persistent namespacing prevents replacement');
  const current=await visit(a);assert.equal(current.csrfToken,first.csrfToken);assert.equal((await a.request('/bootstrap')).data.learnerId===first.learnerId,false,'clearing all browser cookies creates a distinct anonymous space, without claiming account recovery');
});

test('the original unnamespaced pilot cookie migrates to a durable namespace without losing its learner',async t=>{
  const f=await fixture(t),owner=await f.owner(),credential=owner.cookie.slice(owner.cookie.indexOf('=')+1),filename=path.join(f.dataDir,'state.json'),state=JSON.parse(await fs.readFile(filename,'utf8'));delete state.cookieName;await fs.writeFile(filename,JSON.stringify(state),{mode:0o600});await f.restart();
  const response=await f.request('/bootstrap',{headers:{Cookie:'academy_learner='+credential}});assert.equal(response.data.learnerId,owner.learnerId);assert.match(response.headers.get('set-cookie'),/^academy_learner_[a-f0-9]{16}=/);assert.match(response.headers.get('set-cookie'),/Max-Age=31536000/);const migrated=response.headers.get('set-cookie').split(';')[0];assert.equal((await f.request('/bootstrap',{headers:{Cookie:migrated}})).data.learnerId,owner.learnerId);assert.equal((await fs.readFile(filename,'utf8')).includes(credential),false);
});

test('Secure cookies behind a TLS reverse proxy require an explicit setting rather than trusting forwarded headers',async t=>{
  const local=await fixture(t),plain=await local.request('/bootstrap',{headers:{'X-Forwarded-Proto':'https',Forwarded:'proto=https'}});assert.equal(/;\s*Secure(?:;|$)/i.test(plain.headers.get('set-cookie')),false,'untrusted headers cannot change cookie policy');
  const proxied=await fixture(t,{secureCookies:true}),secure=await proxied.request('/bootstrap');assert.match(secure.headers.get('set-cookie'),/;\s*Secure(?:;|$)/i);assert.match(secure.headers.get('set-cookie'),/HttpOnly/);assert.match(secure.headers.get('set-cookie'),/Max-Age=31536000/);
  const owner={...secure.data,cookie:secure.headers.get('set-cookie').split(';')[0]},refresh=await proxied.request('/bootstrap',{headers:{Cookie:owner.cookie}});assert.equal(refresh.data.learnerId,owner.learnerId);assert.match(refresh.headers.get('set-cookie'),/;\s*Secure(?:;|$)/i);
  const {argumentsOf}=require('../harness/server/cli.cjs'),parsed=argumentsOf(['--secure-cookies','--port','8830','--data-dir',local.dataDir,'--origin','https://course.example']);assert.equal(parsed.secureCookies,true);assert.equal(parsed.port,8830);assert.deepEqual(parsed.origins,['https://course.example']);
  assert.throws(()=>createServer({dataDir:local.dataDir,secureCookies:'true'}),/布尔/);
});

test('pairing consumes a one-time code and requires the owning learner to confirm the actual SPKI fingerprint',async t=>{
  const f=await fixture(t),a=await f.owner(),b=await f.owner(),opened=await f.request('/pairings',{method:'POST',owner:a,body:{}}),code=opened.data.code,pairingId=opened.data.pairingId;
  const base={code,name:'设备一',publicKeyJwk:jwk,fingerprint};
  assert.equal((await f.request('/devices/pair',{method:'POST',body:{...base,publicKeyJwk:{...jwk,d:'private-data'}}})).status,400);
  assert.equal((await f.request('/devices/pair',{method:'POST',body:{...base,fingerprint:'0'.repeat(64)}})).status,400);
  const paired=await f.request('/devices/pair',{method:'POST',body:base}),device=paired.data;assert.equal(device.status,'pending');
  assert.equal((await f.request('/devices/pair',{method:'POST',body:base})).status,400);assert.equal((await f.request('/device/tasks',{device})).status,403);
  assert.equal((await f.request('/pairings/'+pairingId,{owner:b})).status,404);
  assert.equal((await f.request('/pairings/'+pairingId+'/confirm',{method:'POST',owner:b,body:{deviceId:device.deviceId,fingerprint}})).status,404);
  const pending=await f.request('/pairings/'+pairingId,{owner:a});assert.equal(pending.data.pendingDevice.id,device.deviceId);assert.equal(pending.data.pendingDevice.fingerprint,fingerprint);
  assert.equal((await f.request('/pairings/'+pairingId+'/confirm',{method:'POST',owner:a,body:{deviceId:device.deviceId,fingerprint:'0'.repeat(64)}})).status,400);
  assert.equal((await f.request('/pairings/'+pairingId+'/confirm',{method:'POST',owner:a,body:{deviceId:device.deviceId,fingerprint}})).status,200);
  assert.equal((await f.request('/devices',{owner:b})).data.devices.length,0);assert.equal((await f.request('/device/tasks',{device})).status,200);
  const expired=await f.request('/pairings',{method:'POST',owner:a,body:{}});f.advance(5*60000+1);assert.equal((await f.request('/devices/pair',{method:'POST',body:{...base,code:expired.data.code}})).status,400);
});

test('run creation binds ciphertext metadata to the canonical course/device and deduplicates starts without exposing ciphertext',async t=>{
  const f=await fixture(t),a=await f.owner(),b=await f.owner(),device=await f.pair(a),other=await f.pair(b),started=await f.run(a,device),runId=started.run.id;
  const repeated=await f.request('/runs',{method:'POST',owner:a,body:started.body});assert.equal(repeated.status,200);assert.equal(repeated.data.run.id,runId);
  assert.equal((await f.request('/runs',{method:'POST',owner:a,body:{...started.body,goal:'另一个目标'}})).status,409);
  assert.equal((await f.request('/runs',{owner:a})).data.runs.length,1);assert.deepEqual((await f.request('/runs',{owner:b})).data.runs,[]);assert.equal((await f.request('/runs/'+runId,{owner:b})).status,404);
  const publicData=JSON.stringify((await f.request('/runs/'+runId,{owner:a})).data);for(const secret of ['wrappedKey','ciphertext','deviceToken','PRIVATE_MODEL_KEY_DO_NOT_PERSIST'])assert.equal(publicData.includes(secret),false);
  const tasks=await f.request('/device/tasks',{device});assert.equal(tasks.data.tasks.length,1);assert.equal(tasks.data.tasks[0].course.instructionHash,course.instructionHash);assert.equal(tasks.data.tasks[0].envelope.ciphertext,started.envelope.ciphertext);assert.deepEqual((await f.request('/device/tasks',{device:other})).data.tasks,[]);
  for(const patch of [{model:'PRIVATE_BODY_MODEL'},{key:'PRIVATE_BODY_KEY'},{courseVersion:'wrong'},{deviceId:other.deviceId}])assert.ok((await f.request('/runs',{method:'POST',owner:a,body:{...started.body,requestId:id(),...patch}})).status>=400);
  for(const encrypted of [f.envelope(device,{metadata:{courseId:'different'}}),f.envelope(device,{metadata:{fingerprint:'0'.repeat(64)}}),f.envelope(device,{expiresAt:new Date(f.clock-1).toISOString()}),f.envelope(device,{metadata:{sessionId:'not-known-yet'}})])assert.equal((await f.request('/runs',{method:'POST',owner:a,body:{...started.body,requestId:id(),envelope:encrypted}})).status,400);
  const disk=await fs.readFile(path.join(f.dataDir,'state.json'),'utf8');for(const secret of ['PRIVATE_MODEL_KEY_DO_NOT_PERSIST','PRIVATE_BODY_KEY','PRIVATE_BODY_MODEL',device.deviceToken,a.cookie.split('=')[1]])assert.equal(disk.includes(secret),false,secret);
  assert.ok(disk.includes(started.envelope.ciphertext),'coordinator stores ciphertext without decrypting');
});

test('claims are exclusive, retriable and lease-bound; preparation never masquerades as real Harness startup',async t=>{
  const f=await fixture(t,{leaseMs:1000}),owner=await f.owner(),device=await f.pair(owner),other=await f.pair(owner),started=await f.run(owner,device),runId=started.run.id;
  assert.equal((await f.request('/runs/'+runId+'/claim',{method:'POST',device:other,body:{claimId:id()}})).status,404);
  assert.equal((await f.request('/runs/'+runId+'/claim',{method:'POST',owner,body:{claimId:id()}})).status,401);
  const claimIds=[id(),id()],race=await Promise.all(claimIds.map(claimId=>f.request('/runs/'+runId+'/claim',{method:'POST',device,body:{claimId}})));assert.deepEqual(race.map(value=>value.status).sort(),[200,409]);
  const winner=race.findIndex(value=>value.status===200),first=race[winner].data,retry=await f.claim(runId,device,claimIds[winner]);assert.equal(first.run.status,'preparing');assert.equal(retry.leaseToken,first.leaseToken);
  assert.equal((await f.request('/runs/'+runId+'/progress',{method:'POST',device,body:{leaseToken:first.leaseToken,eventId:id(),status:'running'}})).status,400);
  const receipt=await f.registerSession(runId,device,first);assert.equal((await f.request('/runs/'+runId+'/progress',{method:'POST',device,body:receipt})).status,200);
  assert.equal((await f.request('/runs/'+runId+'/progress',{method:'POST',device,body:{...receipt,status:'failed'}})).status,409);
  assert.equal((await f.request('/runs/'+runId+'/heartbeat',{method:'POST',device,body:{leaseToken:'wrong'}})).status,409);
  f.advance(1001);assert.equal((await f.request('/runs/'+runId+'/heartbeat',{method:'POST',device,body:{leaseToken:first.leaseToken}})).status,409);
  const resumed=await f.claim(runId,device,id());assert.notEqual(resumed.leaseToken,first.leaseToken);assert.equal(resumed.run.sessionId,receipt.sessionId);assert.equal(resumed.run.workspaceRef,receipt.workspaceRef);
  assert.equal((await f.request('/runs/'+runId+'/progress',{method:'POST',device,body:{...receipt,eventId:id()}})).status,409);
  assert.equal((await f.request('/runs/'+runId+'/progress',{method:'POST',device,body:{...receipt,leaseToken:resumed.leaseToken,eventId:id(),sessionId:'different-session'}})).status,409);
});

test('renewed grants stay on the same run and live lease, while expired grants and replayed metadata cannot resume new work',async t=>{
  const f=await fixture(t),owner=await f.owner(),device=await f.pair(owner),started=await f.run(owner,device,{envelope:f.envelope(device,{expiresAt:new Date(f.clock+1000).toISOString()})}),runId=started.run.id,claimed=await f.claim(runId,device);
  f.advance(1001);const expired=await f.request('/runs/'+runId+'/heartbeat',{method:'POST',device,body:{leaseToken:claimed.leaseToken}});assert.equal(expired.status,200);assert.equal(expired.data.authorizationExpired,true);
  assert.equal((await f.request('/runs',{method:'POST',owner,body:started.body})).data.run.id,runId,'a lost start response can be retried after expiry without creating a second run');
  const renewed=f.envelope(device,{runId});assert.equal((await f.request('/runs/'+runId+'/authorize',{method:'POST',owner,body:{envelope:renewed}})).status,200);
  const changed=await f.request('/runs/'+runId+'/heartbeat',{method:'POST',device,body:{leaseToken:claimed.leaseToken}});assert.equal(changed.data.authorizationChanged,true);assert.deepEqual(changed.data.envelope,renewed);
  assert.equal((await f.request('/runs/'+runId+'/claim',{method:'POST',device,body:{claimId:id()}})).status,409,'renewal cannot fork a second actor');
  const refreshed=await f.claim(runId,device,claimed.claimId);assert.equal(refreshed.leaseToken,claimed.leaseToken);assert.equal((await f.request('/runs/'+runId+'/heartbeat',{method:'POST',device,body:{leaseToken:claimed.leaseToken}})).data.authorizationChanged,false);
  const next=f.envelope(device,{runId});assert.equal((await f.request('/runs/'+runId+'/authorize',{method:'POST',owner,body:{envelope:next}})).status,200);assert.equal((await f.request('/runs/'+runId+'/authorize',{method:'POST',owner,body:{envelope:renewed}})).status,409);
  assert.equal((await f.request('/runs/'+runId+'/authorize',{method:'POST',owner,body:{envelope:f.envelope(device)}})).status,400,'renewal cannot switch run identity');
});

test('cancellation is a real request, not a fabricated rollback or completed delivery',async t=>{
  const f=await fixture(t),owner=await f.owner(),device=await f.pair(owner),started=await f.run(owner,device),runId=started.run.id,claimed=await f.claim(runId,device);
  const cancelled=await f.request('/runs/'+runId+'/cancel',{method:'POST',owner,body:{}});assert.equal(cancelled.data.run.status,'cancel_requested');assert.equal(cancelled.data.run.cancelRequested,true);assert.equal('completed' in cancelled.data.run,false);
  const heartbeat=await f.request('/runs/'+runId+'/heartbeat',{method:'POST',device,body:{leaseToken:claimed.leaseToken}});assert.equal(heartbeat.data.cancelRequested,true);
  assert.equal((await f.request('/runs/'+runId+'/progress',{method:'POST',device,body:{leaseToken:claimed.leaseToken,eventId:id(),status:'running',workspaceRef:'fixture',sessionId:'fixture'}})).status,409);
  assert.equal((await f.request('/runs/'+runId+'/progress',{method:'POST',device,body:{leaseToken:claimed.leaseToken,eventId:id(),status:'cancelled',message:'HTTP测试设备已停止本次任务。'}})).data.run.status,'cancelled');
  assert.equal((await f.request('/runs/'+runId+'/claim',{method:'POST',device,body:{claimId:id()}})).status,409);assert.equal((await f.request('/runs/'+runId+'/authorize',{method:'POST',owner,body:{envelope:f.envelope(device,{runId})}})).status,409);
  assert.equal((await f.request('/runs',{method:'POST',owner,body:started.body})).data.run.status,'cancelled','a retry of start never resurrects a cancelled run');
});

test('result archives validate real bytes and all files atomically, then remain owner-only across server restart',async t=>{
  const f=await fixture(t),owner=await f.owner(),stranger=await f.owner(),device=await f.pair(owner),started=await f.run(owner,device),runId=started.run.id,claimed=await f.claim(runId,device),session=await f.registerSession(runId,device,claimed),body=f.submission(claimed,session);
  const bad={...body,artifacts:[body.artifacts[0],{...body.artifacts[1],sha256:'0'.repeat(64)}]};assert.equal((await f.request('/runs/'+runId+'/submissions',{method:'POST',device,body:bad})).status,400);assert.equal((await f.request('/runs/'+runId,{owner})).data.result,null);
  for(const patch of [{completed:true},{mastery:'passed'},{deliveryConfirmed:true}])assert.equal((await f.request('/runs/'+runId+'/submissions',{method:'POST',device,body:{...body,...patch}})).status,400);
  for(const filename of ['project/.env','project/credentials.json','../escape.txt','outputs/browser-state/data.json','materials/private.txt','project/file.exe'])assert.equal((await f.request('/runs/'+runId+'/submissions',{method:'POST',device,body:{...body,artifacts:[f.artifact(filename,'secret')]}})).status,400,filename);
  assert.equal((await f.request('/runs/'+runId+'/submissions',{method:'POST',device,body:{...body,checks:[{id:'invented-score',status:'passed',source:'tool',detail:'fake'}]}})).status,400);
  const submitted=await f.request('/runs/'+runId+'/submissions',{method:'POST',device,body});assert.equal(submitted.status,200,JSON.stringify(submitted.data));assert.equal(submitted.data.run.status,'awaiting_review');assert.equal(submitted.data.result.status,'awaiting_review');assert.equal(submitted.data.result.revision,1);assert.equal('completed' in submitted.data.run,false);
  const repeat=await f.request('/runs/'+runId+'/submissions',{method:'POST',device,body});assert.equal(repeat.data.result.id,submitted.data.result.id);assert.equal((await f.request('/runs/'+runId+'/submissions',{method:'POST',device,body:{...body,summary:'different'}})).status,409);
  const artifact=submitted.data.result.artifacts[0],route='/runs/'+runId+'/artifacts/'+artifact.id,download=await f.request(route,{owner});assert.deepEqual(download.data,Buffer.from(body.artifacts[0].base64,'base64'));assert.equal(download.headers.get('content-type'),'application/octet-stream');assert.match(download.headers.get('content-disposition'),/^attachment;/);assert.equal(download.headers.get('x-content-type-options'),'nosniff');assert.match(download.headers.get('content-security-policy'),/default-src 'none'/);
  assert.equal((await f.request(route,{owner:stranger})).status,404);assert.equal((await f.request(route,{device})).status,401);assert.equal((await f.request(route)).status,401);
  const state=JSON.parse(await fs.readFile(path.join(f.dataDir,'state.json'),'utf8')),stored=state.runs[runId].results[0].artifacts[0];assert.equal((await fs.stat(path.join(f.dataDir,stored.storage))).mode&0o777,0o600);assert.equal(JSON.stringify(state).includes(body.artifacts[0].base64),false,'file bytes live in the private archive, not request JSON');
  await f.restart();assert.equal((await f.request('/bootstrap',{headers:{Cookie:owner.cookie}})).data.learnerId,owner.learnerId);assert.equal((await f.request('/runs/'+runId,{owner})).data.result.id,submitted.data.result.id);assert.deepEqual((await f.request(route,{owner})).data,Buffer.from(body.artifacts[0].base64,'base64'));
  const renewed=f.envelope(device,{runId});assert.equal((await f.request('/runs/'+runId+'/authorize',{method:'POST',owner,body:{envelope:renewed}})).data.run.status,'queued');const resumed=await f.claim(runId,device,claimed.claimId);assert.equal(resumed.run.sessionId,session.sessionId);
  const second=f.submission(resumed,session,{summary:'第二版仍然等待本人检查。',artifacts:[f.artifact('project/index.html','<h1>第二版</h1>','text/html')]});const revision=await f.request('/runs/'+runId+'/submissions',{method:'POST',device,body:second});assert.equal(revision.data.result.revision,2);assert.deepEqual((await f.request(route,{owner})).data,Buffer.from(body.artifacts[0].base64,'base64'),'older real bytes stay addressable after a new revision');
});

test('archiving does not end an active actor lease: the same grant can continue and archive a second revision',async t=>{
  const f=await fixture(t),owner=await f.owner(),device=await f.pair(owner),started=await f.run(owner,device),runId=started.run.id,claimed=await f.claim(runId,device),session=await f.registerSession(runId,device,claimed);
  assert.equal((await f.request('/runs/'+runId+'/submissions',{method:'POST',device,body:f.submission(claimed,session)})).data.result.revision,1);
  assert.deepEqual((await f.request('/device/tasks',{device})).data.tasks,[],'an archived waiting state never auto-starts another actor');
  const heartbeat=await f.request('/runs/'+runId+'/heartbeat',{method:'POST',device,body:{leaseToken:claimed.leaseToken}});assert.equal(heartbeat.status,200);assert.equal(heartbeat.data.authorizationChanged,false);
  assert.equal((await f.request('/runs/'+runId+'/claim',{method:'POST',device,body:{claimId:id()}})).status,409,'snapshot submission cannot grant a second live lease');
  const progress={...session,eventId:id(),message:'同一有效授权下的下一轮实际状态回执。'};assert.equal((await f.request('/runs/'+runId+'/progress',{method:'POST',device,body:progress})).status,200);
  const updated=f.submission(claimed,session,{artifacts:[f.artifact('project/index.html','<h1>同一会话第二版</h1>','text/html')]});const second=await f.request('/runs/'+runId+'/submissions',{method:'POST',device,body:updated});assert.equal(second.status,200);assert.equal(second.data.result.revision,2);assert.equal(second.data.run.sessionId,session.sessionId);assert.equal((await f.request('/runs',{owner})).data.runs.length,1);
  const stop=await f.request('/runs/'+runId+'/cancel',{method:'POST',owner,body:{}});assert.equal(stop.data.run.status,'cancel_requested');assert.equal((await f.request('/runs/'+runId+'/heartbeat',{method:'POST',device,body:{leaseToken:claimed.leaseToken}})).data.cancelRequested,true);
});

test('a real filesystem commit failure publishes no partial result or idempotency success',async t=>{
  const f=await fixture(t),owner=await f.owner(),device=await f.pair(owner),started=await f.run(owner,device),runId=started.run.id,claimed=await f.claim(runId,device),session=await f.registerSession(runId,device,claimed),body=f.submission(claimed,session),stateFile=path.join(f.dataDir,'state.json'),saved=path.join(f.dataDir,'state.saved.json');
  await fs.rename(stateFile,saved);await fs.mkdir(stateFile);
  const failed=await f.request('/runs/'+runId+'/submissions',{method:'POST',device,body});assert.equal(failed.status,500);assert.equal((await f.request('/runs/'+runId,{owner})).data.result,null);assert.deepEqual(await fs.readdir(path.join(f.dataDir,'staging')),[]);assert.deepEqual(await fs.readdir(path.join(f.dataDir,'results',runId)),[]);
  await fs.rmdir(stateFile);await fs.rename(saved,stateFile);assert.equal((await f.request('/runs/'+runId+'/submissions',{method:'POST',device,body})).data.result.revision,1,'the same submission can really succeed after the failed disk transaction');
});

test('the HTTP upload budget accepts the full legal 24 MiB archive and rejects oversized, malformed or duplicate bytes atomically',async t=>{
  const f=await fixture(t),owner=await f.owner(),device=await f.pair(owner),started=await f.run(owner,device),runId=started.run.id,claimed=await f.claim(runId,device),session=await f.registerSession(runId,device,claimed),bytes=Buffer.alloc(8*1024*1024,0xab),one=f.artifact('project/one.png',bytes,'application/octet-stream'),artifacts=[one,{...one,path:'project/two.png'},{...one,path:'project/three.png'}],body=f.submission(claimed,session,{artifacts});
  assert.ok(Buffer.byteLength(JSON.stringify(body))>32*1024*1024,'base64 and JSON overhead exceed the raw-file total');
  const overflow=await f.request('/runs/'+runId+'/submissions',{method:'POST',device,body:{...body,artifacts:[...artifacts,f.artifact('project/extra.png',Buffer.from([1]),'application/octet-stream')]}});assert.equal(overflow.status,400);assert.equal((await f.request('/runs/'+runId,{owner})).data.result,null);
  assert.equal((await f.request('/runs/'+runId+'/submissions',{method:'POST',device,body:{...body,artifacts:[{...one,base64:'=AAA'}]}})).status,400);
  assert.equal((await f.request('/runs/'+runId+'/submissions',{method:'POST',device,body:{...body,artifacts:[f.artifact('project/a.txt','a'),f.artifact('project/A.txt','b')]}})).status,400);
  const accepted=await f.request('/runs/'+runId+'/submissions',{method:'POST',device,body});assert.equal(accepted.status,200,JSON.stringify(accepted.data));assert.equal(accepted.data.result.artifacts.reduce((total,item)=>total+item.size,0),24*1024*1024);assert.equal(accepted.data.result.artifacts.length,3);
});

test('a persisted run retains its server-owned course version even when the current course definition changes',async t=>{
  let current=course;const f=await fixture(t,{getCourse:courseId=>courseId===course.id?current:null}),owner=await f.owner(),device=await f.pair(owner),started=await f.run(owner,device);
  current={...course,version:'future-version',instruction:'New instructions must not silently replace the old grant.',instructionHash:'new-hash'};
  await f.restart();const tasks=await f.request('/device/tasks',{device});assert.equal(tasks.data.tasks[0].course.version,course.version);assert.equal(tasks.data.tasks[0].course.instructionHash,course.instructionHash);assert.equal(tasks.data.tasks[0].course.instruction,course.instruction);
  assert.equal((await f.request('/runs',{method:'POST',owner,body:{...started.body,requestId:id(),envelope:f.envelope(device)}})).status,409,'a new run must use the current canonical course version');
});

test('static hosting cannot expose the private state directory and configuration rejects repository data storage',async t=>{
  const f=await fixture(t);await f.owner();assert.throws(()=>createServer({dataDir:path.resolve(__dirname,'../harness/private-test')}),/仓库之外/);assert.throws(()=>createServer({dataDir:path.join(f.staticRoot,'private'),staticRoot:f.staticRoot}),/之外|静态网站/);
  assert.equal((await fetch(f.origin+'/../private-state/state.json')).status,404);assert.equal((await fetch(f.origin+'/harness/server/index.cjs')).status,404);
  assert.throws(()=>createServer({dataDir:f.dataDir,origins:['*']}),/Origin/);assert.throws(()=>createServer({dataDir:f.dataDir,origins:['https://example.com/path']}),/通配符/);
});
