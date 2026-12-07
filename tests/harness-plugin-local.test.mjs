/* Actual in-process loopback service/crypto/files, no DSH context substitute. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {createRequire} from 'node:module';
import {startLocalBridge,exactOrigins,DEFAULT_WEB_ORIGINS} from '../harness/plugin/core/local-bridge.mjs';
import {DeviceState} from '../harness/plugin/core/state.mjs';
import Crypto from '../harness-crypto.js';
import Courses from '../harness-course.js';
const require=createRequire(import.meta.url),{createServer}=require('../harness/server/index.cjs');
const origin='https://learn.weavcloud.com';
const options=root=>({stateRoot:root,port:0,origins:[origin],cryptoAPI:Crypto,getCourse:Courses.getCourse,listCourses:Courses.listCourses,createServer});

test('local bridge owns a new identity and archive namespace without changing the old remote device',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'academy-local-plugin-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const remote=await new DeviceState(root).load(Crypto);await remote.pair({deviceId:'old-remote-device',deviceToken:'old-device-token'},'https://old.example.invalid');const before=await fs.readFile(path.join(root,'device.json'),'utf8');
  let bridge=await startLocalBridge(options(root));t.after(()=>bridge?.close());assert.match(bridge.baseURL,/^http:\/\/127\.0\.0\.1:\d+$/);const response=await fetch(bridge.baseURL+'/academy/v1/bootstrap',{headers:{Origin:origin}}),boot=await response.json();assert.equal(response.status,200);assert.equal(response.headers.has('set-cookie'),false);assert.equal(boot.mode,'local');assert.equal(boot.devices[0].status,'confirmed');assert.equal(boot.devices[0].id,bridge.identity.publicIdentity().deviceId);assert.equal(await fs.readFile(path.join(root,'device.json'),'utf8'),before);
  const headers={Origin:origin,'X-Academy-Bridge':boot.bridgeToken};assert.equal((await fetch(bridge.baseURL+'/academy/v1/runs',{headers})).status,200);assert.equal((await fetch(bridge.baseURL+'/academy/v1/runs',{headers:{Origin:'https://other.example.invalid','X-Academy-Bridge':boot.bridgeToken}})).status,403);
  const localFile=path.join(root,'local/identity/device.json');assert.equal((await fs.stat(localFile)).mode&0o777,0o600);assert.equal((await fs.stat(path.dirname(localFile))).mode&0o777,0o700);const localDisk=await fs.readFile(localFile,'utf8');assert.equal(localDisk.includes('old-device-token'),false);const identity=bridge.identity.publicIdentity();await bridge.close();bridge=null;
  bridge=await startLocalBridge(options(root));const after=await (await fetch(bridge.baseURL+'/academy/v1/bootstrap',{headers:{Origin:origin}})).json();assert.deepEqual(bridge.identity.publicIdentity(),identity);assert.equal(after.bridgeId,boot.bridgeId);assert.equal(after.devices[0].id,boot.devices[0].id);assert.equal(await fs.readFile(path.join(root,'device.json'),'utf8'),before);
});

test('port collision fails visibly without probing, joining, stopping or silently replacing the other process',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'academy-local-collision-'));let requests=0;const other=http.createServer((_req,res)=>{requests++;res.end('other process');});await new Promise(r=>other.listen(0,'127.0.0.1',r));t.after(async()=>{await new Promise(r=>other.close(r));await fs.rm(root,{recursive:true,force:true});});const port=other.address().port;
  await assert.rejects(startLocalBridge({...options(root),port}),error=>error.code==='EADDRINUSE'&&error.message.includes(String(port))&&error.message.includes('没有连接'));assert.equal(requests,0);assert.equal(other.listening,true);const response=await fetch('http://127.0.0.1:'+port);assert.equal(await response.text(),'other process');assert.equal(requests,1);
});

test('local bridge rejects wildcard and malformed browser origins before opening a listener',()=>{
  for(const values of [[],['*'],['https://*.example.com'],['https://learn.weavcloud.com/'],['https://name:secret@learn.weavcloud.com'],['file:///tmp/course']])assert.throws(()=>exactOrigins(values));assert.deepEqual(exactOrigins([origin,origin]),[origin]);
});

test('default bridge accepts both exact 8840 development origins while adjacent ports remain untrusted',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'academy-local-origin-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));const bridge=await startLocalBridge({...options(root),origins:DEFAULT_WEB_ORIGINS});t.after(()=>bridge.close());
  for(const value of ['http://127.0.0.1:8840','http://localhost:8840'])assert.equal((await fetch(bridge.baseURL+'/academy/v1/bootstrap',{headers:{Origin:value}})).status,200);
  for(const value of ['http://127.0.0.1:8841','http://localhost:8841','http://127.0.0.1:8840.evil.invalid'])assert.equal((await fetch(bridge.baseURL+'/academy/v1/bootstrap',{headers:{Origin:value}})).status,403);
});
