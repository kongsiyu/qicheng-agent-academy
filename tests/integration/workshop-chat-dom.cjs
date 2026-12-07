/* Model replies are explicit synthetic fixtures. This exercises the real app/provider/coach/UI path. */
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const dependencies=process.env.QICHENG_TEST_DEPS_ROOT;
if(!dependencies)throw Error('Set QICHENG_TEST_DEPS_ROOT to the optional jsdom/fake-indexeddb directory.');
const {JSDOM,VirtualConsole,requestInterceptor}=require(path.join(dependencies,'node_modules/jsdom'));
const {indexedDB}=require(path.join(dependencies,'node_modules/fake-indexeddb'));
const Legacy=require('../../workshop-core.js');
const repo=path.resolve(__dirname,'../..'),key='qicheng.workshop.personal-site.v1';
const errors=[],downloads=[],requests=[];let responder,recoveredComponents=0,dom,w,d;
let pendingHintTimers=new Map(),nextHintTimer=-1;
let capturedReviews=[],capturedIntents=[];
function syntheticPreview(record,options={}){
 const files=record.artifacts.filter(item=>item.kind==='file'),entry=files.find(item=>item.id===options.entryId)||files.find(item=>item.path==='index.html'),hasMissing=entry.content.includes('assets/missing.css');
 return {synthetic:true,entryId:entry.id,fileVersions:files.map(item=>({id:item.id,revision:item.revision})),at:new Date().toISOString(),results:[960,375].map(width=>({width,available:true,documentWidth:width===375&&hasMissing?420:width,overflow:width===375&&hasMissing,minTextPx:16,brokenImages:0,errors:[],visualMetrics:{textBlocks:[{tag:'h1',text:'宇宙漫游的K神',fontSize:48,lineHeight:57.6,fontWeight:'700',color:'rgb(255, 255, 255)',backgroundColor:'rgba(0, 0, 0, 0)',width:width-48,height:58,x:24,y:32},{tag:'p',text:'这是模拟自展示页面。',fontSize:16,lineHeight:28,fontWeight:'400',color:'rgb(255, 255, 255)',backgroundColor:'rgba(0, 0, 0, 0)',width:width-48,height:28,x:24,y:114}],body:{x:0,y:0,width,height:900,backgroundColor:'rgb(16, 24, 39)'},main:null,truncated:false}})),coverage:{runtime:'sampled',visual:false}};
}
const virtualConsole=new VirtualConsole();virtualConsole.on('jsdomError',error=>{if(!/navigation|scroll|media/i.test(error.message))errors.push(error.message);});
const resources={interceptors:[requestInterceptor((request,context)=>{if(context.element?.dataset.workshopProvider==='recovery')recoveredComponents++;const pathname=new URL(request.url).pathname;return new Response(fs.readFileSync(path.join(repo,pathname)),{headers:{'Content-Type':pathname.endsWith('.css')?'text/css':'application/javascript'}});})]};
async function waitFor(predicate){for(let i=0;i<150;i++){if(await predicate())return;await new Promise(resolve=>setTimeout(resolve,10));}throw Error('Chat integration timed out: '+d.querySelector('#main').textContent.slice(-400));}
function reply(text,artifacts=[],focus='',courses=[],nextStep=''){return {text,nextStep,artifacts,focus,courses};}
const eventData=delta=>'data: '+JSON.stringify({choices:[{delta:{content:delta}}]})+'\n\n';
function sse(value){return new Response(eventData(JSON.stringify(value))+'data: [DONE]\n\n',{headers:{'Content-Type':'text/event-stream'}});}
async function boot(local={},session={},hash='#/workshop/personal-site'){
 dom=new JSDOM(fs.readFileSync(path.join(repo,'index.html'),'utf8'),{url:'http://127.0.0.1:8774/'+hash,resources,runScripts:'dangerously',virtualConsole,beforeParse(window){
  window.indexedDB=indexedDB;window.Blob=Blob;window.File=File;window.AbortSignal=AbortSignal;window.AbortController=AbortController;window.TextDecoder=TextDecoder;window.TextEncoder=TextEncoder;
  window.URL.createObjectURL=blob=>{downloads.push(blob);return URL.createObjectURL(blob);};window.URL.revokeObjectURL=URL.revokeObjectURL;
  window.scrollTo=()=>{};window.HTMLElement.prototype.scrollIntoView=()=>{};window.matchMedia=()=>({matches:false});
  // Fire only the UI's delayed waiting hint; transport budgets keep their real clocks.
  pendingHintTimers=new Map();
  const schedule=window.setTimeout.bind(window),cancel=window.clearTimeout.bind(window);
  window.setTimeout=(callback,delay,...args)=>{if(delay===15000&&typeof callback==='function'){const id=nextHintTimer--;pendingHintTimers.set(id,()=>callback(...args));return id;}return schedule(callback,delay,...args);};
  window.clearTimeout=id=>{if(!pendingHintTimers.delete(id))cancel(id);};
  window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};window.HTMLDialogElement.prototype.close=function(){this.open=false;};
  window.fetch=async(url,options)=>{assert.equal(url,'https://model.qicheng.test/v1/chat/completions','no fixture may probe learner URLs');requests.push(JSON.parse(options.body));assert.ok(responder,'unexpected model request');return responder(options);};
  for(const [name,value]of Object.entries(local))window.localStorage.setItem(name,value);
  for(const [name,value]of Object.entries(session))window.sessionStorage.setItem(name,value);
 }});
 w=dom.window;d=w.document;await new Promise(resolve=>w.addEventListener('load',resolve,{once:true}));
 // Explicit synthetic samples: JSDOM cannot prove native iframe layout or button behavior.
 w.AcademyWorkshopPreview.measure=async(record,options)=>syntheticPreview(record,options);
 capturedReviews=[];capturedIntents=[];const originalReply=w.AcademyWorkshopCoach.reply;
 w.AcademyWorkshopCoach.reply=(config,input,options)=>{capturedReviews.push(input.review);capturedIntents.push(input.intent);return originalReply(config,input,options);};
}
const snapshot=()=>JSON.parse(w.localStorage.getItem(key));
const status=()=>w.AcademyWorkshopProject.status(snapshot());
const artifact=id=>snapshot().artifacts.find(item=>item.id===id);
const latestAssistant=()=>snapshot().chat.messages.filter(message=>message.role==='assistant').at(-1);
const latestAssistantDOM=()=>Array.from(d.querySelectorAll('[data-workshop-messages] .workshop-chat-message[data-role="assistant"]')).at(-1)?.textContent||'';
const pendingHintText=()=>{const node=d.querySelector('[data-workshop-pending-hint]');return !node||node.hidden?'':node.textContent.trim();};
function firePendingHint(){assert.equal(pendingHintTimers.size,1,'one delayed hint per active request');const [id,callback]=pendingHintTimers.entries().next().value;pendingHintTimers.delete(id);callback();}
function click(selector){const node=d.querySelector(selector);assert.ok(node,selector);assert.notEqual(node.disabled,true,selector);for(let parent=node.parentElement;parent;parent=parent.parentElement)if(parent.tagName==='DETAILS')parent.open=true;node.click();}
function write(selector,value){const node=d.querySelector(selector);assert.ok(node,selector);node.value=value;node.dispatchEvent(new w.Event('input',{bubbles:true}));}
function submit(text){write('#workshop-chat-input',text);d.querySelector('#workshop-chat-form').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));}
const captureStorage=store=>Object.fromEntries(Array.from({length:store.length},(_,i)=>{const name=store.key(i);return[name,store.getItem(name)];}));
const seedStorage=()=>({local:captureStorage(w.localStorage),session:captureStorage(w.sessionStorage)});
async function route(hash){if(w.location.hash!==hash){const changed=new Promise(resolve=>w.addEventListener('hashchange',resolve,{once:true}));w.location.hash=hash;await changed;}}
const projectNote={id:'project-notes',kind:'note',title:'模拟项目笔记',path:'',content:'称呼：K神\n意图：纯自展示，不需要CTA或联系方式。\n这是一份自动测试的虚构项目记录。'};
const home='<!doctype html><html lang="zh"><head><link rel="stylesheet" href="assets/site.css"></head><body><h1>宇宙漫游的K神</h1><p>这是模拟自展示页面。</p><button id="hello">小交互</button><script src="assets/app.js"></script></body></html>';
const fileArtifacts=[
 {id:'home',kind:'file',title:'自由展示首页',path:'index.html',content:home},
 {id:'style',kind:'file',title:'自选样式',path:'assets/site.css',content:'body{background:#101827;color:#fff}h1{font-size:48px}'},
 {id:'logic',kind:'file',title:'小交互代码',path:'assets/app.js',content:'document.querySelector("#hello").onclick=function(){this.textContent="你好，K神";}'}
];
function reviewReply(text,reportMarkdown){return {text,reportMarkdown,courses:[]};}
function detailedReview(label){return [
 '# '+label+'：个人网站内容与视觉评审',
 '',
 '## 总评',
 '**当前最突出的问题是表达内容太薄，且样式引用缺失让设计意图无法可靠呈现。** 这份网页已有明确的个人称呼、短介绍与一个按钮，尊重了纯自展示、不放联系入口的选择。它可以成为起点，但“宇宙漫游的K神”与“这是模拟自展示页面”之间还没有足够内容说明个人关注。以下意见直接针对当前源码与明确标注的测试布局样本，不把文件生成等同完成。',
 '',
 '## 先改的3件事',
 '',
 '| 优先级 | 依据与问题 | 对读者的影响 | 具体改法 |',
 '| --- | --- | --- | --- |',
 '| **P1** | index.html 引用 assets/missing.css，文件包只有 assets/site.css | 计划中的深色与标题样式可能没有接入 | 修正实际路径，再重新观察，不新增未授权依赖 |',
 '| **P2** | 正文只有“这是模拟自展示页面” | 无法从这句话读出本人想表达的重点 | 换为本人已经同意公开的关注；未知经历宁可不写 |',
 '| **P2** | 手机测试样本报告内容宽420px、视口375px | 样本内可能需要横向拖动 | 先定位宽度来源，再采用可收缩容器和文本换行 |',
 '',
 '## 内容深评',
 '标题的个人称呼已得到确认，应保留。描述只有“模拟自展示”属于制作状态，不适合作为最终公开内容的主体；它没有告诉读者K神关注什么，也没有补充与标题有关的线索。可以依据已确认的公开能力，组织一段简短自述，具体措辞由本人核对，不能把“做AI网关”扩写为未提供的客户、规模或业绩。',
 '',
 '当前材料明确工作案例保密，因此不设置案例栏，不索要调用日志，也不用空泛的“服务百万用户”填版面。技术名词如确有公开许可，可解释关系而不是堆标签；若尚未给出，就把内容限制在现有称呼与本人认可的短句。不要把隐私说明、制作过程或“等待验收”这些带教备注搬进访客正文。',
 '',
 '## 视觉深评',
 '源码可见原样式将背景设为深蓝、文字白色、h1为48px，但引用缺失意味着这些CSS能否实际生效需要区分。不能一边指出依赖断开，一边断言真实截图已经显示出目标颜色。本次并没有图片输入。',
 '',
 '从现有结构推断，只有一个标题、一小段正文和一个按钮，内容密度低但阅读主次仍可深化。建议选一个主方向：以称呼和本人短自述为中心，给标题、正文和按钮明确的字级与间距；不用新增多个渐变卡片和装饰图标来掩盖内容不足。手机样本的横向溢出属于布局线索，应检查固定宽度、长文本和容器，而不是把字号一律缩小。颜色可沿用本人喜欢的深色，字重与行高要回到实际文本阅读。',
 '',
 '## 具体改写或版式建议',
 '1. 标题保留“宇宙漫游的K神”，不擅改为商业公司名。',
 '2. 正文示例：“我关注AI网关中的连接与路由。”仅作为待本人确认的改写草稿；未确认的专业细节不作为经历发布。',
 '3. 页面先用一个自适应主容器承接标题和说明，正文长度随实际材料决定。标题在窄屏允许换行，按钮不设超出容器的固定宽度。',
 '4. 交互文字应描述它实际做的事；按钮当前只演示本地文字变化，不应标成已接真实服务或公开项目。此报告提供意见，不在这次请求里修改代码。',
 '',
 '## 保留项',
 '- 保留本人称呼、深色偏好以及纯自展示的范围。',
 '- 保留无联系入口、无客户案例的选择，不用强制CTA填空。',
 '- 保留HTML、CSS、JS分文件的可读结构；路径修正后仍可下载原文件。',
 '',
 '## 证据边界',
 '源码检查可定位文件路径，明确标注的 synthetic 布局样本只用于测试数据传输。本报告没有看过真实截图，没有实际点击按钮，没有验证真实手机、公开发布或后端接口。视觉意见基于当前源码与有限布局线索推断；不能把未发现错误说成页面美观已达标，也不能替本人确认交付。'
 ].join('\n');}
