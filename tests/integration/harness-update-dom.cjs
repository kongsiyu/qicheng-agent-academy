/* Production update UI with real loopback HTTP, independent updater tokens,
 * CORS/PNA, crypto and IndexedDB. The updater actor and releases are explicit
 * fixtures: these tests do not install a plugin or execute native Harness. */
'use strict';
const assert=require('node:assert/strict');
const Crypto=require('../../harness-crypto.js'),Courses=require('../../harness-course.js');
const fixture=require('./harness-practice-dom.cjs');
const course=Courses.getCourse('personal-site-delivery'),action=name=>'[data-harness-action="'+name+'"]';
const e=()=>fixture.getEnvironment(),d=()=>e().w.document,notice=()=>d().querySelector('[data-harness-plugin-update]').textContent;
const release=(version='0.3.0')=>({schemaVersion:1,pluginVersion:version,harnessVersion:'0.2.2-rc.5',file:'qicheng-harness-academy-'+version+'-dsh-0.2.2-rc.5-offline.zip',size:4416266,sha256:'a'.repeat(64)});
const installed=pluginVersion=>data=>({...data,pluginVersion});
const updatePath='/academy/update/v1/',updateRequests=()=>e().requests.filter(item=>item.path.startsWith(updatePath));
const goal='保留这份正在输入的网站目标，更新检查后继续。';
const storage=store=>Object.fromEntries(Array.from({length:store.length},(_,i)=>{const key=store.key(i);return [key,store.getItem(key)];}));
async function unchanged(expectedOpens=0){
 assert.equal(d().querySelector('#harness-goal').value,goal);assert.equal(d().querySelector('[data-harness-carry]').checked,true);
 const currentLocal=storage(e().w.localStorage),starts=e().requests.filter(item=>item.path==='/academy/v1/runs'&&item.method==='POST');
 if(starts.length){const grants=JSON.parse(currentLocal['qicheng.harness.model-grants.v1']);assert.deepEqual(Object.keys(grants).sort(),starts.map(item=>item.body.envelope.metadata.runId).sort(),'only actual starts record their nonsecret applied model choice');for(const value of Object.values(grants)){assert.equal(JSON.parse(value).model,fixture.model.model);assert.equal(value.includes(fixture.syntheticKey),false);}delete currentLocal['qicheng.harness.model-grants.v1'];}
 assert.deepEqual(currentLocal,e().localBefore);assert.deepEqual(storage(e().w.sessionStorage),e().sessionBefore);await fixture.protectedRecords();
 assert.equal(e().downloads.length,0);assert.equal(e().opens.length,expectedOpens);assert.equal(e().modelSettings,0);
 const link=d().querySelector('[data-harness-update-link]');assert.ok(link);const target=new URL(link.href);assert.equal(target.origin,fixture.webOrigin);assert.equal(target.pathname,'/downloads/');assert.equal(target.searchParams.get('v'),'plugin-update-20261210-1','update bypasses a cached download document');assert.equal(target.searchParams.get('from'),course.id);assert.equal(target.hash,'#update');assert.equal(link.target,'_blank','opening update help keeps the current draft tab open');assert.equal(link.rel,'noopener noreferrer');assert.equal(link.hasAttribute('aria-disabled'),false);assert.equal(link.href.includes(fixture.syntheticKey),false);
}
async function open(identity,options={}){await fixture.boot(identity,options);fixture.goal(goal);fixture.carry();assert.equal(e().requests.length,0);assert.equal(e().releaseRequests.length,0);}
async function releaseSettled(){await fixture.waitFor(()=>!d().querySelector(action('check-update')).disabled,'public release check finished');assert.equal(e().releaseRequests.length,1);}

