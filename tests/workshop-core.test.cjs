const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const W=require('../workshop-core.js');

const clone=value=>JSON.parse(JSON.stringify(value));
function filled() {
  let record=W.create();
  record=W.update(record,'brief',{name:'小禾',tagline:'陶艺、阅读与日常的小实践',audience:'对手作和阅读感兴趣的朋友',purpose:'分享两份本人作品，邀请朋友交流',contact:'mailto:hello@my-pottery.cn'});
  return W.update(record,'content',{bio:'我在周末练习陶艺，也记录读书与日常的发现。这里保留实践经过，而不是只展示最后成品。',projects:[
    {title:'第一只杯子',description:'我从揉泥开始制作一只日常用的小杯子，记录杯口、手柄与釉色的三次调整。',url:'https://notes.my-pottery.cn/cup'},
    {title:'桌边的小碟',description:'为家里的餐桌制作一只小碟，尝试边缘造型，并保留烧制前后的观察与改进。',url:''}
  ]});
}
function checked(record=filled()) {
  return W.completeChecks(W.build(record),{mobile:true,content:true,contact:true,note:'本人在窄屏预览核了布局，逐条核对内容，并检查联系入口。'});
}
function published(record=checked()) {
  return W.publish(record,{url:'https://my-pottery.cn/',visited:true,mobile:true,links:true,note:'我打开了当前线上页面，实际检查手机显示和入口。'});
}

test('an empty project and stage visits never fabricate work or progress',()=>{
  const record=W.create();
  assert.equal(record.projectId,'personal-site');
  assert.equal(record.revision,1);
  assert.deepEqual(record.content.projects,[{title:'',description:'',url:''},{title:'',description:'',url:''}]);
  assert.equal(record.brief.name,'');
  assert.equal(W.status(record).completed,false);
  assert.equal(W.status(record).percent,0);
  assert.equal(W.status(record).nextStage,'goal');
  const visited=W.visit(record,'feedback');
  assert.equal(visited.activeStage,'feedback');
  assert.equal(record.activeStage,'goal');
  assert.equal(W.status(visited).completedCount,0);
  assert.throws(()=>W.build(record),/请先填写/);
  const preview=W.htmlFor(record);
  assert.match(preview,/名字待填写/);
  assert.equal(record.build,null,'preview cannot mark a file as built');
});

test('unfinished check, publication and feedback inputs survive strict backup without completing steps',()=>{
  const initial=W.create();
  let record=W.updateDraft(initial,'publish',{url:'https://my-unfinished',note:'地址还在填写'});
  record=W.updateDraft(record,'check',{mobile:true,note:'先看过手机预览，其余待做'});
  record=W.updateDraft(record,'feedback',{reviewer:'朋友',comment:'还没写完',needsChange:true,followup:'等待稍后复看'});
  record=W.update(record,'brief',{contact:'mailto:hel'});
  assert.equal(record.revision,initial.revision+1,'only actual content editing increments revision');
  assert.equal(initial.drafts.publish.url,'');
  assert.equal(record.checks,null);
  assert.equal(record.publication,null);
  assert.equal(record.feedback,null);
  assert.deepEqual(W.normalize(clone(record)),record);
  assert.equal(W.status(record).completedCount,0);
  assert.throws(()=>W.updateDraft(record,'publish',{sent:true}),/未知/);
});

test('a usable standalone page requires an introduction, two actual descriptions and a contact',()=>{
  const record=filled();
  const before=clone(record);
  const built=W.build(record);
  assert.deepEqual(record,before,'building cannot mutate the input');
  assert.equal(built.build.revision,built.revision);
  assert.deepEqual(built.build.source,{brief:record.brief,content:record.content,theme:record.theme});
  assert.match(built.build.html,/<!doctype html>/);
  assert.match(built.build.html,/name="viewport"/);
  assert.match(built.build.html,/@media\(max-width:700px\)/);
  assert.match(built.build.html,/mailto:hello@my-pottery.cn/);
  assert.equal((built.build.html.match(/<article class="project">/g)||[]).length,2);
  assert.doesNotMatch(built.build.html,/<script|<iframe|<form|@import|https?:\/\/fonts|启程|AI生成/i);
  assert.equal(W.status(built).nextStage,'check');
  assert.throws(()=>W.build(W.update(record,'content',{bio:'很短'})),/20/);
  assert.throws(()=>W.update(record,'content',{projects:[record.content.projects[0]]}),/两份/);
  assert.throws(()=>W.update(record,'content',{projects:new Array(2)}),/两份/);
  for(const theme of ['paper','night','forest'])assert.match(W.build(W.update(record,'theme',theme)).build.html,new RegExp('data-theme="'+theme+'"'));
});

