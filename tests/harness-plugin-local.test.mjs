/* Actual in-process loopback service/crypto/files, no DSH context substitute. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import syncFS from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {createRequire} from 'node:module';
import {randomUUID,createHash} from 'node:crypto';
import {startLocalBridge,exactOrigins,DEFAULT_WEB_ORIGINS} from '../harness/plugin/core/local-bridge.mjs';
import {DeviceState} from '../harness/plugin/core/state.mjs';
import Crypto from '../harness-crypto.js';
import Courses from '../harness-course.js';
const require=createRequire(import.meta.url),{createServer}=require('../harness/server/index.cjs');
const {createStore}=require('../harness/server/store.cjs');
const origin='https://learn.weavcloud.com';
const options=root=>({stateRoot:root,port:0,origins:[origin],cryptoAPI:Crypto,getCourse:Courses.getCourse,listCourses:Courses.listCourses,createServer});

test('local bridge owns a new identity and archive namespace without changing the old remote device',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'academy-local-plugin-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const remote=await new DeviceState(root).load(Crypto);await remote.pair({deviceId:'old-remote-device',deviceToken:'old-device-token'},'https://old.example.invalid');const before=await fs.readFile(path.join(root,'device.json'),'utf8');
  let bridge=await startLocalBridge(options(root));t.after(()=>bridge?.close());assert.match(bridge.baseURL,/^http:\/\/127\.0\.0\.1:\d+$/);const response=await fetch(bridge.baseURL+'/academy/v1/bootstrap',{headers:{Origin:origin}}),boot=await response.json();assert.equal(response.status,200);assert.equal(response.headers.has('set-cookie'),false);assert.equal(boot.mode,'local');assert.equal(boot.devices[0].status,'confirmed');assert.equal(boot.devices[0].id,bridge.identity.publicIdentity().deviceId);assert.equal(await fs.readFile(path.join(root,'device.json'),'utf8'),before);
  const headers={Origin:origin,'X-Academy-Bridge':boot.bridgeToken};assert.equal((await fetch(bridge.baseURL+'/academy/v1/runs',{headers})).status,200);assert.equal((await fetch(bridge.baseURL+'/academy/v1/runs',{headers:{Origin:'https://other.example.invalid','X-Academy-Bridge':boot.bridgeToken}})).status,403);
  const localFile=path.join(root,'local/identity/device.json');if(process.platform!=='win32'){assert.equal((await fs.stat(localFile)).mode&0o777,0o600);assert.equal((await fs.stat(path.dirname(localFile))).mode&0o777,0o700);}else t.diagnostic('Native Windows reports state mode '+((await fs.stat(localFile)).mode&0o777).toString(8)+'; POSIX permission bits do not describe NTFS ACLs.');const localDisk=await fs.readFile(localFile,'utf8');assert.equal(localDisk.includes('old-device-token'),false);const identity=bridge.identity.publicIdentity();await bridge.close();bridge=null;
  bridge=await startLocalBridge(options(root));const after=await (await fetch(bridge.baseURL+'/academy/v1/bootstrap',{headers:{Origin:origin}})).json();assert.deepEqual(bridge.identity.publicIdentity(),identity);assert.equal(after.bridgeId,boot.bridgeId);assert.equal(after.devices[0].id,boot.devices[0].id);assert.equal(await fs.readFile(path.join(root,'device.json'),'utf8'),before);
});

test('port collision fails visibly without probing, joining, stopping or silently replacing the other process',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'academy-local-collision-'));let requests=0;const other=http.createServer((_req,res)=>{requests++;res.end('other process');});await new Promise(r=>other.listen(0,'127.0.0.1',r));t.after(async()=>{await new Promise(r=>other.close(r));await fs.rm(root,{recursive:true,force:true});});const port=other.address().port;
  await assert.rejects(startLocalBridge({...options(root),port}),error=>error.code==='EADDRINUSE'&&error.message.includes(String(port))&&error.message.includes('没有连接'));assert.equal(requests,0);assert.equal(other.listening,true);const response=await fetch('http://127.0.0.1:'+port);assert.equal(await response.text(),'other process');assert.equal(requests,1);
});

test('local bridge reports the supplied plugin release after restart while retaining its existing identity',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'academy-local-version-'));let bridge;
  t.after(async()=>{await bridge?.close();await fs.rm(root,{recursive:true,force:true});});
  const read=async()=>{const response=await fetch(bridge.baseURL+'/academy/v1/bootstrap',{headers:{Origin:origin}});assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store');return response.json();};
  bridge=await startLocalBridge({...options(root),pluginVersion:'0.2.1',harnessVersion:'0.2.2-rc.5'});
  const before=await read();assert.equal(before.pluginVersion,'0.2.1');assert.equal(before.harnessVersion,'0.2.2-rc.5');
  await bridge.close();bridge=null;
  bridge=await startLocalBridge({...options(root),pluginVersion:'0.3.0',harnessVersion:'0.2.2-rc.5'});
  const after=await read();assert.equal(after.pluginVersion,'0.3.0');assert.equal(after.harnessVersion,'0.2.2-rc.5');assert.equal(after.bridgeId,before.bridgeId);assert.equal(after.devices[0].id,before.devices[0].id);
});

test('local bridge rejects wildcard and malformed browser origins before opening a listener',()=>{
  for(const values of [[],['*'],['https://*.example.com'],['https://learn.weavcloud.com/'],['https://name:secret@learn.weavcloud.com'],['file:///tmp/course']])assert.throws(()=>exactOrigins(values));assert.deepEqual(exactOrigins([origin,origin]),[origin]);
});

test('default bridge accepts both exact 8840 development origins while adjacent ports remain untrusted',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'academy-local-origin-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));const bridge=await startLocalBridge({...options(root),origins:DEFAULT_WEB_ORIGINS});t.after(()=>bridge.close());
  for(const value of ['http://127.0.0.1:8840','http://localhost:8840'])assert.equal((await fetch(bridge.baseURL+'/academy/v1/bootstrap',{headers:{Origin:value}})).status,200);
  for(const value of ['http://127.0.0.1:8841','http://localhost:8841','http://127.0.0.1:8840.evil.invalid'])assert.equal((await fetch(bridge.baseURL+'/academy/v1/bootstrap',{headers:{Origin:value}})).status,403);
});

test('local bridge cold start and persisted restart retain the course mapping and downloadable archive',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'academy-local-restart-'));let bridge;
  t.after(async()=>{await bridge?.close();await fs.rm(root,{recursive:true,force:true});});
  bridge=await startLocalBridge(options(root));
  const course=Courses.getCourse('personal-site-delivery'),identity=bridge.identity.publicIdentity(),runId=randomUUID();
  async function request(route,{body,token,actor=false}={}){
    const response=await fetch(bridge.baseURL+'/academy/v1'+route,{method:body?'POST':'GET',headers:{...(actor?{Authorization:'Bearer '+bridge.identity.credential()}:{Origin:origin,...(token?{'X-Academy-Bridge':token}:{})}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
    assert.equal(response.status,200,await response.clone().text());return response;
  }
  const boot=await (await request('/bootstrap')).json();
  const envelope=await Crypto.encryptAuthorization({baseUrl:'https://synthetic.invalid/v1',model:'explicit-restart-fixture',key:'SYNTHETIC_RESTART_FIXTURE_KEY',protocol:'openai-completions'},identity.publicKeyJwk,{protocol:'qicheng-harness/1',runId,courseId:course.id,courseVersion:course.version,deviceId:identity.deviceId,grantId:randomUUID(),expiresAt:new Date(Date.now()+3600000).toISOString(),fingerprint:identity.fingerprint});
  const created=await (await request('/runs',{token:boot.bridgeToken,body:{requestId:randomUUID(),courseId:course.id,courseVersion:course.version,deviceId:identity.deviceId,goal:'明确的跨平台重启回归测试；不代表运行了Harness或公开部署。',materials:[],envelope}})).json();
  assert.equal(created.run.id,runId);
  const mapping=await bridge.identity.ensureRun(created.run);await bridge.identity.update(runId,{started:true,workspaceRef:'explicit-restart-fixture-workspace'});
  const claim=await (await request('/runs/'+runId+'/claim',{actor:true,body:{claimId:mapping.claimId}})).json();
  await request('/runs/'+runId+'/progress',{actor:true,body:{leaseToken:claim.leaseToken,eventId:randomUUID(),status:'running',sessionId:mapping.sessionId,workspaceRef:'explicit-restart-fixture-workspace'}});
  const bytes=Buffer.from('<!doctype html><h1>重启后仍能下载的实际归档字节</h1>'),digest=createHash('sha256').update(bytes).digest('hex');
  const submission=await (await request('/runs/'+runId+'/submissions',{actor:true,body:{leaseToken:claim.leaseToken,submissionId:randomUUID(),sessionId:mapping.sessionId,courseVersion:course.version,status:'awaiting_review',summary:'实际HTTP归档，不是Harness执行或验收证明。',checks:[],artifacts:[{path:'project/index.html',mime:'text/html',sha256:digest,base64:bytes.toString('base64')}]}})).json();
  const identityBytes=await fs.readFile(path.join(root,'local/identity/device.json'),'utf8');
  assert.equal(identityBytes.includes('SYNTHETIC_RESTART_FIXTURE_KEY'),false);
  await bridge.close();bridge=null;
  bridge=await startLocalBridge(options(root));
  const after=await (await request('/bootstrap')).json();assert.equal(after.bridgeId,boot.bridgeId);assert.deepEqual(bridge.identity.publicIdentity(),identity);assert.deepEqual(bridge.identity.mapping(runId),{...mapping,started:true,workspaceRef:'explicit-restart-fixture-workspace'});
  assert.equal(await fs.readFile(path.join(root,'local/identity/device.json'),'utf8'),identityBytes,'restart must not replace the identity or stored course mapping');
  const retained=await (await request('/runs/'+runId,{token:after.bridgeToken})).json();assert.equal(retained.run.sessionId,mapping.sessionId);assert.equal(retained.result.id,submission.result.id);
  const download=await request(retained.result.artifacts[0].url.slice('/academy/v1'.length),{token:after.bridgeToken});assert.deepEqual(Buffer.from(await download.arrayBuffer()),bytes);
});

test('device state rejects a symbolic directory on every supported platform',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'academy-state-symlink-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));const actual=path.join(root,'actual'),linked=path.join(root,'linked');await fs.mkdir(actual);await fs.symlink(actual,linked,process.platform==='win32'?'junction':'dir');
  await assert.rejects(new DeviceState(linked).load(Crypto),/目录无效/);assert.deepEqual(await fs.readdir(actual),[],'invalid state path cannot write through the link');
});

test('device state still rejects group-readable identity files on POSIX',{skip:process.platform==='win32'},async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'academy-state-permissions-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));await new DeviceState(root).load(Crypto);const file=path.join(root,'device.json'),before=await fs.readFile(file,'utf8');await fs.chmod(file,0o644);await assert.rejects(new DeviceState(root).load(Crypto),/0600/);assert.equal(await fs.readFile(file,'utf8'),before);
});

test('private archive uses native canonical paths and rejects linked archive directories',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'academy-archive-native-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const input=path.join(root,'MixedCaseStore'),store=createStore(input),bytes=Buffer.from('actual native archive bytes');
  const archived=await store.archive(randomUUID(),[{path:'project/index.html',mime:'text/html',sha256:createHash('sha256').update(bytes).digest('hex'),bytes}]);
  assert.equal(store.directory,await fs.realpath(input),'store root and archive reads must use the same native path canonicalization');
  assert.deepEqual(await store.bytes(archived.entries[0].storage),bytes);
  if(process.platform==='win32')t.diagnostic('Windows legacy/native root spelling equal: '+(syncFS.realpathSync(input)===await fs.realpath(input)));
  const outside=path.join(root,'outside');await fs.mkdir(outside);await fs.writeFile(path.join(outside,'artifact'),bytes);
  await fs.symlink(outside,path.join(store.directory,'results','linked'),process.platform==='win32'?'junction':'dir');
  await assert.rejects(store.bytes(path.join('results','linked','artifact')),/路径无效/,'canonicalization must not permit reading through an archive junction or symbolic link');
});