async function compatibleOlderPlugin(identity){
 await open(identity,{bootstrapReply:installed('0.2.1'),releaseResponse:{status:200,body:release()}});await fixture.connect();await releaseSettled();
 assert.match(notice(),/学院插件有更新/);assert.match(notice(),/已安装 0\.2\.1，最新发布 0\.3\.0/);assert.match(notice(),/本课兼容性已通过，可继续使用/);await unchanged();
 await fixture.clickAndWait('start');assert.equal(d().querySelector('[data-harness-run-status]').dataset.harnessRunStatus,'queued','a compatible older plugin can actually accept a task');
 const starts=e().requests.filter(item=>item.path==='/academy/v1/runs'&&item.method==='POST');assert.equal(starts.length,1);assert.equal(starts[0].body.goal,goal);assert.equal(JSON.stringify(starts[0].body).includes(fixture.syntheticKey),false);await unchanged();await fixture.close();
}

async function sameVersionOlderCourse(identity){
 await open(identity,{bootstrapReply:data=>({...data,pluginVersion:'0.3.0',courses:data.courses.map(item=>item.id===course.id?{...item,version:'2026-12-01.0'}:item)}),releaseResponse:{status:200,body:release()}});
 await fixture.clickAndWait('connect');await releaseSettled();assert.match(notice(),/需要更新学院插件/);assert.match(notice(),/即使版本号相同，也需要更新课程内容/);assert.match(d().querySelector('[data-harness-error]').textContent,/尚未支持当前版本/);assert.notEqual(d().querySelector('[data-harness-connection]').textContent,'已连接本机客户端');
 assert.equal(e().requests.filter(item=>item.path==='/academy/v1/bootstrap').length,1);assert.equal(e().requests.some(item=>item.method==='POST'),false);assert.equal(e().requests.some(item=>item.path==='/academy/v1/runs'),false);await unchanged();await fixture.close();
}

async function legacyWithoutVersion(identity){
 await open(identity,{releaseResponse:{status:200,body:release()}});await fixture.connect();await releaseSettled();assert.equal(Object.hasOwn(e().bootstrapReplies[0],'pluginVersion'),false);assert.match(notice(),/此插件未提供版本号/);assert.match(notice(),/已核对本课兼容性，可以继续实战/);await unchanged();
 await fixture.clickAndWait('start');assert.equal(d().querySelector('[data-harness-run-status]').dataset.harnessRunStatus,'queued');await unchanged();await fixture.close();
}

async function oldModelConfigCapability(identity){
 await open(identity,{bootstrapReply:data=>{return {...data,modelConfigVersion:2,pluginVersion:'0.5.0'};},releaseResponse:{status:200,body:release('0.6.0')}});await fixture.clickAndWait('connect');await releaseSettled();assert.match(notice(),/尚未支持多个模型与客户端手动选择/);assert.match(d().querySelector('[data-harness-error]').textContent,/0\.6\.0/);assert.equal(e().requests.some(item=>item.method==='POST'),false,'a same-course older plugin cannot receive a new thinking grant it cannot decrypt');assert.equal(e().requests.filter(item=>item.path==='/academy/v1/bootstrap').length,1);await unchanged();await fixture.close();
}

async function oldPluginsWithoutCapability(identity){
 for(const version of ['0.3.0','0.4.0']){
  await open(identity,{bootstrapReply:data=>{const old={...data,pluginVersion:version};delete old.modelConfigVersion;return old;},releaseResponse:{status:200,body:release('0.6.0')}});await fixture.clickAndWait('connect');await releaseSettled();assert.match(notice(),/需要更新学院插件/);assert.equal(e().requests.some(item=>item.method==='POST'),false);await unchanged();await fixture.close();
 }
}

async function updateBeforeConnecting(identity){
 await fixture.boot(identity,{courseId:'rental-home-setup',lnaDenied:true,releaseResponse:{status:200,body:release('0.6.0')}});fixture.goal(goal);
 assert.match(notice(),/更新插件无需先连接客户端/);await fixture.clickAndWait('check-update');assert.deepEqual(e().requests.map(item=>item.path),['/academy/update/v1/bootstrap'],'checking updates probes its independent updater, never a course connection');
 const link=d().querySelector('[data-harness-update-link]'),target=new URL(link.href);assert.equal(target.searchParams.get('from'),'rental-home-setup');assert.equal(target.searchParams.get('release'),'0.6.0');assert.equal(target.searchParams.get('v'),'plugin-update-20261210-1');assert.equal(target.hash,'#update');assert.match(link.textContent,/无需连接/);assert.equal(d().querySelector('#harness-goal').value,goal);assert.equal(link.href.includes(goal),false);assert.equal(link.href.includes(fixture.syntheticKey),false);await fixture.close();
}

