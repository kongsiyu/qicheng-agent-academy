import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {EventEmitter} from 'node:events';
import {randomUUID} from 'node:crypto';
import {createDesktopRestarter,resolveDesktopRestartTarget} from '../harness/plugin/core/restart.mjs';
import Helper from '../harness/plugin/core/restart-helper.cjs';

async function fixture(t){const directory=await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(),'academy-restart-'))),appPath=path.join(directory,'DeepSeek Harness.app'),executable=path.join(appPath,'Contents/MacOS/DeepSeek Harness');await fs.mkdir(path.dirname(executable),{recursive:true});await fs.writeFile(executable,'EXPLICIT_EXECUTABLE_IDENTITY_FIXTURE');t.after(()=>fs.rm(directory,{recursive:true,force:true}));const main={pid:1201,ppid:1,startedAt:'Thu Dec 10 08:18:28 2026',executable},host={pid:1202,ppid:1201,startedAt:'Thu Dec 10 08:18:35 2026',executable},inspect=async pid=>pid===main.pid?main:pid===host.pid?host:null,bundle=async()=>({bundleId:'com.deepseek.dsh',executable:'DeepSeek Harness'}),dependencies={platform:'darwin',execPath:executable,pid:host.pid,ppid:main.pid,inspectProcess:inspect,inspectBundle:bundle};return {directory,appPath,executable,main,host,dependencies};}
async function job(t){const f=await fixture(t),requestId=randomUUID(),targetVersion='0.8.0',jobDirectory=path.join(f.directory,'restart',requestId),file=path.join(jobDirectory,'restart-job.json'),value={schemaVersion:1,requestId,targetVersion,createdAt:new Date().toISOString(),appPath:f.appPath,executable:f.executable,bundleId:'com.deepseek.dsh',main:f.main,host:f.host};await fs.mkdir(jobDirectory,{recursive:true});await fs.writeFile(file,JSON.stringify(value));return {...f,file,value};}

