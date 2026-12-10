import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {createHash,randomUUID} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import Assets from '../workshop-assets.js';
import {AcademySelfUpdate,unpackUpdate,validateUpdateRelease} from '../harness/plugin/core/self-update.mjs';
const sha=value=>createHash('sha256').update(value).digest('hex');
function kit(){
 const bytes=Buffer.from(JSON.stringify({name:'@qicheng/dsh-academy',version:'0.7.0',engines:{dsh:'0.2.2-rc.5'},scripts:{},dependencies:{}})),header=Buffer.alloc(512);header.write('package/package.json');header.write(bytes.length.toString(8),124);const tgz=gzipSync(Buffer.concat([header,bytes,Buffer.alloc((512-bytes.length%512)%512+1024)])),digest=sha(tgz),pluginFile='qicheng-dsh-academy-0.7.0-dsh-0.2.2-rc.5-offline-'+digest.slice(0,12)+'.tgz',inner={packageName:'@qicheng/dsh-academy',packageVersion:'0.7.0',runtime:'0.2.2-rc.5',offline:true,bytes:tgz.length,sha256:digest,pluginFile},zip=Buffer.from(Assets.zip([{name:'qicheng-academy-offline/release-manifest.json',bytes:Buffer.from(JSON.stringify(inner))},{name:'qicheng-academy-offline/'+pluginFile,bytes:tgz}])),release={schemaVersion:1,pluginVersion:'0.7.0',harnessVersion:'0.2.2-rc.5',file:'qicheng-harness-academy-0.7.0-dsh-0.2.2-rc.5-offline.zip',size:zip.length,sha256:sha(zip)};return {zip,tgz,release,inner,sums:release.sha256+'  '+release.file+'\n'};
}
async function setup(t,{busy=false,result={application:'restart-required',version:'0.7.0'},downloadGate}={}){const directory=await fs.mkdtemp(path.join(os.tmpdir(),'academy-self-update-'));t.after(()=>fs.rm(directory,{recursive:true,force:true}));const f=kit(),requests=[],installs=[],locks=[];let currentBusy=busy,corrupt=false;
 const updater=await new AcademySelfUpdate({directory,installedVersion:'0.6.99',runtime:'0.2.2-rc.5',setLocked:value=>locks.push(value),isBusy:()=>currentBusy,fetchImpl:async(url,options)=>{assert.equal(url.origin,'https://learn.weavcloud.com');assert.equal(options.credentials,'omit');assert.equal(options.redirect,'error');requests.push(url.pathname);if(url.pathname.endsWith('.zip'))await downloadGate;return new Response(url.pathname.endsWith('manifest.json')?JSON.stringify(f.release):url.pathname.endsWith('SHA256SUMS')?f.sums:corrupt?Buffer.from('damaged'):f.zip,{status:200});},install:async(file,expected)=>{assert.deepEqual(await fs.readFile(file),f.tgz);installs.push(expected);return result;}}).initialize();return {...f,directory,updater,requests,installs,locks,setBusy:value=>currentBusy=value,setCorrupt:value=>corrupt=value};}
async function settled(updater){for(let i=0;i<200;i++){const state=await updater.status();if(['restart_required','failed','completed'].includes(state.state)){await updater.whenIdle();return updater.status();}await new Promise(resolve=>setTimeout(resolve,5));}throw Error('Update did not settle');}
test('updater validates exact outer ZIP and inner package identity before installation',()=>{const f=kit();assert.equal(validateUpdateRelease(f.release,f.sums,'0.2.2-rc.5').pluginVersion,'0.7.0');assert.deepEqual(unpackUpdate(f.zip,f.release).tgz,f.tgz);assert.throws(()=>unpackUpdate(Buffer.from('damaged'),f.release));for(const patch of [{file:'other.zip'},{pluginVersion:'https://evil.invalid'},{harnessVersion:'0.2.3'},{sha256:'0'.repeat(64)}])assert.throws(()=>validateUpdateRelease({...f.release,...patch},f.sums,'0.2.2-rc.5'));});
test('a checksum list must identify the selected ZIP exactly once even when one entry matches',()=>{const f=kit();for(const sums of [f.sums+f.sums,f.sums+'0'.repeat(64)+'  '+f.release.file+'\n',f.sums+'0'.repeat(64)+' *'+f.release.file+'\n'])assert.throws(()=>validateUpdateRelease(f.release,sums,'0.2.2-rc.5'),/release_checksum_list/);assert.equal(validateUpdateRelease(f.release,f.sums+'0'.repeat(64)+'  unrelated.zip\n','0.2.2-rc.5').sha256,f.release.sha256);});
test('one request downloads and invokes the official installer once; Host restart is required and later confirmed',async t=>{const f=await setup(t);assert.deepEqual(f.requests,[]);const checked=await f.updater.check();assert.equal(checked.state,'available');const body={requestId:randomUUID(),releaseId:checked.releaseId},accepted=await f.updater.apply(body);assert.equal(accepted.state,'downloading');await f.updater.apply(body);const final=await settled(f.updater);await f.updater.whenIdle();assert.equal(final.state,'restart_required');assert.equal(f.installs.length,1);assert.deepEqual(f.locks,[true]);assert.ok(f.requests.some(p=>p.endsWith('.zip')));
 const statusFile=path.join(f.directory,'status.json'),saved=JSON.parse(await fs.readFile(statusFile));saved.hostPid=-1;await fs.writeFile(statusFile,JSON.stringify(saved));const next=await new AcademySelfUpdate({directory:f.directory,installedVersion:'0.7.0',runtime:'0.2.2-rc.5',install:async()=>{throw Error('must not reinstall');}}).initialize();assert.equal((await next.status()).state,'completed');});