async function numericVersionComparisons(identity){
 const cases=[{local:'0.3.0',latest:'0.3.0',message:/版本号与最新发布一致，本课兼容性已通过/},{local:'0.9.9',latest:'0.10.0',message:/学院插件有更新/},{local:'0.10.0',latest:'0.9.9',message:/当前版本高于公开发布 0\.9\.9，请保留当前安装/},{local:'1.0.0',latest:'0.99.99',message:/当前版本高于公开发布 0\.99\.99，请保留当前安装/}];
 for(const item of cases){await open(identity,{bootstrapReply:installed(item.local),releaseResponse:{status:200,body:release(item.latest)}});await fixture.connect();await releaseSettled();assert.match(notice(),item.message,item.local+' compared with '+item.latest);await unchanged();await fixture.close();}
}

async function unreachableClient(identity){
 await open(identity,{lnaDenied:true,releaseResponse:{status:200,body:release()}});await fixture.clickAndWait('connect');await releaseSettled();
 assert.match(notice(),/暂时无法读取插件版本/);assert.match(notice(),/旧插件、客户端未启动或本地网络访问未获允许都可能/);assert.match(d().querySelector('[data-harness-error]').textContent,/不能确定是否由旧版引起/);assert.equal(notice().includes('需要更新学院插件'),false);assert.equal(d().querySelector('[data-harness-run-status]'),null);await unchanged();await fixture.close();
}

async function incompatibleProtocol(identity){
 await open(identity,{bootstrapReply:data=>({...data,protocol:'qicheng-harness/0'}),releaseResponse:{status:200,body:release()}});await fixture.clickAndWait('start');await releaseSettled();
 assert.match(notice(),/插件连接协议不兼容/);assert.equal(e().requests.filter(item=>item.path==='/academy/v1/bootstrap').length,1,'cold start stops retrying when the plugin explicitly reports an incompatible protocol');assert.equal(e().requests.some(item=>item.method==='POST'),false);assert.deepEqual(e().opens,['dsh://open']);await unchanged(1);await fixture.close();
}

async function unavailableMetadata(identity){
 for(const response of [{status:404},{status:200,body:'<html>wrong application fallback</html>'},{status:200,body:{...release(),file:'https://external.invalid/plugin.zip'}}]){
  await open(identity,{bootstrapReply:installed('0.3.0'),releaseResponse:response});await fixture.connect();await releaseSettled();assert.match(notice(),/暂时无法检查最新发布/);assert.match(notice(),/不影响已兼容的本机连接/);assert.equal(d().querySelector('[data-harness-error]').textContent,'');await unchanged();await fixture.close();
 }
 let finish;const gate=new Promise(resolve=>{finish=resolve;});
 try{
  await open(identity,{bootstrapReply:installed('0.3.0'),releaseResponse:{status:200,body:release(),wait:gate}});await fixture.connect();assert.match(notice(),/正在检查最新发布/);assert.equal(d().querySelector('[data-harness-connection]').textContent,'已连接本机客户端','a pending release request does not delay a usable local connection');await unchanged();
 }finally{finish();}
 await releaseSettled();await unchanged();await fixture.close();
}

async function manualCheckOnlyReadsRelease(identity){
 await open(identity,{releaseResponse:{status:200,body:release()}});await fixture.clickAndWait('check-update');assert.match(notice(),/最新发布 0\.3\.0/);assert.match(notice(),/检查更新可独立核对已安装版本/);assert.equal(e().releaseRequests.length,1);assert.deepEqual(e().requests.map(item=>item.path),['/academy/update/v1/bootstrap']);assert.match(notice(),/当前插件不支持直接更新，需要手动安装一次0\.7\.0或更新版本/);assert.equal(e().cacheWrites,0);assert.equal((await e().cacheStore.list()).length,0);await unchanged();
 await fixture.clickAndWait('check-update');assert.equal(e().releaseRequests.length,2);assert.deepEqual(e().requests.map(item=>item.path),['/academy/update/v1/bootstrap','/academy/update/v1/bootstrap']);await unchanged();await fixture.close();
}

