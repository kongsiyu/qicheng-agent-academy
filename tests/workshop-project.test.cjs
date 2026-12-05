const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const P=require('../workshop-project.js');
const C=require('../workshop-core.js');
const clone=value=>JSON.parse(JSON.stringify(value));
const own=(value,key)=>Object.prototype.hasOwnProperty.call(value,key);
const item=(id='home',content='<h1>我的展示</h1>',path='index.html')=>({id,kind:'file',title:'我的页面',content,path});
const note=(id='intent',content='纯自展示，不需要CTA或联系入口。')=>({id,kind:'note',title:'项目方向',content,path:''});

test('an inline SVG favicon cannot leave quoted markup in the isolated website preview',()=>{
  const source='<!doctype html><html><head><link rel="icon" href="data:image/svg+xml,<svg xmlns=\'http://www.w3.org/2000/svg\'><text>书</text></svg>"></head><body><h1>阅读角</h1></body></html>';
  const record=P.upsert(P.create('personal-site'),item('home',source));
  const preview=P.previewHTML(record);
  assert.match(preview,/<body ><h1>阅读角<\/h1>/);
  assert.doesNotMatch(preview,/<svg|<text>|<\/svg>|<link/);
  assert.equal(P.files(record)[0].content,source,'preview cleanup never changes the downloadable source');
});

test('an open project has no profile, template, contact or two-work gate',()=>{
  const empty=P.create();assert.equal(empty.schemaVersion,3);assert.deepEqual(empty.artifacts,[]);assert.equal(empty.selectedArtifactId,'');assert.equal(empty.legacy,null);
  assert.equal(P.previewHTML(empty),'');
  const record=P.upsert(empty,item());
  assert.equal(record.artifacts.length,1);assert.equal(P.status(record).hasPreview,true);assert.equal(P.status(record).completed,false);
  assert.match(P.previewHTML(record),/我的展示/);assert.equal(own(record,'brief'),false);assert.equal(own(record,'theme'),false);
  assert.deepEqual(P.normalize(clone(record)),record);
});

test('artifact batches are atomic and maintain independent revisions and source',()=>{
  const original=P.create();
  const record=P.applyArtifacts(original,[note(),item()],{source:'model',rememberUndo:true});
  assert.equal(record.revision,2);assert.equal(original.artifacts.length,0);
  assert.equal(record.artifacts[0].source,'model');assert.equal(record.artifacts[1].revision,1);
  const edited=P.upsert(record,{...record.artifacts[1],content:'<h1>新的手改</h1>'});
  assert.equal(edited.revision,3);assert.equal(edited.artifacts[0].revision,1);assert.equal(edited.artifacts[1].revision,2);assert.equal(edited.artifacts[1].source,'learner');
  const unchanged=P.upsert(edited,edited.artifacts[1]);assert.equal(unchanged.revision,edited.revision);
  assert.throws(()=>P.applyArtifacts(record,[item('second','x','index.html'),note('another')],{source:'model'}),/路径重复/);
  assert.equal(record.artifacts.length,2,'failed batches cannot mutate input');
});

test('file paths reject traversal, absolute paths, controls and duplicate portable names',()=>{
  for(const path of ['../index.html','/tmp/file.js','C:/file.js','folder\\file.js','a/../x.js','a/./x.js','a//x.js','a\nx.js','a\tx.js','%2e%2e/x.js','https://site.cn/x.js'])assert.throws(()=>P.upsert(P.create(),item('bad','x',path)),undefined,path);
  const record=P.upsert(P.create(),item());
  assert.throws(()=>P.upsert(record,item('case','x','INDEX.HTML')),/路径重复/);
  assert.throws(()=>P.upsert(record,{...note(),path:'notes.md'}),/只有文件/);
  assert.throws(()=>P.upsert(record,{id:'bad',kind:'link',title:'链接',content:'javascript:evil()',path:''}),/HTTPS/);
});

