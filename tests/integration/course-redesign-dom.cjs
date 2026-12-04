/* The redesigned course screens use real catalog/progression code. No model,
 * external interface, visual layout or completion score is simulated here. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const dependencies=process.env.QICHENG_TEST_DEPS_ROOT;
if(!dependencies)throw Error('Set QICHENG_TEST_DEPS_ROOT to the jsdom/fake-indexeddb bundle.');
const {JSDOM,VirtualConsole,requestInterceptor}=require(path.join(dependencies,'node_modules/jsdom'));
const {IDBFactory}=require(path.join(dependencies,'node_modules/fake-indexeddb'));
const repo=path.resolve(__dirname,'../..'),errors=[];
const virtualConsole=new VirtualConsole();virtualConsole.on('jsdomError',e=>{if(!/scroll|navigation/i.test(e.message))errors.push(e.message);});
const resources={interceptors:[requestInterceptor(request=>new Response(fs.readFileSync(path.join(repo,new URL(request.url).pathname)),{headers:{'Content-Type':request.url.includes('.css')?'text/css':'application/javascript'}}))]};
let dom;
(async()=>{
 dom=new JSDOM(fs.readFileSync(path.join(repo,'index.html'),'utf8'),{url:'http://127.0.0.1:8799/#/route',resources,runScripts:'dangerously',virtualConsole,beforeParse(w){
  w.indexedDB=new IDBFactory();w.Blob=Blob;w.File=File;w.TextEncoder=TextEncoder;w.TextDecoder=TextDecoder;w.AbortController=AbortController;w.AbortSignal=AbortSignal;
  w.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=()=>{};w.matchMedia=()=>({matches:false});w.fetch=async()=>{throw Error('The layout/progression check must never call a model.');};
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};
 }});
 const w=dom.window,d=w.document;await new Promise(resolve=>w.addEventListener('load',resolve,{once:true}));
 const route=async hash=>{const changed=new Promise(resolve=>w.addEventListener('hashchange',resolve,{once:true}));w.location.hash=hash;await changed;};
 const courses=w.AcademyTutorCatalog,L=w.AcademyCourseLibrary;
 assert.equal(courses.length,120);assert.match(d.querySelector('#course-center h1').textContent,/120/);assert.equal(d.querySelectorAll('#course-center .tutor-course-card').length,24);
 const lessonIds=new Set(w.AgentCourseContent.lessons.map(item=>item.id));for(const link of d.querySelectorAll('.course-short-spotlight'))assert.ok(lessonIds.has(link.hash.split('/')[2]),'every spotlight goes to an authored lesson');
 for(const intent of L.intents){const button=d.querySelector(`[data-library-action="intent"][data-intent="${intent.id}"]`),actual=courses.filter(course=>L.matchesIntent(course,intent.id)).length;assert.match(button.textContent,new RegExp('\\('+actual+'\\)'));}
 assert.equal(d.querySelector('.course-completion-count').textContent,'已完成 0 / 120 门');
 const course=courses.find(item=>item.slug==='meeting'),saved={phase:'complete',messages:[{role:'user',phase:'complete',text:'这是合成的最后一次练习回答。'},{role:'assistant',source:'lesson',phase:'complete',text:'合成测试用的已完成课程记录。'}],actions:[],updatedAt:'2026-12-04T12:00:00.000Z'};
 const key=L.chatKey(course);w.localStorage.setItem(key,JSON.stringify(saved));w.dispatchEvent(new w.StorageEvent('storage',{key,newValue:JSON.stringify(saved)}));
 assert.equal(d.querySelector('.course-completion-count').textContent,'已完成 1 / 120 门');assert.ok(d.querySelector('.course-state-label.complete'));
 const favorite=d.querySelector('[data-library-action="favorite"][data-slug="meeting"]');favorite.click();assert.equal(favorite.getAttribute('aria-pressed'),'true');assert.match(favorite.getAttribute('aria-label'),/^取消收藏/);
 await route('#/tutor/weekly-menu');assert.equal(d.querySelectorAll('#tutor-title').length,1);assert.ok(d.querySelector('.tutor-page-heading .tutor-back[href="#/route"]'));assert.ok(d.querySelector('.tutor-save-work[href="#/works/weekly-menu"]'));assert.ok(d.querySelector('.tutor-sidebar .tutor-syllabus-heading'));assert.equal(d.querySelector('.tutor-send').disabled,true);
 const before=d.querySelector('.tutor-current-lesson').textContent;d.querySelector('[data-tutor-reply="0"]').click();assert.notEqual(d.querySelector('.tutor-current-lesson').textContent,before,'local authored teaching still advances under the new layout');assert.equal(d.querySelectorAll('[data-tutor-log] .tutor-message[data-role="user"]').length,1);assert.ok(d.querySelector('.tutor-progress progress'));assert.equal(d.querySelector('.tutor-save-work').hasAttribute('data-action'),false,'saving work is not a fabricated pass action');
 assert.deepEqual(errors,[]);console.log('PASS: redesign uses authored lesson links, actual category/completion counts, favorites, shared course templates and live local lesson progression.');console.log('LIMIT: DOM behavior only; browser screenshots are required for visual fidelity.');dom.window.close();
})().catch(e=>{console.error(e);dom?.window.close();process.exitCode=1;});
