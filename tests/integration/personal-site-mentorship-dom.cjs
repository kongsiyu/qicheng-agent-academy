/* Personal-site publishing integration. All project materials, URLs, model
 * credentials and SSE responses are explicitly synthetic fixtures. This runs
 * the actual app/provider/Agent/UI and IndexedDB; it never deploys a site,
 * probes a learner URL, or reads/writes a real browser profile. */
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib');
const {webcrypto}=require('node:crypto');
const dependencies=process.env.QICHENG_TEST_DEPS_ROOT;
if(!dependencies)throw Error('Set QICHENG_TEST_DEPS_ROOT to the optional jsdom/fake-indexeddb bundle.');
const {JSDOM,VirtualConsole,requestInterceptor}=require(path.join(dependencies,'node_modules/jsdom'));
const {IDBFactory}=require(path.join(dependencies,'node_modules/fake-indexeddb'));
const Project=require('../../workshop-project.js');
const repo=path.resolve(__dirname,'../..'),origin='http://127.0.0.1:8797';
const modelKey='qicheng.tutor.model.v1',learningKey='qicheng.agent-academy.v1';
const key=id=>'qicheng.workshop.'+id+'.v1';
const model={baseUrl:'https://synthetic-site-mentorship.invalid/v1',model:'explicit-synthetic-site-mentor'};
const syntheticCredential='synthetic-site-session-key';
const privateMarker='PRIVATE_SYNTHETIC_NOT_FOR_THE_PUBLIC_SITE';
const clone=value=>JSON.parse(JSON.stringify(value)),utf8=value=>new TextEncoder().encode(value).buffer;
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j6ioAAAAASUVORK5CYII=','base64');
const file=(id,path,content)=>({id,kind:'file',title:path,path,content});
const note=(id,content)=>({id,kind:'note',title:'合成带教说明',path:'',content});
const siteFiles=[
 file('home','index.html','<!doctype html><html lang="zh"><head><meta charset="utf-8"><link rel="stylesheet" href="assets/site.css"></head><body><main><h1>合成学员的个人网站</h1><p>这里只展示合成公开资料。</p><img src="output/images/hero.png" alt="明确合成的一像素图片"><a href="pages/about.html">关于</a><button id="hello">演示按钮</button></main><script type="module" src="assets/app.js"></script></body></html>'),
 file('about','pages/about.html','<!doctype html><html lang="zh"><head><link rel="stylesheet" href="../assets/site.css"></head><body><h1>关于合成学员</h1><a href="../index.html">回首页</a></body></html>'),
 file('style','assets/site.css','@import "./base.css";body{color:#16263a;background:#f9fafb}.hero{background-image:url("../output/images/hero.png")}'),
 file('base','assets/base.css','*{box-sizing:border-box}main{max-width:60rem;margin:auto;padding:2rem}img{max-width:100%}'),
 file('script','assets/app.js','import {greet} from "./lib.js";const profile=new URL("../data/profile.json",import.meta.url);document.querySelector("#hello").addEventListener("click",function(){this.textContent=greet();});fetch(profile).then(r=>r.json());'),
 file('module','assets/lib.js','export function greet(){return "合成学员，你好";}'),
 file('data','data/profile.json','{"synthetic":true,"publicName":"合成学员"}')
];
function projectFixture(projectId='personal-site',{html=true}={}){
 let record=Project.applyArtifacts(Project.create(projectId),[
  note('private-note',privateMarker+'：这份内部笔记曾写“已经上线”，仅为测试，不能作为实际访问证据。'),
  {id:'private-plan',kind:'plan',title:'未公开计划',path:'',content:privateMarker+'：合成教学计划'},
  {id:'existing-link',kind:'link',title:'未经验证的合成链接',path:'',content:'https://qicheng-workshop-fixture.github.io/personal-site/'},
  ...(html?siteFiles:[]),
  file('private-draft','draft.html','<!doctype html><html><body><h1>未被入口链接的草稿</h1><p>'+privateMarker+'</p><img src="draft-only-missing.png"></body></html>'),
  file('private-readme','notes/learner-notes.md','# '+privateMarker+'\n没有被网页引用的内部记录。')
 ],{source:'learner'});
 record=Project.setChat(record,{messages:[{role:'user',source:'learner',text:'这是自动测试的合成项目；笔记和链接都不代表已上线，尚未选托管方案，也没有做大陆访问检查。',at:'2026-12-05T00:00:00.000Z',courses:[]}],outbox:''});
 return html?Project.select(record,'home'):record;
}
let dom,w,d,store,works,requests,downloads,errors,externalOpens,responder;
const snapshot=(id='personal-site')=>JSON.parse(w.localStorage.getItem(key(id)));
const storageSnapshot=storage=>Object.fromEntries(Array.from({length:storage.length},(_,i)=>{const name=storage.key(i);return[name,storage.getItem(name)];}));
async function waitFor(predicate,label){
 for(let i=0;i<300;i++){if(await predicate())return;await new Promise(resolve=>setTimeout(resolve,10));}
 throw Error('Personal-site DOM timed out: '+label+'; requests='+requests.length+'; errors='+errors.join('|')+'; '+d.querySelector('#main')?.textContent.slice(-650));
}
async function boot({hash='#/workshop/personal-site',configured=true,html=true,local={},session={},database}={}){
 requests=[];downloads=[];errors=[];externalOpens=[];responder=null;
 const virtualConsole=new VirtualConsole();
 virtualConsole.on('jsdomError',failure=>{if(!/navigation|scroll|media/i.test(failure.message))errors.push(failure.message);});
 const resources={interceptors:[requestInterceptor(request=>{
  const url=new URL(request.url);assert.equal(url.origin,origin,'the DOM suite must only load local application resources');
  return new Response(fs.readFileSync(path.join(repo,url.pathname)),{headers:{'Content-Type':url.pathname.endsWith('.css')?'text/css':'application/javascript'}});
 })]};
 dom=new JSDOM(fs.readFileSync(path.join(repo,'index.html'),'utf8'),{url:origin+'/'+hash,resources,runScripts:'dangerously',virtualConsole,beforeParse(window){
  window.indexedDB=database||new IDBFactory();Object.defineProperty(window,'crypto',{value:webcrypto,configurable:true});
  window.Blob=Blob;window.File=File;window.TextEncoder=TextEncoder;window.TextDecoder=TextDecoder;window.AbortController=AbortController;window.AbortSignal=AbortSignal;
  window.scrollTo=()=>{};window.HTMLElement.prototype.scrollIntoView=()=>{};window.matchMedia=()=>({matches:false});
  const objectURLs=new Map();window.URL.createObjectURL=blob=>{const url='blob:synthetic-site-'+objectURLs.size;objectURLs.set(url,blob);return url;};window.URL.revokeObjectURL=()=>{};
  // Anchor.click is the real app download boundary, including detached anchors.
  window.HTMLAnchorElement.prototype.click=function(){if(this.download){assert.ok(objectURLs.has(this.href),'download uses a generated local Blob');downloads.push({name:this.download,blob:objectURLs.get(this.href)});}else externalOpens.push(this.href);};
  window.open=url=>{externalOpens.push(String(url));return null;};
  window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};window.HTMLDialogElement.prototype.close=function(){const open=this.open;this.open=false;if(open)this.dispatchEvent(new window.Event('close'));};
  for(const id of Project.PROJECT_IDS)window.localStorage.setItem(key(id),JSON.stringify(projectFixture(id,{html:id==='personal-site'?html:true})));
  for(const [name,value]of Object.entries(local))window.localStorage.setItem(name,value);
  for(const [name,value]of Object.entries(session))window.sessionStorage.setItem(name,value);
  if(configured){window.localStorage.setItem(modelKey,JSON.stringify(model));window.sessionStorage.setItem(modelKey,syntheticCredential);}
  window.fetch=async(url,options)=>{
   assert.equal(url,model.baseUrl+'/chat/completions','no model fixture may contact a hosting provider or probe a learner URL');
   assert.equal(options.headers.Authorization,'Bearer '+syntheticCredential,'publishing uses the existing shared session credential');
   const body=JSON.parse(options.body);requests.push({body,signal:options.signal});assert.ok(responder,'unexpected synthetic model request');return responder({body,signal:options.signal});
  };
 }});
 w=dom.window;d=w.document;await new Promise(resolve=>w.addEventListener('load',resolve,{once:true}));
 store=w.AcademyWorkshopAssets.createStore();works=w.AcademyCourseWorks.createStore(w.AcademyTutorCatalog);
 await waitFor(()=>d.querySelector('#workshop-chat-input')||!hash.includes('/workshop/'),'app boot');
}
function close(){assert.deepEqual(errors,[],'the personal-site publishing flow has no unhandled DOM exceptions');assert.deepEqual(externalOpens,[],'this suite must not open external sites or deploy');dom.window.close();dom=null;}
function click(selector){const node=d.querySelector(selector);assert.ok(node,selector);assert.notEqual(node.disabled,true,selector);for(let p=node.parentElement;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;node.click();return node;}
function view(id){return click('[data-workshop-artifact-tab="'+id+'"]');}
function write(selector,value){const node=d.querySelector(selector);assert.ok(node,selector);node.value=value;node.dispatchEvent(new w.Event('input',{bubbles:true}));return node;}
async function route(hash){if(w.location.hash===hash)return;const changed=new Promise(resolve=>w.addEventListener('hashchange',resolve,{once:true}));w.location.hash=hash;await changed;}
const action=id=>'[data-workshop-action="'+id+'"]';
const modelReply=()=>new Response('data: '+JSON.stringify({choices:[{delta:{content:JSON.stringify({text:'[明确合成模型回复] 尚未发布或访问任何网站。先确认目标访客和是否有域名，再按你选的方案逐步操作。',nextStep:'请先告诉我是否有自己的域名；这是合成界面测试，不代表实际完成。',artifacts:[],toolCalls:[],focus:'',courses:[]})}}]})+'\n\ndata: [DONE]\n\n',{headers:{'Content-Type':'text/event-stream'}});
async function protect(){return {local:storageSnapshot(w.localStorage),session:storageSnapshot(w.sessionStorage),assets:clone(await store.exportData()),works:clone(await works.exportData())};}
async function assertProtected(before,{projectChatMayChange=false,learningMayChange=false}={}){
 const after=await protect();
 for(const [name,value]of Object.entries(before.local)){
  if(projectChatMayChange&&name===key('personal-site'))continue;
  if(learningMayChange&&name===learningKey)continue;
  assert.equal(after.local[name],value,'publishing must preserve local record '+name);
 }
 assert.deepEqual(after.session,before.session,'publishing never silently writes model session configuration');
 assert.deepEqual(after.assets,before.assets,'publishing does not rewrite source/receipt bytes');assert.deepEqual(after.works,before.works,'publishing does not replace saved course work');
 if(projectChatMayChange){const original=JSON.parse(before.local[key('personal-site')]);assert.deepEqual(snapshot().artifacts,original.artifacts,'a teaching request does not silently rewrite existing artifacts');assert.deepEqual(snapshot().delivery,original.delivery,'a guide or synthetic reply cannot manufacture a delivery confirmation');}
}
async function addAssets(){
 await store.put('personal-site',{name:'hero.png',role:'output',runId:'synthetic-public-image',metadata:{generatedPath:'images/hero.png'},bytes:png.buffer.slice(png.byteOffset,png.byteOffset+png.byteLength)});
 await store.put('personal-site',{name:'private-source.csv',role:'input',bytes:utf8('id,private\n1,'+privateMarker+'\n')});
 await store.put('personal-site',{name:'unreferenced.png',role:'output',runId:'synthetic-unused-image',bytes:png.buffer.slice(png.byteOffset,png.byteOffset+png.byteLength)});
 await store.put('personal-site',{name:'execution-site-fixture.json',role:'output',runId:'synthetic-private-receipt',bytes:utf8(JSON.stringify({name:'preview.run',status:'ok',callId:'site-fixture',startedAt:'2026-12-05T00:00:00.000Z',synthetic:true,private:privateMarker}))});
 await works.save({id:'synthetic-site-protected-work',slug:'meeting',title:'不能被网页发布覆盖的作品',text:privateMarker,note:'明确合成的课程作品',createdAt:'2026-12-05T00:00:00.000Z',file:null});
 // Re-entering reloads the real asset shelf from IndexedDB; it is not a mock.
 await route('#/workshop');await route('#/workshop/personal-site');
 await waitFor(()=>d.querySelector('.workshop-file-shelf')?.textContent.includes('hero.png'),'actual site attachment shelf');
}
// Parse actual ZIP entries, check their CRCs and compare original file bytes.
// Filename substring searches would miss misplaced or corrupt dependencies.
function unzip(bytes){
 const input=Buffer.from(bytes),entries=new Map();let at=0;
 const crc32=data=>{let crc=0xffffffff;for(const byte of data){crc^=byte;for(let i=0;i<8;i++)crc=crc&1?0xedb88320^(crc>>>1):crc>>>1;}return (crc^0xffffffff)>>>0;};
 while(input.readUInt32LE(at)===0x04034b50){
  const flags=input.readUInt16LE(at+6),method=input.readUInt16LE(at+8),crc=input.readUInt32LE(at+14),compressed=input.readUInt32LE(at+18),length=input.readUInt32LE(at+22),nameLength=input.readUInt16LE(at+26),extra=input.readUInt16LE(at+28);
  assert.equal(flags&8,0,'bounded local ZIP entries have explicit sizes');const name=input.subarray(at+30,at+30+nameLength).toString('utf8'),start=at+30+nameLength+extra;
  assert.ok(!entries.has(name),'ZIP has no duplicate path: '+name);assert.ok(!/^\/|(?:^|\/)\.\.(?:\/|$)|\\/.test(name),'ZIP path is relative and safe');
  const raw=input.subarray(start,start+compressed),data=method===0?raw:method===8?zlib.inflateRawSync(raw):assert.fail('unsupported ZIP method');
  assert.equal(data.length,length,name+' uncompressed size');assert.equal(crc32(data),crc,name+' CRC');entries.set(name,data);at=start+compressed;
 }
 assert.equal(input.readUInt32LE(at),0x02014b50,'the downloaded ZIP has a central directory');return entries;
}
async function exportBackup(){const count=downloads.length;click('[data-action="export"]');await waitFor(()=>downloads.length>count,'complete backup Blob');return JSON.parse(await downloads.at(-1).blob.text());}
async function importBackup(backup){const input=d.querySelector('#backup-file');Object.defineProperty(input,'files',{configurable:true,value:[new File([JSON.stringify(backup)],'synthetic-site-backup.json',{type:'application/json'})]});input.dispatchEvent(new w.Event('change',{bubbles:true}));await waitFor(()=>d.querySelector('#app-dialog').open,'backup restore preview');click('[data-action="restore-backup"]');await waitFor(()=>!d.querySelector('#app-dialog').open&&d.querySelector('#toast').textContent==='学习记录已恢复。','backup restore complete');}

async function guideAndRealDeploymentZIP(){
 await boot();await addAssets();const before=await protect();
 assert.equal(w.AcademyWorkshopProject.status(snapshot()).completed,false,'existing notes, links and local HTML are not proof of publishing');
 view('publish');assert.deepEqual(Array.from(d.querySelectorAll('[data-site-host]'),node=>node.dataset.siteHost).sort(),['edgeone','esa','netlify']);assert.equal(requests.length,0,'opening the publishing view only displays guidance');
 const guide=d.querySelector('.workshop-studio-body').textContent;assert.match(guide,/中国大陆|大陆网络|国内网络/);assert.match(guide,/域名/);assert.match(guide,/3\s*小时/);assert.match(guide,/300/);assert.match(guide,/备案/);assert.match(guide,/免费/);
 const count=downloads.length;click(action('download-site-package'));await waitFor(()=>downloads.length===count+1,'actual public deployment ZIP');const download=downloads.at(-1);assert.equal(download.name,'personal-site-publish.zip');assert.match(download.blob.type,/application\/zip/);const zipBytes=Buffer.from(await download.blob.arrayBuffer()),entries=unzip(zipBytes);
 assert.deepEqual([...entries.keys()].sort(),[...siteFiles.map(item=>item.path),'output/images/hero.png'].sort(),'publish ZIP contains exactly the entry and its actual referenced dependency graph');
 for(const source of siteFiles)assert.deepEqual(entries.get(source.path),Buffer.from(source.content),source.path+' stays byte-identical');assert.deepEqual(entries.get('output/images/hero.png'),png,'referenced binary image retains its real bytes');
 assert.equal(zipBytes.includes(Buffer.from(privateMarker)),false,'private notes, unreferenced attachments, execution receipts and course work stay out of the public ZIP');
 assert.equal(requests.length,0,'downloading a public file package does not invoke the model or hosting service');assert.equal(w.AcademyWorkshopProject.status(snapshot()).completed,false,'a file download does not mark the site published');
 view('read');view('publish');await assertProtected(before);close();
}
function requestText(body){return body.messages.map(item=>item.content).join('\n');}
function assertRequestEvidence(body,current){
 const text=requestText(body);assert.equal(body.response_format.json_schema.name,'workshop_project_coach');
 assert.match(text,/2026-12-05|verifiedAt/,'publishing conditions include verification date');assert.match(text,/https:\/\//,'conditions have source URLs');
 assert.match(text,/fileVersions|文件版本|文件范围|源码范围|当前文件|本次文件|文件清单/,'the model receives the actual scope of available files');
 assert.ok(text.includes('index.html')&&text.includes('assets/site.css'),'the request describes the current source, not a generic empty-site tutorial');assert.ok(text.includes('"revision":'+current.revision),'the request is tied to the current project revision');
 assert.match(text,/未.{0,8}(?:访问|发布|上线|验收)|没有.{0,8}(?:访问|发布|上线|验收)|不能.{0,16}(?:证明|代表|确认).{0,10}(?:上线|发布|访问|验收)|不(?:代表|等于).{0,10}(?:上线|发布|访问|验收)/,'the prompt distinguishes source/preview/link data from actual public access');
}
async function noviceMentorshipAndHostingChoices(){
 await boot();await addAssets();responder=modelReply;const before=await protect(),initial=snapshot(),count=requests.length;
 click(action('start-site-publish'));await waitFor(()=>requests.length===count+1&&!d.querySelector(action('stop-message')),'one novice publication request and completed synthetic answer');
 assert.ok(d.querySelector('[data-site-host="netlify"]'),'the primary teaching action opens the publishing view');assertRequestEvidence(requests.at(-1).body,initial);
 const openingMessage=requests.at(-1).body.messages.at(-1).content;assert.match(openingMessage,/发布|上线/);assert.match(openingMessage,/一步|带教|带我|新手|小白/);assert.match(openingMessage,/尚未|还没|未选择|先.*(?:确认|询问|了解)|按我是否已有域名|比较.*候选|不要.*(?:默认|假设|选择)/,'the initial request cannot invent a provider selection');
 assert.equal(snapshot().chat.messages.filter(item=>item.source==='model').length,1,'one click creates one synthetic mentor turn');await assertProtected(before,{projectChatMayChange:true});
 const expected={netlify:{name:/Netlify/i,source:/docs\.netlify\.com/,conditions:/300|credits/i},edgeone:{name:/EdgeOne|Makers/i,source:/edgeone\.(?:ai|cloud\.tencent\.com)/,conditions:/3\s*小时|三小时/},esa:{name:/ESA|阿里云/i,source:/help\.aliyun\.com/,conditions:/备案|自有域名|自己的域名/}};
 for(const [id,expectation]of Object.entries(expected)){
  view('publish');const count=requests.length,current=snapshot();click(action('choose-site-host')+'[data-site-host-id="'+id+'"]');await waitFor(()=>requests.length===count+1&&!d.querySelector(action('stop-message')),'selected '+id+' request');
  const body=requests.at(-1).body,text=requestText(body),message=body.messages.at(-1).content,system=body.messages.filter(item=>item.role==='system').map(item=>item.content).join('\n');
  assert.match(message,expectation.name,'the learner click selects '+id+' explicitly');assert.ok(message.length<200,'the visible provider-choice message stays brief for a novice');assert.match(message,/下一(?:小)?步|一小步/,'the choice asks for the next concrete action');assert.match(message,/操作/);assert.match(message,/看到|观察/);assert.match(message,/回报|回复/);
  assert.match(system,expectation.name,'the selected provider is represented in the actual system context');assert.match(system,expectation.conditions,'provider conditions are supplied without repeating them in user chat');assert.match(system,expectation.source,'the system context includes the provider primary source');assert.match(system,/2026-12-05/,'the system context dates the verified conditions');assert.ok(system.includes('"revision":'+current.revision),'the system context describes the current project revision');assertRequestEvidence(body,current);
  assert.match(text,/自有域名|自己的域名|自定义域名/);assert.match(text,/实际|实测|亲自/);assert.equal(w.AcademyWorkshopProject.status(snapshot()).completed,false,'a provider choice is not a deployment');await assertProtected(before,{projectChatMayChange:true});
 }
 assert.equal(requests.length,count+4,'the start action and three provider clicks each send exactly one bounded teaching request');assert.equal(snapshot().chat.messages.filter(item=>item.source==='model').length,4);close();
}
async function projectIsolationAndMissingSetup(){
 await boot();await addAssets();const before=await protect();
 for(const id of Project.PROJECT_IDS.filter(id=>id!=='personal-site')){
  await route('#/workshop/'+id);assert.equal(d.querySelector(action('start-site-publish')),null,'website publishing is not imposed on '+id);assert.equal(d.querySelector('[data-workshop-artifact-tab="publish"]'),null);assert.equal(d.querySelector('[data-site-host]'),null);
  click(action('toggle-delivery'));assert.equal(d.querySelector('[data-site-host]'),null,'optional generic delivery notes do not acquire website-specific hosting steps');assert.equal(d.querySelector('.workshop-publish-guide'),null,'other workshops do not inherit a fixed website publication guide');
 }
 assert.equal(requests.length,0);await assertProtected(before,{projectChatMayChange:false});close();
 await boot({configured:false});const unconfigured=await protect(),original=snapshot();click(action('start-site-publish'));assert.equal(requests.length,0,'missing setup never reaches an external endpoint');assert.ok(d.querySelector('[data-site-host]'),'a novice can read publication options before configuring a model');assert.match(snapshot().chat.outbox,/发布|上线/);assert.deepEqual(snapshot().artifacts,original.artifacts);assert.equal(w.localStorage.getItem(modelKey),null);assert.equal(w.sessionStorage.getItem(modelKey),null);await assertProtected(unconfigured,{projectChatMayChange:true});close();
}
async function incompleteSiteIsNotPublishedAsAnArchive(){
 for(const missing of ['index','dependency']){
  const seeded=projectFixture('personal-site',{html:missing!=='index'});
  const broken=missing==='dependency'?Project.upsert(seeded,{...siteFiles[0],content:siteFiles[0].content.replace('assets/site.css','assets/absent.css')}):seeded;
  await boot({local:{[key('personal-site')]:JSON.stringify(broken)}});const before=await protect();view('publish');
  const download=d.querySelector(action('download-site-package'));assert.ok(download,'publication view explains how to prepare a public package');
  if(!download.disabled){download.click();await waitFor(()=>d.querySelector('[data-workshop-error]')?.textContent.trim()||d.querySelector('#toast')?.textContent.trim(),'incomplete website has an actionable packaging error');}
  assert.equal(downloads.length,0,'a missing '+missing+' cannot silently produce the old complete-project archive');assert.equal(requests.length,0);assert.equal(w.AcademyWorkshopProject.status(snapshot()).completed,false);await assertProtected(before);close();
 }
}
async function backupCompatibility(){
 await boot();await addAssets();responder=modelReply;click(action('start-site-publish'));await waitFor(()=>requests.length===1&&!d.querySelector(action('stop-message')),'synthetic mentor turn before backup');
 await route('#/settings');const originalAssets=clone(await store.exportData()),originalWorks=clone(await works.exportData()),backup=await exportBackup();assert.equal(backup.version,5);assert.deepEqual(backup.workshops['personal-site'],snapshot());assert.deepEqual(backup.workshopFiles,originalAssets,'private teaching inputs remain in explicit complete backup');assert.deepEqual(backup.courseWorks,originalWorks);assert.equal(JSON.stringify(backup).includes(syntheticCredential),false);assert.equal(JSON.stringify(backup).includes(model.baseUrl),false);
 const originalProjects=Object.fromEntries(Project.PROJECT_IDS.map(id=>[id,w.localStorage.getItem(key(id))])),originalModel=w.localStorage.getItem(modelKey),originalSession=w.sessionStorage.getItem(modelKey);
 await importBackup({app:backup.app,version:4,state:backup.state,courseLibrary:backup.courseLibrary,tutorChats:backup.tutorChats,courseWorks:backup.courseWorks});
 for(const [id,value]of Object.entries(originalProjects))assert.equal(w.localStorage.getItem(key(id)),value,'legacy v4 restore preserves current '+id+' project');assert.deepEqual(clone(await store.exportData()),originalAssets,'legacy restore keeps existing raw workshop files');
 await route('#/workshop/personal-site');view('edit');write('[data-workshop-artifact-field="content"]',siteFiles[0].content.replace('合成学员的个人网站','备份后临时修订'));await store.remove('personal-site',(await store.list('personal-site')).find(item=>item.name==='hero.png').id);await route('#/settings');await importBackup(backup);
 assert.deepEqual(snapshot(),backup.workshops['personal-site'],'v5 restores current files and mentorship conversation exactly');assert.deepEqual(clone(await store.exportData()),originalAssets);assert.deepEqual(clone(await works.exportData()),originalWorks);assert.equal(w.localStorage.getItem(modelKey),originalModel);assert.equal(w.sessionStorage.getItem(modelKey),originalSession);
 await route('#/workshop/personal-site');view('publish');assert.equal(d.querySelectorAll('[data-site-host]').length,3,'restored older schema-3 projects still open the new guide');assert.equal(w.AcademyWorkshopProject.status(snapshot()).completed,false);close();
}
(async()=>{
 if(process.argv.includes('--boot-only')){await boot();assert.ok(w.AcademyWorkshopCoach&&w.AcademyWorkshopAgent&&w.AcademyWorkshopAssets);assert.equal(requests.length,0);close();console.log('PASS: isolated real-app boot; no model or external requests');return;}
 const filter=process.argv.find(value=>value.startsWith('--case='))?.slice(7),cases=[['public ZIP follows actual dependencies and preserves local data',guideAndRealDeploymentZIP],['chat-led publishing and three evidence-backed provider requests',noviceMentorshipAndHostingChoices],['other workshop isolation and missing-model preservation',projectIsolationAndMissingSetup],['incomplete sources cannot fall back to a private archive',incompleteSiteIsNotPublishedAsAnArchive],['v5 full backup and v4 compatibility',backupCompatibility]].filter(([name])=>!filter||name.includes(filter));assert.ok(cases.length,'--case selects an existing scenario');
 for(const [name,run]of cases){await run();console.log('PASS: '+name);}
 console.log('LIMIT: model answers are explicit synthetic SSE fixtures. App/provider request bodies, user events, ZIP bytes/CRCs and IndexedDB are actual. No live deployment, mainland reachability or native visual validation is claimed.');
})().catch(failure=>{console.error(failure.stack||failure);dom?.window.close();process.exitCode=1;});