test('text limits use UTF-8 bytes and reject overflow before any data is saved',()=>{
  assert.throws(()=>P.upsert(P.create(),note('large','中'.repeat(44000))),/128 KiB/);
  const full=Array.from({length:8},(_,index)=>item('file-'+index,'a'.repeat(128*1024),'file-'+index+'.txt'));
  const record=P.applyArtifacts(P.create(),full,{source:'learner'});assert.equal(P.files(record).length,8);
  assert.throws(()=>P.upsert(record,note('overflow','a')),/1 MiB/);
  assert.equal(record.artifacts.length,8);
  assert.throws(()=>P.applyArtifacts(P.create(),Array.from({length:33},(_,index)=>note('note-'+index))),/数量/);
});

test('undo uses artifact revisions, removes new model files and keeps later hand edits',()=>{
  const original=P.upsert(P.create(),note());
  const changed=P.applyArtifacts(original,[{...note(),content:'教练调整后的方向'},item()],{source:'model',rememberUndo:true});
  let hand=P.upsert(changed,{...changed.artifacts[0],content:'本人后来改写的方向'});
  hand=P.upsert(hand,{...hand.artifacts[0],content:'教练调整后的方向'});
  const undone=P.undo(hand);
  assert.equal(undone.artifacts.length,1);assert.equal(undone.artifacts[0].content,'教练调整后的方向','same text with a later revision is still a hand edit');
  assert.equal(undone.chat.undo,null);assert.match(undone.chat.messages.at(-1).text,/后续修改已保留/);
  assert.throws(()=>P.undo(undone),/没有可撤销/);
});

test('delivery is an explicit learner record and only file/link changes make it stale',()=>{
  const notes=P.upsert(P.create(),note());
  assert.throws(()=>P.recordDelivery(notes,{summary:'我准备交付项目',url:'',note:'',confirmed:true}),/实际文件/);
  const draft=P.recordDelivery(notes,{summary:'',url:'https://',note:'',confirmed:false});assert.equal(draft.delivery.url,'https://');assert.equal(P.status(draft).completed,false);
  const files=P.upsert(notes,item());
  const delivered=P.recordDelivery(files,{summary:'本人已下载并打开这个页面',url:'',note:'核对了实际展示内容',confirmed:true});assert.equal(P.status(delivered).completed,true);
  const moreNotes=P.upsert(delivered,note('next','记录下次想尝试的交互效果。'));
  assert.equal(P.status(moreNotes).deliveryCurrent,true);assert.equal(P.status(moreNotes).completed,true,'planning does not impose a new completion gate');
  const edited=P.upsert(moreNotes,{...moreNotes.artifacts.find(artifact=>artifact.kind==='file'),content:'<h1>修改后的展示</h1>'});
  assert.equal(P.status(edited).deliveryCurrent,false);assert.equal(edited.delivery.confirmed,true,'old confirmation stays auditable');
  assert.throws(()=>P.recordDelivery(edited,{summary:'记录真实交付内容',url:'https://example.test',note:'',confirmed:true}));
});

test('legacy migration keeps intent, pending names, conversations and actual old evidence without empty forms',()=>{
  assert.equal(P.normalize(C.create()).artifacts.length,0);
  let legacy=C.update(C.create(),'brief',{audience:'我自己',purpose:'纯自展示，不需要CTA或联系'});
  legacy=C.setChat(legacy,{outbox:'叫我K神',messages:[{role:'user',source:'learner',text:'只是自展示，不需要行动按钮。',at:'2026-12-03T12:00:00.000Z',stage:'goal'}]});
  const migrated=P.normalize(legacy);
  assert.equal(migrated.artifacts.length,1);assert.equal(migrated.artifacts[0].title,'已确认的方向');
  assert.match(migrated.artifacts[0].content,/纯自展示，不需要CTA或联系/);assert.doesNotMatch(migrated.artifacts[0].content,/"name"|"contact"|null/);
  assert.equal(migrated.chat.outbox,'叫我K神');assert.equal(migrated.chat.messages[0].text,legacy.chat.messages[0].text);assert.deepEqual(migrated.legacy,C.normalize(legacy));
  const v1=clone(legacy);v1.schemaVersion=1;delete v1.chat;assert.equal(P.normalize(v1).schemaVersion,3);
  assert.deepEqual(P.normalize(clone(migrated)),migrated);
});