test('content changes invalidate progress while preserving old evidence for comparison',()=>{
  const original=published();
  const unchanged=W.update(original,'brief',{name:'  小禾  '});
  assert.equal(unchanged.revision,original.revision);
  assert.equal(unchanged.updatedAt,original.updatedAt);
  const changed=W.update(original,'content',{bio:original.content.bio+'这次补充了新的制作背景。'});
  assert.equal(changed.revision,original.revision+1);
  assert.deepEqual(changed.build,original.build);
  assert.deepEqual(changed.checks,original.checks);
  assert.deepEqual(changed.publication,original.publication);
  assert.equal(W.status(changed).staleBuild,true);
  assert.equal(W.status(changed).stages.build,false);
  assert.equal(W.status(changed).stages.check,false);
  assert.equal(W.status(changed).stages.publish,false);
  assert.equal(changed.drafts.check.mobile,false);
  assert.equal(changed.drafts.publish.links,false);
  assert.equal(changed.drafts.publish.url,original.publication.url);
  assert.throws(()=>W.publish(changed,{url:'https://my-pottery.cn',visited:true,mobile:true,links:true,note:''}),/当前版本/);
  assert.throws(()=>W.completeChecks(changed,{mobile:true,content:true,contact:true,note:''}),/当前版本/);
  assert.deepEqual(W.normalize(clone(changed)),changed,'stale evidence has its own verifiable source');
});

test('publication needs current checks and explicit actual online checks; URLs are never fetched',()=>{
  const ready=checked();
  const unchecked=W.completeChecks(W.build(filled()),{mobile:true,content:false,contact:true,note:'内容还在核对'});
  assert.equal(W.status(unchecked).stages.check,false);
  assert.throws(()=>W.publish(unchecked,{url:'https://my-pottery.cn',visited:true,mobile:true,links:true,note:''}),/三项/);
  assert.throws(()=>W.publish(ready,{url:'https://my-pottery.cn',visited:false,mobile:true,links:true,note:''}),/实际访问/);
  const rejected=['http://my-pottery.cn','javascript:alert(1)','data:text/html,hi','https://localhost','https://sub.localhost/path','https://127.0.0.1','https://0x7f000001','https://192.168.1.2','https://172.20.1.1','https://[::1]','https://example.test/site','https://example.com','https://someone.example.org','https://your-site.github.io','https://user:password@my-pottery.cn','https://my-pottery.cn/\nhello'];
  for(const url of rejected)assert.throws(()=>W.publish(ready,{url,visited:true,mobile:true,links:true,note:''}),undefined,url);
  const result=published(ready);
  assert.equal(result.publication.url,'https://my-pottery.cn/');
  assert.equal(result.activeStage,'feedback');
  assert.equal(W.status(result).stages.publish,true);
  assert.equal(W.status(result).completed,false,'publishing alone is not the feedback loop');
});

test('editing a publication draft address clears checks tied to the previous address',()=>{
  const original=published();
  const same=W.updateDraft(original,'publish',{url:'https://my-pottery.cn'});
  assert.equal(same.drafts.publish.visited,true,'canonical trailing slash does not change the target');
  assert.equal(same.drafts.publish.mobile,true);
  assert.equal(same.drafts.publish.links,true);
  const changed=W.updateDraft(original,'publish',{url:'https://new.my-pottery.cn',visited:true,mobile:true,links:true});
  assert.equal(changed.revision,original.revision);
  assert.equal(changed.drafts.publish.visited,false);
  assert.equal(changed.drafts.publish.mobile,false);
  assert.equal(changed.drafts.publish.links,false);
  assert.deepEqual(changed.publication,original.publication,'the previous explicit publication remains evidence for its own address');
  assert.throws(()=>W.publish(changed,changed.drafts.publish),/实际访问/);
  const confirmed=W.updateDraft(changed,'publish',{visited:true,mobile:true,links:true});
  assert.equal(W.publish(confirmed,confirmed.drafts.publish).publication.url,'https://new.my-pottery.cn/');
  const partial=W.updateDraft(original,'publish',{url:'https://new.'});
  assert.equal(partial.drafts.publish.visited,false);
});

