/* Actual app/provider/IndexedDB wiring. All model messages, accounts and task
 * materials below are explicit synthetic fixtures; no real endpoint is used. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const deps=process.env.QICHENG_TEST_DEPS_ROOT;
if(!deps)throw Error('Set QICHENG_TEST_DEPS_ROOT to the optional jsdom/fake-indexeddb bundle.');
const {JSDOM,VirtualConsole,requestInterceptor}=require(path.join(deps,'node_modules/jsdom'));
const {IDBFactory}=require(path.join(deps,'node_modules/fake-indexeddb'));
const {webcrypto}=require('node:crypto');
const repo=path.resolve(__dirname,'../..'),homeKey='qicheng.home-coach.v1',labKey='qicheng.lab-workbench.v1';
const model={baseUrl:'https://synthetic-home-lab.invalid/v1',model:'explicit-synthetic-home-lab'};
const jsonReply=value=>Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(value)}}]});
const nextTick=()=>new Promise(resolve=>setTimeout(resolve,0));
let dom,w,d,store,requests,responder,saveBarrier,errors,downloads;
function work(id,text='Synthetic existing course work'){
  return {id,slug:'meeting',title:'已有作品 '+id,text,note:'Synthetic preservation fixture',createdAt:'2026-12-04T00:00:00.000Z',file:null};
}
async function waitFor(predicate,label){for(let i=0;i<300;i++){if(await predicate())return;await new Promise(resolve=>setTimeout(resolve,10));}throw Error('Home/lab DOM timeout: '+label+'; requests='+requests.length+'; '+d.querySelector('#main').textContent.slice(-450));}
async function boot({hash='#/overview',configured=false,local={},session={},database}={}){
  requests=[];errors=[];downloads=[];responder=null;saveBarrier=null;
  const console=new VirtualConsole();console.on('jsdomError',e=>{if(!/scroll|navigation/i.test(e.message))errors.push(e.message);});
  const resources={interceptors:[requestInterceptor(request=>{const url=new URL(request.url);assert.equal(url.origin,'http://127.0.0.1:8799','static references must stay local');return new Response(fs.readFileSync(path.join(repo,url.pathname)),{headers:{'Content-Type':url.pathname.endsWith('.css')?'text/css':'application/javascript'}});})]};
  dom=new JSDOM(fs.readFileSync(path.join(repo,'index.html'),'utf8'),{url:'http://127.0.0.1:8799/'+hash,resources,runScripts:'dangerously',virtualConsole:console,beforeParse(window){
    window.indexedDB=database||new IDBFactory();Object.defineProperty(window,'crypto',{value:webcrypto,configurable:true});window.Blob=Blob;window.File=File;window.TextEncoder=TextEncoder;window.TextDecoder=TextDecoder;window.AbortController=AbortController;window.AbortSignal=AbortSignal;
    window.scrollTo=()=>{};window.HTMLElement.prototype.scrollIntoView=()=>{};window.matchMedia=()=>({matches:false});
    window.URL.createObjectURL=blob=>{downloads.push(blob);return 'blob:synthetic-home-lab-'+downloads.length;};window.URL.revokeObjectURL=()=>{};
    window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};window.HTMLDialogElement.prototype.close=function(){const wasOpen=this.open;this.open=false;if(wasOpen)this.dispatchEvent(new window.Event('close'));};
    for(const [key,value]of Object.entries(local))window.localStorage.setItem(key,value);
    for(const [key,value]of Object.entries(session))window.sessionStorage.setItem(key,value);
    if(configured){window.localStorage.setItem('qicheng.tutor.model.v1',JSON.stringify(model));window.sessionStorage.setItem('qicheng.tutor.model.v1','synthetic-shared-session-key');}
    let workAPI;
    Object.defineProperty(window,'AcademyCourseWorks',{configurable:true,get:()=>workAPI,set(value){workAPI=value;const create=value.createStore;value.createStore=(...args)=>{const instance=create(...args),save=instance.save;instance.save=async record=>{if(saveBarrier)await saveBarrier(record);return save(record);};return instance;};}});
    window.fetch=async(url,init)=>{assert.equal(url,model.baseUrl+'/chat/completions','only the explicit synthetic model may be contacted');const body=JSON.parse(init.body);requests.push({body,signal:init.signal});assert.equal(init.headers.Authorization,'Bearer synthetic-shared-session-key','the home/lab uses the same configured session model key');assert.ok(responder,'unexpected model request');return responder({body,signal:init.signal});};
  }});
  w=dom.window;d=w.document;await new Promise(resolve=>w.addEventListener('load',resolve,{once:true}));store=w.AcademyCourseWorks.createStore(w.AcademyTutorCatalog);
}
function click(selector){const node=d.querySelector(selector);assert.ok(node,selector);assert.equal(node.disabled,false,selector);node.click();return node;}
function write(selector,value){const node=d.querySelector(selector);assert.ok(node,selector);node.value=value;node.dispatchEvent(new w.Event('input',{bubbles:true}));return node;}
async function confirmCoachSave(slug){await waitFor(()=>d.querySelector('#app-dialog').open&&d.querySelector('#coach-save-confirm'),'save-work destination dialog');if(slug){d.querySelector('#coach-save-course').value=slug;}click('#coach-save-confirm');}
const home=()=>JSON.parse(w.localStorage.getItem(homeKey));
const lab=()=>JSON.parse(w.localStorage.getItem(labKey));
async function route(hash){if(w.location.hash===hash)return;const event=new Promise(resolve=>w.addEventListener('hashchange',resolve,{once:true}));w.location.hash=hash;await event;}
function homeSubmit(text){write('#home-intent',text);click('#home-intent-form button[type="submit"]');}
function labSubmit(text){write('#lab-material',text);click('#lab-material-form button[type="submit"]');}
function close(){assert.deepEqual(errors,[],'the new screens have no unhandled DOM exceptions');dom.window.close();dom=null;}
async function baselineAndSaving(){
  await boot();
  assert.equal(d.querySelector('.home-workspace').dataset.mode,'map');
  const draft='合成任务：把活动筹备记录整理成待办。';homeSubmit(draft);
  assert.equal(requests.length,0);assert.equal(home().draft,draft);assert.ok(d.querySelector('#app-dialog').open);assert.match(d.querySelector('#app-dialog').textContent,/配置自己的模型/);
  click('[data-action="close-dialog"]');click('[data-home-action="sample"]');assert.match(home().draft,/合成示例资料/);const sample=home().draft;
  click('[data-home-mode="map"]');assert.equal(d.querySelector('#home-intent').value,sample);click('[data-home-mode="agent"]');assert.equal(d.querySelector('.home-followup textarea').value,sample);
  w.localStorage.setItem('qicheng.tutor.model.v1',JSON.stringify(model));w.sessionStorage.setItem('qicheng.tutor.model.v1','synthetic-shared-session-key');
  const output='# 合成会议待办\n\n| 事项 | 负责人 |\n| --- | --- |\n| 核对报名表 | 待确认 |\n\n<script>window.CAPTURED_XSS=1</script>\n<img src=x onerror="window.CAPTURED_XSS=2">\n[不能运行](javascript:alert(1))';
  responder=({body})=>{assert.equal(body.response_format.json_schema.name,'qicheng_home_coach');assert.equal(body.messages.at(-1).content,sample);assert.match(body.messages[0].content,/没有文件运行/);return jsonReply({text:'已按资料整理，负责人待确认。\n<img src=x onerror="bad()">',artifact:output,title:'合成标题 <script>bad()</script>'});};
  homeSubmit(sample);await waitFor(()=>home()?.artifact===output&&!d.querySelector('.home-pending'),'home model response');
  assert.equal(home().draft,'');assert.equal(home().messages.filter(m=>m.role==='user').length,1);assert.equal(d.querySelector('.home-deliverable h2').textContent,'合成标题 <script>bad()</script>');
  assert.equal(d.querySelectorAll('#main script,#main img[onerror],#main a[href^="javascript:"]').length,0,'model Markdown is rendered with the actual safe renderer');assert.equal(w.CAPTURED_XSS,undefined);
  const existing=work('existing-protected');await store.save(existing);click('[data-home-action="save"]');await confirmCoachSave('weekly-report');await waitFor(async()=> (await store.list()).length===2,'actual saved home work');
  const saved=await store.list();assert.ok(saved.some(r=>r.text===output&&r.slug==='weekly-report'),'the actual save dialog archives to the selected course, not meeting by default');assert.equal(saved.find(r=>r.id===existing.id).text,existing.text);
  await route('#/artifacts');await waitFor(()=>d.querySelector('[data-saved-works]')?.textContent.includes('合成标题'),'saved home result displayed');assert.equal(d.querySelectorAll('#main script,#main img[onerror]').length,0);
  await route('#/overview');click('[data-home-mode="map"]');await waitFor(()=>d.querySelector('[data-home-receipts]')?.textContent.includes('合成标题'),'home receipt reflects real IDB work');
  close();
}
async function cancellationsAndPendingDraft(){
  await boot({configured:true});
  let release;responder=()=>new Promise(resolve=>{release=resolve;});
  const task='合成 pending draft：先按旧素材整理。';homeSubmit(task);await waitFor(()=>release&&d.querySelector('.home-pending'),'home pending');
  const first=requests.at(-1);click('[data-home-mode="map"]');
  const sampleButton=d.querySelector('[data-home-action="sample"]');assert.ok(sampleButton);sampleButton.click();
  const pendingDraft=home().draft;
  click('[data-home-mode="agent"]');assert.ok(d.querySelector('[data-home-action="stop"]'),'pending work remains stoppable after returning from map');
  release(jsonReply({text:'已收到旧任务。',artifact:'# 旧素材的合成结果',title:'旧任务'}));await waitFor(()=>!d.querySelector('.home-pending'),'pending home completion');
  if(pendingDraft!==task)assert.equal(home().draft,pendingDraft,'choosing a new sample while a request is pending cannot be erased by that earlier answer');
  let late;responder=()=>new Promise(resolve=>{late=resolve;});homeSubmit('合成请求：我要中途停止。');await waitFor(()=>late,'pending before cancel');const stopped=requests.at(-1);click('[data-home-action="stop"]');assert.equal(stopped.signal.aborted,true);await waitFor(()=>!d.querySelector('.home-pending'),'cancel reflected');assert.equal(home().draft,'合成请求：我要中途停止。');
  const before=home().artifact;late(jsonReply({text:'迟到回复',artifact:'# MUST_NOT_REPLACE_ON_CANCEL',title:'late'}));await nextTick();assert.equal(home().artifact,before);
  let navigation;responder=()=>new Promise(resolve=>{navigation=resolve;});homeSubmit('合成请求：离页保留这条消息。');await waitFor(()=>navigation,'pending before navigation');const departing=requests.at(-1);await route('#/tasks');assert.equal(departing.signal.aborted,true);navigation(jsonReply({text:'迟到离页回复',artifact:'# MUST_NOT_REPLACE_AFTER_NAV',title:'late'}));await nextTick();assert.equal(home().artifact,before);assert.equal(home().draft,'合成请求：离页保留这条消息。');
  assert.equal(first.signal.aborted,false,'successful completed request did not turn into a cancellation');close();
}
async function laboratory(){
  await boot({hash:'#/tasks'});
  const missing='合成实验室资料：负责人尚未决定。';labSubmit(missing);assert.equal(requests.length,0);assert.equal(lab().material,missing);assert.ok(d.querySelector('#app-dialog').open);click('[data-action="close-dialog"]');
  w.localStorage.setItem('qicheng.tutor.model.v1',JSON.stringify(model));w.sessionStorage.setItem('qicheng.tutor.model.v1','synthetic-shared-session-key');
  for(const [index,checked]of [[0,true],[1,false],[2,true]]){const field=d.querySelector('[data-lab-check="'+index+'"]');field.checked=checked;field.dispatchEvent(new w.Event('change',{bubbles:true}));}
  const material='[合成会议资料]\nM01 周五整理第一版海报。\nM02 报名表需要核对，负责人未定。';
  responder=({body})=>{assert.equal(body.response_format.json_schema.name,'qicheng_task_lab');assert.ok(body.messages.at(-1).content.includes(material));assert.match(body.messages[0].content+body.messages.at(-1).content,/缺失负责人时明确标出/);assert.match(body.messages[0].content+body.messages.at(-1).content,/沟通话术/);assert.doesNotMatch(body.messages[0].content+body.messages.at(-1).content,/150 字内/);return jsonReply({artifact:'# 合成实验成稿\n\n核对报名表：负责人 [待确认]。\n\n<img src=x onerror="bad()">',feedback:'M02没有决定负责人，需要本人确认。<script>bad()</script>'});};
  labSubmit(material);await waitFor(()=>lab()?.output?.startsWith('# 合成实验成稿')&&!d.querySelector('[data-lab-action="stop"]'),'lab generated artifact');assert.equal(lab().constraints.join(','),'true,false,true');assert.equal(d.querySelectorAll('#main script,#main img[onerror]').length,0);
  assert.match(d.querySelector('.lab-result-card .badge').textContent,/待本人核对/,'model response cannot turn into human acceptance');click('[data-lab-action="save"]');await confirmCoachSave('customer-feedback');await waitFor(async()=> (await store.list()).length===1,'actual lab work saved');const record=(await store.list())[0];assert.equal(record.text,lab().output);assert.equal(record.note,lab().feedback);assert.equal(record.slug,'customer-feedback');
  await route('#/artifacts');await waitFor(()=>d.querySelector('[data-saved-works]')?.textContent.includes('三步实验'),'lab work in results');await route('#/tasks');assert.equal(d.querySelector('#lab-material').value,material);
  let release;responder=()=>new Promise(resolve=>{release=resolve;});labSubmit('合成：停止时保留资料');await waitFor(()=>release,'lab pending');const request=requests.at(-1),previous=lab().output;click('[data-lab-action="stop"]');assert.equal(request.signal.aborted,true);await waitFor(()=>!d.querySelector('[data-lab-action="stop"]'),'lab stopped');release(jsonReply({artifact:'# MUST_NOT_SAVE_LATE_LAB',feedback:'late'}));await nextTick();assert.equal(lab().output,previous);assert.equal(lab().material,'合成：停止时保留资料');
  let navigation;responder=()=>new Promise(resolve=>{navigation=resolve;});labSubmit('合成：离页不覆盖旧结果');await waitFor(()=>navigation,'lab pending before leaving');const departed=requests.at(-1);await route('#/overview');assert.equal(departed.signal.aborted,true);navigation(jsonReply({artifact:'# MUST_NOT_SAVE_LAB_AFTER_NAV',feedback:'late'}));await nextTick();assert.equal(lab().output,previous);close();
}
async function maximumLabMaterial(){
  await boot({hash:'#/tasks',configured:true});let received=false;
  responder=({body})=>{received=true;assert.ok(body.messages.at(-1).content.includes('材'.repeat(1200)));assert.match(body.messages[0].content+body.messages.at(-1).content,/缺失负责人/);return jsonReply({artifact:'# 合法上限素材的合成结果',feedback:'仅验证输入边界，不作业务结论。'});};
  labSubmit('材'.repeat(1200));await waitFor(()=>received||d.querySelector('[role="alert"]'),'max-length material accepted or diagnosed');assert.equal(received,true,'a valid 1200-character material must not exceed the provider limit when instruction labels are added');await waitFor(()=>lab()?.output?.includes('合法上限素材'),'max lab success');close();
}
async function asynchronousSaveVersion(){
  await boot({configured:true});let answer=0;
  responder=()=>jsonReply({text:'合成回复 '+(++answer),artifact:'# 合成稿 '+answer,title:'版本 '+answer});homeSubmit('合成：生成第一版。');await waitFor(()=>home()?.artifact==='# 合成稿 1','first version');
  let release,started;saveBarrier=record=>new Promise(resolve=>{started=record;release=resolve;});click('[data-home-action="save"]');await confirmCoachSave();await waitFor(()=>started,'first save held');click('[data-action="close-dialog"]');await nextTick();assert.equal(started.text,'# 合成稿 1');
  const send=d.querySelector('#home-intent-form button[type="submit"]');
  if(!send.disabled){homeSubmit('合成：保存期间继续改成第二版。');await waitFor(()=>home()?.artifact==='# 合成稿 2','second version while first save pending');}
  release();saveBarrier=null;await waitFor(async()=> (await store.list()).length===1,'held save committed');
  if(home().artifact==='# 合成稿 2')assert.equal(d.querySelector('[data-home-action="save"]').disabled,false,'saving an old version must not mark a new artifact saved');
  assert.equal((await store.list())[0].text,'# 合成稿 1');close();
}
async function fullWorksDoNotOverwrite(){
  await boot({configured:true});for(let i=0;i<3;i++)await store.save(work('protected-'+i));const before=await store.list();
  responder=()=>jsonReply({text:'合成回复',artifact:'# 第四份草稿保留在首页',title:'不能静默覆盖已有作品'});homeSubmit('合成：归档已满仍保留新草稿。');await waitFor(()=>home()?.artifact==='# 第四份草稿保留在首页','full archive draft');click('[data-home-action="save"]');await confirmCoachSave('meeting');await waitFor(()=>d.querySelector('#toast').textContent.includes('3')||d.querySelector('[data-home-action="save"]')?.textContent.includes('已保存'),'save result at works limit');
  assert.ok(d.querySelector('#app-dialog').open,'failed save keeps destination choices and draft available');click('[data-action="close-dialog"]');await waitFor(()=>d.querySelector('[data-home-action="save"]')?.disabled===false,'failed save cancelled and retryable');const after=await store.list();assert.equal(after.length,3,'three per-course records cannot be bypassed');for(const original of before)assert.equal(after.find(row=>row.id===original.id)?.text,original.text,'a general homepage draft must not silently replace course work');assert.equal(home().artifact,'# 第四份草稿保留在首页');assert.equal(d.querySelector('[data-home-action="save"]').disabled,false,'a quota failure remains retryable and does not claim saved');close();
}
async function maximumLabFeedbackSave(){
  await boot({hash:'#/tasks',configured:true});const feedback='合成复盘提示：'+('需保留原资料依据。'.repeat(300)).slice(0,2700);assert.ok(feedback.length>2000&&feedback.length<=3000);
  responder=()=>jsonReply({artifact:'# 合成文稿\n合法长复盘不会让文稿无法归档。',feedback});labSubmit('合成：检查回复允许的长复盘保存边界。');await waitFor(()=>lab()?.feedback===feedback,'long feedback response');click('[data-lab-action="save"]');await confirmCoachSave('weekly-report');await waitFor(async()=> (await store.list()).length===1,'long feedback saved through actual dialog');const record=(await store.list())[0];assert.equal(record.note,feedback.slice(0,2000));assert.equal(lab().feedback,feedback,'the full original feedback remains available in the workspace');assert.equal(record.slug,'weekly-report');close();
}
async function lateSaveKeepsNewDialog(){
  await boot({configured:true});responder=()=>jsonReply({text:'合成回复',artifact:'# 合成异步保存稿',title:'迟到保存窗口保护'});homeSubmit('合成：本次只检查异步保存和新窗口的隔离。');await waitFor(()=>home()?.artifact==='# 合成异步保存稿','save dialog fixture');
  let release,started;saveBarrier=record=>new Promise(resolve=>{started=record;release=resolve;});click('[data-home-action="save"]');await confirmCoachSave('weekly-report');await waitFor(()=>started,'save is pending in the actual store wrapper');click('[data-action="close-dialog"]');await nextTick();click('[data-home-action="model"]');assert.ok(d.querySelector('#app-dialog').open);assert.match(d.querySelector('#app-dialog').textContent,/配置自己的模型/);
  release();saveBarrier=null;await waitFor(async()=> (await store.list()).length===1,'earlier submitted save completed');await nextTick();assert.ok(d.querySelector('#app-dialog').open,'an earlier save that outlived its own dialog must not close the newer model-settings dialog');assert.match(d.querySelector('#app-dialog').textContent,/配置自己的模型/);click('[data-action="close-dialog"]');close();
}
async function clientPracticeKeepsStudyPlanOptional(){
  await boot({hash:'#/workshop/rental-home-setup',configured:true});
  await waitFor(()=>d.querySelector('.harness-client-badge'),'client practice entry');
  assert.equal(d.querySelector('#app-dialog').open,false,'a direct client-course link does not ask for a global study plan');
  assert.equal(d.querySelector('#goal-form'),null);assert.equal(requests.length,0);
  const modelBefore=w.localStorage.getItem('qicheng.tutor.model.v1'),keyBefore=w.sessionStorage.getItem('qicheng.tutor.model.v1');
  await route('#/settings');click('[data-action="goal"]');
  assert.equal(d.querySelector('#app-dialog').open,true);assert.match(d.querySelector('.learning-plan-intro').textContent,/进入实战无需先填写/);
  await route('#/workshop/rental-home-setup');
  await waitFor(()=>d.querySelector('.harness-client-badge'),'return to client course');
  assert.equal(d.querySelector('#app-dialog').open,false,'an unrelated study-plan dialog does not cover the client-course route');
  await route('#/settings');click('[data-action="goal"]');d.querySelector('#goal-minutes').value='120';
  d.querySelector('#goal-form').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
  await waitFor(()=>!d.querySelector('#app-dialog').open&&d.querySelector('#toast').textContent.includes('目标已更新'),'optional plan saved');
  assert.equal(JSON.parse(w.localStorage.getItem('qicheng.agent-academy.v1')).profile.weeklyMinutes,120);
  assert.equal(w.localStorage.getItem('qicheng.tutor.model.v1'),modelBefore);assert.equal(w.sessionStorage.getItem('qicheng.tutor.model.v1'),keyBefore);assert.equal(requests.length,0);
  close();
}
function chooseBackup(value){const field=d.querySelector('#backup-file');Object.defineProperty(field,'files',{configurable:true,value:[new File([JSON.stringify(value)],'synthetic-home-lab-backup.json',{type:'application/json'})]});field.dispatchEvent(new w.Event('change',{bubbles:true}));}
async function importBackup(value){chooseBackup(value);await waitFor(()=>d.querySelector('#app-dialog').open,'workspace restore preview');click('[data-action="restore-backup"]');await waitFor(()=>!d.querySelector('#app-dialog').open&&d.querySelector('#toast').textContent==='学习记录已恢复。','workspace restore commit');}
const clone=value=>JSON.parse(JSON.stringify(value));
const typographyKey='qicheng.font-size.v1',learningKey='qicheng.agent-academy.v1',modelKey='qicheng.tutor.model.v1';
const storageSnapshot=storage=>Object.fromEntries(Array.from({length:storage.length},(_,index)=>{const key=storage.key(index);return [key,storage.getItem(key)];}));
function selectFontSize(value){const field=d.querySelector('input[type="radio"][data-font-size-choice="'+value+'"]');assert.ok(field,'settings exposes the real '+value+' font-size radio');field.checked=true;field.dispatchEvent(new w.Event('change',{bubbles:true}));return field;}
async function typographyPreferencePersistence(){
  await boot({hash:'#/settings',configured:true});assert.ok(w.AcademyTypography,'the head bootstrap exposes the actual typography API');
  const syntheticLearning=w.AgentLearningCore.createState(w.AgentCourseContent);syntheticLearning.tasks.meeting.output='# Synthetic learning text must remain byte-identical';const learningBytes=JSON.stringify(syntheticLearning);w.localStorage.setItem(learningKey,learningBytes);const modelBytes=w.localStorage.getItem(modelKey),credentialBytes=w.sessionStorage.getItem(modelKey),originalWork=work('font-size-protected','Font preference must not replace this saved work.');await store.save(originalWork);
  assert.equal(d.querySelectorAll('input[data-font-size-choice]').length,4);selectFontSize('large');assert.equal(w.AcademyTypography.get(),'large');assert.equal(w.localStorage.getItem(typographyKey),'large');assert.equal(d.documentElement.dataset.fontSize,'large');assert.equal(d.documentElement.style.getPropertyValue('--academy-font-scale'),'1.3');assert.ok(d.querySelector('[data-font-size-current]').textContent.includes('130%'));assert.equal(w.localStorage.getItem(learningKey),learningBytes);assert.equal(w.localStorage.getItem(modelKey),modelBytes);assert.equal(w.sessionStorage.getItem(modelKey),credentialBytes);assert.equal((await store.list())[0].text,originalWork.text);
  for(const hash of ['#/route','#/tutor/meeting','#/workshop/personal-site','#/settings']){await route(hash);assert.equal(w.AcademyTypography.get(),'large');assert.equal(d.documentElement.dataset.fontSize,'large');assert.equal(w.localStorage.getItem(learningKey),learningBytes,'cross-route font application cannot rewrite learning bytes');assert.equal(w.localStorage.getItem(modelKey),modelBytes);assert.equal(w.sessionStorage.getItem(modelKey),credentialBytes);}
  const local=storageSnapshot(w.localStorage),session=storageSnapshot(w.sessionStorage),database=w.indexedDB;close();await boot({hash:'#/settings',local,session,database});assert.equal(w.AcademyTypography.get(),'large','cold page boot restores the persisted preference before settings renders');assert.equal(d.documentElement.dataset.fontSize,'large');assert.equal(d.querySelector('[data-font-size-choice="large"]').checked,true);assert.equal(w.localStorage.getItem(learningKey),learningBytes);assert.equal(w.localStorage.getItem(modelKey),modelBytes);assert.equal(w.sessionStorage.getItem(modelKey),credentialBytes);assert.equal((await store.list())[0].text,originalWork.text);
  const beforePreference=w.localStorage.getItem(typographyKey);w.dispatchEvent(new w.StorageEvent('storage',{key:typographyKey,newValue:'comfortable'}));assert.equal(w.AcademyTypography.get(),'comfortable');assert.equal(d.querySelector('[data-font-size-choice="comfortable"]').checked,true);assert.equal(w.localStorage.getItem(typographyKey),beforePreference,'receiving a remote preference must not write it back and cause a loop');assert.equal(w.localStorage.getItem(learningKey),learningBytes);assert.equal(w.localStorage.getItem(modelKey),modelBytes);assert.equal(w.sessionStorage.getItem(modelKey),credentialBytes);assert.equal(requests.length,0,'font preferences never call the configured model');close();
}

async function workspaceBackup(){
  await boot({configured:true});responder=()=>jsonReply({text:'合成备份回应',artifact:'# 合成备份文稿',title:'备份中的成稿'});homeSubmit('合成：生成待备份首页文稿。');await waitFor(()=>home()?.artifact==='# 合成备份文稿','home state for backup');write('#home-intent','首页未发送的新资料，备份中保留。');
  await route('#/tasks');responder=()=>jsonReply({artifact:'# 合成实验室备份稿',feedback:'合成复盘：原文中的负责人仍待确认。'});labSubmit('实验室备份资料');await waitFor(()=>lab()?.output==='# 合成实验室备份稿','lab state for backup');write('#lab-material','实验室未发送的修订素材');const constraint=d.querySelector('[data-lab-check="2"]');constraint.checked=true;constraint.dispatchEvent(new w.Event('change',{bubbles:true}));w.AcademyTheme.set('lavender');w.AcademyTypography.set('large');w.localStorage.setItem('qicheng.coach.style.v1','fast');
  const savedWork=work('backup-protected','真实IDB合成作品原字节');await store.save(savedWork);const assetStore=w.AcademyWorkshopAssets.createStore(),bytes=new TextEncoder().encode('order_id,amount\n0001,0.10\n').buffer,asset=await assetStore.put('excel-analysis',{name:'backup-source.csv',bytes,role:'input'});
  await route('#/settings');click('[data-action="export"]');await waitFor(()=>downloads.some(blob=>blob.type.startsWith('application/json')),'complete workspace backup export');const exported=JSON.parse(await downloads.findLast(blob=>blob.type.startsWith('application/json')).text());assert.equal(exported.version,5);assert.equal(exported.workspace.theme,'lavender');assert.equal(exported.workspace.coachStyle,'fast');assert.equal(exported.workspace.fontSize,'large');assert.equal(exported.workspace.home.draft,'首页未发送的新资料，备份中保留。');assert.equal(exported.workspace.lab.material,'实验室未发送的修订素材');assert.equal(exported.workspace.lab.constraints[2],true);assert.equal(exported.courseWorks.length,1);assert.equal(exported.workshopFiles.length,1);assert.equal(JSON.stringify(exported).includes('synthetic-shared-session-key'),false,'the model credential is not a workspace backup field');assert.equal(JSON.stringify(exported).includes('synthetic-home-lab.invalid'),false,'model endpoint is not included either');
  await route('#/overview');write('#home-intent','AFTER_BACKUP_HOME');await route('#/tasks');write('#lab-material','AFTER_BACKUP_LAB');w.AcademyTheme.set('dark');w.AcademyTypography.set('standard');w.localStorage.setItem('qicheng.coach.style.v1','coach');await store.remove(savedWork.id);await assetStore.remove('excel-analysis',asset.id);await route('#/settings');
  await importBackup(exported);assert.deepEqual(home(),exported.workspace.home);assert.deepEqual(lab(),exported.workspace.lab);assert.equal(w.AcademyTheme.get(),'lavender');assert.equal(w.AcademyTypography.get(),'large');assert.equal(w.localStorage.getItem('qicheng.coach.style.v1'),'fast');assert.equal((await store.list())[0].text,savedWork.text);const restored=await assetStore.read('excel-analysis',asset.id);assert.equal(restored.sha256,asset.sha256);assert.deepEqual(Array.from(new Uint8Array(restored.bytes)),Array.from(new Uint8Array(bytes)));
  // Strict invalid workspace data is rejected before any LS or IDB replacement.
  for(const mutate of [raw=>{raw.workspace.home.artifact='x'.repeat(20001);},raw=>{raw.workspace.lab.constraints=['bad',false,true];},raw=>{raw.workspace.theme='unknown-theme';},raw=>{raw.workspace.fontSize='invalid-font-size';},raw=>{raw.workspace.fontSize=null;},raw=>{raw.workspace.fontSize={scale:99};},raw=>{raw.workspace.extra='unrecognized';}]){const invalid=clone(exported);mutate(invalid);const beforeHome=clone(home()),beforeLab=clone(lab()),beforeWorks=clone(await store.list()),beforeAssets=(await assetStore.list()).map(a=>({id:a.id,sha256:a.sha256})),beforeLocal=storageSnapshot(w.localStorage),beforeSession=storageSnapshot(w.sessionStorage);d.querySelector('#toast').textContent='';chooseBackup(invalid);await waitFor(()=>d.querySelector('#toast').textContent.includes('无法恢复'),'invalid workspace rejected');assert.equal(d.querySelector('#app-dialog').open,false);assert.deepEqual(home(),beforeHome);assert.deepEqual(lab(),beforeLab);assert.deepEqual(clone(await store.list()),beforeWorks);assert.deepEqual((await assetStore.list()).map(a=>({id:a.id,sha256:a.sha256})),beforeAssets);assert.equal(w.AcademyTheme.get(),'lavender');assert.equal(w.AcademyTypography.get(),'large');assert.deepEqual(storageSnapshot(w.localStorage),beforeLocal,'invalid workspace/font-size must be rejected before any local-storage replacement');assert.deepEqual(storageSnapshot(w.sessionStorage),beforeSession,'invalid backup cannot alter model session credentials');}
  const oldWorkspace=clone(exported);delete oldWorkspace.workspace.fontSize;w.AcademyTypography.set('comfortable');await importBackup(oldWorkspace);assert.equal(w.AcademyTypography.get(),'comfortable','old optional workspace without fontSize preserves the current preference');assert.equal(w.localStorage.getItem(typographyKey),'comfortable');assert.equal(w.localStorage.getItem(modelKey),JSON.stringify(model));assert.equal(w.sessionStorage.getItem(modelKey),'synthetic-shared-session-key');
  // Older v5 exports omit the optional workspace and must retain all new data.
  await route('#/overview');write('#home-intent','NEW_HOME_RETAINED_FOR_OLD_BACKUP');await route('#/tasks');write('#lab-material','NEW_LAB_RETAINED_FOR_OLD_BACKUP');w.AcademyTheme.set('mint');w.AcademyTypography.set('extra-large');w.localStorage.setItem('qicheng.coach.style.v1','coach');const currentHome=clone(home()),currentLab=clone(lab()),old=clone(exported);delete old.workspace;await route('#/settings');await importBackup(old);assert.deepEqual(home(),currentHome);assert.deepEqual(lab(),currentLab);assert.equal(w.AcademyTheme.get(),'mint');assert.equal(w.AcademyTypography.get(),'extra-large');assert.equal(w.localStorage.getItem('qicheng.coach.style.v1'),'coach');close();
}
(async()=>{
  for(const [name,run]of [['baseline, shared model, safe render and real save',baselineAndSaving],['pending draft, stop and stale navigation',cancellationsAndPendingDraft],['lab constraints, save and cancellation',laboratory],['maximum valid material',maximumLabMaterial],['long feedback saved without losing source',maximumLabFeedbackSave],['asynchronous artifact save identity',asynchronousSaveVersion],['existing course works preserved at capacity',fullWorksDoNotOverwrite],['late save does not close a newer dialog',lateSaveKeepsNewDialog],['client practice keeps study-plan settings optional',clientPracticeKeepsStudyPlanOptional],['font-size settings, cold boot, cross-route and data preservation',typographyPreferencePersistence],['workspace full backup, strict font-size rejection and old-backup retention',workspaceBackup]]){await run();console.log('PASS: '+name);}
  console.log('LIMIT: model decisions are explicit synthetic fixtures; real HTTP body construction, Markdown renderer, application events and IndexedDB persistence are exercised. No native visual proof or live model call.');
})().catch(error=>{console.error(error);dom?.window.close();process.exitCode=1;});