function updaterActor({installedVersion='0.7.0',targetVersion='0.8.0',busy=false,initial='idle',sequence=[],checkWait,applyFails=false,restartAvailable,restartMessage}={}){
 const info={state:initial,installedVersion,harnessVersion:'0.2.2-rc.5',targetVersion:null,releaseId:null,message:'',busy,...(restartAvailable===undefined?{}:{restartAvailable}),...(restartMessage===undefined?{}:{restartMessage})},calls={bootstrap:0,check:0,status:0,apply:[],restart:[]},releaseId='b'.repeat(64),snapshot=()=>({...info});
 return {info,calls,service:{
  async bootstrap(){calls.bootstrap++;return snapshot();},
  async check(){calls.check++;if(checkWait)await checkWait;Object.assign(info,{state:info.busy?'busy':info.installedVersion===targetVersion?'current':'available',targetVersion,releaseId});return snapshot();},
  async apply(body){calls.apply.push({...body});if(applyFails)throw Error('Explicit synthetic installer rejection.');Object.assign(info,{state:'downloading'});return snapshot();},
  async restart(body){calls.restart.push({...body});Object.assign(info,{state:'restarting'});return snapshot();},
  async status(){calls.status++;if(sequence.length)Object.assign(info,sequence.shift());return snapshot();}
 }};
}
function independentRequests(){
 const requests=updateRequests();assert.ok(requests.length);
 for(const request of requests){assert.equal(request.credentials,'omit');assert.equal(request.headers['x-academy-bridge'],undefined);assert.equal(request.headers.authorization,undefined);assert.equal(request.headers.cookie,undefined);assert.equal(JSON.stringify(request).includes(goal),false,'updating sends no learner goal');assert.equal(JSON.stringify(request).includes(fixture.syntheticKey),false,'updating sends no model Key');if(request.path===updatePath+'bootstrap'){assert.equal(request.headers['x-academy-update'],undefined);assert.equal(request.body,undefined);}else{assert.match(request.headers['x-academy-update'],/^[A-Za-z0-9_-]{43}$/);if(request.path===updatePath+'check')assert.deepEqual(request.body,{});if(request.path===updatePath+'status')assert.equal(request.body,undefined);if(request.path===updatePath+'apply'){assert.deepEqual(Object.keys(request.body).sort(),['releaseId','requestId']);assert.match(request.body.releaseId,/^[a-f0-9]{64}$/);assert.match(request.body.requestId,/^[a-f0-9-]{36}$/);}if(request.path===updatePath+'restart'){assert.deepEqual(Object.keys(request.body),['requestId']);assert.match(request.body.requestId,/^[a-f0-9-]{36}$/);}}}
 const persisted=JSON.stringify([storage(e().w.localStorage),storage(e().w.sessionStorage)]);for(const data of e().updateBootstrapReplies){assert.equal(persisted.includes(data.updateToken),false,'independent updater tokens stay in memory');assert.equal(e().bootstrapReplies.some(course=>course.bridgeToken===data.updateToken),false,'update tokens never reuse the course connection credential');}
}

async function independentCheckSurvivesCourseFailure(identity){
 let finish;const gate=new Promise(resolve=>{finish=resolve;}),actor=updaterActor({checkWait:gate});
 await open(identity,{updateService:actor.service,bootstrapReply:data=>({...data,protocol:'qicheng-harness/0'}),releaseResponse:{status:200,body:release('0.8.0')}});
 try{await fixture.clickAndWait('connect');assert.match(d().querySelector('[data-harness-error]').textContent,/连接协议不兼容/);await fixture.waitFor(()=>actor.calls.check===1,'independent update check runs despite course protocol failure');assert.match(notice(),/正在检查客户端更新/);assert.equal(d().querySelector(action('apply-update')),null);await unchanged();}finally{finish();}
 await releaseSettled();assert.ok(d().querySelector(action('apply-update')));assert.match(notice(),/可直接更新学院插件 0\.8\.0/);assert.equal(e().requests.filter(item=>item.path.startsWith('/academy/v1/')&&item.method==='POST').length,0);independentRequests();await unchanged();await fixture.close();
}