test('legacy generated HTML and manual publication evidence survive as files, readable notes and audit source',()=>{
  let old=C.update(C.create(),'brief',{name:'小林',tagline:'记录自己的练习',audience:'朋友们',purpose:'分享制作过程',contact:'mailto:hi@my-site.cn'});
  old=C.update(old,'content',{bio:'我喜欢通过真实的手工练习记录周末，也会分享每次制作过程中的观察与修改。',projects:[{title:'小杯子',description:'我第一次练习做杯子，记录了杯口的三次变化和自己调整手柄时遇到的问题。',url:''},{title:'小碟子',description:'我给餐桌做一只小碟子，记录了边缘的造型和不同釉色烧制之后的实际变化。',url:''}]});
  old=C.completeChecks(C.build(old),{mobile:true,content:true,contact:true,note:'本人逐项核对。'});
  old=C.publish(old,{url:'https://my-site.cn',visited:true,mobile:true,links:true,note:'本人访问了这一版。'});
  const migrated=P.normalize(old);
  assert.equal(P.files(migrated)[0].content,old.build.html);
  assert.match(migrated.artifacts.find(artifact=>artifact.id==='legacy-evidence').content,/本人访问了这一版/);
  assert.deepEqual(migrated.legacy.publication,old.publication);assert.equal(migrated.delivery,null,'migration never invents a new open-project confirmation');
});

test('local multi-file previews inline relative assets, preserve chosen entries and keep original sources intact',()=>{
  const inputs=[item('home','<!doctype html><html data-theme="custom"><head><link rel="stylesheet" href="styles.css"></head><body><h1>首页</h1><script src="main.js"></script></body></html>'),item('style','body{color:purple;background:url(https://tracker.invalid/pixel)}','styles.css'),item('script','document.body.dataset.ready="yes";','main.js'),item('about','<h1>关于这个项目</h1><link rel="stylesheet" href="../styles.css"><script src="../main.js"></script><meta http-equiv="refresh" content="0;url=https://tracker.invalid"><script src="https://tracker.invalid/x.js"></script>','pages/about.html')];
  const record=P.applyArtifacts(P.create(),inputs,{source:'model'}),before=clone(record);
  const home=P.previewHTML(record),about=P.previewHTML(record,'about');
  assert.match(home,/data-theme="custom"/);assert.match(home,/color:purple/);assert.match(home,/dataset.ready/);
  assert.match(home,/Content-Security-Policy/);assert.match(home,/connect-src/);assert.match(home,/form-action/);
  assert.match(about,/关于这个项目/);assert.doesNotMatch(about,/<h1>首页/);
  assert.match(about,/color:purple/);assert.match(about,/dataset.ready/);
  assert.doesNotMatch(about,/<script src=|http-equiv="refresh"|https:\/\/tracker/);
  assert.deepEqual(record,before);assert.equal(P.files(record).find(file=>file.id==='style').content,inputs[1].content);
});

test('ZIP STORE output has standard UTF-8 names, CRC32 and exact unmodified file bytes',()=>{
  const record=P.upsert(P.create(),item('vector','123456789','笔记/原文.txt'));
  const zip=P.zip(record),view=new DataView(zip.buffer,zip.byteOffset,zip.byteLength);
  assert.equal(view.getUint32(0,true),0x04034b50);assert.equal(view.getUint16(6,true),0x800);assert.equal(view.getUint16(8,true),0);
  assert.equal(view.getUint32(14,true),0xcbf43926,'known CRC32 test vector');
  const nameSize=view.getUint16(26,true),size=view.getUint32(18,true),decode=new TextDecoder();
  assert.equal(decode.decode(zip.slice(30,30+nameSize)),'笔记/原文.txt');assert.equal(decode.decode(zip.slice(30+nameSize,30+nameSize+size)),'123456789');
  assert.equal(view.getUint32(zip.length-22,true),0x06054b50);assert.equal(view.getUint16(zip.length-12,true),1);
});

test('local classic defer scripts run after body elements, in order, while module scripts keep module semantics',()=>{
  const source='<html><head><script defer src="first.js"></script><script defer src="second.js"></script><script type="module" src="module.js"></script></head><body><button id="demo">点一下</button></body></html>';
  const record=P.applyArtifacts(P.create(),[item('home',source),item('first','document.querySelector("#demo").textContent="ready";','first.js'),item('second','document.querySelector("#demo").dataset.order="second";','second.js'),item('module','export const value=1;','module.js')],{source:'model'});
  const preview=P.previewHTML(record);
  assert.ok(preview.indexOf('<button id="demo">')<preview.indexOf('textContent="ready"'),'deferred selectors must see already-parsed body nodes');
  assert.ok(preview.indexOf('textContent="ready"')<preview.indexOf('dataset.order="second"'),'classic defer order must be retained');
  assert.match(preview,/<script type="module">export const value=1;<\/script>/);
  assert.equal(P.files(record).find(file=>file.id==='home').content,source);
  assert.equal(P.files(record).find(file=>file.id==='first').content,'document.querySelector("#demo").textContent="ready";');
});