(async()=>{
 let old=Legacy.create();old=Legacy.setChat(old,{messages:[{role:'user',source:'learner',text:'模拟项目：我只想纯自展示，不需要CTA或联系方式。',at:new Date().toISOString(),stage:'goal'}],outbox:'我叫K神'});
 await boot({[key]:JSON.stringify(old)});
 assert.ok(d.querySelector('.workshop-conversation'));assert.ok(d.querySelector('.workshop-studio'));assert.equal(d.querySelector('[data-workshop-stage]'),null);assert.equal(d.querySelector('[data-workshop-group="brief"]'),null);assert.equal(d.querySelector('iframe'),null);
 assert.equal(d.querySelector('.workshop-artifact-tools').open,false,'new learners start with expert operations collapsed');assert.equal(d.querySelector('.workshop-studio-tabs'),null,'there is no persistent five-tab expert toolbar');
 assert.equal(snapshot().schemaVersion,3);assert.ok(snapshot().legacy);assert.equal(snapshot().chat.outbox,'我叫K神');assert.match(d.querySelector('[data-workshop-messages]').textContent,/纯自展示/);assert.equal(d.querySelector('#workshop-chat-input').value,'我叫K神');
 submit('我叫K神');assert.equal(requests.length,0);assert.equal(snapshot().chat.messages.filter(message=>message.source==='model').length,0,'unconfigured chat cannot fake model replies');
 click('[data-workshop-action="model-settings"]');d.querySelector('#tutor-model-url').value='https://model.qicheng.test/v1';d.querySelector('#tutor-model-name').value='open-workshop-fixture';d.querySelector('#tutor-model-key').value='fixture-key';d.querySelector('#tutor-model-form').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
 assert.equal(d.querySelector('[data-workshop-action="send-message"]').disabled,false);assert.equal(d.querySelector('[data-workshop-action="model-settings"]').textContent,'模型设置');assert.doesNotMatch(d.querySelector('#workshop-chat-input').placeholder,/先配置/);assert.equal(d.querySelector('#workshop-chat-input').value,'我叫K神','shared model configuration retains the pending nickname');
 const configured=w.localStorage.getItem('qicheng.tutor.model.v1'),prior=w.AcademyTutorProvider;
 w.AcademyTutorProvider={normalizeConfig:prior.normalizeConfig,testConnection:prior.testConnection,reply:prior.reply};
 responder=()=>sse(reply('已保留K神这个称呼与纯自展示意图，先把想法放进项目笔记。',[projectNote],'project-notes',[{slug:'personal-webpage',reason:'按自己想表达的内容组织页面，不必套固定栏目。'}]));
 submit('我叫K神');await waitFor(()=>!!artifact('project-notes'));assert.equal(recoveredComponents,1);assert.equal(requests.length,1,'component recovery must not duplicate the learner request');assert.equal(w.localStorage.getItem('qicheng.tutor.model.v1'),configured);assert.equal(requests[0].messages.at(-1).content,'我叫K神');assert.ok(requests[0].response_format.json_schema);assert.match(requests[0].messages[0].content,/没有固定资料表/);assert.equal(snapshot().selectedArtifactId,'project-notes');assert.match(d.querySelector('.workshop-studio-body').textContent,/K神/);assert.match(artifact('project-notes').content,/不需要CTA或联系方式/);
 click('[data-workshop-course="personal-webpage"]');await waitFor(()=>w.location.hash==='#/tutor/personal-webpage'&&d.querySelector('.workshop-return-banner'));assert.ok(d.querySelector('.workshop-return-banner'));assert.equal(d.querySelector('.workshop-return-banner a').hash,'#/workshop/personal-site/project-notes');click('.workshop-return-banner a');await waitFor(()=>d.querySelector('#workshop-chat-input'));assert.equal(snapshot().selectedArtifactId,'project-notes');
 responder=()=>sse(reply('这是按你选择写的小版，样式和交互分别保存为文件，尚未实际部署。',fileArtifacts,'home'));
 submit('做一页深色自展示，不要联系区，保留一个小交互，文件独立保存。');await waitFor(()=>!!artifact('home'));assert.equal(status().fileCount,3);assert.equal(d.querySelector('iframe').getAttribute('sandbox'),'allow-scripts');assert.match(d.querySelector('iframe').getAttribute('srcdoc'),/宇宙漫游的K神/);assert.match(d.querySelector('iframe').getAttribute('srcdoc'),/background:#101827/);assert.match(d.querySelector('iframe').getAttribute('srcdoc'),/querySelector/);assert.doesNotMatch(artifact('home').content,/contact-button|你好，我是/);assert.equal(d.querySelector('iframe').style.width,'960px');click('[data-workshop-action="preview-mobile"]');assert.equal(d.querySelector('iframe').style.width,'375px');assert.equal(d.querySelector('.workshop-chat-layout').dataset.mobileOpen,'false');assert.match(d.querySelector('[data-workshop-progress-label]').textContent,new RegExp(status().artifactCount+' 项产物'));
 // Partial model text is visible, but artifacts are only applied after a complete reply.
 let stream,streamOptions;responder=options=>{streamOptions=options;return new Response(new ReadableStream({start(controller){stream=controller;}}),{headers:{'Content-Type':'text/event-stream'}});};
 const plan={id:'short-plan',kind:'plan',title:'模拟下一步计划',path:'',content:'先在本地打开网页，再按自己想展示的内容调整。'};const streamed=JSON.stringify(reply('先记一条短计划，再由你选择下一步。',[plan],'short-plan'));const split=streamed.indexOf('"artifacts"');
 submit('先给我一条按需短计划，不要必填流程。');await waitFor(()=>!!stream);assert.equal(pendingHintText(),'','a quick reply must not show the delayed hint');firePendingHint();assert.match(pendingHintText(),/导师还在整理回复或生成文件/);assert.equal(artifact('short-plan'),undefined,'waiting is not a completed artifact');stream.enqueue(new TextEncoder().encode(eventData(streamed.slice(0,split))));await waitFor(()=>d.querySelector('[data-workshop-stream]')?.textContent.includes('短计划'));assert.equal(artifact('short-plan'),undefined);assert.equal(d.querySelector('#workshop-chat-input').disabled,true);assert.equal(streamOptions.signal.aborted,false);stream.enqueue(new TextEncoder().encode(eventData(streamed.slice(split))+'data: [DONE]\n\n'));stream.close();await waitFor(()=>!!artifact('short-plan'));assert.equal(snapshot().chat.outbox,'');assert.equal(pendingHintText(),'','a completed reply clears the delayed hint');
 write('#workshop-chat-input','刷新后还要保留的模拟草稿。');const cold=seedStorage();dom.window.close();await boot(cold.local,cold.session);assert.equal(d.querySelector('#workshop-chat-input').value,'刷新后还要保留的模拟草稿。');assert.ok(d.querySelector('[data-workshop-course="personal-webpage"]'),'recommendations are persisted with model messages');assert.ok(d.querySelector('[data-workshop-action="undo-coach"]'),'undo is available after cold reload');click('[data-workshop-action="undo-coach"]');assert.equal(artifact('short-plan'),undefined);assert.ok(artifact('home'));assert.match(artifact('project-notes').content,/K神/);
 const originalStyle=artifact('style').content;responder=()=>sse(reply('按你的新偏好更新笔记和样式，仍不添加联系区。',[{...projectNote,content:projectNote.content+'\n偏好：更深的蓝色。'},{...fileArtifacts[1],content:'body{background:#061528;color:#fff}'}],'project-notes'));
 submit('笔记加上偏好更深的蓝色，也调整样式。');await waitFor(()=>artifact('style').content!==originalStyle);click('[data-workshop-artifact-tab="edit"]');write('[data-workshop-artifact-field="content"]','本人后来手改的模拟笔记：K神，纯展示，不需要CTA或联系。');click('[data-workshop-action="undo-coach"]');assert.match(artifact('project-notes').content,/本人后来手改/);assert.equal(artifact('style').content,originalStyle,'undo reverts untouched artifacts and preserves later manual edits');
 responder=()=>new Response('synthetic unavailable',{status:503});submit('帮我继续核对当前文件。');await waitFor(()=>d.querySelector('[data-workshop-action="retry-message"]'));assert.equal(snapshot().chat.outbox,'帮我继续核对当前文件。');
 responder=()=>sse(reply('继续按你现在的文件讨论，未替你做实际运行或部署。'));click('[data-workshop-action="retry-message"]');await waitFor(()=>snapshot().chat.outbox==='');
 let finishOld,oldOptions;responder=options=>{oldOptions=options;return new Promise(resolve=>{finishOld=resolve;});};submit('等待回复时，我要亲自改项目笔记。');await waitFor(()=>!!finishOld);click('[data-workshop-artifact="project-notes"]');click('[data-workshop-artifact-tab="edit"]');const manual=write('[data-workshop-artifact-field="content"]','等待期间的本人修改，不接受旧响应覆盖。');finishOld(sse(reply('这份旧回复应被丢弃。',[{...projectNote,content:'旧响应覆盖'}],'project-notes')));await new Promise(resolve=>setTimeout(resolve,30));assert.equal(oldOptions.signal.aborted,true);assert.equal(artifact('project-notes').content,'等待期间的本人修改，不接受旧响应覆盖。');assert.equal(snapshot().chat.outbox,'等待回复时，我要亲自改项目笔记。');assert.ok(d.querySelector('[data-workshop-action="retry-message"]'));assert.equal(pendingHintTimers.size,0,'cancelled stale requests clear the waiting hint timer');
 click('[data-workshop-action="edit-message"]');assert.equal(d.querySelector('#workshop-chat-input').value,'等待回复时，我要亲自改项目笔记。');
 // Guard the interval between a URL change and the eventual hashchange handler.
 let finishAway;responder=()=>new Promise(resolve=>{finishAway=resolve;});submit('我要先切到课程页，保留这条模拟消息。');await waitFor(()=>!!finishAway);w.history.replaceState(null,'','#/route');finishAway(sse(reply('不能把用户拉回项目。',[{...projectNote,content:'不应应用的离页响应'}],'project-notes')));await new Promise(resolve=>setTimeout(resolve,30));assert.equal(w.location.hash,'#/route');assert.equal(artifact('project-notes').content,'等待期间的本人修改，不接受旧响应覆盖。');assert.equal(snapshot().chat.outbox,'我要先切到课程页，保留这条模拟消息。');w.dispatchEvent(new w.HashChangeEvent('hashchange'));await route('#/workshop/personal-site/project-notes');
 const resume=seedStorage();dom.window.close();await boot(resume.local,resume.session);assert.equal(d.querySelector('#workshop-chat-input').value,'我要先切到课程页，保留这条模拟消息。');assert.equal(snapshot().schemaVersion,3);assert.equal(JSON.stringify(snapshot()).includes('fixture-key'),false,'project exports never include the shared model key');assert.equal('completedCount' in status(),false);
 // Synthetic privacy correction: answer first, offer one usable alternative, and persist it in the actual chat.
 const privateMessage='我是做AI网关的，个人网站只展示已公开能力，工作案例不便公开。请按这个边界建议下一步。';
 const privacyAnswer='明白，不需要你提供或公开工作案例。个人网站可以只介绍你愿意公开的能力。';
 const privacyNext='建议先把愿意公开的AI网关能力排成个人网站首页草稿，暂不设置案例栏目；比较能力分组和简短自述两种布局，不需要提供私密案例。';
 const boundaryNote={id:'project-notes',kind:'note',title:artifact('project-notes').title,path:'',content:artifact('project-notes').content+'\n已确认：个人网站展示AI网关的已公开能力，工作案例保密，不再索要案例素材；下一步比较首页布局，仍不强加CTA或联系入口。'};
 const publicFilesBefore=snapshot().artifacts.filter(item=>item.kind==='file');
 responder=()=>sse(reply(privacyAnswer,[boundaryNote],'project-notes',[],privacyNext));
 submit(privateMessage);await waitFor(()=>latestAssistant().text.includes(privacyNext));
 assert.match(requests.at(-1).messages[0].content,/保密|不便公开/,'coach context must include the confidentiality boundary rule');
 assert.equal(requests.at(-1).messages.at(-1).content,privateMessage);
 assert.ok(latestAssistantDOM().includes(privacyAnswer));assert.ok(latestAssistantDOM().includes(privacyNext));
 assert.equal(latestAssistant().text.split(privacyNext).length-1,1,'validation and persistence must append nextStep exactly once');
 assert.doesNotMatch(latestAssistant().text,/请(?:你)?(?:提供|上传|发来).{0,12}(?:客户|工作案例)/);
 assert.deepEqual(snapshot().artifacts.filter(item=>item.kind==='file'),publicFilesBefore,'a privacy correction cannot silently copy private case material into public files');
 assert.equal(d.querySelector('[data-workshop-stage]'),null);assert.equal(d.querySelector('[data-workshop-group="brief"]'),null);
 const privacyCold=seedStorage();dom.window.close();await boot(privacyCold.local,privacyCold.session);
 assert.ok(latestAssistantDOM().includes(privacyNext),'the concrete next step survives reload in the visible conversation');
 assert.match(artifact('project-notes').content,/工作案例保密/);
 const onlyAnswerMessage='现在只解释 layout 是什么意思，先不要推进。';
 const layoutAnswer='Layout 指页面元素怎样排列，例如标题、正文和图片的位置、宽度与间距；它描述的是布局。';
 const beforeOnlyAnswer=snapshot().artifacts;
 responder=()=>sse(reply(layoutAnswer));submit(onlyAnswerMessage);await waitFor(()=>latestAssistant().text===layoutAnswer);
 assert.ok(latestAssistantDOM().includes(layoutAnswer));assert.deepEqual(snapshot().artifacts,beforeOnlyAnswer,'an answer-only request does not manufacture a plan or file');
 const privateRetry='案例仍不公开，请给我一项不使用案例的下一步。',requestStart=requests.length;
 responder=()=>new Response('synthetic unavailable after privacy correction',{status:503});submit(privateRetry);await waitFor(()=>d.querySelector('[data-workshop-action="retry-message"]'));
 assert.equal(snapshot().chat.outbox,privateRetry);assert.equal(pendingHintTimers.size,0);assert.equal(pendingHintText(),'');
 const retryNext='先把你愿意公开的能力排成个人网站首页草稿，比较能力分组和简短自述两种布局，暂不放工作案例；选一种再继续做页面。';
 responder=()=>sse(reply('继续遵守案例保密边界，不需要补充真实案例。',[], '',[],retryNext));click('[data-workshop-action="retry-message"]');await waitFor(()=>snapshot().chat.outbox==='');
 assert.equal(requests.length,requestStart+2);assert.deepEqual(requests.slice(requestStart).map(request=>request.messages.at(-1).content),[privateRetry,privateRetry],'retry sends the exact preserved learner message');
 assert.ok(latestAssistantDOM().includes(retryNext));assert.equal(latestAssistant().text.split(retryNext).length-1,1);
 assert.equal(snapshot().chat.messages.filter(message=>message.role==='user'&&message.text===privateRetry).length,1,'the failed attempt is not duplicated as a successful learner message');
 assert.deepEqual(snapshot().artifacts.filter(item=>item.kind==='file'),publicFilesBefore);assert.match(artifact('project-notes').content,/工作案例保密/);
 // Generated files lead to source review, a concrete learner observation, and a reversible revision.
 click('[data-workshop-artifact="home"]');click('[data-workshop-artifact-tab="edit"]');
 const brokenHome=artifact('home').content.replace('href="assets/site.css"','href="assets/missing.css"');write('[data-workshop-artifact-field="content"]',brokenHome);
 click('[data-workshop-artifact-tab="review"]');assert.match(d.querySelector('.workshop-review-findings').textContent,/assets\/missing\.css/);assert.match(d.querySelector('.workshop-review-panel').textContent,/不代表.*验收通过/);
 const reviewText='重点有三项：先修样式引用，再把制作状态句换成有个人关注的表达，最后处理窄屏溢出。内容与视觉深评已放在右侧报告，本轮没有改动网页。';
 const reportMarkdown=detailedReview('第一轮直接评审'),reviewRequestCount=requests.length;
 const reviewFiles=snapshot().artifacts.filter(item=>item.kind==='file'),reviewDelivery=snapshot().delivery,reviewHistory=snapshot().history,reviewOther=snapshot().artifacts.filter(item=>item.kind!=='file');
 responder=()=>sse(reviewReply(reviewText,reportMarkdown));click('[data-workshop-action="review-with-ai"]');await waitFor(()=>latestAssistant().text===reviewText);assert.equal(requests.length,reviewRequestCount+1);assert.equal(capturedIntents.at(-1),'review');
 const reviewRequest=requests.at(-1);assert.equal(reviewRequest.response_format.json_schema.name,'workshop_project_review');assert.deepEqual(Object.keys(reviewRequest.response_format.json_schema.schema.properties).sort(),['courses','reportMarkdown','text']);
 const reportId=snapshot().selectedArtifactId,firstReport=artifact(reportId);assert.equal(firstReport.kind,'note');assert.match(firstReport.id,/^review-/);assert.ok(firstReport.content.endsWith(reportMarkdown));assert.ok(firstReport.content.length>1500,'the deep report is an actual long artifact, not a brief chat instruction');assert.match(firstReport.title,/内容与视觉评审\.md$/);
 const reportBody=d.querySelector('.workshop-studio-body');assert.equal(d.querySelector('[data-workshop-artifact-tab="read"]').getAttribute('aria-pressed'),'true');assert.equal(d.querySelector('.workshop-artifact-tools').open,false);assert.equal(d.querySelector('.workshop-artifact-picker').open,false,'report is the main view while file selection remains compact');assert.match(reportBody.querySelector('h2').textContent,/总评/);assert.ok(Array.from(reportBody.querySelectorAll('h2')).some(node=>node.textContent==='视觉深评'));assert.ok(reportBody.querySelectorAll('strong').length>=3);assert.ok(reportBody.querySelector('table tbody tr'));assert.match(reportBody.textContent,/P1/);assert.match(reportBody.textContent,/assets\/missing\.css/);assert.match(reportBody.textContent,/没有看过真实截图/);assert.doesNotMatch(reportBody.textContent,/qicheng-content-visual-review/,'internal ownership marker is hidden only in the reading view');assert.ok(latestAssistantDOM().includes(reviewText));assert.doesNotMatch(latestAssistant().text,/请.*(?:放大预览|切到手机)/,'direct review is not replaced by a learner acceptance task');
 click('[data-workshop-action="download-artifact"]');assert.equal(await downloads.at(-1).text(),firstReport.content,'download preserves the complete raw Markdown report');
 assert.deepEqual(snapshot().artifacts.filter(item=>item.kind==='file'),reviewFiles);assert.deepEqual(snapshot().delivery,reviewDelivery);assert.deepEqual(snapshot().history,reviewHistory);assert.deepEqual(snapshot().artifacts.filter(item=>item.id!==reportId&&item.kind!=='file'),reviewOther,'review leaves existing notes and plans intact');
 const reviewed=capturedReviews.at(-1);assert.ok(reviewed.findings.some(finding=>finding.code==='missing-resource'&&finding.path==='index.html'));assert.equal(reviewed.coverage.runtime,false);assert.equal(reviewed.coverage.visual,false);assert.equal(reviewed.preview.synthetic,true);assert.equal(reviewed.preview.coverage.runtime,'sampled');assert.ok(reviewed.preview.results.some(result=>result.width===375&&result.overflow));assert.ok(reviewRequest.messages[0].content.includes('"runtime":"sampled"'),'load samples and source findings both reach the coach');assert.ok(reviewRequest.messages[0].content.includes('"visualMetrics"'));assert.ok(reviewRequest.messages[0].content.includes('"fontSize":48'),'the review gets explicit DOM measurements without claiming screenshot vision');
 const reportCold=seedStorage();dom.window.close();await boot(reportCold.local,reportCold.session);assert.equal(snapshot().selectedArtifactId,reportId);assert.equal(artifact(reportId).content,firstReport.content);assert.ok(d.querySelector('.workshop-studio-body table'));assert.match(d.querySelector('.workshop-studio-body').textContent,/内容深评/);
 const updatedMarkdown=detailedReview('第二轮直接评审'),updatedText='第二轮报告已更新，仍以样式引用、内容表达和窄屏布局为优先；网页与交付记录保持原样。';
 responder=()=>sse(reviewReply(updatedText,updatedMarkdown));click('[data-workshop-action="review-with-ai"]');await waitFor(()=>latestAssistant().text===updatedText);assert.equal(snapshot().selectedArtifactId,reportId);assert.ok(artifact(reportId).content.endsWith(updatedMarkdown));assert.equal(snapshot().artifacts.filter(item=>item.id.startsWith('review-')).length,1,'re-review while the report is selected updates the same owned report');assert.equal(artifact(reportId).revision,firstReport.revision+1);assert.deepEqual(snapshot().artifacts.filter(item=>item.kind==='file'),reviewFiles);assert.deepEqual(snapshot().delivery,reviewDelivery);
 // A failed report request retries the report schema and the exact message, including after reload.
 const beforeFailedReport=artifact(reportId),retryReviewRequestCount=requests.length;
 responder=()=>new Response('synthetic report service unavailable',{status:503});click('[data-workshop-action="review-with-ai"]');await waitFor(()=>d.querySelector('[data-workshop-action="retry-message"]'));const originalReviewMessage=snapshot().chat.outbox;assert.ok(originalReviewMessage.includes('Markdown'));assert.equal(requests.at(-1).response_format.json_schema.name,'workshop_project_review');assert.deepEqual(artifact(reportId),beforeFailedReport);assert.deepEqual(snapshot().artifacts.filter(item=>item.kind==='file'),reviewFiles);
 click('[data-workshop-action="retry-message"]');await waitFor(()=>requests.length===retryReviewRequestCount+2&&d.querySelector('[data-workshop-action="retry-message"]'));assert.equal(snapshot().chat.outbox,originalReviewMessage);assert.equal(requests.at(-1).response_format.json_schema.name,'workshop_project_review','the retry button preserves the explicit review intent');assert.deepEqual(artifact(reportId),beforeFailedReport);
 const retryReviewCold=seedStorage();dom.window.close();await boot(retryReviewCold.local,retryReviewCold.session);assert.equal(d.querySelector('#workshop-chat-input').value,originalReviewMessage);const retryReportText='重试成功，完整评审报告已恢复，仍不改动网站。',retryMarkdown=detailedReview('重试后的直接评审');responder=()=>sse(reviewReply(retryReportText,retryMarkdown));submit(d.querySelector('#workshop-chat-input').value);await waitFor(()=>latestAssistant().text===retryReportText);assert.equal(requests.length,retryReviewRequestCount+3);assert.deepEqual(requests.slice(retryReviewRequestCount).map(item=>item.response_format.json_schema.name),Array(3).fill('workshop_project_review'));assert.deepEqual(requests.slice(retryReviewRequestCount).map(item=>item.messages.at(-1).content),Array(3).fill(originalReviewMessage));assert.equal(snapshot().selectedArtifactId,reportId);assert.ok(artifact(reportId).content.endsWith(retryMarkdown));assert.deepEqual(snapshot().artifacts.filter(item=>item.kind==='file'),reviewFiles);assert.deepEqual(snapshot().delivery,reviewDelivery);
 const guideText='先只看首页标题这一项。打开“放大预览”观察标题是否按你的目标突出，再在手机宽度查看是否需要横向拖动。';
 const guideNext='请回一句“我在哪个尺寸、看到哪个位置、实际发生什么”；按钮、真实手机和公开页面还没有因此通过。';
 responder=()=>sse(reply(guideText,[],'',[],guideNext));click('[data-workshop-action="guide-acceptance"]');await waitFor(()=>latestAssistant().text.includes(guideNext));assert.ok(latestAssistantDOM().includes(guideText));assert.equal(capturedIntents.at(-1),'coach');assert.equal(requests.at(-1).response_format.json_schema.name,'workshop_project_coach','guided acceptance keeps the separate coaching schema');assert.ok(artifact(reportId).content.endsWith(retryMarkdown),'acceptance guidance does not overwrite the professional report');
 const beforeTemplate=requests.length;click('[data-workshop-action="refine-project"]');assert.equal(requests.length,beforeTemplate,'the observation helper cannot invent observations or send a model request');assert.match(d.querySelector('#workshop-chat-input').value,/我实际看到的问题是：\n我希望改成：/);
 const observed='界面测试的虚构观察：放大预览里标题没有带上样式，手机需要横向拖动。我希望保持已确认内容，先接回本地样式并让窄屏自动换行。';
 const fixedHome={id:'home',kind:'file',title:artifact('home').title,path:'index.html',content:brokenHome.replace('assets/missing.css','assets/site.css')};
 const fixedStyle={id:'style',kind:'file',title:artifact('style').title,path:'assets/site.css',content:'body{margin:0;background:#101827;color:#fff;font-family:sans-serif}main{max-width:56rem;padding:24px;margin:auto}h1{font-size:clamp(28px,8vw,48px);overflow-wrap:anywhere}'};
 const observationNote={id:'project-notes',kind:'note',title:artifact('project-notes').title,path:'',content:artifact('project-notes').content+'\n模拟本人观察：标题未带样式，窄屏横向拖动。源码已计划接回本地样式，改后实际复测仍待本人完成。'};
 const fixText='已把首页引用改回 assets/site.css，并按你的观察补了窄屏换行与标题字级规则。源码关系已修正，实际显示和按钮仍待你复测。';
 const fixNext='请用刚才相同的尺寸重看标题与横向拖动，告诉我实际变化；先不确认交付。';
 responder=()=>sse(reply(fixText,[fixedHome,fixedStyle,observationNote],'home',[],fixNext));submit(observed);await waitFor(()=>artifact('home').content===fixedHome.content&&artifact('style').content===fixedStyle.content);assert.ok(latestAssistantDOM().includes(fixNext));assert.equal(snapshot().chat.messages.filter(message=>message.role==='user'&&message.text===observed).length,1);
 const beforeFix=snapshot().history.find(version=>version.files.some(file=>file.id==='home'&&file.content===brokenHome));assert.ok(beforeFix,'model file revisions automatically preserve their preceding file set');
 const fresh=w.AcademyWorkshopReview.inspect(snapshot(),{entryId:'home'});assert.ok(!fresh.findings.some(finding=>finding.code==='missing-resource'));assert.notEqual(fresh.fileVersions.find(file=>file.id==='home').revision,reviewed.fileVersions.find(file=>file.id==='home').revision);
 click('[data-workshop-artifact-tab="review"]');assert.doesNotMatch(d.querySelector('.workshop-review-findings').textContent,/assets\/missing\.css/);assert.match(d.querySelector('.workshop-preview-observations').textContent,/旧采样|需要重新运行/,'a preceding load sample cannot be called current after a file edit');click('[data-workshop-action="run-preview-check"]');await waitFor(()=>d.querySelector('.workshop-preview-observations').textContent.includes('本次载入未见横向溢出'));
 click('[data-workshop-artifact="project-notes"]');click('[data-workshop-artifact-tab="edit"]');const newestNote=artifact('project-notes').content+'\n本人随后补充的模拟备注：下一次仍先比较首页，不公开案例。';write('[data-workshop-artifact-field="content"]',newestNote);const latestNotes=snapshot().artifacts.filter(item=>item.kind!=='file'),latestMessages=snapshot().chat.messages;
 click('[data-workshop-artifact-tab="history"]');click(`[data-workshop-version="${beforeFix.id}"]`);assert.match(d.querySelector('.workshop-version-changes').textContent,/index\.html/);assert.match(d.querySelector('.workshop-version-changes').textContent,/assets\/site\.css/);assert.doesNotMatch(d.querySelector('.workshop-history-panel iframe').getAttribute('srcdoc'),/max-width:56rem/);const comparisonWidth=d.querySelector('.workshop-history-panel iframe').style.width;
 click('[data-workshop-action="version-current"]');assert.equal(d.querySelectorAll('.workshop-history-panel iframe').length,1);assert.equal(d.querySelector('.workshop-history-panel iframe').style.width,comparisonWidth);assert.match(d.querySelector('.workshop-history-panel iframe').getAttribute('srcdoc'),/max-width:56rem/);
 click('[data-workshop-action="expand-preview"]');assert.equal(d.querySelector('#app-dialog').open,true);assert.equal(d.querySelector('.workshop-expanded-preview iframe').getAttribute('sandbox'),'allow-scripts');assert.match(d.querySelector('.workshop-expanded-preview iframe').getAttribute('srcdoc'),/max-width:56rem/);click('[data-action="close-dialog"]');
 click('[data-workshop-action="restore-version"]');assert.equal(artifact('home').content,fixedHome.content,'restore waits for explicit confirmation');click(`[data-workshop-confirm-restore="${beforeFix.id}"]`);assert.equal(artifact('home').content,brokenHome);assert.deepEqual(snapshot().artifacts.filter(item=>item.kind!=='file'),latestNotes);assert.deepEqual(snapshot().chat.messages,latestMessages);assert.ok(snapshot().history.some(version=>version.files.some(file=>file.id==='home'&&file.content===fixedHome.content)),'restoring also keeps the outgoing revised files');
 const deliveryText='可以整理文件包与打开方法，但恢复后的首页仍缺少样式引用目标，先不要把它写成已验收。实际按钮与公开访问也没有确认。';
 responder=()=>sse(reply(deliveryText,[],'',[],'先处理当前引用问题并按原动作复测；你选择分享时，再准备对应发布方法。'));click('[data-workshop-action="start-site-publish"]');await waitFor(()=>latestAssistant().text.includes(deliveryText));assert.ok(capturedReviews.at(-1).findings.some(finding=>finding.code==='missing-resource'));assert.equal(snapshot().delivery,null,'preparing delivery cannot create a learner confirmation');
 // If the learner types while an isolated sample is pending, no old sample may start an AI request.
 let releaseSample,sampleOptions,sampledRecord;w.AcademyWorkshopPreview.measure=(record,options)=>{sampledRecord=record;sampleOptions=options;return new Promise(resolve=>{releaseSample=resolve;});};
 const beforeSampleRequests=requests.length,beforeSampleFiles=snapshot().artifacts.filter(item=>item.kind==='file');click('[data-workshop-action="review-with-ai"]');await waitFor(()=>!!releaseSample);write('#workshop-chat-input','采样等待时的新问题，应保留且不被旧检查发送。');assert.equal(sampleOptions.signal.aborted,true);releaseSample(syntheticPreview(sampledRecord,sampleOptions));await new Promise(resolve=>setTimeout(resolve,30));assert.equal(requests.length,beforeSampleRequests);assert.equal(snapshot().chat.outbox,'采样等待时的新问题，应保留且不被旧检查发送。');assert.deepEqual(snapshot().artifacts.filter(item=>item.kind==='file'),beforeSampleFiles);
 write('#workshop-chat-input','清除共享模型设置也不能丢草稿。');w.localStorage.removeItem('qicheng.tutor.model.v1');w.sessionStorage.removeItem('qicheng.tutor.model.v1');w.dispatchEvent(new w.CustomEvent('academy-model-config-changed'));assert.equal(d.querySelector('[data-workshop-action="model-settings"]').textContent,'配置模型');assert.match(d.querySelector('#workshop-chat-input').placeholder,/先配置/);assert.equal(d.querySelector('#workshop-chat-input').value,'清除共享模型设置也不能丢草稿。');assert.equal(d.querySelector('[data-workshop-action="send-message"]').disabled,true);
 assert.deepEqual(errors,[]);
 console.log('PASS: legacy/shared settings, SSE artifacts, privacy/nextStep, report-only Markdown review/render/download/cold persistence/stable update/schema retry, separate guided acceptance, observation→revision→version restore, expanded sandbox and pending-sample cancellation.');
 console.log('LIMIT: model replies and projects are explicit synthetic fixtures; this checks app/transport behavior, not real-model teaching quality or deployment.');
 dom.window.close();
})().catch(error=>{console.error(error);if(dom)dom.window.close();process.exitCode=1;});