test('feedback needing changes closes only after a new revision is built, checked and republished',()=>{
  const start=published();
  const captured=W.captureFeedback(start,{reviewer:'朋友小林',comment:'我能看到作品，但第二份作品的背景还不够清楚。',plan:'补充第二份作品的背景，再请小林复查。',needsChange:true});
  assert.equal(captured.feedback.capturedRevision,start.revision);
  assert.equal(captured.feedback.resolvedRevision,null);
  assert.throws(()=>W.resolveFeedback(captured,{followup:'对方说没问题，这一版已经确认完成。'}),/需要改版/);
  const projects=clone(captured.content.projects);
  projects[1].description+='它源于我想为家人做一件每天可用的小器物。';
  const edited=W.update(captured,'content',{projects});
  assert.deepEqual(edited.feedback,captured.feedback);
  assert.throws(()=>W.resolveFeedback(edited,{followup:'小林已读到我修改后的背景。'}),/重新发布/);
  const completed=W.resolveFeedback(published(checked(edited)),{followup:'已请小林实际打开新版本，她能复述第二份作品为何制作，相关入口也正常。'});
  assert.equal(completed.feedback.resolvedRevision,edited.revision);
  assert.equal(W.status(completed).completed,true);
  assert.equal(W.status(completed).completedCount,6);
  assert.equal(W.status(completed).percent,100);
  const anotherEdit=W.update(completed,'theme','forest');
  assert.equal(W.status(anotherEdit).completed,false);
  assert.equal(anotherEdit.feedback.resolvedRevision,completed.revision,'old reader evidence remains visible but is stale');
  assert.deepEqual(W.normalize(clone(completed)),completed);
});

test('a no-change reader decision still needs concrete feedback, a plan and a follow-up',()=>{
  const record=published();
  assert.throws(()=>W.captureFeedback(record,{reviewer:'',comment:'很好',plan:'保留',needsChange:false}),/至少/);
  const captured=W.captureFeedback(record,{reviewer:'读者小陈',comment:'我能找到两份作品，也能直接知道怎样联系你。',plan:'保留现有结构和入口，后续更新作品。',needsChange:false});
  assert.equal(W.status(captured).completed,false);
  const done=W.resolveFeedback(captured,{followup:'与小陈再次确认，这条反馈不需要改动，她实际找到并理解了联系入口。'});
  assert.equal(done.revision,record.revision);
  assert.equal(W.status(done).completed,true);
  assert.throws(()=>W.resolveFeedback(captured,{followup:'完成'}),/至少/);
});