test('chat, selection, help and strict backups remain independent of fixed progress stages',()=>{
  const record=P.upsert(P.create(),note());const messages=Array.from({length:65},(_,index)=>({role:'assistant',source:'guide',text:'消息'+index,at:'2026-12-03T12:00:00.000Z',courses:[]}));
  const saved=P.setChat(record,{messages,outbox:'继续刚才的想法'});assert.equal(saved.chat.messages.length,60);assert.equal(saved.chat.outbox,'继续刚才的想法');assert.equal(saved.revision,record.revision);
  const helped=P.setHelp(saved,{courseSlug:'music-brief',artifactId:'intent',issue:'先讨论声音表达，不走固定步骤。'});assert.equal(helped.help.artifactId,'intent');
  assert.deepEqual(P.normalize(clone(helped)),helped);assert.throws(()=>P.select(helped,'missing'));
  const invalid=clone(helped);invalid.unexpected=true;assert.throws(()=>P.normalize(invalid));
  const forged=clone(helped);forged.artifacts[0].source='system';assert.throws(()=>P.normalize(forged));
  const malicious=JSON.parse('{"__proto__":{"polluted":true}}');assert.throws(()=>P.normalize(malicious));
});

test('old schema 3 records gain empty history and model file edits retain a previous file set',()=>{
  const old=clone(P.upsert(P.create(),item()));delete old.history;
  const restored=P.normalize(old);assert.deepEqual(restored.history,[]);
  const first=P.applyArtifacts(P.create(),[item()],{source:'model',rememberUndo:true});assert.equal(first.history.length,0,'first generation does not create an empty old version');
  const changed=P.applyArtifacts(first,[item('home','<h1>第二版</h1>')],{source:'model',rememberUndo:true});
  assert.equal(changed.history.length,1);assert.equal(changed.history[0].files[0].content,first.artifacts[0].content);
  const hand=P.upsert(changed,{...changed.artifacts[0],content:'<h1>手动修改</h1>'});assert.equal(hand.history.length,1,'typing does not checkpoint every keystroke');
  const checkpoint=P.checkpoint(hand,'本人确认前留存');assert.equal(checkpoint.history.length,2);
  assert.equal(P.checkpoint(checkpoint,'相同文件无需再留').history.length,2);
  assert.deepEqual(P.normalize(clone(checkpoint)),checkpoint);
});

test('history comparison and restore replace only files, retaining the latest intent, links, messages and rollback point',()=>{
  let baseline=P.applyArtifacts(P.create(),[item('home','<h1>前一版</h1>'),item('old-script','console.log("old");','old.js')],{source:'learner'});
  baseline=P.checkpoint(baseline,'可以工作的版本');const versionId=baseline.history[0].id;
  let latest=P.upsert(baseline,item('home','<h1>新一版</h1>'));
  latest=P.upsert(latest,item('style','h1{color:purple}','style.css'));
  latest=P.upsert(latest,note('intent','后来确认的目标：纯自展示，无联系。'));
  latest=P.upsert(latest,{id:'reference',kind:'link',title:'本人参考',content:'https://my-site.cn/reference',path:''});
  const exported=clone(latest);exported.artifacts=exported.artifacts.filter(artifact=>artifact.id!=='old-script');exported.revision++;
  latest=P.normalize(exported);
  latest=P.setChat(latest,{outbox:'稍后继续这个想法',messages:[{role:'user',source:'learner',text:'新的目标要保留。',at:'2026-12-03T12:00:00.000Z',courses:[]}]});
  latest=P.recordDelivery(latest,{summary:'本人已查看新版本页面',url:'',note:'旧文件已移除',confirmed:true});
  const original=clone(latest),comparison=P.compareVersion(latest,versionId);
  assert.deepEqual(comparison,{added:['style.css'],removed:['old.js'],changed:['index.html']});
  const previewRecord=P.versionRecord(latest,versionId);assert.match(P.previewHTML(previewRecord),/前一版/);assert.deepEqual(latest,original);
  const restored=P.restoreVersion(latest,versionId);
  assert.equal(restored.revision,latest.revision+1);assert.deepEqual(P.files(restored).map(file=>file.path).sort(),['index.html','old.js']);
  assert.match(P.previewHTML(restored),/前一版/);assert.match(restored.artifacts.find(artifact=>artifact.id==='intent').content,/后来确认/);
  assert.equal(restored.artifacts.find(artifact=>artifact.id==='reference').kind,'link');assert.deepEqual(restored.chat.messages,latest.chat.messages);assert.equal(restored.chat.outbox,latest.chat.outbox);
  assert.equal(restored.chat.undo,null);assert.equal(P.status(restored).deliveryCurrent,false);
  assert.ok(restored.history.some(version=>version.files.some(file=>file.path==='style.css')),'the version being left behind can itself be restored');
  assert.ok(restored.artifacts.find(artifact=>artifact.id==='home').revision>latest.artifacts.find(artifact=>artifact.id==='home').revision);
});

