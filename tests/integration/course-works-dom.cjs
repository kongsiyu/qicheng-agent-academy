const assert=require('node:assert/strict');
// Optional integration check: QICHENG_TEST_DEPS_ROOT points to a directory
// containing node_modules/jsdom and node_modules/fake-indexeddb (test use only).
const dependencies=process.env.QICHENG_TEST_DEPS_ROOT;
if(!dependencies)throw Error('Set QICHENG_TEST_DEPS_ROOT to the optional test dependency directory.');
const {JSDOM,VirtualConsole,requestInterceptor}=require(require('node:path').join(dependencies,'node_modules/jsdom'));
const {indexedDB}=require(require('node:path').join(dependencies,'node_modules/fake-indexeddb'));
const fs=require('node:fs'),path=require('node:path');
const repo=path.resolve(__dirname,'../..');
const resources={interceptors:[requestInterceptor(request=>new Response(fs.readFileSync(path.join(repo,new URL(request.url).pathname)),{headers:{'Content-Type':new URL(request.url).pathname.endsWith('.css')?'text/css':'application/javascript'}}))]};
const errors=[],downloads=[];
const virtualConsole=new VirtualConsole();
virtualConsole.on('jsdomError',error=>{if(!/navigation|scroll|media/i.test(error.message))errors.push(error.message);});
async function waitFor(fn){for(let i=0;i<100;i++){if(await fn())return;await new Promise(resolve=>setTimeout(resolve,10));}throw Error('DOM condition timed out');}
(async()=>{
 const dom=new JSDOM(fs.readFileSync(path.join(repo,'index.html'),'utf8'),{url:'http://127.0.0.1:8769/#/route',resources,runScripts:'dangerously',virtualConsole,beforeParse(window){
  window.indexedDB=indexedDB;window.Blob=Blob;window.File=File;
  window.URL.createObjectURL=blob=>{downloads.push(blob);return URL.createObjectURL(blob);};window.URL.revokeObjectURL=URL.revokeObjectURL;
  window.scrollTo=()=>{};window.HTMLElement.prototype.scrollIntoView=()=>{};
  window.matchMedia=()=>({matches:false});window.fetch=async()=>{throw Error('Unexpected model/network call');};
  window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};window.HTMLDialogElement.prototype.close=function(){this.open=false;};
 }});
 const w=dom.window,d=w.document;
 await new Promise(resolve=>w.addEventListener('load',resolve,{once:true}));
 assert.equal(d.querySelectorAll('.tutor-course-card').length,24);
 assert.equal(w.AcademyCourseLibrary.paths.length,18);
 const click=selector=>{const el=d.querySelector(selector);assert.ok(el,selector);el.click();};
 function input(selector,value){const el=d.querySelector(selector);assert.ok(el,selector);el.value=value;el.dispatchEvent(new w.Event('input',{bubbles:true}));}
 async function route(hash){if(w.location.hash!==hash){const changed=new Promise(resolve=>w.addEventListener('hashchange',resolve,{once:true}));w.location.hash=hash;await changed;}await waitFor(()=>d.title.includes(hash.startsWith('#/works')?'我的作品':hash.includes('tutor')?'AI 教练课':hash.includes('artifacts')?'我的成果':'课程中心'));}
 click('[data-library-action="intent"][data-intent="life"]');assert.equal(d.querySelectorAll('.tutor-course-card').length,24);
 input('#course-search','字幕');assert.ok(d.querySelectorAll('.tutor-course-card').length>=1);
 assert.equal(d.querySelector('.tutor-course-card a[href*="subtitle-repair"]')!==null,true);
 click('[data-library-action="clear"]');click('.course-paths summary');click('[data-library-action="path"][data-path="audio-video"]');assert.equal(d.querySelectorAll('.tutor-course-card').length,6);
 click('[data-library-action="clear"]');
 click('[data-library-action="page"][data-page="1"]');assert.match(d.querySelector('.course-pagination').textContent,/第 2\/5 页/);
 const kind=d.querySelector('#course-kind');kind.value='project';kind.dispatchEvent(new w.Event('change',{bubbles:true}));
 assert.equal(d.querySelectorAll('.tutor-course-card').length,12);
 assert.ok(d.querySelector('a[href="#/tutor/project-life-video"]'));
 assert.equal(d.querySelector('.course-pagination'),null);
 click('[data-library-action="clear"]');
 for(const slug of ['campaign-poster','voiceover-script','language-roleplay','project-life-video']){await route('#/tutor/'+slug);assert.ok(d.querySelector('a[href="#/works/'+slug+'"]'));}
 const fixtures=[
  ['image-edit-brief','我的改图作品',new File([Uint8Array.from([137,80,78,71,13,10,26,10])],'reference.png',{type:'image/png'}),'img.work-image'],
  ['voiceover-script','我的配音作品',new File(['RIFF-test-audio'],'voice.wav',{type:'audio/wav'}),'audio[controls]'],
  ['life-video-storyboard','我的短片作品',new File(['test-video-bytes'],'story.mp4',{type:'video/mp4'}),'video[controls]']
 ];
 for(const [slug,title,file,preview] of fixtures){
  await route('#/works/'+slug);await waitFor(()=>d.querySelector('#course-work-form'));
  input('#course-work-form [name="title"]',title);input('#course-work-form [name="text"]','这是我自己制作的练习成果。<script>不执行</script>');
  const field=d.querySelector('#course-work-form [name="file"]');Object.defineProperty(field,'files',{configurable:true,value:[file]});field.dispatchEvent(new w.Event('change',{bubbles:true}));
  d.querySelector('#course-work-form').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
  await waitFor(()=>d.querySelector('.course-work h2')?.textContent===title);
  assert.ok(d.querySelector(preview),preview);assert.ok(d.querySelector('.work-text').textContent.includes('<script>不执行</script>'));assert.equal(d.querySelectorAll('.course-work script').length,0);
 }
 await route('#/artifacts');click('[data-action="export"]');
 await waitFor(()=>downloads.some(blob=>blob.type.startsWith('application/json')));
 const backup=JSON.parse(await downloads.findLast(blob=>blob.type.startsWith('application/json')).text());
 assert.equal(backup.version,5);assert.equal(backup.courseWorks.length,3);
 const store=w.AcademyCourseWorks.createStore(w.AcademyTutorCatalog,indexedDB);const saved=await store.list();await store.remove(saved[0].id);assert.equal((await store.list()).length,2);
 async function importBackup(value){const field=d.querySelector('#backup-file');Object.defineProperty(field,'files',{configurable:true,value:[new File([JSON.stringify(value)],'backup.json',{type:'application/json'})]});field.dispatchEvent(new w.Event('change',{bubbles:true}));await waitFor(()=>d.querySelector('#app-dialog').open);click('[data-action="restore-backup"]');await waitFor(()=>!d.querySelector('#app-dialog').open);}
 await importBackup(backup);assert.equal((await store.list()).length,3);
 const restored=await store.list();for(const item of saved){const actual=restored.find(x=>x.id===item.id);assert.equal(await actual.file.blob.text(),await item.file.blob.text());}
 await importBackup({...backup,version:3,courseWorks:undefined});assert.equal((await store.list()).length,3);
 await route('#/works');await waitFor(()=>d.querySelectorAll('.course-work').length===3);
 // A failed restore and a concurrent save must both preserve the previous data.
 const stamp='2026-12-03T01:00:00.000Z';
 const concurrent={id:'concurrent-work',slug:'photo-selection',title:'并发保存的作品',text:'保留这份新作品',note:'',createdAt:stamp,file:null};
 const failure=store.replaceWith([],()=>{throw Error('simulated localStorage quota');});
 const save=store.save(concurrent);
 await assert.rejects(()=>failure,/quota/);await save;
 assert.equal((await store.list()).length,4);
 assert.ok((await store.list()).some(record=>record.id===concurrent.id));
 const before=await store.list();
 let sideEffect='old';
 await store.replaceWith(before,()=>{sideEffect='new';},()=>{sideEffect='old';});
 assert.equal(sideEffect,'new');
 assert.deepEqual(errors,[]);
 console.log('PASS: DOM integration loads 120 courses, filters/routes, media save/preview elements, HTML escaping, full v5 byte restore and v3 retention.');
 console.log('LIMIT: simulated DOM; no visual layout or codec playback verification.');
 dom.window.close();
})().catch(error=>{console.error(error);process.exitCode=1;});