test('generated HTML escapes user content and only creates safe links',()=>{
  let record=filled();
  record=W.update(record,'brief',{name:'小禾<script>alert(1)</script>',tagline:'</title><img src=x onerror=alert(1)> 欢迎',contact:'https://contact.my-pottery.cn/?a=1&b=2'});
  record=W.update(record,'content',{bio:'这份介绍包含需要当作文字显示的内容：<script>evil()</script> 与 "引号"、&符号。',projects:[
    {title:'<svg/onload=alert(1)>',description:'这份作品用文字讨论HTML符号，不应将其中的<script>标签当成真正脚本运行。',url:'https://notes.my-pottery.cn/?a=1&b=2'},
    {title:'正常作品',description:'我的另一份作品有足够的背景说明，其中也会出现字符<与>，应该只显示为文本。',url:''}
  ]});
  const html=W.build(record).build.html;
  assert.doesNotMatch(html,/<script\b|<img\b|<svg\b/);
  assert.match(html,/&lt;script&gt;/);
  assert.match(html,/href="https:\/\/contact\.my-pottery\.cn\/\?a=1&amp;b=2"/);
  assert.match(html,/target="_blank" rel="noopener noreferrer"/);
  for(const contact of ['javascript:alert(1)','mailto:one@site.cn,two@site.cn','mailto:one@site.cn?bcc=other@site.cn','mailto:one%0a@site.cn','https://site.cn/" onclick="evil']){
    const draft=W.update(record,'brief',{contact});
    assert.equal(draft.brief.contact,contact,'unfinished link editing is portable text');
    assert.equal(W.status(draft).stages.goal,false);
    assert.throws(()=>W.build(draft));
    assert.doesNotMatch(W.htmlFor(draft),/<a class="contact-button"/);
    assert.deepEqual(W.normalize(clone(draft)),draft);
  }
  const dangerous=W.update(record,'content',{projects:[{...record.content.projects[0],url:'data:text/html,<script>evil()</script>'},record.content.projects[1]]});
  assert.equal(W.status(dangerous).stages.content,false);
  assert.throws(()=>W.build(dangerous));
  assert.doesNotMatch(W.htmlFor(dangerous),/href="data:|<script\b/);
});

test('strict backup validation checks generated HTML against its source, including stale builds',()=>{
  const valid=published();
  assert.deepEqual(W.normalize(clone(valid)),valid);
  const mutations=[
    raw=>raw.schemaVersion=3,
    raw=>raw.projectId='other-project',
    raw=>raw.brief.unexpected=true,
    raw=>raw.content.projects[0].url='javascript:evil()',
    raw=>raw.build.html=raw.build.html.replace('</body>','<script>evil()</script></body>'),
    raw=>raw.build.source.brief.name='伪造来源',
    raw=>raw.build.revision=raw.revision+1,
    raw=>raw.checks.revision=raw.revision+1,
    raw=>raw.updatedAt='2026-02-30T12:00:00.000Z',
    raw=>raw.publication.url='https://example.test',
    raw=>raw.drafts.publish.extra='unknown',
    raw=>raw.content.bio='x'.repeat(3001)
  ];
  for(const mutate of mutations){const raw=clone(valid);mutate(raw);assert.throws(()=>W.normalize(raw));}
  const stale=W.update(valid,'brief',{name:'另一个名字'});
  assert.deepEqual(W.normalize(clone(stale)),stale);
  const tampered=clone(stale);tampered.build.html=tampered.build.html.replace('第一只杯子','伪造旧作品');
  assert.throws(()=>W.normalize(tampered),/来源不一致/);
  const oversized=clone(valid);oversized.build.html='x'.repeat(384*1024);
  assert.throws(()=>W.normalize(oversized),/384 KiB/);
  let getterRan=false;
  const getter={...clone(valid)};Object.defineProperty(getter,'brief',{enumerable:true,get(){getterRan=true;return valid.brief;}});
  assert.throws(()=>W.normalize(getter),/不允许/);assert.equal(getterRan,false);
  const polluted=JSON.parse('{"__proto__":{"polluted":true}}');
  assert.throws(()=>W.normalize(polluted),/不允许/);
});

test('pre-release builds default to renderer v1 without changing HTML; unknown renderers are rejected',()=>{
  const current=published();
  assert.equal(current.build.renderVersion,1);
  const legacy=clone(current);
  delete legacy.build.renderVersion;
  const restored=W.normalize(legacy);
  assert.equal(restored.build.renderVersion,1);
  assert.equal(restored.build.html,current.build.html);
  assert.deepEqual(restored.build.source,current.build.source);
  assert.equal(W.status(restored).stages.publish,true);
  const staleLegacy=W.update(restored,'brief',{name:'新的名字'});
  delete staleLegacy.build.renderVersion;
  const staleRestored=W.normalize(staleLegacy);
  assert.equal(staleRestored.build.renderVersion,1);
  assert.equal(staleRestored.build.html,current.build.html);
  assert.equal(W.status(staleRestored).staleBuild,true);
  for(const renderVersion of [0,2,'1',null]){
    const invalid=clone(current);invalid.build.renderVersion=renderVersion;
    assert.throws(()=>W.normalize(invalid),/渲染版本/);
  }
});

test('help is a recorded course suggestion and the browser UMD has the same public API',()=>{
  const record=W.setHelp(W.create(),{stage:'content',issue:'不知道怎样说明自己的制作过程。',courseSlug:'personal-webpage'});
  assert.equal(record.help.courseSlug,'personal-webpage');
  assert.equal(W.status(record).completedCount,0);
  assert.throws(()=>W.setHelp(record,{stage:'unknown',issue:'需要帮助',courseSlug:'personal-webpage'}));
  assert.throws(()=>W.setHelp(record,{stage:'content',issue:'需要帮助',courseSlug:'../unsafe'}));
  const sandbox={URL,Date};vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname,'..','workshop-core.js'),'utf8'),sandbox);
  assert.deepEqual(Object.keys(sandbox.AcademyWorkshopCore).sort(),Object.keys(W).sort());
  assert.equal(sandbox.AcademyWorkshopCore.status(sandbox.AcademyWorkshopCore.create()).percent,0);
});

