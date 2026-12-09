/* Production update UI with real loopback HTTP, crypto and IndexedDB. Public
 * releases and older bootstrap replies are explicit API fixtures; this does
 * not install a plugin or represent native Harness execution. */
'use strict';
const assert=require('node:assert/strict');
const Crypto=require('../../harness-crypto.js'),Courses=require('../../harness-course.js');
const fixture=require('./harness-practice-dom.cjs');
const course=Courses.getCourse('personal-site-delivery'),action=name=>'[data-harness-action="'+name+'"]';
const e=()=>fixture.getEnvironment(),d=()=>e().w.document,notice=()=>d().querySelector('[data-harness-plugin-update]').textContent;
const release=(version='0.3.0')=>({schemaVersion:1,pluginVersion:version,harnessVersion:'0.2.2-rc.5',file:'qicheng-harness-academy-'+version+'-dsh-0.2.2-rc.5-offline.zip',size:4416266,sha256:'a'.repeat(64)});
const installed=pluginVersion=>data=>({...data,pluginVersion});
const goal='保留这份正在输入的网站目标，更新检查后继续。';
const storage=store=>Object.fromEntries(Array.from({length:store.length},(_,i)=>{const key=store.key(i);return [key,store.getItem(key)];}));
async function unchanged(expectedOpens=0){
 assert.equal(d().querySelector('#harness-goal').value,goal);assert.equal(d().querySelector('[data-harness-carry]').checked,true);
 const currentLocal=storage(e().w.localStorage),starts=e().requests.filter(item=>item.path==='/academy/v1/runs'&&item.method==='POST');
 if(starts.length){const grants=JSON.parse(currentLocal['qicheng.harness.model-grants.v1']);assert.deepEqual(Object.keys(grants).sort(),starts.map(item=>item.body.envelope.metadata.runId).sort(),'only actual starts record their nonsecret applied model choice');for(const value of Object.values(grants)){assert.equal(JSON.parse(value).mentor,fixture.model.model);assert.equal(value.includes(fixture.syntheticKey),false);}delete currentLocal['qicheng.harness.model-grants.v1'];}
 assert.deepEqual(currentLocal,e().localBefore);assert.deepEqual(storage(e().w.sessionStorage),e().sessionBefore);await fixture.protectedRecords();
 assert.equal(e().downloads.length,0);assert.equal(e().opens.length,expectedOpens);assert.equal(e().modelSettings,0);
 const link=d().querySelector('[data-harness-update-link]');assert.ok(link);assert.equal(link.href,fixture.webOrigin+'/downloads/#update');assert.equal(link.target,'_blank','opening update help keeps the current draft tab open');assert.equal(link.rel,'noopener noreferrer');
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
 assert.equal(e().requests.filter(item=>item.path.endsWith('/bootstrap')).length,1);assert.equal(e().requests.some(item=>item.method==='POST'),false);assert.equal(e().requests.some(item=>item.path==='/academy/v1/runs'),false);await unchanged();await fixture.close();
}

async function legacyWithoutVersion(identity){
 await open(identity,{releaseResponse:{status:200,body:release()}});await fixture.connect();await releaseSettled();assert.equal(Object.hasOwn(e().bootstrapReplies[0],'pluginVersion'),false);assert.match(notice(),/此插件未提供版本号/);assert.match(notice(),/已核对本课兼容性，可以继续实战/);await unchanged();
 await fixture.clickAndWait('start');assert.equal(d().querySelector('[data-harness-run-status]').dataset.harnessRunStatus,'queued');await unchanged();await fixture.close();
}

async function oldModelConfigCapability(identity){
 await open(identity,{bootstrapReply:data=>{const {modelConfigVersion,...old}=data;return {...old,pluginVersion:'0.4.0'};},releaseResponse:{status:200,body:release('0.5.0')}});await fixture.clickAndWait('connect');await releaseSettled();assert.match(notice(),/尚未支持统一模型配置/);assert.match(d().querySelector('[data-harness-error]').textContent,/0\.5\.0/);assert.equal(e().requests.some(item=>item.method==='POST'),false,'a same-course older plugin cannot receive a new thinking grant it cannot decrypt');assert.equal(e().requests.filter(item=>item.path.endsWith('/bootstrap')).length,1);await unchanged();await fixture.close();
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
 assert.match(notice(),/插件连接协议不兼容/);assert.equal(e().requests.filter(item=>item.path.endsWith('/bootstrap')).length,1,'cold start stops retrying when the plugin explicitly reports an incompatible protocol');assert.equal(e().requests.some(item=>item.method==='POST'),false);assert.deepEqual(e().opens,['dsh://open']);await unchanged(1);await fixture.close();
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
 await open(identity,{releaseResponse:{status:200,body:release()}});await fixture.clickAndWait('check-update');assert.match(notice(),/最新发布 0\.3\.0/);assert.match(notice(),/请连接本机客户端核对已安装版本/);assert.equal(e().releaseRequests.length,1);assert.deepEqual(e().requests,[]);assert.equal(e().cacheWrites,0);assert.equal((await e().cacheStore.list()).length,0);await unchanged();
 await fixture.clickAndWait('check-update');assert.equal(e().releaseRequests.length,2);assert.deepEqual(e().requests,[]);await unchanged();await fixture.close();
}

(async()=>{const identity=await Crypto.generateDeviceKeyPair();await compatibleOlderPlugin(identity);await sameVersionOlderCourse(identity);await legacyWithoutVersion(identity);await oldModelConfigCapability(identity);await numericVersionComparisons(identity);await unreachableClient(identity);await incompatibleProtocol(identity);await unavailableMetadata(identity);await manualCheckOnlyReadsRelease(identity);process.stdout.write('PASS: compatible explicit-capability plugins remain usable; old model-config capability, same-version old courses and incompatible protocols request update before any task or grant; numeric version comparison; uncertain connection failures; unavailable/malformed/pending release metadata never blocks compatible local use; manual checks only read same-origin metadata; update links, input, model credentials and stored learner files retained.\nLIMIT: older releases and public metadata are explicit API fixtures; no native Harness install or plugin update was executed.\n');})().catch(async error=>{process.stderr.write(String(error.stack||error)+'\n');await fixture.close().catch(()=>{});process.exitCode=1;});