async function directUpdateProgressAndCompletion(identity){
 const actor=updaterActor({sequence:[{state:'installing'},{state:'completed',installedVersion:'0.8.0'}]});
 await open(identity,{updateService:actor.service,bootstrapReply:installed('0.8.0'),releaseResponse:{status:200,body:release('0.8.0')}});await fixture.clickAndWait('check-update');
 assert.equal(e().bootstrapReplies.length,0,'no course bootstrap, fingerprint or encrypted model grant is needed to find an update');assert.equal(e().requests.some(item=>item.path.startsWith('/academy/v1/')),false);assert.equal(actor.calls.check,1);assert.ok(d().querySelector(action('apply-update')));await unchanged();
 e().clock.now+=16*60000;const apply=fixture.click('apply-update');apply.click();await fixture.settleInteraction();assert.equal(actor.calls.apply.length,1,'duplicate UI clicks do not start multiple installations');assert.equal(actor.calls.bootstrap,2,'an expired independent update credential renews without a course connection');assert.notEqual(e().updateBootstrapReplies[0].updateToken,e().updateBootstrapReplies[1].updateToken);assert.equal(d().querySelector('[data-harness-direct-update]').dataset.harnessUpdateState,'downloading');assert.match(notice(),/尚未完成更新/);assert.equal(d().querySelector(action('start')).disabled,true);assert.equal(d().querySelector(action('apply-update')),null);independentRequests();await unchanged();
 await fixture.waitFor(()=>d().querySelector('[data-harness-direct-update]')?.dataset.harnessUpdateState==='installing','actual updater status advances to installing');assert.match(notice(),/正在安装学院插件/);assert.match(notice(),/尚未完成更新/);assert.equal(notice().includes('客户端已确认新版生效'),false);
 await fixture.waitFor(()=>d().querySelector('[data-harness-direct-update]')?.dataset.harnessUpdateState==='completed','completion requires a real status reply');assert.match(notice(),/客户端已确认新版生效/);assert.equal(actor.calls.status,2);assert.equal(d().querySelector('#harness-goal').value,goal);assert.ok(Array.from(d().querySelectorAll(action('connect'))).some(node=>node.textContent==='重新连接客户端'));
 await fixture.connect();await fixture.waitFor(()=>!d().querySelector(action('check-update')).disabled,'reconnecting finishes an independent current-version check');await unchanged();independentRequests();assert.equal(e().requests.some(item=>item.path==='/academy/v1/runs'&&item.method==='POST'),false,'reconnecting never submits a draft');await fixture.close();
}

async function restartIsNotCompletion(identity){
 const actor=updaterActor({sequence:[{state:'restart_required'}]});await open(identity,{updateService:actor.service,releaseResponse:{status:200,body:release('0.8.0')}});await fixture.clickAndWait('check-update');await fixture.clickAndWait('apply-update');
 await fixture.waitFor(()=>d().querySelector('[data-harness-direct-update]')?.dataset.harnessUpdateState==='restart_required','restart requirement is rendered');assert.match(notice(),/需要重启Harness后完成更新/);assert.match(notice(),/尚未确认新版已生效/);assert.equal(notice().includes('客户端已确认新版生效'),false);assert.equal(actor.calls.apply.length,1);assert.equal(actor.calls.status,1);assert.equal(d().querySelector(action('apply-update')),null);assert.equal(d().querySelector(action('restart-update')),null,'older 0.7 updaters without restart capability keep manual guidance');assert.equal(e().confirmations.length,0);await unchanged();independentRequests();
 Object.assign(actor.info,{state:'completed',installedVersion:'0.8.0'});await fixture.clickAndWait('check-update');assert.match(notice(),/本机学院插件已是最新版本/);assert.match(notice(),/已安装 0\.8\.0/);await unchanged();await fixture.close();
}