test('discovery identifies only the exact packaged Mac Host and its actual parent app, without exposing commands to callers',async t=>{
 const f=await fixture(t),target=await resolveDesktopRestartTarget(f.dependencies);assert.equal(target.appPath,f.appPath);assert.equal(target.main.pid,f.main.pid);
 assert.equal(await resolveDesktopRestartTarget({...f.dependencies,platform:'win32'}),null);assert.equal(await resolveDesktopRestartTarget({...f.dependencies,platform:'linux'}),null);assert.equal(await resolveDesktopRestartTarget({...f.dependencies,execPath:process.execPath}),null);
 assert.equal(await resolveDesktopRestartTarget({...f.dependencies,inspectBundle:async()=>({bundleId:'unrelated.app',executable:'DeepSeek Harness'})}),null);
 assert.equal(await resolveDesktopRestartTarget({...f.dependencies,inspectProcess:async pid=>pid===f.main.pid?{...f.main,executable:'/different/app'}:f.host}),null);
 assert.equal(await resolveDesktopRestartTarget({...f.dependencies,inspectProcess:async pid=>pid===f.main.pid?f.main:{...f.host,ppid:999}}),null);
});
test('restart validates update identity, checks work again, and schedules a detached builtin-only helper after returning',async t=>{
 const f=await fixture(t),callbacks=[],spawns=[];let busy=false;
 const restarter=await createDesktopRestarter({directory:f.directory,isBusy:()=>busy},{...f.dependencies,schedule:callback=>callbacks.push(callback),spawn:(...args)=>{spawns.push(args);const child=new EventEmitter();child.unref=()=>{child.unreferenced=true;};return child;}}).initialize();assert.equal(restarter.capability().restartAvailable,true);assert.equal('appPath' in restarter.capability(),false);
 busy=true;await assert.rejects(()=>restarter.restart({requestId:randomUUID(),targetVersion:'0.8.0'}),/restart_busy/);busy=false;
 for(const extra of [{command:'open app'},{appPath:'/arbitrary'},{url:'https://invalid.example'},{mainPid:1}])await assert.rejects(()=>restarter.restart({requestId:randomUUID(),targetVersion:'0.8.0',...extra}),/restart_identity/);
 const request={requestId:randomUUID(),targetVersion:'0.8.0'};await restarter.restart(request);assert.equal(spawns.length,0,'scheduling cannot quit the app inside the initiating request');assert.equal(callbacks.length,1);await restarter.restart(request);assert.equal(callbacks.length,1,'same restart identity is idempotent');callbacks[0]();assert.equal(spawns.length,1);
 const [command,args,options]=spawns[0];assert.equal(command,f.executable);assert.equal(options.detached,true);assert.equal(options.stdio,'ignore');assert.equal(options.env.ELECTRON_RUN_AS_NODE,'1');assert.equal(options.env.NODE_OPTIONS,undefined);assert.equal(options.shell,undefined);assert.equal(args.length,2);assert.ok(args.every(value=>value.startsWith(f.directory)));const saved=JSON.parse(await fs.readFile(args[1],'utf8'));assert.equal(saved.main.pid,f.main.pid);assert.equal(saved.host.pid,f.host.pid);assert.equal(saved.targetVersion,'0.8.0');assert.equal((await fs.stat(args[1])).mode&0o777,0o600);
});
test('changed PID identity blocks scheduling and unsupported platforms never advertise automatic restart',async t=>{
 const f=await fixture(t);let changed=false;const restarter=await createDesktopRestarter({directory:f.directory},{...f.dependencies,inspectProcess:async pid=>pid===f.main.pid?{...f.main,...(changed?{startedAt:'different lifetime'}:{})}:f.host}).initialize();changed=true;await assert.rejects(()=>restarter.restart({requestId:randomUUID(),targetVersion:'0.8.0'}),/restart_identity_changed/);
 const windows=await createDesktopRestarter({directory:path.join(f.directory,'windows')},{platform:'win32'}).initialize();assert.equal(windows.capability().restartAvailable,false);await assert.rejects(()=>windows.restart({requestId:randomUUID(),targetVersion:'0.8.0'}),/restart_unavailable/);
});
test('a failed helper allows a new explicit restart in the same Host only after a bounded matching failure record',async t=>{
 const f=await fixture(t),callbacks=[],spawns=[],restarter=await createDesktopRestarter({directory:f.directory},{...f.dependencies,schedule:callback=>callbacks.push(callback),spawn:(...args)=>{spawns.push(args);const child=new EventEmitter();child.unref=()=>{};return child;}}).initialize(),first={requestId:randomUUID(),targetVersion:'0.8.0'};
 await restarter.restart(first);callbacks[0]();assert.equal(spawns.length,1);const file=path.join(f.directory,'restart-error.json'),failure={schemaVersion:1,...first,code:'restart_quit_failed',message:'Explicit permission refusal fixture'};
 await fs.writeFile(file,JSON.stringify({...failure,requestId:randomUUID()}));await assert.rejects(()=>restarter.restart({requestId:randomUUID(),targetVersion:'0.8.0'}),/restart_in_progress/);
 await fs.writeFile(file,JSON.stringify({...failure,targetVersion:'0.9.0'}));await assert.rejects(()=>restarter.restart({requestId:randomUUID(),targetVersion:'0.8.0'}),/restart_in_progress/);
 await fs.writeFile(file,JSON.stringify({...failure,message:'x'.repeat(8192)}));await assert.rejects(()=>restarter.restart({requestId:randomUUID(),targetVersion:'0.8.0'}),/restart_in_progress/);
 await fs.writeFile(file+'.real',JSON.stringify(failure));await fs.rm(file);await fs.symlink(file+'.real',file);await assert.rejects(()=>restarter.restart({requestId:randomUUID(),targetVersion:'0.8.0'}),/restart_in_progress/);await fs.rm(file);
 await fs.writeFile(file,JSON.stringify(failure));assert.equal(callbacks.length,1,'failure alone never schedules an automatic retry');const second={requestId:randomUUID(),targetVersion:'0.8.0'};await restarter.restart(second);assert.equal(callbacks.length,2);callbacks[1]();assert.equal(spawns.length,2,'a new explicit action really starts another detached helper');assert.equal(JSON.parse(await fs.readFile(spawns[1][1][1],'utf8')).requestId,second.requestId);await assert.rejects(fs.stat(file),{code:'ENOENT'});
});
test('helper sends normal Quit, waits for both owned processes, then opens the exact original app with Node mode removed',async t=>{
 const f=await job(t),commands=[];let quit=false,clock=0,afterQuitChecks=0;
 const dependencies={...f.dependencies,now:()=>clock,wait:async ms=>{clock+=ms;},inspectProcess:async pid=>{if(!quit)return f.dependencies.inspectProcess(pid);afterQuitChecks++;return afterQuitChecks>4?null:f.dependencies.inspectProcess(pid);},execute:async(command,args,options)=>{commands.push({command,args,options});if(command==='/usr/bin/osascript')quit=true;else assert.ok(afterQuitChecks>4,'opening waits for Host and main exit');}};
 assert.deepEqual(await Helper.runRestartJob(f.file,dependencies),{state:'launch_requested'});assert.deepEqual(commands.map(value=>value.command),['/usr/bin/osascript','/usr/bin/open']);assert.equal(commands[0].args.at(-1),f.appPath);assert.deepEqual(commands[1].args,['-a',f.appPath]);assert.equal(commands[1].options.env.ELECTRON_RUN_AS_NODE,undefined);assert.equal(commands[1].options.env.NODE_OPTIONS,undefined);assert.ok(commands.every(value=>value.options.shell===undefined));assert.equal(JSON.parse(await fs.readFile(path.join(f.directory,'restart-result.json'))).state,'launch_requested');
});
test('helper never forces termination or reopens when normal Quit times out or a PID belongs to another lifetime',async t=>{
 for(const mode of ['timeout','reused-pid','quit-denied']){
  const f=await job(t),commands=[];let quit=false,clock=0;
  const dependencies={...f.dependencies,quitTimeoutMs:500,now:()=>clock,wait:async ms=>{clock+=ms;},inspectProcess:async pid=>{const actual=await f.dependencies.inspectProcess(pid);return quit&&mode==='reused-pid'&&pid===f.main.pid?{...actual,startedAt:'a different process lifetime'}:actual;},execute:async(command,args)=>{commands.push({command,args});quit=true;if(mode==='quit-denied')throw Error('EXPLICIT_OS_PERMISSION_DENIAL');}};
  await assert.rejects(()=>Helper.runRestartJob(f.file,dependencies),error=>['restart_quit_timeout','restart_identity_changed','restart_quit_failed'].includes(error.code));assert.deepEqual(commands.map(value=>value.command),['/usr/bin/osascript']);const failure=JSON.parse(await fs.readFile(path.join(f.directory,'restart-error.json')));assert.equal(failure.requestId,f.value.requestId);assert.equal(failure.targetVersion,'0.8.0');assert.equal(JSON.stringify(failure).includes('EXPLICIT_OS_PERMISSION_DENIAL'),false);
 }
});
test('helper rejects client-supplied commands, mismatched application identities and symlinked jobs before sending Quit',async t=>{
 const f=await job(t);await fs.writeFile(f.file,JSON.stringify({...f.value,command:'/arbitrary/command'}));let calls=0;await assert.rejects(()=>Helper.runRestartJob(f.file,{...f.dependencies,execute:async()=>{calls++;}}),error=>error.code==='restart_invalid_job');assert.equal(calls,0);
 await fs.writeFile(f.file,JSON.stringify(f.value));await assert.rejects(()=>Helper.runRestartJob(f.file,{...f.dependencies,inspectBundle:async()=>({bundleId:'unrelated.app',executable:'DeepSeek Harness'}),execute:async()=>{calls++;}}),error=>error.code==='restart_identity_changed');assert.equal(calls,0);
 await fs.rename(f.file,f.file+'.real');await fs.symlink(f.file+'.real',f.file);await assert.rejects(()=>Helper.runRestartJob(f.file,{...f.dependencies,execute:async()=>{calls++;}}),error=>error.code==='restart_invalid_job');assert.equal(calls,0);
});
test('process parser retains command paths with spaces and stable start identities',()=>{
 assert.deepEqual(Helper.parseProcess(' 1844 935 Thu Dec 10 08:18:35 2026 /Users/a/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness\n'),{pid:1844,ppid:935,startedAt:'Thu Dec 10 08:18:35 2026',executable:'/Users/a/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness'});assert.equal(Helper.parseProcess('unrecognized process output'),null);
});