test('busy and unknown-release refusals cannot download or mutate the profile',async t=>{const f=await setup(t,{busy:true});const checked=await f.updater.check();assert.equal((await f.updater.apply({requestId:randomUUID(),releaseId:checked.releaseId})).state,'busy');assert.equal((await f.updater.apply({requestId:randomUUID(),releaseId:'0'.repeat(64)})).state,'failed');assert.equal(f.installs.length,0);assert.equal(f.requests.some(p=>p.endsWith('.zip')),false);assert.deepEqual(f.locks,[]);});
test('corrupt downloads and failed official installation are visible and unlock the updater for retry',async t=>{for(const mode of ['corrupt','install']){const f=await setup(t,{result:{application:'failed'}});if(mode==='corrupt')f.setCorrupt(true);const checked=await f.updater.check();await f.updater.apply({requestId:randomUUID(),releaseId:checked.releaseId});assert.equal((await settled(f.updater)).state,'failed');assert.deepEqual(f.locks,[true,false]);assert.equal(f.installs.length,mode==='corrupt'?0:1);}});
test('a delayed status read from before apply cannot replace the active download state or release course admission',{timeout:5000},async t=>{
 let resumeDownload,resumeRead,startedRead;const downloadGate=new Promise(resolve=>{resumeDownload=resolve;}),readGate=new Promise(resolve=>{resumeRead=resolve;}),readStarted=new Promise(resolve=>{startedRead=resolve;});
 const f=await setup(t,{downloadGate}),checked=await f.updater.check(),statusFile=path.join(f.directory,'status.json'),originalRead=fs.readFile;let hold=true,staleStatus;
 fs.readFile=async function(file,...args){const bytes=await originalRead.call(this,file,...args);if(file===statusFile&&hold){hold=false;startedRead();await readGate;}return bytes;};
 try{
  staleStatus=f.updater.status();await readStarted;
  const accepted=await f.updater.apply({requestId:randomUUID(),releaseId:checked.releaseId});assert.equal(accepted.state,'downloading');assert.equal(f.updater.blocksCourseRequests(),true);
  resumeRead();const resumed=await staleStatus;assert.equal(resumed.state,'downloading','the old available snapshot cannot overwrite a later state transition');assert.equal(f.updater.blocksCourseRequests(),true,'new runs and grants stay blocked while the actual download is pending');assert.equal(f.installs.length,0);
 }finally{resumeRead();fs.readFile=originalRead;await staleStatus?.catch(()=>{});resumeDownload();await settled(f.updater);await f.updater.whenIdle();f.updater.close();}
 assert.equal(f.installs.length,1);
});
test('an initial update status write failure releases the course lock and a later check can retry safely',async t=>{
 const f=await setup(t),checked=await f.updater.check(),originalWrite=fs.writeFile;
 fs.writeFile=async function(file,...args){if(String(file).startsWith(path.join(f.directory,'.status-')))throw Object.assign(Error('Explicit updater ENOSPC fixture'),{code:'ENOSPC'});return originalWrite.call(this,file,...args);};
 try{const refused=await f.updater.apply({requestId:randomUUID(),releaseId:checked.releaseId});assert.equal(refused.state,'failed');assert.equal(f.updater.blocksCourseRequests(),false);assert.deepEqual(f.locks,[true,false]);assert.equal(f.installs.length,0);assert.equal(f.requests.some(name=>name.endsWith('.zip')),false);}finally{fs.writeFile=originalWrite;}
 const retry=await f.updater.check();assert.equal(retry.state,'available');await f.updater.apply({requestId:randomUUID(),releaseId:retry.releaseId});await f.updater.whenIdle();assert.equal((await f.updater.status()).state,'restart_required');assert.equal(f.installs.length,1);
});
test('status during an unfinished initial write preserves the update lock and a concurrent apply cannot install twice',{timeout:5000},async t=>{
 let resumeDownload,resumeWrite,startedWrite;const downloadGate=new Promise(resolve=>{resumeDownload=resolve;}),writeGate=new Promise(resolve=>{resumeWrite=resolve;}),writeStarted=new Promise(resolve=>{startedWrite=resolve;});
 const f=await setup(t,{downloadGate}),checked=await f.updater.check(),originalWrite=fs.writeFile;let hold=true,applying;
 fs.writeFile=async function(file,...args){if(String(file).startsWith(path.join(f.directory,'.status-'))&&hold){hold=false;startedWrite();await writeGate;}return originalWrite.call(this,file,...args);};
 try{
  applying=f.updater.apply({requestId:randomUUID(),releaseId:checked.releaseId});await writeStarted;
  assert.equal((await f.updater.status()).state,'downloading','the previous available file cannot override the transition being persisted');assert.equal(f.updater.blocksCourseRequests(),true);
  const duplicate=await f.updater.apply({requestId:randomUUID(),releaseId:checked.releaseId});assert.equal(duplicate.state,'downloading');assert.equal(f.installs.length,0);
 }finally{resumeWrite();fs.writeFile=originalWrite;await applying?.catch(()=>{});resumeDownload();await f.updater.whenIdle();f.updater.close();}
 assert.equal(f.installs.length,1);
});