async function confirmedRestartSurvivesOutageAndWaitsForServer(identity){
 const actor=updaterActor({restartAvailable:true,sequence:[{state:'restart_required'},{state:'current',installedVersion:'0.8.0'},{state:'completed',installedVersion:'0.8.0'}]});
 await open(identity,{updateService:actor.service,confirmReplies:[false,true],releaseResponse:{status:200,body:release('0.8.0')}});await fixture.clickAndWait('check-update');await fixture.clickAndWait('apply-update');await fixture.waitFor(()=>d().querySelector(action('restart-update')),'restart action appears only after installation');assert.equal(e().confirmations.length,0,'rendering and installing never ask to restart automatically');assert.match(d().querySelector(action('restart-update')).textContent,/重启完成更新/);
 const goalNode=d().querySelector('#harness-goal');await fixture.clickAndWait('restart-update');assert.equal(e().confirmations.length,1);assert.equal(actor.calls.restart.length,0,'cancelling the confirmation sends no restart request');assert.equal(updateRequests().some(item=>item.path===updatePath+'restart'),false);assert.equal(d().querySelector('#harness-goal'),goalNode,'cancelling does not redraw the course form');assert.ok(d().querySelector(action('restart-update')),'a cancelled restart can be chosen again later');await unchanged();
 e().updateStatusFailures=2;e().updateStatus401=true;const restart=fixture.click('restart-update');restart.click();await fixture.settleInteraction();assert.equal(e().confirmations.length,2,'the accepted retry uses exactly one confirmation');assert.equal(actor.calls.restart.length,1,'duplicate clicks cannot schedule another restart');assert.match(e().confirmations[1],/自动退出并重新打开.*目标、照片和草稿会保留/);assert.equal(d().querySelector('[data-harness-direct-update]').dataset.harnessUpdateState,'restarting');assert.equal(d().querySelector(action('restart-update')),null);assert.equal(d().querySelector(action('connect')).disabled,true);assert.match(notice(),/尚未确认更新完成/);await unchanged();
 await fixture.waitFor(()=>e().updateStatusFailures===0,'transient loopback failures are retried during the restart');assert.match(notice(),/正在等待Harness重新打开，尚未确认更新完成/);assert.equal(notice().includes('客户端已确认新版生效'),false);
 await fixture.waitFor(()=>actor.calls.status===2,'new version can report current before restart completion is confirmed');assert.equal(actor.info.installedVersion,'0.8.0');assert.equal(d().querySelector('[data-harness-direct-update]').dataset.harnessUpdateState,'restarting','a changed installedVersion and current status alone do not mean the new Host is ready');assert.equal(notice().includes('客户端已确认新版生效'),false);assert.equal(e().updateStatus401Count,1,'the restarted listener actually rejects the previous updater token');assert.equal(actor.calls.bootstrap,2,'401 renews only the independent updater credential');
 await fixture.waitFor(()=>d().querySelector('[data-harness-direct-update]')?.dataset.harnessUpdateState==='completed','only server status completed finishes the restart flow');assert.equal(actor.calls.status,3);assert.match(notice(),/客户端已确认新版生效/);assert.equal(e().confirmations.length,2);assert.equal(actor.calls.restart.length,1);assert.ok(Array.from(d().querySelectorAll(action('connect'))).some(node=>node.textContent==='重新连接客户端'));assert.equal(e().requests.some(item=>item.path.startsWith('/academy/v1/')),false);independentRequests();await unchanged();await fixture.close();
}

