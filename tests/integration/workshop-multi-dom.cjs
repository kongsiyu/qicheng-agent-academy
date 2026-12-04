/* Full-app multi-project isolation. All records and model output below are synthetic fixtures. */
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const dependencies=process.env.QICHENG_TEST_DEPS_ROOT;
if(!dependencies)throw Error('Set QICHENG_TEST_DEPS_ROOT to the optional jsdom/fake-indexeddb directory.');
const {JSDOM,VirtualConsole,requestInterceptor}=require(path.join(dependencies,'node_modules/jsdom'));
const {indexedDB}=require(path.join(dependencies,'node_modules/fake-indexeddb'));
const Project=require('../../workshop-project.js');
const repo=path.resolve(__dirname,'../..'),ids=Array.from(Project.PROJECT_IDS);
const key=id=>'qicheng.workshop.'+id+'.v1',errors=[],downloads=[],requests=[];
let dom,w,d,responder;
const virtualConsole=new VirtualConsole();
virtualConsole.on('jsdomError',error=>{if(!/navigation|scroll|media/i.test(error.message))errors.push(error.message);});
const resources={interceptors:[requestInterceptor(request=>{
 const pathname=new URL(request.url).pathname;
 return new Response(fs.readFileSync(path.join(repo,pathname)),{headers:{'Content-Type':pathname.endsWith('.css')?'text/css':'application/javascript'}});
})]};
const clone=value=>JSON.parse(JSON.stringify(value));
const note=(content,id='intent')=>({id,kind:'note',title:'项目方向',content,path:''});
const file=(content,id='home')=>({id,kind:'file',title:'当前成果',content,path:'index.html'});
function fixture(projectId){
 let record=Project.applyArtifacts(Project.create(projectId),[
  note(projectId+' 的合成测试项目；不代表真实完成。'),
  file('<!doctype html><html><head></head><body><h1>'+projectId+' 第一版</h1></body></html>')
 ],{source:'learner'});
 record=Project.setChat(record,{outbox:'',messages:[{role:'assistant',source:'guide',text:projectId+' 的独立对话。',at:'2026-12-03T12:00:00.000Z',courses:[]}]});
 return record;
}
async function boot(seed={},hash='#/workshop'){
 dom=new JSDOM(fs.readFileSync(path.join(repo,'index.html'),'utf8'),{url:'http://127.0.0.1:8781/'+hash,resources,runScripts:'dangerously',virtualConsole,beforeParse(window){
  window.indexedDB=indexedDB;window.Blob=Blob;window.File=File;window.AbortController=AbortController;window.AbortSignal=AbortSignal;window.TextEncoder=TextEncoder;window.TextDecoder=TextDecoder;
  window.URL.createObjectURL=blob=>{downloads.push(blob);return URL.createObjectURL(blob);};window.URL.revokeObjectURL=URL.revokeObjectURL;
  window.scrollTo=()=>{};window.HTMLElement.prototype.scrollIntoView=()=>{};window.matchMedia=()=>({matches:false});
  window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};window.HTMLDialogElement.prototype.close=function(){this.open=false;};
  window.fetch=async(url,options)=>{assert.equal(url,'https://model.fixture.invalid/v1/chat/completions','the suite must not probe real models or learner URLs');requests.push(JSON.parse(options.body));assert.ok(responder,'unexpected model call');return responder(options);};
  for(const [name,value]of Object.entries(seed))window.localStorage.setItem(name,value);
 }});
 w=dom.window;d=w.document;
 await new Promise(resolve=>w.addEventListener('load',resolve,{once:true}));
}
async function waitFor(predicate,label='condition'){
 for(let count=0;count<180;count++){if(await predicate())return;await new Promise(resolve=>setTimeout(resolve,10));}
 throw Error('Multi-workshop integration timed out: '+label+'; '+d.querySelector('#main').textContent.slice(-300));
}
async function route(hash){if(w.location.hash===hash)return;const changed=new Promise(resolve=>w.addEventListener('hashchange',resolve,{once:true}));w.location.hash=hash;await changed;}
const snapshot=id=>JSON.parse(w.localStorage.getItem(key(id)));
const snapshots=()=>Object.fromEntries(ids.map(id=>[id,snapshot(id)]));
function click(selector){const node=d.querySelector(selector);assert.ok(node,selector);assert.notEqual(node.disabled,true,selector);node.click();return node;}
function write(selector,value){const node=d.querySelector(selector);assert.ok(node,selector);node.value=value;node.dispatchEvent(new w.Event('input',{bubbles:true}));return node;}
function view(name){const menu=d.querySelector('.workshop-artifact-tools');assert.ok(menu);menu.open=true;click('[data-workshop-artifact-tab="'+name+'"]');}
function select(artifactId){const picker=d.querySelector('.workshop-artifact-picker');assert.ok(picker);picker.open=true;click('[data-workshop-artifact="'+artifactId+'"]');}
function submit(message){write('#workshop-chat-input',message);d.querySelector('#workshop-chat-form').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));}
function sse(value){return new Response('data: '+JSON.stringify({choices:[{delta:{content:JSON.stringify(value)}}]})+'\n\ndata: [DONE]\n\n',{headers:{'Content-Type':'text/event-stream'}});}
const modelReply=(artifacts=[],focus='')=>({text:'这是合成测试中的项目回复。',nextStep:'',artifacts,focus,courses:[]});
async function exportBackup(){
 const before=downloads.length;click('[data-action="export"]');await waitFor(()=>downloads.length>before,'backup download');
 return JSON.parse(await downloads.at(-1).text());
}
async function importBackup(backup){
 const field=d.querySelector('#backup-file');Object.defineProperty(field,'files',{configurable:true,value:[new File([JSON.stringify(backup)],'multi-fixture.json',{type:'application/json'})]});
 field.dispatchEvent(new w.Event('change',{bubbles:true}));await waitFor(()=>d.querySelector('#app-dialog').open,'restore preview');
 click('[data-action="restore-backup"]');await waitFor(()=>!d.querySelector('#app-dialog').open,'restore commit');
}
async function rejectBackup(backup){
 d.querySelector('#toast').textContent='';
 const field=d.querySelector('#backup-file');Object.defineProperty(field,'files',{configurable:true,value:[new File([JSON.stringify(backup)],'invalid-multi-fixture.json',{type:'application/json'})]});
 field.dispatchEvent(new w.Event('change',{bubbles:true}));await waitFor(()=>d.querySelector('#toast').textContent.includes('无法恢复'),'rejected backup');
 assert.equal(d.querySelector('#app-dialog').open,false);
}
function dispatch(name,record){const value=JSON.stringify(record);w.localStorage.setItem(name,value);w.dispatchEvent(new w.StorageEvent('storage',{key:name,newValue:value}));}
(async()=>{
 const seeded=Object.fromEntries(ids.map(id=>[key(id),JSON.stringify(fixture(id))]));
 seeded['qicheng.tutor.model.v1']=JSON.stringify({baseUrl:'https://model.fixture.invalid/v1',model:'synthetic-multi-model'});
 await boot(seeded);
 assert.equal(d.querySelectorAll('[data-workshop-card]').length,ids.length);
 assert.deepEqual(Array.from(d.querySelectorAll('[data-workshop-card]'),node=>node.dataset.workshopCard).sort(),ids.slice().sort());
 const initialCatalogRecords=snapshots();assert.ok(d.querySelector('.workshop-featured-banner'));assert.equal(d.querySelectorAll('[data-workshop-filter]').length,5);assert.equal(d.querySelectorAll('.workshop-level').length,3,'complexity labels remain available without imposing stages');click('[data-workshop-filter="work"]');assert.equal(d.querySelector('[data-workshop-filter="work"]').getAttribute('aria-pressed'),'true');assert.deepEqual(Array.from(d.querySelectorAll('[data-workshop-card]')).filter(card=>!card.hidden).map(card=>card.dataset.workshopCard),['csv-tool','excel-analysis','monthly-review']);assert.match(d.querySelector('.workshop-catalog-count').textContent,/3 个开放实战/);click('[data-workshop-filter="life"]');assert.deepEqual(Array.from(d.querySelectorAll('[data-workshop-card]')).filter(card=>!card.hidden).map(card=>card.dataset.workshopCard),['travel-plan']);click('[data-workshop-filter="all"]');assert.equal(Array.from(d.querySelectorAll('[data-workshop-card]')).filter(card=>!card.hidden).length,ids.length);assert.deepEqual(snapshots(),initialCatalogRecords,'direction filters never modify any project record');
 for(const projectId of ids){
  await route('#/workshop/'+projectId+'/intent');
  assert.match(d.querySelector('[data-workshop-messages]').textContent,new RegExp(projectId));
  assert.equal(d.querySelectorAll('.workshop-conversation').length,1);
  assert.equal(d.querySelector('.workshop-artifact-tools').open,false,'advanced actions begin collapsed');
  assert.equal(d.querySelector('.workshop-artifact-picker').open,false,'artifact picker begins collapsed');
  write('#workshop-chat-input',projectId+' 的尚未发送想法');
  assert.equal(snapshot(projectId).chat.outbox,projectId+' 的尚未发送想法');
 }
 const beforeTravelEdit=snapshots();
 await route('#/workshop/travel-plan/intent');view('edit');
 write('[data-workshop-artifact-field="content"]','只有旅行项目应该得到这段修改。');
 for(const projectId of ids.filter(id=>id!=='travel-plan'))assert.deepEqual(snapshot(projectId),beforeTravelEdit[projectId],'editing travel cannot rewrite '+projectId);
 select('home');assert.equal(d.querySelector('.workshop-artifact-tools').open,false);assert.equal(d.querySelector('.workshop-artifact-picker').open,false,'switching artifacts closes both optional menus');
 const priorDownloads=downloads.length;click('[data-workshop-action="download-artifact"]');assert.equal(downloads.length,priorDownloads+1,'shared project listeners still produce exactly one selected-file download');
 assert.match(await downloads.at(-1).text(),/travel-plan 第一版/);
 await route('#/artifacts');
 const packageBefore=downloads.length;click('[data-workshop-action="download-package"][data-workshop-project="csv-tool"]');await waitFor(()=>downloads.length>packageBefore,'inactive project package ready');assert.equal(downloads.length,packageBefore+1,'an inactive project artifact card downloads its own package only once');
 assert.equal(Buffer.from(await downloads.at(-1).arrayBuffer()).readUInt32LE(0),0x04034b50);
 const packageText=Buffer.from(await downloads.at(-1).arrayBuffer()).toString('utf8');assert.match(packageText,/csv-tool 第一版/);assert.doesNotMatch(packageText,/travel-plan 第一版/);
 await route('#/workshop/travel-plan/home');view('history');click('[data-workshop-action="checkpoint-version"]');const version=snapshot('travel-plan').history.at(-1);assert.ok(version);
 select('home');view('edit');write('[data-workshop-artifact-field="content"]','<h1>旅行第二版</h1>');
 select('intent');view('edit');write('[data-workshop-artifact-field="content"]','最新旅行意图必须保留，回退只恢复文件。');
 const othersBeforeRestore=Object.fromEntries(ids.filter(id=>id!=='travel-plan').map(id=>[id,snapshot(id)]));
 view('history');click('[data-workshop-version="'+version.id+'"]');click('[data-workshop-action="restore-version"]');assert.equal(d.querySelector('#app-dialog').open,true);
 click('[data-workshop-confirm-restore="'+version.id+'"]');
 assert.match(snapshot('travel-plan').artifacts.find(artifact=>artifact.id==='home').content,/travel-plan 第一版/);
 assert.match(snapshot('travel-plan').artifacts.find(artifact=>artifact.id==='intent').content,/最新旅行意图/);
 assert.ok(snapshot('travel-plan').history.some(item=>item.files.some(artifact=>artifact.content.includes('旅行第二版'))));
 for(const [id,value]of Object.entries(othersBeforeRestore))assert.deepEqual(snapshot(id),value);
 let finishPending,pendingSignal;responder=options=>{pendingSignal=options.signal;return new Promise(resolve=>{finishPending=resolve;});};
 submit('旅行项目里等待的合成请求');await waitFor(()=>finishPending,'pending travel request');const modelCount=snapshot('travel-plan').chat.messages.filter(message=>message.source==='model').length;
 await route('#/workshop/csv-tool/intent');assert.equal(pendingSignal.aborted,true,'leaving a project cancels its live request immediately');
 write('#workshop-chat-input','CSV项目独立的未发输入。');finishPending(sse(modelReply([note('这段过期回复不得保存','stale-result')],'stale-result')));await new Promise(resolve=>setTimeout(resolve,30));
 assert.equal(snapshot('travel-plan').chat.outbox,'旅行项目里等待的合成请求');assert.equal(snapshot('travel-plan').chat.messages.filter(message=>message.source==='model').length,modelCount);
 assert.equal(snapshot('travel-plan').artifacts.some(artifact=>artifact.id==='stale-result'),false);assert.equal(snapshot('csv-tool').chat.outbox,'CSV项目独立的未发输入。');assert.equal(d.querySelector('#workshop-chat-input').value,'CSV项目独立的未发输入。');
 const beforeRequests=requests.length;responder=()=>sse(modelReply([note('仅CSV项目收到这一条合成回复。','csv-result')],'csv-result'));
 submit('给CSV项目添加一条独立笔记。');await waitFor(()=>snapshot('csv-tool').artifacts.some(artifact=>artifact.id==='csv-result'),'csv model result');
 assert.equal(requests.length,beforeRequests+1,'one form submit reaches exactly one model request');
 for(const projectId of ids.filter(id=>id!=='csv-tool'))assert.equal(snapshot(projectId).artifacts.some(artifact=>artifact.id==='csv-result'),false);
 const csvInput=write('#workshop-chat-input','另一项目同步也不能夺走这个输入。');csvInput.focus();
 const remoteTravel=Project.upsert(snapshot('travel-plan'),note('旅行远端同步只改旅行项目。','remote-note'));
 dispatch(key('travel-plan'),remoteTravel);assert.equal(d.activeElement,csvInput);assert.equal(csvInput.value,'另一项目同步也不能夺走这个输入。');
 await route('#/artifacts');const backup=await exportBackup();assert.equal(backup.version,5);assert.deepEqual(Object.keys(backup.workshops).sort(),ids.slice().sort());
 const preserved=Object.fromEntries(ids.filter(id=>id!=='travel-plan').map(id=>[id,w.localStorage.getItem(key(id))]));
 let restoredTravel=Project.upsert(backup.workshops['travel-plan'],note('来自部分备份恢复的旅行笔记。','partial-note'));
 await importBackup({...backup,workshops:{'travel-plan':restoredTravel}});
 assert.ok(snapshot('travel-plan').artifacts.some(artifact=>artifact.id==='partial-note'));assert.ok(snapshot('travel-plan').history.length>0);
 for(const [id,text]of Object.entries(preserved))assert.equal(w.localStorage.getItem(key(id)),text,'partial v5 restore must keep missing project '+id);
 const exactBefore=Object.fromEntries(ids.map(id=>[id,w.localStorage.getItem(key(id))])),mainBefore=w.localStorage.getItem('qicheng.agent-academy.v1');
 for(const map of [{},{unknown:restoredTravel},{'travel-plan':backup.workshops['personal-site']}]){
  await rejectBackup({...backup,workshops:map});for(const [id,text]of Object.entries(exactBefore))assert.equal(w.localStorage.getItem(key(id)),text);assert.equal(w.localStorage.getItem('qicheng.agent-academy.v1'),mainBefore);
 }
 for(const version of [1,2,3,4]){
  const old={app:backup.app,version,state:backup.state,...(version>=3?{courseLibrary:backup.courseLibrary,tutorChats:backup.tutorChats}:{}),...(version>=4?{courseWorks:backup.courseWorks}:{})};
  await importBackup(old);for(const [id,text]of Object.entries(exactBefore))assert.equal(w.localStorage.getItem(key(id)),text,'old backup keeps '+id);
 }
 // Two projects can need the same course: the return banner should follow the actual originating project.
 const P=w.AcademyWorkshopProject;
 for(const projectId of ['personal-site','travel-plan']){
  const at=projectId==='personal-site'?'2026-12-03T10:00:00.000Z':'2026-12-03T11:00:00.000Z';
  let record=P.setHelp(snapshot(projectId),{courseSlug:'clarify-requirements',artifactId:'intent',issue:'项目中明确目标的合成卡点。'});record.help.at=at;
  record=P.setChat(record,{messages:[...record.chat.messages,{role:'assistant',source:'model',text:'可以按需补目标澄清方法。',at,courses:[{slug:'clarify-requirements',reason:'补齐当前项目最关键的一项条件。'}]}]});dispatch(key(projectId),record);
 }
 await route('#/workshop/travel-plan/intent');click('[data-workshop-course="clarify-requirements"]');await waitFor(()=>w.location.hash==='#/tutor/clarify-requirements','course route');
 assert.match(d.querySelector('.workshop-return-banner a').getAttribute('href'),/^#\/workshop\/travel-plan\//,'returning from a shared course must follow the travel project that opened it');
 dom.window.close();
 // A valid record under the wrong storage key is protected as raw input and never displayed/exported as the wrong project.
 const mismatched=JSON.stringify(fixture('personal-site'));
 await boot({[key('travel-plan')]:mismatched},'#/workshop/travel-plan');
 assert.ok(d.querySelector('.workshop-storage-warning'));assert.equal(w.localStorage.getItem(key('travel-plan')),mismatched);
 assert.equal(d.querySelector('[data-workshop-messages]').textContent.includes('personal-site 的独立对话'),false);
 click('[data-workshop-action="export-record"]');const protectedDraft=JSON.parse(await downloads.at(-1).text());assert.equal(protectedDraft['travel-plan'].projectId,'travel-plan');assert.equal(protectedDraft['travel-plan'].artifacts.length,0);
 assert.deepEqual(errors,[]);
 console.log('PASS: isolated delivery projects, collapsed beginner menus, single downloads, file-only history restore, pending/stale reply cancellation, input isolation, partial v5 restore and invalid-map rejection, shared-course return scope and mismatched storage protection.');
 console.log('LIMIT: all projects and model responses are synthetic fixtures; no real model, learner URL, native layout proof or deployment is used.');
 dom.window.close();
})().catch(error=>{console.error(error);if(dom)dom.window.close();process.exitCode=1;});