test('schema 1 migrates to an empty conversation without losing drafts, files or human evidence',()=>{
  const original=published();
  const legacy=clone(original);legacy.schemaVersion=1;delete legacy.chat;
  const restored=W.normalize(legacy);
  assert.equal(restored.schemaVersion,2);
  assert.deepEqual(restored.chat,{messages:[],outbox:'',undo:null});
  for(const key of ['brief','content','theme','build','checks','publication','drafts','revision','updatedAt'])assert.deepEqual(restored[key],original[key],key);
  assert.equal(W.status(restored).stages.publish,true);
  assert.deepEqual(W.normalize(clone(restored)),restored);
});

test('chat keeps recent messages within both count and UTF-8 budgets without changing site revision',()=>{
  const original=published();
  const message=index=>({role:'assistant',source:'guide',text:'消息'+index,at:'2026-12-03T12:00:00.000Z',stage:'goal'});
  const record=W.setChat(original,{messages:Array.from({length:65},(_,index)=>message(index)),outbox:'我想改一下作品介绍。'});
  assert.equal(record.chat.messages.length,60);
  assert.equal(record.chat.messages[0].text,'消息5');
  assert.equal(record.chat.messages.at(-1).text,'消息64');
  assert.equal(record.revision,original.revision);
  assert.deepEqual(record.publication,original.publication);
  assert.equal(W.status(record).stages.publish,true);
  const large=W.setChat(record,{messages:Array.from({length:12},(_,index)=>({...message(index),text:'中文'.repeat(2900)+index}))});
  assert.ok(Buffer.byteLength(JSON.stringify(large.chat.messages),'utf8')<=80*1024);
  assert.match(large.chat.messages.at(-1).text,/11$/);
  assert.deepEqual(W.normalize(clone(large)),large);
  const invalid=clone(record);invalid.chat.messages=Array.from({length:61},(_,index)=>message(index));
  assert.throws(()=>W.normalize(invalid),/60/);
});

test('conversation backups reject forged roles, extra fields and undo access to human checks',()=>{
  const base=W.create(),message={role:'user',source:'learner',text:'请帮我整理目标',at:'2026-12-03T12:00:00.000Z',stage:'goal'};
  const record=W.setChat(base,{messages:[message],outbox:'待重试'});
  assert.equal(record.chat.outbox,'待重试');
  for(const edit of [m=>m.role='system',m=>m.source='model',m=>m.stage='unknown',m=>m.extra=true,m=>m.at='bad']){
    const raw=clone(record);edit(raw.chat.messages[0]);assert.throws(()=>W.normalize(raw));
  }
  const forged=clone(record);forged.chat.undo={at:message.at,changes:[{section:'publish',field:'visited',before:'false',after:'true'}]};
  assert.throws(()=>W.normalize(forged),/不能修改/);
  assert.throws(()=>W.setChat(record,{outbox:'x'.repeat(1201)}));
  assert.throws(()=>W.normalizeChange({section:'theme',field:'theme',value:'unsafe'}));
});

test('assistant course suggestions survive backup and old messages receive an empty course list',()=>{
  const message={role:'assistant',source:'model',text:'可以先检查手机宽度下的正文和联系入口。',at:'2026-12-03T12:00:00.000Z',stage:'check',courses:[{slug:'design-accessibility',reason:'用实际阅读任务检查文字与操作。'}]};
  const record=W.setChat(W.create(),{messages:[message]});
  assert.deepEqual(W.normalize(clone(record)).chat.messages[0].courses,message.courses);
  const legacy=clone(record);delete legacy.chat.messages[0].courses;
  assert.deepEqual(W.normalize(legacy).chat.messages[0].courses,[]);
  for(const courses of [[{slug:'../unsafe',reason:'不允许'}],[{slug:'valid-course',reason:'x'.repeat(301)}],[{slug:'valid-course',reason:'bad\u0000text'}],Array.from({length:3},(_,index)=>({slug:'course-'+index,reason:'太多建议'}))]){
    const bad=clone(record);bad.chat.messages[0].courses=courses;assert.throws(()=>W.normalize(bad));
  }
  const user=clone(record);user.chat.messages[0].role='user';user.chat.messages[0].source='learner';
  assert.throws(()=>W.normalize(user),/课程建议/);
});