async function unavailableOrBusyRestartIsNotOffered(identity){
 for(const options of [{restartAvailable:false,restartMessage:'当前Windows客户端不支持自动重启，请从菜单退出后重新打开。'},{restartAvailable:true,busy:true}]){
  const actor=updaterActor({...options,initial:'restart_required'});await open(identity,{updateService:actor.service,confirmReplies:[true],releaseResponse:{status:200,body:release('0.8.0')}});await fixture.clickAndWait('check-update');assert.equal(d().querySelector(action('restart-update')),null);assert.equal(actor.calls.restart.length,0);assert.equal(e().confirmations.length,0);assert.equal(updateRequests().some(item=>item.method==='POST'),false,'unsupported and occupied restart states remain read only');if(options.busy)assert.match(notice(),/客户端忙碌/);else assert.match(notice(),/当前Windows客户端不支持自动重启/);await unchanged();independentRequests();await fixture.close();
 }
}

async function pausedNativeRestartMonitoringResumesExplicitly(identity){
 const actor=updaterActor({initial:'restarting',restartAvailable:true,sequence:[{state:'current',installedVersion:'0.8.0'},{state:'completed',installedVersion:'0.8.0'}]});await open(identity,{updateService:actor.service,releaseResponse:{status:200,body:release('0.8.0')}});await fixture.clickAndWait('check-update');assert.equal(d().querySelector('[data-harness-direct-update]').dataset.harnessUpdateState,'restarting','a restart begun in the native client can be monitored');assert.equal(actor.calls.check,0);assert.equal(e().confirmations.length,0);
 e().w.location.hash='#/workshop/rental-home-setup';e().ui.render('rental-home-setup');const before=updateRequests().length;await new Promise(resolve=>setTimeout(resolve,1100));assert.equal(updateRequests().length,before,'leaving the course pauses update polling');e().w.location.hash='#/workshop/'+course.id;e().ui.render(course.id);await fixture.waitFor(()=>d().querySelector('#harness-goal')?.value===goal,'returning preserves the original goal');assert.equal(updateRequests().length,before,'rendering never restarts local probes silently');assert.equal(d().querySelector(action('check-update')).disabled,false,'an explicit check remains available after monitoring was paused');
 await fixture.clickAndWait('check-update');await fixture.waitFor(()=>actor.calls.status===1,'explicitly checking resumes update status polling');assert.equal(d().querySelector('[data-harness-direct-update]').dataset.harnessUpdateState,'restarting');assert.equal(notice().includes('客户端已确认新版生效'),false);await fixture.waitFor(()=>d().querySelector('[data-harness-direct-update]')?.dataset.harnessUpdateState==='completed','native restart requires the same explicit server completion');assert.equal(actor.calls.restart.length,0);assert.equal(e().confirmations.length,0);await unchanged();independentRequests();await fixture.close();
}

async function busyAndFailedUpdatesRemainActionable(identity){
 const occupied=updaterActor({busy:true,initial:'busy'});await open(identity,{updateService:occupied.service,releaseResponse:{status:200,body:release('0.8.0')}});await fixture.clickAndWait('check-update');assert.match(notice(),/客户端忙碌，暂不能更新/);assert.equal(d().querySelector(action('apply-update')),null);assert.equal(occupied.calls.check,0,'a busy updater bootstrap is read only');assert.equal(updateRequests().some(item=>item.method==='POST'),false);independentRequests();await unchanged();await fixture.close();
 const rejected=updaterActor({applyFails:true});await open(identity,{updateService:rejected.service,releaseResponse:{status:200,body:release('0.8.0')}});await fixture.clickAndWait('check-update');await fixture.clickAndWait('apply-update');assert.match(notice(),/尚未确认本机更新状态/);assert.match(notice(),/更新尚未完成/);assert.equal(d().querySelector(action('check-update')).disabled,false);assert.ok(d().querySelector('[data-harness-update-link]'));assert.equal(rejected.calls.status,0);assert.equal(notice().includes('客户端已确认新版生效'),false);await unchanged();independentRequests();await fixture.close();
}