test('restoring a snapshot with identical file identity, path and content is a no-op even after revision-only edits',()=>{
  let record=P.checkpoint(P.upsert(P.create(),item()),'当前文件');const snapshot=record.history[0];
  record=P.recordDelivery(record,{summary:'已经本人打开核对页面',url:'',note:'',confirmed:true});
  assert.deepEqual(P.restoreVersion(record,snapshot.id),record);assert.equal(P.status(P.restoreVersion(record,snapshot.id)).completed,true);
  record=P.upsert(record,item('home','暂时的修改'));record=P.upsert(record,item());
  const beforeRevision=record.revision;const unchanged=P.restoreVersion(record,snapshot.id);
  assert.equal(unchanged.revision,beforeRevision);assert.deepEqual(P.compareVersion(unchanged,snapshot.id),{added:[],removed:[],changed:[]});
  assert.equal(P.checkpoint(unchanged,'相同文件内容').history.length,1,'same file content is not duplicated just because edit counters advanced');
});

test('history is bounded to five versions and a shared 512 KiB UTF-8 budget',()=>{
  let small=P.upsert(P.create(),item());for(let index=0;index<8;index++)small=P.applyArtifacts(small,[item('home','版本'+index)],{source:'model'});
  assert.equal(small.history.length,5);assert.equal(small.history[0].files[0].content,'版本2');
  let large=P.upsert(P.create(),item('home','A'.repeat(128*1024)));
  for(let index=0;index<6;index++)large=P.applyArtifacts(large,[item('home',String(index)+'A'.repeat(128*1024-1))],{source:'model'});
  assert.ok(large.history.length<5);assert.ok(Buffer.byteLength(JSON.stringify(large.history),'utf8')<=512*1024);assert.equal(large.artifacts[0].content.length,128*1024);
  const allLarge=P.applyArtifacts(P.create(),Array.from({length:5},(_,index)=>item('file-'+index,'x'.repeat(128*1024),'file-'+index+'.txt')),{source:'learner'});
  assert.equal(P.checkpoint(allLarge,'超出快照容量').history.length,0);assert.equal(P.files(allLarge).length,5,'oversized history must never discard live files');
});

test('adding history never makes a previously valid near-capacity record impossible to save',()=>{
  const contents='x'.repeat(128*1024),artifacts=[item('home',contents),...Array.from({length:7},(_,index)=>note('note-'+index,contents))];
  let record=P.applyArtifacts(P.create(),artifacts,{source:'learner'});
  const raw=clone(record);raw.chat.undo={at:raw.updatedAt,changes:raw.artifacts.slice(1).map(artifact=>({id:artifact.id,before:artifact,afterRevision:artifact.revision}))};
  record=P.normalize(raw);assert.ok(Buffer.byteLength(JSON.stringify(record))<2*1024*1024);
  const saved=P.checkpoint(record,'当前文件快照');
  assert.ok(Buffer.byteLength(JSON.stringify(saved))<=2*1024*1024);assert.deepEqual(saved.artifacts,record.artifacts);assert.deepEqual(saved.chat.undo,record.chat.undo);
  assert.equal(saved.history.length,0,'a checkpoint that would exceed final record capacity is not retained');
});

