/* Opt-in, real official CLI/Host upgrade. The full Web and download pages use
 * actual HTTP and the release ZIP; only DOM APIs use jsdom/fake-indexeddb.
 * No course task or model request is created, and no real profile is opened. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {createHash,webcrypto} from 'node:crypto';

const runtime=process.env.QICHENG_DSH_RUNTIME,node=process.env.QICHENG_DSH_NODE||process.execPath;
const installedRuntimeVersion=runtime?JSON.parse(await fs.readFile(path.join(runtime,'node_modules/@deepseek-ai/dsh/package.json'),'utf8')).version:undefined;
const oldArchive=process.env.QICHENG_DSH_UPDATE_OLD_PACKAGE,newArchive=process.env.QICHENG_DSH_UPDATE_NEW_PACKAGE,releaseZip=process.env.QICHENG_DSH_UPDATE_ZIP,deps=process.env.QICHENG_TEST_DEPS_ROOT;
const evidenceDirectory=process.env.QICHENG_DSH_UPDATE_EVIDENCE_DIR,gate=process.env.QICHENG_DSH_UPDATE_GATE;
const repo=path.resolve(import.meta.dirname,'..'),sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const missing=[['QICHENG_DSH_RUNTIME',runtime],['QICHENG_DSH_UPDATE_OLD_PACKAGE',oldArchive],['QICHENG_DSH_UPDATE_NEW_PACKAGE',newArchive],['QICHENG_DSH_UPDATE_ZIP',releaseZip],['QICHENG_TEST_DEPS_ROOT',deps]].filter(([,value])=>!value).map(([name])=>name);
async function until(check,label,timeout=90000){const began=Date.now();while(Date.now()-began<timeout){const value=await check();if(value)return value;await new Promise(resolve=>setTimeout(resolve,50));}throw Error('Official update runtime timeout: '+label);}
function execute(command,args,options){return new Promise((resolve,reject)=>{const child=spawn(command,args,options);let output='';child.stdout?.on('data',value=>output+=value);child.stderr?.on('data',value=>output+=value);child.once('error',reject);child.once('exit',code=>code===0?resolve(output):reject(Error('Official CLI exited '+code+': '+output.slice(-4000))));});}
async function listen(server){await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});return 'http://127.0.0.1:'+server.address().port;}

test('real old Host is rejected safely, downloads update without connecting, and same-profile offline CLI upgrade preserves identity and work',{
 skip:missing.length?'Opt-in actual Host verification requires '+missing.join(', '):false,
 timeout:gate?1200000:300000,
},async t=>{
 const require=createRequire(import.meta.url),{JSDOM,VirtualConsole}=require(path.join(deps,'node_modules/jsdom')),IDB=require(path.join(deps,'node_modules/fake-indexeddb'));
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'academy-real-upgrade-')),home=path.join(directory,'home'),stateRoot=path.join(directory,'academy-state'),workspaces=path.join(directory,'workspaces');
 const dsh=path.join(runtime,'node_modules/@deepseek-ai/dsh/lib/bin.js'),installed=path.join(home,'profiles/web/node_modules/@qicheng/dsh-academy'),profileFile=path.join(home,'profiles/web/package.json'),overlay=path.join(directory,'overlay.yml');
 const modelKey='qicheng.tutor.model.v1',secret='EXPLICIT_UPDATE_TEST_SENTINEL_NOT_A_REAL_KEY',course='rental-home-setup',goal='升级前保留的租房目标：本机升级练习，不启动课程或咨询。';
 const records={'qicheng.agent-academy.v1':'{"fixture":"KEEP_EXISTING_LEARNING_BYTES"}',[modelKey]:JSON.stringify({baseUrl:'https://never-requested-update-model.invalid/v1',model:'gpt-6-luna',models:[{model:'gpt-6-luna',reasoningEffort:'high',contextWindow:262144,maxTokens:8192}]})};
 const webRequests=[],siteRequests=[],errors=[],windows=[],installLogs=[],hostLogs=[];let host,hostURL,cookie,hostLog='',bridge='',phase='old',downloadReady;
 const release=JSON.parse(await fs.readFile(path.join(repo,'downloads/manifest.json'),'utf8')),zip=await fs.readFile(releaseZip);
 assert.equal(sha(zip),release.sha256,'the actual ZIP must match this Web release');assert.equal(zip.length,release.size);
 const site=http.createServer(async(request,response)=>{
  try{
   const pathname=new URL(request.url,'http://local').pathname;siteRequests.push({phase,path:pathname,method:request.method});
   if(pathname==='/downloads/'+release.file){response.setHeader('Content-Type','application/zip');response.setHeader('Content-Length',zip.length);response.end(request.method==='HEAD'?undefined:zip);return;}
   const relative=pathname==='/'?'index.html':pathname==='/downloads/'?'downloads/index.html':decodeURIComponent(pathname.slice(1)),file=path.resolve(repo,relative);
   if(!file.startsWith(repo+path.sep)){response.statusCode=403;response.end();return;}
   let bytes=await fs.readFile(file);if(relative==='index.html')bytes=Buffer.from(bytes.toString().replace('<head>','<head><script>window.QICHENG_ACADEMY_SERVICE='+JSON.stringify(bridge||'http://127.0.0.1:9')+';</script>'));
   response.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':file.endsWith('.html')?'text/html':file.endsWith('.json')?'application/json':'application/octet-stream');response.end(bytes);
  }catch{response.statusCode=404;response.end('Not found');}
 }),siteOrigin=await listen(site);
 for(const name of ['store','cache','config'])await fs.mkdir(path.join(directory,name));
 const env={...process.env,DSH_HOME:home,DSH_TELEMETRY_MODE:'DISABLED',npm_config_store_dir:path.join(directory,'store'),npm_config_cache:path.join(directory,'cache'),XDG_CACHE_HOME:path.join(directory,'cache'),XDG_CONFIG_HOME:path.join(directory,'config'),npm_config_registry:'http://127.0.0.1:9',npm_config_offline:'true',npm_config_auto_install_peers:'false'};delete env.QICHENG_BROWSER_EXECUTABLE;
 const install=async archive=>{installLogs.push(await execute(node,[dsh,'plugin','--profile','web','add',archive,'--offline','--ignore-scripts','--config.auto-install-peers=false','--registry=http://127.0.0.1:9'],{cwd:runtime,env}));};
 const patch=port=>'- id: qicheng-academy\n  config:\n    localPort: '+port+'\n    allowedWebOrigins:\n      - '+siteOrigin+'\n    stateDirectory: '+stateRoot+'\n    workspaceRoot: '+workspaces+'\n    pollIntervalMs: 1000\n';
 async function stopHost(){if(host&&host.exitCode===null){host.kill('SIGINT');await Promise.race([new Promise(resolve=>host.once('exit',resolve)),new Promise(resolve=>setTimeout(resolve,5000))]);if(host.exitCode===null){host.kill('SIGKILL');await new Promise(resolve=>host.once('exit',resolve));}}if(hostLog){hostLogs.push({phase,log:hostLog});hostLog='';}}
 async function startHost(){hostLog='';host=spawn(node,['--expose-internals',dsh,'--profile','web','--patch',overlay,'--port','0','--no-open'],{cwd:runtime,env});host.stdout.on('data',value=>hostLog+=value);host.stderr.on('data',value=>hostLog+=value);const launch=await until(()=>{if(host.exitCode!==null)throw Error(hostLog.slice(-4000));return hostLog.match(/dsh web: (http:\/\/127\.0\.0\.1:\d+\/\?token=[^\s]+)/)?.[1];},phase+' official Host launch');hostURL=new URL(launch).origin;cookie=(await fetch(launch,{redirect:'manual'})).headers.get('set-cookie').split(';')[0];const state=await (await fetch(hostURL+'/api/qicheng-academy',{headers:{Cookie:cookie}})).json();assert.equal(state.error,'');return state;}
 const bootstrap=async()=>{const response=await fetch(bridge+'/academy/v1/bootstrap',{headers:{Origin:siteOrigin}});assert.equal(response.status,200);return response.json();};
 const indexedDB=new IDB.IDBFactory(),consoleFor=()=>{const virtualConsole=new VirtualConsole();virtualConsole.on('jsdomError',error=>{if(!/navigation|scroll/i.test(error.message))errors.push(error.message);});return virtualConsole;};
 function configure(w){
  Object.defineProperty(w,'crypto',{value:webcrypto,configurable:true});Object.assign(w,{indexedDB,TextEncoder,TextDecoder,Blob,File,Headers,Response,Request,AbortController,AbortSignal,QICHENG_ACADEMY_SERVICE:bridge});
  w.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=()=>{};w.matchMedia=()=>({matches:false});w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};
  w.fetch=async(url,init={})=>{const target=new URL(String(url),w.location.href),headers=new Headers(init.headers||{});assert.ok([siteOrigin,bridge].includes(target.origin),'Web may contact only the real isolated Host or this release server');assert.equal(JSON.stringify({url:target.href,headers:Object.fromEntries(headers),body:init.body}).includes(secret),false,'updates never transmit the configured model Key');
   if(target.origin===bridge){headers.set('Origin',siteOrigin);assert.equal(init.method||'GET','GET','update and connection cannot send a course task or model grant');assert.equal(init.body,undefined);}
   webRequests.push({phase,origin:target.origin,path:target.pathname,method:init.method||'GET'});return fetch(target,{...init,headers});};
  for(const [key,value]of Object.entries(records))w.localStorage.setItem(key,value);w.sessionStorage.setItem(modelKey,secret);w.open=()=>null;
 }
 async function openPage(url){const dom=await JSDOM.fromURL(url,{resources:'usable',runScripts:'dangerously',pretendToBeVisual:true,virtualConsole:consoleFor(),beforeParse:configure});windows.push(dom.window);return dom.window;}
 async function writeEvidence(name,data){if(!evidenceDirectory)return;await fs.mkdir(evidenceDirectory,{recursive:true});await fs.writeFile(path.join(evidenceDirectory,name),JSON.stringify(data,null,2));}
 t.after(async()=>{for(const w of windows)w.close();await stopHost();site.closeAllConnections();await new Promise(resolve=>site.close(resolve));if(evidenceDirectory){await fs.mkdir(evidenceDirectory,{recursive:true});await fs.writeFile(path.join(evidenceDirectory,'official-cli.log'),installLogs.join('\n'));await fs.writeFile(path.join(evidenceDirectory,'host.log'),hostLogs.map(value=>'['+value.phase+']\n'+value.log.replace(/([?&]token=)[^\s]+/g,'$1[isolated-launch-token]')).join('\n'));await writeEvidence('requests.json',{webRequests,siteRequests,errors});}await fs.rm(directory,{recursive:true,force:true});});

 assert.deepEqual(await fs.readdir(env.npm_config_store_dir),[]);assert.deepEqual(await fs.readdir(env.npm_config_cache),[]);
 await install(oldArchive);assert.equal(JSON.parse(await fs.readFile(path.join(installed,'package.json'))).version,'0.5.0');
 const profile=JSON.parse(await fs.readFile(profileFile));if(!profile.dsh.profile.bundles.includes('@qicheng/dsh-academy'))profile.dsh.profile.bundles.push('@qicheng/dsh-academy');await fs.writeFile(profileFile,JSON.stringify(profile));await fs.writeFile(overlay,patch(0));
 const oldState=await startHost();bridge=oldState.baseURL;const oldBoot=await bootstrap();assert.equal(oldBoot.pluginVersion,'0.5.0');assert.equal(oldBoot.modelConfigVersion,2);assert.equal(oldBoot.devices.length,1);
 // Keep the same loopback port across restart, so the original course window
 // can reconnect without an artificial reload or changing its target service.
 await fs.writeFile(overlay,patch(Number(new URL(bridge).port)));
 const marker=path.join(workspaces,'local','explicit-upgrade-preservation-fixture','project','index.html'),markerBytes='<h1>Explicit existing-work preservation marker, not a completed learner task.</h1>\n';await fs.mkdir(path.dirname(marker),{recursive:true});await fs.writeFile(marker,markerBytes);
 const w=await openPage(siteOrigin+'/#/workshop/'+course),document=w.document;await until(()=>document.querySelector('[data-harness-action="connect"]'),'current full course Web');const goalInput=document.querySelector('#harness-goal');goalInput.value=goal;goalInput.dispatchEvent(new w.Event('input',{bubbles:true}));document.querySelector('[data-harness-action="connect"]').click();await until(()=>document.querySelector('[data-harness-error]')?.textContent.includes('0.6.0'),'actual old capability-2 rejection');
 assert.notEqual(document.querySelector('[data-harness-connection]').textContent,'已连接本机客户端');assert.match(document.querySelector('[data-harness-plugin-update]').textContent,/尚未支持多个模型与客户端手动选择/);
 const updateURL=new URL(document.querySelector('[data-harness-update-link]').href);assert.equal(updateURL.origin,siteOrigin);assert.equal(updateURL.hash,'#update');assert.equal(updateURL.searchParams.get('from'),course);assert.equal(webRequests.filter(value=>value.origin===bridge).length,1);assert.ok(webRequests.every(value=>value.method==='GET'));
 const downloadWindow=await openPage(updateURL.href);await until(()=>downloadWindow.document.querySelector('#update [data-harness-offline-download]'),'current update page independently provides download');const downloadLink=downloadWindow.document.querySelector('#update [data-harness-offline-download]');assert.equal(downloadLink.download,release.file);assert.equal(downloadWindow.document.querySelector('[data-harness-course-return]').href,siteOrigin+'/#/workshop/'+course);
 assert.equal(siteRequests.some(value=>value.method==='GET'&&value.path.endsWith('.zip')),false,'release metadata validation does not automatically download a ZIP');
 const downloaded=Buffer.from(await (await fetch(downloadLink.href)).arrayBuffer());assert.equal(sha(downloaded),release.sha256);assert.equal(downloaded.length,release.size);downloadReady=true;
 const downloadedZip=path.join(directory,release.file),unpacked=path.join(directory,'downloaded-package');await fs.writeFile(downloadedZip,downloaded);await fs.mkdir(unpacked);await execute('unzip',['-q',downloadedZip,'-d',unpacked],{cwd:directory,env});const kit=path.join(unpacked,'qicheng-academy-offline'),kitManifest=JSON.parse(await fs.readFile(path.join(kit,'release-manifest.json'))),downloadedArchive=path.join(kit,kitManifest.pluginFile);assert.equal(sha(await fs.readFile(downloadedArchive)),sha(await fs.readFile(newArchive)),'the CLI upgrade uses the very package acquired through the Web update link');
 await writeEvidence('old-host-ready.json',{testSite:siteOrigin,courseURL:siteOrigin+'/#/workshop/'+course,downloadURL:updateURL.href,isolatedHome:home,hostURL,bridge,pluginVersion:oldBoot.pluginVersion,modelConfigVersion:oldBoot.modelConfigVersion,deviceId:oldBoot.devices[0].id,fingerprint:oldBoot.devices[0].fingerprint,gate:gate||null,downloadReady});
 if(gate){t.diagnostic('Isolated old Host ready at '+siteOrigin+'/#/workshop/'+course+'; create gate file '+gate+' to run the same-profile upgrade.');await until(async()=>{try{await fs.stat(gate);return true;}catch{return false;}},'explicit old-Host observation gate',900000);}

 await stopHost();phase='new';await install(downloadedArchive);assert.equal(JSON.parse(await fs.readFile(path.join(installed,'package.json'))).version,release.pluginVersion);const built=JSON.parse(await fs.readFile(path.join(installed,'offline-build.json')));for(const file of built.payloadFiles)assert.equal(sha(await fs.readFile(path.join(installed,file.path))),file.sha256,'installed new payload '+file.path);
 const newState=await startHost();assert.equal(newState.baseURL,bridge);const newBoot=await bootstrap();assert.equal(newBoot.pluginVersion,release.pluginVersion);assert.equal(newBoot.modelConfigVersion,3);assert.equal(newBoot.bridgeId,oldBoot.bridgeId);assert.equal(newBoot.devices[0].id,oldBoot.devices[0].id);assert.equal(newBoot.devices[0].fingerprint,oldBoot.devices[0].fingerprint);assert.deepEqual(newBoot.devices[0].publicKeyJwk,oldBoot.devices[0].publicKeyJwk);assert.equal(await fs.readFile(marker,'utf8'),markerBytes);
 document.querySelector('[data-harness-action="connect"]').click();await until(()=>document.querySelector('[data-harness-connection]')?.textContent==='已连接本机客户端','same original full Web reconnects to actual upgraded Host');assert.equal(document.querySelector('#harness-goal').value,goal);assert.equal(document.querySelector('[data-harness-error]').textContent,'');assert.ok(webRequests.some(value=>value.phase==='new'&&value.origin===bridge&&value.path==='/academy/v1/runs'));assert.ok(webRequests.every(value=>value.origin===bridge?value.method==='GET':['GET','HEAD'].includes(value.method)),'only bridge reads and public release reads/checks are allowed; no course or model authorization was sent');
 for(const window of windows){for(const [key,value]of Object.entries(records))assert.equal(window.localStorage.getItem(key),value);assert.equal(window.sessionStorage.getItem(modelKey),secret);}assert.deepEqual(errors,[]);
 const proof={officialRuntime:installedRuntimeVersion,oldPlugin:oldBoot.pluginVersion,oldCapability:oldBoot.modelConfigVersion,newPlugin:newBoot.pluginVersion,newCapability:newBoot.modelConfigVersion,actualOfflineCliInstalls:2,unreachableRegistry:env.npm_config_registry,releaseZipSha256:sha(downloaded),releaseZipBytes:downloaded.length,verifiedInstalledPayloadFiles:built.payloadFiles.length,sameDeviceId:true,sameFingerprint:true,sameBridgeId:true,existingWorkMarkerPreserved:true,originalWebGoalPreserved:true,originalLearningAndModelStoragePreserved:true,currentFullWebReconnected:true,modelTasksSent:0,modelRequests:0,limitations:'Actual isolated official Host and CLI; jsdom DOM, no native GUI, no Windows installer, no active course or provider quality verification.'};await writeEvidence('verification.json',proof);t.diagnostic(JSON.stringify(proof));
});
