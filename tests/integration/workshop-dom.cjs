/* Full-app storage and artifact integration. Every project, URL and delivery below is a synthetic fixture. */
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const dependencies=process.env.QICHENG_TEST_DEPS_ROOT;
if(!dependencies)throw Error('Set QICHENG_TEST_DEPS_ROOT to the optional jsdom/fake-indexeddb directory.');
const {JSDOM,VirtualConsole,requestInterceptor}=require(path.join(dependencies,'node_modules/jsdom'));
const {indexedDB}=require(path.join(dependencies,'node_modules/fake-indexeddb'));
const Project=require('../../workshop-project.js');
const repo=path.resolve(__dirname,'../..'),key='qicheng.workshop.personal-site.v1';
const errors=[],downloads=[];
const virtualConsole=new VirtualConsole();
virtualConsole.on('jsdomError',error=>{if(!/navigation|scroll|media/i.test(error.message))errors.push(error.message);});
const resources={interceptors:[requestInterceptor(request=>{const pathname=new URL(request.url).pathname;return new Response(fs.readFileSync(path.join(repo,pathname)),{headers:{'Content-Type':pathname.endsWith('.css')?'text/css':'application/javascript'}});})]};
let dom,w,d;
function syntheticPreview(record,options={}){
 const files=record.artifacts.filter(item=>item.kind==='file'),entry=files.find(item=>item.id===options.entryId)||files.find(item=>item.path==='index.html');
 return {synthetic:true,entryId:entry.id,fileVersions:files.map(item=>({id:item.id,revision:item.revision})),at:new Date().toISOString(),results:[960,375].map(width=>({width,available:true,documentWidth:width,overflow:false,minTextPx:16,brokenImages:0,errors:[]})),coverage:{runtime:'sampled',visual:false}};
}
async function waitFor(predicate){for(let i=0;i<150;i++){if(await predicate())return;await new Promise(resolve=>setTimeout(resolve,10));}throw Error('Workshop integration timed out: '+d.querySelector('#main').textContent.slice(-400));}
async function boot(seed={},hash='#/overview'){
 dom=new JSDOM(fs.readFileSync(path.join(repo,'index.html'),'utf8'),{url:'http://127.0.0.1:8769/'+hash,resources,runScripts:'dangerously',virtualConsole,beforeParse(window){
  window.indexedDB=indexedDB;window.Blob=Blob;window.File=File;window.TextEncoder=TextEncoder;window.TextDecoder=TextDecoder;
  window.URL.createObjectURL=blob=>{downloads.push(blob);return URL.createObjectURL(blob);};window.URL.revokeObjectURL=URL.revokeObjectURL;
  window.scrollTo=()=>{};window.HTMLElement.prototype.scrollIntoView=()=>{};window.matchMedia=()=>({matches:false});
  window.fetch=async()=>{throw Error('This suite must not call a model or probe a learner URL');};
  window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};window.HTMLDialogElement.prototype.close=function(){this.open=false;};
  for(const [name,value]of Object.entries(seed))window.localStorage.setItem(name,value);
 }});
 w=dom.window;d=w.document;await new Promise(resolve=>w.addEventListener('load',resolve,{once:true}));
 // JSDOM does not perform srcdoc layout. Native-browser sampling is verified separately.
 w.AcademyWorkshopPreview.measure=async(record,options)=>syntheticPreview(record,options);
}
const snapshot=()=>JSON.parse(w.localStorage.getItem(key));
const status=()=>w.AcademyWorkshopProject.status(snapshot());
function click(selector){const node=d.querySelector(selector);assert.ok(node,selector);assert.notEqual(node.disabled,true,selector);for(let parent=node.parentElement;parent;parent=parent.parentElement)if(parent.tagName==='DETAILS')parent.open=true;node.click();}
function write(selector,value){const node=d.querySelector(selector);assert.ok(node,selector);node.value=value;node.dispatchEvent(new w.Event('input',{bubbles:true}));return node;}
async function route(hash){if(w.location.hash!==hash){const changed=new Promise(resolve=>w.addEventListener('hashchange',resolve,{once:true}));w.location.hash=hash;await changed;}}
const seedStorage=()=>Object.fromEntries(Array.from({length:w.localStorage.length},(_,index)=>{const name=w.localStorage.key(index);return[name,w.localStorage.getItem(name)];}));
function dispatch(name,value){const text=JSON.stringify(value);w.localStorage.setItem(name,text);w.dispatchEvent(new w.StorageEvent('storage',{key:name,newValue:text}));}
async function importBackup(backup){const field=d.querySelector('#backup-file');Object.defineProperty(field,'files',{configurable:true,value:[new File([JSON.stringify(backup)],'synthetic-backup.json',{type:'application/json'})]});field.dispatchEvent(new w.Event('change',{bubbles:true}));await waitFor(()=>d.querySelector('#app-dialog').open);click('[data-action="restore-backup"]');await waitFor(()=>!d.querySelector('#app-dialog').open);}
async function rejectBackup(backup){const field=d.querySelector('#backup-file');Object.defineProperty(field,'files',{configurable:true,value:[new File([JSON.stringify(backup)],'invalid-synthetic-backup.json',{type:'application/json'})]});field.dispatchEvent(new w.Event('change',{bubbles:true}));await waitFor(()=>d.querySelector('#toast').textContent.includes('无法恢复'));assert.equal(d.querySelector('#app-dialog').open,false);}
function select(id){click(`[data-workshop-artifact="${id}"]`);}
function edit(id){select(id);click('[data-workshop-artifact-tab="edit"]');assert.equal(d.querySelectorAll('.workshop-studio textarea').length,1);}
const home='<!doctype html><html><head><link rel="stylesheet" href="assets/site.css"></head><body><main><h1>合成自展示首页</h1><button id="hello">看一个小交互</button></main><script src="assets/app.js"></script></body></html>';
const about='<!doctype html><html><head><link rel="stylesheet" href="../assets/site.css"></head><body><h1>第二个自选页面</h1><script src="../assets/app.js"></script></body></html>';
const fixtureArtifacts=[
 {id:'intent',kind:'note',title:'项目方向',content:'界面测试的虚构项目：纯自展示，不需要CTA或联系方式。',path:''},
 {id:'plan',kind:'plan',title:'短计划',content:'先写自己想展示的内容，再在实际环境检查。',path:''},
 {id:'home',kind:'file',title:'首页文件',content:home,path:'index.html'},
 {id:'about',kind:'file',title:'另一页面',content:about,path:'pages/about.html'},
 {id:'style',kind:'file',title:'样式文件',content:'body{background:#101827;color:#fff}',path:'assets/site.css'},
 {id:'logic',kind:'file',title:'交互文件',content:'document.querySelector("#hello")?.addEventListener("click",function(){this.textContent="模拟交互";});',path:'assets/app.js'},
 {id:'reference',kind:'link',title:'模拟参考地址',content:'https://qicheng-workshop-fixture.github.io/reference/',path:''}
];
function projectFixture(){let record=Project.applyArtifacts(Project.create(),fixtureArtifacts,{source:'learner'});record=Project.setChat(record,{messages:[{role:'user',source:'learner',text:'这些是自动界面测试的虚构材料，不代表真实交付。',at:new Date().toISOString(),courses:[]}]});delete record.history;return record;}
(async()=>{
 await boot();assert.ok(d.querySelector('#main h1')?.textContent.trim(),'overview renders its current design heading');assert.ok(d.querySelector('a[href="#/workshop"]'));await route('#/workshop');assert.deepEqual(Array.from(d.querySelectorAll('[data-workshop-card]'),node=>node.dataset.workshopCard),Array.from(Project.PROJECT_IDS));assert.equal(d.querySelectorAll('.workshop-level').length,3);
 await route('#/workshop/personal-site/goal');await waitFor(()=>d.querySelector('#workshop-chat-input'));
 assert.equal(snapshot().schemaVersion,3);assert.equal(d.querySelector('iframe'),null);assert.equal(d.querySelector('[data-workshop-stage]'),null);assert.equal(d.querySelector('[data-workshop-group="brief"]'),null);assert.match(d.querySelector('.workshop-studio').textContent,/对话中按需要形成产物/);
 assert.equal(d.querySelector('.workshop-artifact-tools').open,false);assert.equal(d.querySelector('.workshop-studio-tabs'),null,'advanced controls are not a permanent novice toolbar');
 await route('#/workshop/personal-site/content');assert.ok(d.querySelector('#workshop-chat-input'),'legacy step routes open the same workspace');assert.equal(d.querySelector('iframe'),null);
 dom.window.close();await boot({[key]:JSON.stringify(projectFixture())},'#/workshop/personal-site/intent');
 assert.equal(status().artifactCount,7);assert.equal(status().fileCount,4);assert.equal(status().completed,false);assert.deepEqual(snapshot().history,[],'schema 3 records from before file history still open with an empty history');
 assert.equal(d.querySelector('.workshop-artifact-picker').open,false,'artifact switching starts collapsed');assert.equal(d.querySelector('.workshop-artifact-tools').open,false);assert.equal(d.querySelector('.workshop-studio-body textarea'),null,'initial artifact view is not an edit form');
 edit('intent');const editor=write('[data-workshop-artifact-field="content"]','本人编辑的模拟笔记，<script>window.projectXss=true</script> 只作为文字保留。');editor.focus();assert.equal(d.activeElement,editor);assert.equal(editor.isConnected,true,'autosave must not replace the active editor');
 click('[data-workshop-artifact-tab="read"]');assert.match(d.querySelector('.workshop-studio-body').textContent,/window.projectXss/);assert.equal(w.projectXss,undefined);
 const noteFilesBefore=JSON.stringify(snapshot().artifacts);click('.workshop-quick-views [data-workshop-artifact-tab="preview"]');assert.equal(snapshot().selectedArtifactId,'home','the website remains one click away while reading project notes');assert.ok(d.querySelector('iframe'));assert.equal(JSON.stringify(snapshot().artifacts),noteFilesBefore,'switching back to the site preserves all artifact bytes');
 select('home');assert.ok(d.querySelector('.workshop-design-studio'));assert.equal(d.querySelector('.workshop-project-header-actions [data-workshop-action="download-site-package"]').disabled,false);assert.deepEqual(Array.from(d.querySelectorAll('.workshop-quick-views button'),node=>node.dataset.workshopArtifactTab),['preview','read','review','publish']);assert.equal(d.querySelector('.workshop-quick-views [data-workshop-artifact-tab="preview"]').getAttribute('aria-pressed'),'true');assert.equal(d.querySelector('iframe').getAttribute('sandbox'),'allow-scripts');assert.equal(d.querySelector('iframe').style.width,'960px');assert.match(d.querySelector('iframe').getAttribute('srcdoc'),/background:#101827/);assert.match(d.querySelector('iframe').getAttribute('srcdoc'),/addEventListener/);
 click('[data-workshop-action="preview-mobile"]');assert.equal(d.querySelector('iframe').style.width,'375px');assert.equal(d.querySelector('.workshop-chat-layout').dataset.mobileOpen,'false');click('[data-workshop-action="open-studio"]');assert.equal(d.querySelector('.workshop-chat-layout').dataset.mobileOpen,'true');click('[data-workshop-action="close-studio"]');assert.equal(d.querySelector('.workshop-chat-layout').dataset.mobileOpen,'false');
 select('about');assert.match(d.querySelector('iframe').getAttribute('srcdoc'),/第二个自选页面/);assert.match(d.querySelector('iframe').getAttribute('srcdoc'),/background:#101827/);assert.doesNotMatch(d.querySelector('iframe').getAttribute('srcdoc'),/合成自展示首页/);
 click('[data-workshop-action="download-artifact"]');assert.equal(await downloads.at(-1).text(),about,'individual download preserves the raw selected file');
 const priorPackages=downloads.length;click('[data-workshop-action="download-package"]');await waitFor(()=>downloads.length>priorPackages);assert.equal(downloads.length,priorPackages+1);const zip=Buffer.from(await downloads.at(-1).arrayBuffer());assert.deepEqual([...zip.subarray(0,4)],[80,75,3,4]);for(const filename of ['index.html','pages/about.html','assets/site.css','assets/app.js','START-HERE.md','manifest.json'])assert.ok(zip.includes(Buffer.from(filename)),filename);
 // Source review is deterministic and must not fetch, execute, or claim acceptance.
 select('home');click('[data-workshop-artifact-tab="history"]');click('[data-workshop-action="checkpoint-version"]');
 const baseline=snapshot().history.at(-1);assert.ok(baseline.files.some(file=>file.path==='index.html'&&file.content===home));
 edit('home');const brokenHome=home.replace('href="assets/site.css"','href="assets/missing.css"');write('[data-workshop-artifact-field="content"]',brokenHome);
 click('[data-workshop-artifact-tab="review"]');assert.ok(d.querySelector('.workshop-review-panel'));
 assert.match(d.querySelector('.workshop-review-findings').textContent,/assets\/missing\.css/);
 assert.ok(d.querySelector('.workshop-review-finding[data-severity="error"]'));
 assert.match(d.querySelector('.workshop-review-panel').textContent,/不代表.*验收通过/);
 const sourceReport=w.AcademyWorkshopReview.inspect(snapshot(),{entryId:'home'});assert.equal(sourceReport.coverage.source,true);assert.equal(sourceReport.coverage.runtime,false);assert.equal(sourceReport.coverage.visual,false);assert.ok(sourceReport.findings.some(item=>item.code==='missing-resource'&&item.path==='index.html'&&item.line>0));assert.equal(status().completed,false);
 click('[data-workshop-action="run-preview-check"]');await waitFor(()=>d.querySelector('.workshop-preview-observations')?.textContent.includes('本次载入未见横向溢出'));assert.match(d.querySelector('.workshop-preview-observations').textContent,/实际按钮|实际操作|交互仍需/);assert.equal(status().completed,false,'synthetic load samples cannot confirm delivery');
 select('home');click('[data-workshop-action="expand-preview"]');assert.equal(d.querySelector('#app-dialog').open,true);assert.ok(d.querySelector('.workshop-expanded-preview'));const expanded=d.querySelector('.workshop-expanded-preview iframe');assert.equal(expanded.getAttribute('sandbox'),'allow-scripts');assert.match(expanded.getAttribute('srcdoc'),/Content-Security-Policy/);assert.match(expanded.getAttribute('srcdoc'),/合成自展示首页/);click('[data-action="close-dialog"]');
 click('[data-workshop-artifact-tab="history"]');click(`[data-workshop-version="${baseline.id}"]`);assert.match(d.querySelector('.workshop-version-changes').textContent,/index\.html/);assert.match(d.querySelector('.workshop-history-panel iframe').getAttribute('srcdoc'),/background:#101827/);const versionWidth=d.querySelector('.workshop-history-panel iframe').style.width;
 click('[data-workshop-action="version-current"]');assert.equal(d.querySelectorAll('.workshop-history-panel iframe').length,1,'narrow history views switch versions rather than displaying two columns');assert.equal(d.querySelector('.workshop-history-panel iframe').style.width,versionWidth);assert.doesNotMatch(d.querySelector('.workshop-history-panel iframe').getAttribute('srcdoc'),/background:#101827/);
 edit('intent');const currentNote='本人最新的模拟方向与观察，恢复文件不能退回这段笔记。';write('[data-workshop-artifact-field="content"]',currentNote);const currentMessages=snapshot().chat.messages,currentNonFiles=snapshot().artifacts.filter(item=>item.kind!=='file');
 click('[data-workshop-artifact-tab="history"]');click(`[data-workshop-version="${baseline.id}"]`);click('[data-workshop-action="restore-version"]');assert.equal(d.querySelector('#app-dialog').open,true);assert.equal(snapshot().artifacts.find(item=>item.id==='home').content,brokenHome,'opening restore confirmation does not mutate files');click(`[data-workshop-confirm-restore="${baseline.id}"]`);
 assert.equal(d.querySelector('#app-dialog').open,false);assert.equal(snapshot().artifacts.find(item=>item.id==='home').content,home);assert.deepEqual(snapshot().artifacts.filter(item=>item.kind!=='file'),currentNonFiles);assert.deepEqual(snapshot().chat.messages,currentMessages);assert.ok(snapshot().history.some(version=>version.files.some(file=>file.id==='home'&&file.content===brokenHome)),'restore preserves the outgoing file state');
 select('home');click('[data-workshop-artifact-tab="review"]');assert.doesNotMatch(d.querySelector('.workshop-review-findings').textContent,/assets\/missing\.css/,'review recomputes source facts for the restored current version');assert.equal(status().completed,false,'no source result or restore silently confirms delivery');
 click('[data-workshop-action="toggle-delivery"]');write('[data-workshop-delivery-field="summary"]','交付自动测试中的本地网页文件');write('[data-workshop-delivery-field="note"]','模拟本人核查，不代表真实部署或学员效果。');const checked=d.querySelector('[data-workshop-delivery-confirmed]');checked.checked=true;checked.dispatchEvent(new w.Event('change',{bubbles:true}));click('[data-workshop-action="record-delivery"]');assert.equal(status().completed,true);assert.equal(snapshot().delivery.url,'','a file delivery does not require a contact or public URL');
 edit('style');write('[data-workshop-artifact-field="content"]','body{background:#132132;color:#fff}');assert.equal(status().completed,false);assert.equal(status().deliveryCurrent,false,'a changed file requires a fresh delivery confirmation');
 click('[data-workshop-action="toggle-delivery"]');write('[data-workshop-delivery-field="url"]','https://partial');write('[data-workshop-delivery-field="note"]','这段尚未确认的模拟观察需刷新后保留。');write('#workshop-chat-input','尚未发送的模拟问题也要保留。');
 const seed=seedStorage();dom.window.close();await boot(seed,'#/workshop/personal-site/style');assert.equal(d.querySelector('#workshop-chat-input').value,'尚未发送的模拟问题也要保留。');click('[data-workshop-action="toggle-delivery"]');assert.equal(d.querySelector('[data-workshop-delivery-field="url"]').value,'https://partial');assert.equal(snapshot().delivery.confirmed,false);
 await route('#/artifacts');click('[data-action="export"]');await waitFor(()=>downloads.some(blob=>blob.type.startsWith('application/json')));const backup=JSON.parse(await downloads.findLast(blob=>blob.type.startsWith('application/json')).text());assert.equal(backup.version,5);assert.equal(backup.workshops['personal-site'].schemaVersion,3);assert.ok(backup.workshops['personal-site'].history.length>0);assert.equal(backup.workshops['personal-site'].artifacts.find(item=>item.id==='style').content,'body{background:#132132;color:#fff}');
 const original=w.localStorage.getItem(key);
 for(const version of [1,2,3,4]){const old={app:backup.app,version,state:backup.state,...(version>=3?{courseLibrary:backup.courseLibrary,tutorChats:backup.tutorChats}:{}),...(version>=4?{courseWorks:backup.courseWorks}:{})};await importBackup(old);assert.equal(w.localStorage.getItem(key),original,'version '+version+' preserves the existing open project');}
 await route('#/workshop/personal-site/intent');edit('intent');write('[data-workshop-artifact-field="content"]','用于验证v5恢复的临时改动');await route('#/artifacts');await importBackup(backup);assert.deepEqual(snapshot(),backup.workshops['personal-site'],'v5 restores artifacts, chat outbox and optional delivery together');
 for(const invalid of [{},{unknown:backup.workshops['personal-site']},{'personal-site':{...backup.workshops['personal-site'],unexpected:true}}]){const projectBefore=w.localStorage.getItem(key),mainBefore=w.localStorage.getItem('qicheng.agent-academy.v1');await rejectBackup({...backup,workshops:invalid});assert.equal(w.localStorage.getItem(key),projectBefore);assert.equal(w.localStorage.getItem('qicheng.agent-academy.v1'),mainBefore,'invalid maps cannot partially restore other records');}
 await route('#/workshop/personal-site/intent');edit('intent');const field=write('[data-workshop-artifact-field="content"]','本页编辑尚待选择，不能被远端覆盖。');field.focus();
 const mainState=JSON.parse(w.localStorage.getItem('qicheng.agent-academy.v1'));dispatch('qicheng.agent-academy.v1',mainState);assert.equal(d.activeElement,field);
 dispatch(w.AcademyCourseLibrary.storageKey,w.AcademyCourseLibrary.blankPreferences());assert.equal(d.activeElement,field);
 const lesson=w.AcademyTutorCatalog[0];dispatch(w.AcademyCourseLibrary.chatKey(lesson),{phase:'intro',messages:[{role:'assistant',source:'lesson',text:lesson.chat.opening.text}],actions:lesson.chat.opening.actions});assert.equal(d.activeElement,field,'unrelated learning and tutor events preserve the workshop cursor');
 const local=snapshot(),P=w.AcademyWorkshopProject,baseNote=local.artifacts.find(item=>item.id==='intent');const remote1=P.upsert(local,{...baseNote,content:'远端第一版'});dispatch(key,remote1);assert.equal(field.value,'本页编辑尚待选择，不能被远端覆盖。');assert.ok(d.querySelector('.workshop-storage-warning'));
 field.blur();const remote2=P.upsert(remote1,{...remote1.artifacts.find(item=>item.id==='intent'),content:'远端第二版'});dispatch(key,remote2);assert.equal(d.querySelector('[data-workshop-artifact-field="content"]').value,'本页编辑尚待选择，不能被远端覆盖。','blur does not resolve a pending conflict');
 await route('#/route');const remote3=P.upsert(remote2,{...remote2.artifacts.find(item=>item.id==='intent'),content:'离开工坊后的远端第三版'});dispatch(key,remote3);
 await route('#/workshop/personal-site/intent');click('[data-workshop-artifact-tab="edit"]');assert.equal(d.querySelector('[data-workshop-artifact-field="content"]').value,'本页编辑尚待选择，不能被远端覆盖。','leaving the workshop must not discard an unresolved local version');assert.ok(d.querySelector('.workshop-storage-warning'));
 click('[data-workshop-action="export-record"]');const protectedLocal=JSON.parse(await downloads.at(-1).text());assert.equal(protectedLocal['personal-site'].artifacts.find(item=>item.id==='intent').content,'本页编辑尚待选择，不能被远端覆盖。');
 click('[data-workshop-action="load-remote"]');assert.equal(snapshot().artifacts.find(item=>item.id==='intent').content,'离开工坊后的远端第三版');assert.equal(d.querySelector('.workshop-storage-warning'),null);
 edit('intent');const localAgain=write('[data-workshop-artifact-field="content"]','明确选择继续使用本页的模拟版本。');localAgain.focus();const remote4=P.upsert(snapshot(),{...snapshot().artifacts.find(item=>item.id==='intent'),content:'可被本人明确替换的远端版本'});dispatch(key,remote4);click('[data-workshop-action="keep-local"]');click('[data-workshop-confirm-local]');assert.equal(snapshot().artifacts.find(item=>item.id==='intent').content,'明确选择继续使用本页的模拟版本。');assert.equal(d.querySelector('.workshop-storage-warning'),null);
 dom.window.close();await boot({[key]:'{broken-project-json'},'#/workshop/personal-site');assert.ok(d.querySelector('.workshop-storage-warning'));write('#workshop-chat-input','损坏原串保护测试中的本页输入。');assert.equal(w.localStorage.getItem(key),'{broken-project-json');click('[data-workshop-action="export-original"]');assert.equal(await downloads.at(-1).text(),'{broken-project-json');
 assert.deepEqual(errors,[]);
 console.log('PASS: open artifacts, raw file/ZIP download, source-only missing-reference review, expanded sandbox, same-width history switching and confirmed file-only restore, optional/stale delivery, cold drafts, v5 history roundtrip, v1–4 preservation and cross-tab protection.');
 console.log('LIMIT: all projects, URLs and confirmations are explicit fixtures; no model, external URL probe or deployment occurs.');
 dom.window.close();
})().catch(error=>{console.error(error);if(dom)dom.window.close();process.exitCode=1;});