test('strict imported histories reject malicious paths, non-files, extra fields and excess sizes',()=>{
  const valid=P.checkpoint(P.upsert(P.create(),item()),'可读旧版');
  const mutations=[r=>r.history.push(clone(r.history[0])),r=>r.history[0].revision=r.revision+1,r=>r.history[0].files[0].path='../escape.html',r=>{r.history[0].files[0].kind='note';r.history[0].files[0].path='';},r=>r.history[0].confirmed=true,r=>r.history[0].files[0].content='中'.repeat(44000)];
  for(const mutate of mutations){const raw=clone(valid);mutate(raw);assert.throws(()=>P.normalize(raw));}
  const many=clone(valid);many.history=Array.from({length:6},(_,index)=>({...clone(many.history[0]),id:'version-'+index}));assert.throws(()=>P.normalize(many),/数量/);
  assert.throws(()=>P.restoreVersion(valid,'not-found'));assert.throws(()=>P.versionRecord(valid,'not-found'));
});

test('the project registry is frozen, defaults stay personal-site and unknown project IDs are rejected',()=>{
  assert.deepEqual(P.PROJECT_IDS,['personal-site','travel-plan','research-report','csv-tool','excel-analysis','monthly-review']);
  assert.equal(Object.isFrozen(P.PROJECT_IDS),true);assert.throws(()=>P.PROJECT_IDS.push('other'));
  assert.equal(P.create().projectId,'personal-site');assert.equal(P.create(undefined).projectId,'personal-site');
  for(const projectId of P.PROJECT_IDS){const record=P.create(projectId);assert.equal(record.projectId,projectId);assert.deepEqual(record.artifacts,[]);assert.deepEqual(P.normalize(clone(record)),record);}
  for(const projectId of ['unknown','Personal-site','',null,0,{},['travel-plan']]){assert.throws(()=>P.create(projectId));const raw=clone(P.create());raw.projectId=projectId;assert.throws(()=>P.normalize(raw));}
});

test('projects may reuse artifact IDs while keeping edits, pending messages, help and delivery isolated',()=>{
  const records=Object.fromEntries(P.PROJECT_IDS.map(projectId=>[projectId,P.upsert(P.create(projectId),item('home','<h1>'+projectId+'</h1>'))]));
  const before=clone(records);
  let changed=P.upsert(records['travel-plan'],note('intent','这次只安排双人周末出行。'));
  changed=P.select(changed,'intent');changed=P.setChat(changed,{outbox:'周日下雨，先调整备选路线。'});
  changed=P.setHelp(changed,{courseSlug:'travel-plan-b',artifactId:'intent',issue:'比较取消与室内备选条件。'});
  changed=P.recordDelivery(changed,{summary:'本人已查看这次行程页面',url:'',note:'具体实时信息仍需出发前核对',confirmed:true});
  assert.equal(changed.projectId,'travel-plan');assert.equal(changed.chat.outbox,'周日下雨，先调整备选路线。');assert.equal(changed.help.courseSlug,'travel-plan-b');assert.equal(P.status(changed).completed,true);
  assert.deepEqual(records,before,'all source records, including the edited project input, remain unchanged');
  for(const projectId of ['personal-site','research-report','csv-tool'])assert.equal(records[projectId].chat.outbox,'');
});

test('file application, undo, history previews, restores and ZIP exports preserve every project identity',()=>{
  for(const projectId of P.PROJECT_IDS){
    const first=P.upsert(P.create(projectId),item('home','<h1>第一版 '+projectId+'</h1>'));
    const checkpoint=P.checkpoint(first,'可用版本'),versionId=checkpoint.history[0].id;
    const second=P.applyArtifacts(checkpoint,[item('home','<h1>第二版 '+projectId+'</h1>')],{source:'model',rememberUndo:true});
    const undone=P.undo(second);assert.equal(undone.projectId,projectId);assert.match(P.files(undone)[0].content,/第一版/);
    const preview=P.versionRecord(second,versionId);assert.equal(preview.projectId,projectId);assert.match(P.previewHTML(preview),/第一版/);
    const restored=P.restoreVersion(second,versionId);assert.equal(restored.projectId,projectId);assert.match(P.previewHTML(restored),/第一版/);
    assert.deepEqual(P.compareVersion(second,versionId),{added:[],removed:[],changed:['index.html']});
    const before=JSON.stringify(restored),archive=P.zip(restored);assert.ok(archive instanceof Uint8Array);assert.equal(new DataView(archive.buffer).getUint32(0,true),0x04034b50);assert.equal(JSON.stringify(restored),before);
  }
});