async function photosAndNoModelSurviveUpdate(identity){
 const bytes=Buffer.from([255,216,255,217]),sha=require('node:crypto').createHash('sha256').update(bytes).digest('hex'),actor=updaterActor({restartAvailable:true,sequence:[{state:'restart_required'},{state:'completed',installedVersion:'0.8.0'}]});
 await fixture.boot(identity,{courseId:'rental-home-setup',local:{'qicheng.agent-academy.v1':'PRESERVE_LEARNER'},session:{},updateService:actor.service,confirmReplies:[true],releaseResponse:{status:200,body:release('0.8.0')},preparePhotos:async files=>files.map(file=>({mime:'image/jpeg',base64:bytes.toString('base64'),sha256:sha,width:2,height:2,original:{name:file.name,size:bytes.length,sha256:sha}}))});fixture.goal(goal);
 const input=d().querySelector('[data-harness-photos]');Object.defineProperty(input,'files',{configurable:true,value:[new File([bytes],'keep-room.jpg',{type:'image/jpeg'})]});input.dispatchEvent(new (e().w.Event)('change',{bubbles:true}));await fixture.waitFor(()=>d().querySelectorAll('[data-harness-photo]').length===1,'a real source-photo selection is kept in the draft');const caption=d().querySelector('[data-harness-photo-caption]');caption.value='保留房间照片的尺寸说明';caption.dispatchEvent(new (e().w.Event)('input',{bubbles:true}));assert.equal(d().querySelector(action('start')).disabled,true,'there is deliberately no model configuration');
 await fixture.clickAndWait('check-update');assert.ok(d().querySelector(action('apply-update')),'updating does not need a model configuration');await fixture.clickAndWait('apply-update');await fixture.waitFor(()=>d().querySelector(action('restart-update')),'photo draft install waits for restart');await fixture.clickAndWait('restart-update');await fixture.waitFor(()=>d().querySelector('[data-harness-direct-update]')?.dataset.harnessUpdateState==='completed','photo draft update and restart complete');assert.equal(e().confirmations.length,1);assert.equal(actor.calls.restart.length,1);assert.equal(d().querySelector('#harness-goal').value,goal);assert.equal(d().querySelectorAll('[data-harness-photo]').length,1);assert.equal(d().querySelector('[data-harness-photo-caption]').value,'保留房间照片的尺寸说明');assert.match(d().querySelector('[data-harness-photo] strong').textContent,/keep-room\.jpg/);assert.equal(e().requests.some(item=>item.path.startsWith('/academy/v1/')),false);independentRequests();await fixture.protectedRecords();await fixture.close();
}

(async()=>{const identity=await Crypto.generateDeviceKeyPair();await compatibleOlderPlugin(identity);await sameVersionOlderCourse(identity);await legacyWithoutVersion(identity);await oldModelConfigCapability(identity);await oldPluginsWithoutCapability(identity);await updateBeforeConnecting(identity);await numericVersionComparisons(identity);await unreachableClient(identity);await incompatibleProtocol(identity);await unavailableMetadata(identity);await manualCheckOnlyReadsRelease(identity);await independentCheckSurvivesCourseFailure(identity);await directUpdateProgressAndCompletion(identity);await restartIsNotCompletion(identity);await confirmedRestartSurvivesOutageAndWaitsForServer(identity);await unavailableOrBusyRestartIsNotOffered(identity);await pausedNativeRestartMonitoringResumesExplicitly(identity);await busyAndFailedUpdatesRemainActionable(identity);await photosAndNoModelSurviveUpdate(identity);process.stdout.write('PASS: independent updater HTTP/token/CORS-PNA works despite an incompatible course connection, with no model configuration or learner data transfer; explicit apply/restart and status polling distinguish install/restart/completion, use one restart confirmation, survive brief listener failures and token replacement, wait for server completion after the version changes, retain goals/photos/captions and reconnect safely; busy and failed installs remain actionable; legacy plugins require one manual 0.7+ install; manual download links and original learning data retained.\nLIMIT: update installation and release replies are explicit service fixtures; real official Host replacement has a separate opt-in runtime test.\n');})().catch(async error=>{process.stderr.write(String(error.stack||error)+'\n');await fixture.close().catch(()=>{});process.exitCode=1;});