test('legacy schemas still migrate only personal-site and retain empty/default and pending records',()=>{
  for(const schemaVersion of [1,2]){
    const legacy=C.create();legacy.schemaVersion=schemaVersion;if(schemaVersion===1)delete legacy.chat;
    const migrated=P.normalize(legacy);assert.equal(migrated.projectId,'personal-site');assert.deepEqual(migrated.artifacts,[]);assert.ok(migrated.legacy);
    for(const projectId of P.PROJECT_IDS.filter(id=>id!=='personal-site'))assert.throws(()=>P.normalize({...clone(legacy),projectId}));
  }
  const original=C.setChat(C.update(C.create(),'brief',{purpose:'纯自展示，不需要联系'}),{outbox:'叫我K神'});
  const migrated=P.normalize(original);assert.equal(migrated.chat.outbox,'叫我K神');assert.match(migrated.artifacts[0].content,/纯自展示/);assert.equal(migrated.projectId,'personal-site');
});

test('single-record backup validation preserves valid project identity for outer map-key matching',()=>{
  const backup=Object.fromEntries(P.PROJECT_IDS.map(projectId=>[projectId,clone(P.upsert(P.create(projectId),note('intent',projectId+' 的独立项目说明')))]));
  for(const [key,raw]of Object.entries(backup)){const normalized=P.normalize(raw);assert.equal(normalized.projectId,key);assert.equal(P.normalize(clone(normalized)).projectId,key);}
  const misplaced=clone(backup['research-report']);assert.equal(P.normalize(misplaced).projectId,'research-report');
  assert.notEqual(P.normalize(misplaced).projectId,'travel-plan','a facade restoring under travel-plan must compare its map key with this preserved identity');
  const unknown=clone(misplaced);unknown.projectId='made-up';assert.throws(()=>P.normalize(unknown));
});

test('source inspection and isolated preview sampling accept all known project records without personal-site assumptions',async()=>{
  const Review=require('../workshop-review.js'),previewSource=fs.readFileSync(path.join(__dirname,'..','workshop-preview.js'),'utf8');
  for(const projectId of P.PROJECT_IDS){
    const record=P.upsert(P.create(projectId),item('home','<h1>'+projectId+'</h1>'));
    const review=Review.inspect(record);assert.equal(review.entryId,'home');assert.deepEqual(review.coverage,{source:true,runtime:false,visual:false});
    const frames=[],listeners=new Set(),timers=new Map();let sequence=0;
    const environment={AcademyWorkshopProject:P,document:{createElement(){return {dataset:{},style:{},contentWindow:{},setAttribute(){},remove(){}};},body:{appendChild(frame){frames.push(frame);}}},addEventListener(name,fn){if(name==='message')listeners.add(fn);},removeEventListener(name,fn){if(name==='message')listeners.delete(fn);},setTimeout(fn){timers.set(++sequence,fn);return sequence;},clearTimeout(key){timers.delete(key);}};
    environment.globalThis=environment;vm.createContext(environment);vm.runInContext(previewSource,environment);
    const pending=environment.AcademyWorkshopPreview.measure(record);
    for(const frame of frames){const width=Number(frame.style.cssText.match(/width:(\d+)px/)[1]);for(const listener of [...listeners])listener({source:frame.contentWindow,data:{kind:'qicheng-preview-sample',token:frame.dataset.workshopProbe,width,available:true,documentWidth:width,overflow:false,minTextPx:16,brokenImages:0,errors:[]}});}
    const result=await pending;assert.equal(result.entryId,'home');assert.equal(result.results.length,2);assert.equal(result.coverage.visual,false);assert.equal(P.normalize(record).projectId,projectId);assert.equal(timers.size,0);
  }
});
