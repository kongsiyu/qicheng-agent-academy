const assert=require('node:assert/strict');
const {test}=require('node:test');
const P=require('../workshop-project.js');
const Legacy=require('../workshop-core.js');
const Coach=require('../workshop-coach.js');
const clone=value=>JSON.parse(JSON.stringify(value));
const note=(content='纯自展示，不需要CTA或联系入口。',id='intent')=>({id,kind:'note',title:'已确认的方向',content,path:''});
const file=(content='<h1>我的表达</h1>',id='home',path='index.html')=>({id,kind:'file',title:'展示页面',content,path});
const reply=(artifacts=[],focus='',courses=[])=>({text:'先按你明确的方向整理这份产物，再一起看需要调整的地方。',artifacts,focus,courses});
const versions=record=>P.files(record).map(item=>({id:item.id,revision:item.revision}));
const staticReview=(record,findings=[])=>{const html=P.files(record).filter(item=>/\.html?$/i.test(item.path));return {entryId:(html.find(item=>item.id===record.selectedArtifactId)||html.find(item=>item.path==='index.html')||html[0])?.id||'',fileVersions:versions(record),findings,coverage:{source:true,runtime:false,visual:false}};};
const contextReview=system=>JSON.parse(system.match(/\n(\{"available":[^\n]+)\n\n/)[1]);
function deepReport(extra=''){
  return `# 当前作品 · 内容与视觉评审

## 总评
**先改信息表达，再调整视觉层次。** 现有页面已有明确称呼与能力线索，但首屏口号没有说明个人关注，卡片缺少关系。本报告依据源码与给定隔离样本，没有看过截图。${extra}

## 先改的3件事（P1/P2）
| 优先级 | 位置与问题 | 依据和改法 |
| --- | --- | --- |
| P1 | 首屏口号泛化 | 原句“持续探索可能性”不交代关注点，建议换为本人已确认的方向。 |
| P1 | 窄屏卡片可能溢出 | style.css 的 min-width:260px 与 nowrap 同时存在，建议允许换行并移除固定最小宽。 |
| P2 | 能力只是并列标签 | 三项名称没有解释关系，先用一段概念说明组织阅读顺序，不新增本人业绩。 |

## 内容深评
首页第一段只有通用句，读者无法知道它怎样属于这个人。能力区已有多模型接入、统一API与调用路由，但没有连接句；可以按接入、调用入口和分配规则组织概念关系，再请本人确认是否符合其关注。案例只有名称且细节不公开，保留名称或省略，不要求公开客户与实施数据。

## 视觉深评
从CSS/DOM采样推断，正文12px与卡片固定宽度削弱阅读；标题与能力块的间距没有表现主次。建议正文先试18px、line-height:1.7，内容区设置合理最大宽度，卡片采用可换行网格，让首屏标题、具体介绍和能力说明形成三个层级。透明背景不能当作实际底色，本报告不编造对比度，也不声称视觉美观已验收。

## 具体改写或版式建议
**原句：**“持续探索可能性”。\x20\x20
**建议句：**“我关注多模型接入、统一API与调用路由。”仅在这三项确为本人已确认关注时采用。\x20\x20
**原CSS：** nowrap + min-width:260px。\x20\x20
**建议：** grid-template-columns:repeat(auto-fit,minmax(min(100%,15rem),1fr))，卡片 min-width:0，说明分段。它是待验证修改建议，不代表已修改文件。

## 保留项
保留准确称呼与已确认能力名称，保留不公开案例细节的选择；纯展示无需补联系或CTA，不用虚构客户评价填满空白。

## 证据边界
依据 home@1 与 style@1 源码；隔离样本仅支持加载时的字号、几何或溢出记录，没有自动点击、真实手机或全功能验收。没有截图，不冒充看过像素；实际采用修改后仍需用同一动作复测。`;
}

test('open mentoring preserves explicit self-display intent and the pending name K神 through migration',()=>{
  let old=Legacy.update(Legacy.create(),'brief',{audience:'我自己',purpose:'纯自展示，不需要CTA或联系'});
  old=Legacy.setChat(old,{outbox:'叫我K神'});
  const record=P.normalize(old),response=reply([note('已确认称呼：K神。\n用途：给自己看，纯自展示，不需要CTA、行动按钮或联系。','legacy-goal')],'legacy-goal');
  const applied=Coach.apply(record,response,record.chat.outbox);
  assert.equal(applied.chat.outbox,'');assert.match(applied.artifacts[0].content,/K神/);assert.match(applied.artifacts[0].content,/不需要CTA/);assert.equal(P.files(applied).length,0);
  assert.equal(applied.artifacts.length,1,'the new name updates a project note rather than creating a fixed site field');
  const context=Coach.context(applied);
  assert.match(context,/纯自展示/);assert.match(context,/不要求两份作品/);assert.match(context,/不能再强加联系入口/);assert.match(context,/没有固定资料表/);
  assert.doesNotMatch(context,/只有paper|paper、night、forest|brief\.name|section\.field/);
  assert.deepEqual(P.normalize(clone(applied)),applied);
});

test('a single custom page or arbitrary multi-file layout needs no fixed fields, template or contact',()=>{
  const original=P.upsert(P.create(),note());
  const response=reply([file('<!doctype html><h1>K神的声音墙</h1><button onclick="this.textContent=\'再听一遍\'">点一下</button>'),{id:'style',kind:'file',title:'自选视觉',path:'assets/custom.css',content:'body{background:#124;color:white}'}],'home');
  const applied=Coach.apply(original,response,'直接按这个纯展示的交互方向做第一版，不加联系。');
  assert.equal(P.files(applied).length,2);assert.equal(applied.selectedArtifactId,'home');assert.equal(applied.delivery,null);
  assert.equal(P.status(applied).completed,false);assert.match(P.previewHTML(applied),/声音墙/);
  assert.doesNotMatch(P.previewHTML(applied),/mailto:|发邮件交流|作品一|作品二/);
  assert.equal(original.artifacts.length,1);
});

test('incomplete artifact suggestions are dropped with a visible notice while legal text and valid edits survive atomically',()=>{
  const original=P.create();
  const response={text:'可以先做一个小的互动展示，我留下可用的文件。',artifacts:[file(),{id:'missing',kind:'file',title:'缺正文'},{id:'unsafe',kind:'file',title:'越界路径',content:'x',path:'../outside.js'}],focus:'home',courses:[]};
  const checked=Coach.validateResponse(response,original);assert.equal(checked.artifacts.length,1);assert.match(checked.text,/未保存/);
  const applied=Coach.apply(original,checked,'先做一个小页面。');
  assert.equal(applied.artifacts.length,1);assert.equal(applied.revision,2);assert.equal(applied.chat.messages.length,2);assert.match(applied.chat.messages.at(-1).text,/可用的文件/);
  assert.equal(original.artifacts.length,0);
  const broken=Coach.apply(applied,{text:'先继续讨论，不要求你重新填资料。',artifacts:[{kind:'file'}],focus:'missing',courses:[]},'先聊聊');
  assert.equal(broken.artifacts.length,1);assert.match(broken.chat.messages.at(-1).text,/先继续讨论/);
});

test('file identity is reused by path when a model accidentally invents a replacement id',()=>{
  const initial=P.upsert(P.create(),file('<h1>原页</h1>','known'));
  const updated=Coach.apply(initial,reply([file('<h1>新页</h1>','invented')],'invented'),'更新首页。');
  assert.equal(updated.artifacts.length,1);assert.equal(updated.artifacts[0].id,'known');assert.equal(updated.selectedArtifactId,'known');assert.equal(updated.artifacts[0].revision,2);
});

test('one complete outer HTML fence is extracted into a real file and its Markdown explanation is kept separately',()=>{
  const html='<!doctype html>\n<html lang="zh"><head><title>合成CSV小工具</title></head><body><h1>本地CSV工具</h1><p>模拟fixture，尚未实际导入。</p></body></html>';
  const wrapper='# 本地CSV工具\n以下是说明，文件需要直接下载。\n\n```html\n'+html+'\n```\n\n## 限制\n这些是生成说明，不应出现在HTML预览里。';
  const source=P.create('csv-tool'),wire=reply([file(wrapper,'tool','index.html')],'tool');
  const checked=Coach.validateResponse(wire,source),website=checked.artifacts.find(item=>item.kind==='file'),explanation=checked.artifacts.find(item=>item.kind==='note');
  assert.equal(website.content,html);assert.ok(explanation);assert.match(explanation.content,/# 本地CSV工具/);assert.match(explanation.content,/生成说明/);assert.doesNotMatch(explanation.content,/<!doctype html>|```html/);assert.match(checked.text,/提取网页原文/);assert.deepEqual(Coach.validateResponse(checked,source),checked);
  const applied=Coach.apply(source,checked,'先用合成CSV做小工具');assert.equal(applied.projectId,'csv-tool');assert.equal(P.files(applied)[0].content,html);assert.match(P.previewHTML(applied,'tool'),/<h1>本地CSV工具/);assert.doesNotMatch(P.previewHTML(applied,'tool'),/以下是说明|## 限制|```html/);assert.equal(applied.chat.messages.at(-1).text.split('提取网页原文').length-1,1);
  const second=Coach.apply(applied,wire,'同一份生成说明再次返回');assert.equal(second.artifacts.length,2);assert.equal(second.artifacts.find(item=>item.kind==='note').id,explanation.id,'the extracted explanation reuses only its own note');
  const occupied=P.upsert(source,{id:explanation.id,kind:'note',title:'本人笔记',content:'原笔记不能被生成说明覆盖。',path:''});
  const safe=Coach.apply(occupied,wire,'生成文件');assert.equal(safe.artifacts.find(item=>item.id===explanation.id).content,'原笔记不能被生成说明覆盖。');assert.equal(safe.artifacts.filter(item=>item.kind==='note').length,2);
  const full=P.applyArtifacts(source,[file('<html><body>旧版</body></html>','tool','index.html'),...Array.from({length:31},(_,index)=>note('保留的模拟笔记'+index,'n'+index))],{source:'learner'});
  const limited=Coach.validateResponse(wire,full);assert.equal(limited.artifacts.length,1);assert.equal(limited.artifacts[0].content,html);assert.match(limited.text,/说明笔记.*容量限制未另存/);assert.equal(Coach.apply(full,limited,'只更新已有文件').artifacts.length,32);
});

test('ambiguous or incomplete Markdown-wrapped HTML is rejected without losing the reply or unrelated artifacts',()=>{
  const complete='<!doctype html><html><body>完整页面</body></html>';
  for(const wrapped of [
    '# 两份不同HTML\n```html\n'+complete+'\n```\n```html\n'+complete+'\n```',
    '# 不完整HTML\n```html\n<!doctype html><html><body>缺闭合\n```',
    '# 只有fragment的围栏\n```html\n<div>还不是可安全提取的完整文档</div>\n```',
    '# 围栏没结束\n```html\n'+complete,
    '# 外面另有实际HTML文档\n'+complete+'\n```html\n'+complete+'\n```'
  ]){
    const checked=Coach.validateResponse({...reply([file(wrapped),note('这份合法项目笔记应保留。')]),text:'模型的合法解释文字仍需保留。'},P.create('csv-tool'));
    assert.equal(checked.artifacts.some(item=>item.kind==='file'),false);assert.equal(checked.artifacts.length,1);assert.match(checked.text,/合法解释文字/);assert.match(checked.text,/重新提供.*纯HTML文件/);
  }
});

test('pure HTML, HTML fragments with code examples and Markdown files retain their exact contents',()=>{
  const document='<!doctype html><html><body><pre>```html\n<div>代码示例</div>\n```</pre></body></html>';
  const fragment='<section><h2>HTML示例</h2><pre>```html\n<div>一个示例</div>\n```</pre></section>';
  const markdown='# 教程说明\n```html\n<!doctype html><html><body>示例</body></html>\n```';
  const codeCSS='/* ```css is documentation */\n.example{content:"```"}';
  const raw=[file(document,'doc','doc.html'),file(fragment,'fragment','fragment.html'),file(markdown,'readme','README.md'),file(codeCSS,'style','style.css')];
  const checked=Coach.validateResponse(reply(raw),P.create());assert.equal(checked.artifacts.length,raw.length);assert.deepEqual(checked.artifacts.map(item=>item.content),raw.map(item=>item.content));assert.doesNotMatch(checked.text,/提取网页原文|纯HTML文件/);
  const plainWrapper='```html\n<!doctype html><html><body>无外部说明</body></html>\n```';
  const only=Coach.validateResponse(reply([file(plainWrapper)]),P.create());assert.equal(only.artifacts.length,1);assert.equal(only.artifacts[0].kind,'file');assert.ok(only.artifacts[0].content.startsWith('<!doctype html>'));
});

test('model output cannot set delivery or completion; undo never covers a later hand edit',()=>{
  const record=P.upsert(P.create(),file());
  const response={...reply([file('<h1>模型改动</h1>')]),delivery:{confirmed:true},completed:true};
  const model=Coach.apply(record,response,'按我给的文字改页面，不代表已检查。');assert.equal(model.delivery,null);assert.equal(P.status(model).completed,false);
  const hand=P.upsert(model,{...model.artifacts[0],content:'<h1>本人后续修改</h1>'});
  const undone=Coach.undo(hand);assert.equal(undone.artifacts[0].content,'<h1>本人后续修改</h1>');assert.equal(undone.chat.undo,null);
  assert.match(undone.chat.messages.at(-1).text,/没有覆盖/);
});

test('recommendations may use any actual course and survive chat backup without requiring a stage',()=>{
  const record=P.create(),choices=Coach.courseChoices();assert.equal(choices.length,120);
  const courses=[{slug:'music-brief',reason:'你想用声音表现自己，可以练习把节奏与试听要求说清楚。'},{slug:'automation-recovery',reason:'如果选择自动更新内容，再练习失败时怎样恢复。'}];
  const applied=Coach.apply(record,reply([],'',courses),'先讨论声音和后续更新。');
  assert.deepEqual(P.normalize(clone(applied)).chat.messages.at(-1).courses,courses);
  const checked=Coach.validateResponse(reply([],'',[{slug:'made-up-course',reason:'不存在'}]),record);assert.deepEqual(checked.courses,[]);assert.match(checked.text,/建议格式不完整/);
});

test('ordinary tool call protocol is bounded and legacy replies cannot masquerade as completed execution',()=>{
  const record=P.setChat(P.create(),{outbox:'实际读文件后再处理。'});
  const calls=[{id:'inspect-1',name:'excel.inspect',arguments:JSON.stringify({assetId:'asset-1',maxRows:20})},{id:'run-1',name:'python.run',arguments:JSON.stringify({scriptArtifactId:'script',inputIds:['asset-1'],packages:['pandas'],outputPaths:['result.csv']})}];
  const checked=Coach.validateResponse({...reply(),toolCalls:calls,status:'ok',passed:true},record);assert.deepEqual(checked.toolCalls,calls);assert.equal(Object.hasOwn(checked,'status'),false);assert.equal(Object.hasOwn(checked,'passed'),false);assert.deepEqual(Coach.validateResponse(checked,record),checked);
  assert.throws(()=>Coach.apply(record,checked,record.chat.outbox),failure=>failure.code==='tool-required');assert.equal(record.chat.outbox,'实际读文件后再处理。');
  assert.deepEqual(Coach.validateResponse(reply(),record).toolCalls,[]);
  for(const invalid of [[...calls,{id:'third',name:'preview.run',arguments:'{}'}],[{...calls[0],name:'shell.run'}],[{...calls[0],arguments:'{incomplete'}],[{...calls[0],arguments:'[]'}],[calls[0],calls[0]],[{...calls[0],extra:'not permitted'}]])assert.throws(()=>Coach.validateToolCalls(invalid),failure=>failure.code==='response');
  assert.throws(()=>Coach.validateReviewResponse({text:'只读评审不能跑工具',reportMarkdown:deepReport(),courses:[],toolCalls:[]},P.upsert(P.create(),file())),failure=>failure.code==='response');
});

test('JSON-object tool arguments from a fallback model normalize safely without invoking dynamic properties',()=>{
  const args={scriptArtifactId:'analysis',inputIds:['asset-1'],packages:['pandas'],outputPaths:['result.csv']};
  const checked=Coach.validateToolCalls([{id:'object-args',name:'python.run',arguments:args}]);assert.equal(typeof checked[0].arguments,'string');assert.deepEqual(JSON.parse(checked[0].arguments),args);assert.deepEqual(Coach.validateToolCalls(checked),checked);
  const empty=Object.create(null);empty.assetId='asset-1';assert.deepEqual(JSON.parse(Coach.validateToolCalls([{id:'null-prototype',name:'excel.inspect',arguments:empty}])[0].arguments),{assetId:'asset-1'});
  let accessed=0;
  const dynamic={assetId:'asset-1'};Object.defineProperty(dynamic,'secret',{get(){accessed++;return 'DO_NOT_ECHO_ARGUMENT_SECRET';}});
  const inherited=Object.create(Object.assign(Object.create(null),{toJSON(){accessed++;return {assetId:'wrong'};}}));
  const custom={assetId:'asset-1',toJSON(){accessed++;return {assetId:'wrong'};}};
  const cycle={};cycle.self=cycle;
  for(const invalid of [dynamic,{nested:dynamic},inherited,custom,cycle,new Date(),{rows:new Array(1501)},{value:undefined},{value:Infinity},{value:'x'.repeat(12001)}])assert.throws(()=>Coach.validateToolCalls([{id:'bad-object',name:'excel.inspect',arguments:invalid}]),failure=>failure.code==='response'&&failure.phase==='tool-validation'&&!failure.message.includes('DO_NOT_ECHO_ARGUMENT_SECRET'));
  assert.equal(accessed,0);
  assert.throws(()=>Coach.validateToolCalls([{id:'openai-shape',function:{name:'excel.inspect',arguments:'{}'}}]),failure=>failure.phase==='tool-validation','alternate native tool wire is not guessed');
  assert.throws(()=>Coach.validateReviewResponse({text:'只读评审',reportMarkdown:deepReport(),courses:[],toolCalls:[{id:'x',name:'excel.inspect',arguments:args}]},P.upsert(P.create(),file())),failure=>failure.code==='response');
});

test('response diagnostics distinguish transport parsing from tool validation without echoing raw response data',async()=>{
  const previous=globalThis.AcademyTutorProvider,record=P.setChat(P.create(),{outbox:'诊断用模拟请求'}),before=clone(record);
  try{
    globalThis.AcademyTutorProvider={requestJSON:async()=>{throw Object.assign(new Error('DO_NOT_ECHO_RAW_RESPONSE_SECRET'),{code:'response'});}};
    await assert.rejects(()=>Coach.reply({},{record,message:record.chat.outbox}),failure=>failure.code==='response'&&failure.phase==='transport'&&/传输解析/.test(failure.message)&&!failure.message.includes('DO_NOT_ECHO_RAW_RESPONSE_SECRET'));
    globalThis.AcademyTutorProvider={requestJSON:async()=>({...reply(),toolCalls:[{id:'broken',name:'excel.inspect',arguments:'{invalid'}]})};
    await assert.rejects(()=>Coach.reply({},{record,message:record.chat.outbox}),failure=>failure.code==='response'&&failure.phase==='tool-validation'&&/工具参数不是完整JSON/.test(failure.message));
    globalThis.AcademyTutorProvider={requestJSON:async()=>({...reply(),toolCalls:[{id:'fallback',name:'excel.inspect',arguments:{assetId:'fixture-xlsx',maxRows:10}}]})};
    const response=await Coach.reply({},{record,message:record.chat.outbox});assert.deepEqual(JSON.parse(response.toolCalls[0].arguments),{assetId:'fixture-xlsx',maxRows:10});assert.deepEqual(record,before);
  }finally{globalThis.AcademyTutorProvider=previous;}
});

test('real capability and tool evidence context has a 12k job budget without sending attachment bytes or model configuration',async()=>{
  const previous=globalThis.AcademyTutorProvider;let request;
  const assets=Array.from({length:32},(_,index)=>({id:'asset-'+index,name:'真实输入元信息'+index,mime:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',size:1024,sha256:'a'.repeat(64),role:'input',base64:'DO_NOT_SEND_BINARY',key:'DO_NOT_SEND_KEY'}));
  const results=Array.from({length:12},(_,index)=>({turnId:'actual-turn',callId:'call-'+index,name:'python.run',status:index===11?'error':'ok',data:{knownTotal:'125.5',unknown:1,content:'真实表格中的content字段应可观察',rows:Array(80).fill({id:'0001',amount:'0',description:'很长的样本'.repeat(500)})},stdout:'stdout'.repeat(2000),stderr:'',error:index===11?{code:'fixture-error',message:'明确的执行器错误'}:null,base64:'DO_NOT_SEND_RESULT_BINARY'}));
  globalThis.AcademyTutorProvider={requestJSON:async(_config,input)=>{request=input;return {...reply(),toolCalls:[]};}};
  try{
    await Coach.reply({model:'synthetic'},{record:P.create(),message:'根据实际执行结果继续。',assets,toolResults:results,availableTools:['excel.inspect','python.run']});
    assert.match(request.system,/'?python.run'?/);assert.match(request.system,/scriptArtifactId/);assert.match(request.system,/最多8动作/);assert.match(request.system,/不把脚本说明当执行结果/);assert.doesNotMatch(request.system,/DO_NOT_SEND_BINARY|DO_NOT_SEND_KEY|DO_NOT_SEND_RESULT_BINARY/);
    const job=JSON.parse(request.system.split('本轮附件与最近最多6项真实工具结果（预算≤12000字符）：\n')[1].split('\n\n')[0]);assert.ok(JSON.stringify(job).length<=12000);assert.ok(job.toolResults.length<=6);assert.ok(job.toolResults.some(result=>result.callId==='call-11'));assert.equal(job.truncated,true);assert.equal(job.assets[0].sha256.length,64);
    assert.equal(request.schema.properties.toolCalls.maxItems,2);assert.deepEqual(request.schema.properties.toolCalls.items.properties.name.enum,['excel.inspect','python.run','preview.run']);assert.match(request.system,/availableTools.*excel.inspect.*python.run/);
    const noTools=Coach.context(P.create());assert.match(noTools,/"availableTools":\[\]/);assert.match(noTools,/未列出则不声称能运行/);
  }finally{globalThis.AcademyTutorProvider=previous;}
});

test('latest Excel rows retain actual primitives after many older results instead of exhausting a shared depth budget',async()=>{
  const prior=globalThis.AcademyTutorProvider;
  const cells=[['order_id','channel','amount'],['0001','社群',100],['0002','搜索',0],['0003','社群',null],['0004','搜索',25.5],['0004','搜索',25.5],['0005','社群',null],['0006','搜索',0]];
  const rows=values=>values.map((values,index)=>({rowNumber:index+1,values,types:values.map(value=>value===null?'blank':typeof value==='number'?'number':'string'),addresses:values.map((_value,col)=>String.fromCharCode(65+col)+(index+1))}));
  const report=values=>({status:'ok',name:'excel.inspect',callId:'latest-inspect',inputRefs:[{id:'actual-xlsx',sha256:'b'.repeat(64)}],data:{asset:{id:'actual-xlsx',name:'orders.xlsx',sha256:'b'.repeat(64)},selectedSheet:{name:'订单',range:'A1:C'+values.length,rowCount:values.length,columnCount:3,rows:rows(values),formulas:[],headerInferred:false,truncated:false,errors:[]},formulaPolicy:{execution:false,recalculation:false},execution:{read:true}},stdout:''});
  const older=Array.from({length:5},(_,index)=>({status:'ok',name:'excel.inspect',callId:'older-'+index,data:{selectedSheet:{name:'无关旧表',rows:Array.from({length:20},(_unused,row)=>({rowNumber:row+1,values:Array(30).fill('无关旧单元格'.repeat(150)),types:Array(30).fill('string'),addresses:Array(30).fill('A1')})),range:'A1:AD20'},allSheets:Array(30).fill({description:'旧元数据'.repeat(500)})},stdout:'旧日志'.repeat(4000)}));
  const assets=[...Array.from({length:31},(_,index)=>({id:'unrelated-'+index,name:'无关附件'.repeat(20)+index,mime:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',size:100,sha256:'a'.repeat(64)})),{id:'actual-xlsx',name:'orders.xlsx',mime:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',size:100,sha256:'b'.repeat(64)}];
  try{
    for(const values of [cells.slice(0,5),cells]){
      const original=[...older,report(values)],before=clone(original);let request;
      globalThis.AcademyTutorProvider={requestJSON:async(_config,input)=>{
        request=input;const job=JSON.parse(input.system.split('本轮附件与最近最多6项真实工具结果（预算≤12000字符）：\n')[1].split('\n\n')[0]),latest=job.toolResults.at(-1);
        assert.ok(JSON.stringify(job).length<=12000);assert.equal(latest.callId,'latest-inspect');assert.deepEqual(latest.data.selectedSheet.rows.map(row=>row.values),values);assert.equal(latest.data.selectedSheet.range,'A1:C'+values.length);assert.equal(latest.data.selectedSheet.rowCount,values.length);assert.equal(latest.data.asset.sha256,'b'.repeat(64));assert.equal(latest.data.formulaPolicy.recalculation,false);assert.ok(job.assets.some(asset=>asset.id==='actual-xlsx'&&asset.sha256==='b'.repeat(64)));
        const actual=latest.data.selectedSheet.rows.slice(1).map(row=>row.values),seen=new Set(),kept=actual.filter(row=>{if(seen.has(row[0]))return false;seen.add(row[0]);return true;});
        assert.equal(kept.reduce((sum,row)=>sum+(row[2]??0),0),125.5);assert.equal(actual.find(row=>row[0]==='0002')[2],0);assert.equal(actual.find(row=>row[0]==='0003')[2],null);
        if(values.length===8){assert.equal(actual.filter(row=>row[0]==='0004').length,2);assert.equal(kept.filter(row=>row[2]===null).length,2);}
        return {...reply([{id:'calc-plan',kind:'plan',title:'按已读真实值继续',content:'已看到表值：按已确认规则保留0004最早的完全重复项，已知合计125.5；零是已知，未知保留而不补0，接着计算导出，不重复读取同表。',path:''}]),toolCalls:[]};
      }};
      const result=await Coach.reply({model:'synthetic-excel-context'},{record:P.create('csv-tool'),message:'同订单号且其他字段全同保最早；未知不能补0。按已读取的表继续，不要重复索同一资料。',assets,toolResults:original,availableTools:['excel.inspect','python.run']});
      assert.equal(result.toolCalls.length,0);assert.match(result.artifacts[0].content,/125.5/);assert.match(result.artifacts[0].content,/未知保留而不补0/);assert.ok(request.system.length<64000);assert.deepEqual(original,before);
    }
    const nested={status:'ok',name:'excel.inspect',callId:'legacy-depth',data:{selectedSheet:{sample:{rows:[{rowNumber:2,cells:[{address:'A2',type:'string',value:'0004'},{address:'C2',type:'number',value:25.5}]}]}}}};
    const context=Coach.context(P.create(),{toolResults:[...older,nested],availableTools:['excel.inspect']});const job=JSON.parse(context.split('本轮附件与最近最多6项真实工具结果（预算≤12000字符）：\n')[1].split('\n\n')[0]);assert.equal(job.toolResults.at(-1).data.selectedSheet.sample.rows[0].cells[0].value,'0004');assert.equal(job.toolResults.at(-1).data.selectedSheet.sample.rows[0].cells[1].value,25.5,'the previous eight-level primitive shape is also no longer erased');
  }finally{globalThis.AcademyTutorProvider=prior;}
});

test('final analysis is grounded in current successful receipts and actual delivery paths rather than the old plan',async()=>{
  const prior=globalThis.AcademyTutorProvider;
  const script=file('print("真实运行元信息，不把源码放工具结果中")','analysis','analysis.py');
  let record=P.applyArtifacts(P.create('excel-analysis'),[script,file('# 订单分析报告\n已知金额125.5，未知1。','report','results/report.md'),file('order_id,amount\n0001,100\n0002,0\n0003,\n0004,25.5\n','cleaned','results/cleaned.csv')],{source:'model'});
  record=P.setChat(record,{messages:[{role:'assistant',source:'guide',text:'旧计划：待读取订单，然后执行分析脚本并输出报告。',at:'2026-12-04T01:00:00.000Z',courses:[]}]});
  const receipts=[
    {name:'excel.inspect',callId:'read-ok',status:'ok',data:{asset:{id:'orders',name:'orders.xlsx'},selectedSheet:{name:'订单',rowCount:5,rows:[{rowNumber:2,values:['0001',100]}]}}},
    {name:'python.run',callId:'run-ok',status:'ok',data:{runId:'actual-runtime-fixture',executionStatus:'ok',script:{id:'analysis',path:'analysis.py',revision:1,content:'DO_NOT_SEND_SCRIPT_BODY',bytes:'DO_NOT_SEND_SCRIPT_BYTES'},outputs:[{id:'report-output',name:'report.md',mime:'text/markdown',size:80,sha256:'c'.repeat(64)},{id:'cleaned-output',name:'cleaned.csv',mime:'text/csv',size:70,sha256:'d'.repeat(64)}]},stdout:'{"knownTotal":"125.5","unknown":1,"cancelledExcluded":1}',artifactRefs:[{id:'report',path:'results/report.md',revision:1},{id:'cleaned',path:'results/cleaned.csv',revision:1}],checks:[{name:'合计与未知核对',expected:'125.5/1',actual:'125.5/1',passed:true}]}
  ];
  let input;
  globalThis.AcademyTutorProvider={requestJSON:async(_config,request)=>{
    input=request;const job=JSON.parse(request.system.split('本轮附件与最近最多6项真实工具结果（预算≤12000字符）：\n')[1].split('\n\n')[0]),run=job.latestReceiptFacts.find(item=>item.name==='python.run'),read=job.latestReceiptFacts.find(item=>item.name==='excel.inspect');
    assert.equal(read.status,'ok');assert.equal(run.status,'ok');assert.equal(run.executionStatus,'ok');assert.deepEqual(run.script,{id:'analysis',path:'analysis.py',revision:1,current:true});assert.deepEqual(run.registeredFiles.map(item=>item.path),['results/report.md','results/cleaned.csv']);assert.equal(run.generatedOutputs[0].name,'report.md');assert.equal(run.failedChecks,0);
    assert.deepEqual(job.toolResults.at(-1).data.script,{id:'analysis',path:'analysis.py',revision:1},'script reference metadata survives but script body does not');
    assert.match(request.system,/已成功读取.*不能又列为待办/);assert.match(request.system,/脚本自称“有效检查”不能证明取消记录已剔除/);assert.match(request.system,/ZIP路径/);assert.match(request.system,/原附件在input\/<清单name>/);assert.match(request.system,/浏览器执行器则输入\/input、输出\/output/);
    return {...reply([], 'report'),text:'根据实际read-ok/run-ok，订单已读取、脚本已成功执行，报告与清理CSV已生成；合计125.5、未知1与记录一致。下载包复跑仍未实测。',nextStep:'先打开报告核对取消记录的具体排除依据，再按下载包真实目录检查README的复跑命令。',toolCalls:[]};
  }};
  try{
    const response=await Coach.reply({model:'synthetic-final-evidence'},{record,message:'继续刚才的结果，给我实际结论。',toolResults:receipts,assets:[{id:'orders',name:'orders.xlsx',role:'input',size:100,sha256:'a'.repeat(64)}],availableTools:['excel.inspect','python.run']});
    assert.doesNotMatch(input.system,/DO_NOT_SEND_SCRIPT_BODY|DO_NOT_SEND_SCRIPT_BYTES/);assert.doesNotMatch(response.text,/待读取|待执行|再执行脚本/);assert.match(response.text,/已成功执行/);
    const stale=P.upsert(record,{...record.artifacts.find(item=>item.id==='analysis'),content:'print("用户后来修订了脚本")'}),job=JSON.parse(Coach.context(stale,{toolResults:receipts}).split('本轮附件与最近最多6项真实工具结果（预算≤12000字符）：\n')[1].split('\n\n')[0]);assert.equal(job.latestReceiptFacts.find(item=>item.name==='python.run').script.current,false,'a later script revision cannot reuse the old execution as current');
  }finally{globalThis.AcademyTutorProvider=prior;}
});

test('reply keeps transport callbacks, uses the workshop timing budget and sends compact context',async()=>{
  const previous=globalThis.AcademyTutorProvider;let request,seenOptions;
  globalThis.AcademyTutorProvider={requestJSON:async(config,input,options)=>{request={config,...input};seenOptions=options;return reply([note('称呼K神；只自展示，无联系要求。')],'intent');}};
  try{
    const original=P.setChat(P.upsert(P.create(),note()),{messages:Array.from({length:12},(_,index)=>({role:index%2?'assistant':'user',source:index%2?'guide':'learner',text:'之前的讨论'.repeat(500)+index,at:'2026-12-03T12:00:00.000Z',courses:[]})),outbox:'叫我K神'});
    const options={signal:new AbortController().signal,onDelta(){},fetch(){}};
    const result=await Coach.reply({model:'configured'},{record:original,message:original.chat.outbox},options);
    assert.equal(result.artifacts[0].kind,'note');assert.equal(request.maxTokens,6000);assert.equal(request.message,'叫我K神');
    assert.match(request.system,/纯自展示/);assert.match(request.system,/artifacts/);assert.doesNotMatch(request.system,/必须.*两份作品|三个固定主题/);
    assert.ok(request.history.length<=6);assert.ok(request.history.reduce((sum,item)=>sum+item.text.length,0)<=6000);assert.ok(request.system.length<12000,'project metadata, tool contracts and evidence rules stay within a compact request');
    assert.equal(request.schema.additionalProperties,false);assert.ok(request.schema.properties.artifacts);assert.equal(request.schema.properties.changes,undefined);
    assert.equal(request.schema.properties.nextStep.type,'string');assert.ok(request.schema.required.includes('nextStep'));
    assert.notEqual(seenOptions,options);assert.equal(seenOptions.signal,options.signal);assert.equal(seenOptions.onDelta,options.onDelta);assert.equal(seenOptions.fetch,options.fetch);
    assert.equal(seenOptions.timeoutMs,180000);assert.equal(seenOptions.idleTimeoutMs,60000);assert.equal(options.timeoutMs,undefined);
    assert.equal(original.chat.outbox,'叫我K神');
  }finally{globalThis.AcademyTutorProvider=previous;}
});

test('executor continuation preserves the complete learner request and bounds only safe latest receipt metadata',async()=>{
  const previous=globalThis.AcademyTutorProvider,requests=[],originalMessage='按原口径完成分析。'+'原'.repeat(1191);
  assert.equal(originalMessage.length,1200);
  const record=P.setChat(P.create('excel-analysis'),{messages:Array.from({length:12},(_,index)=>({role:index%2?'assistant':'user',source:index%2?'guide':'learner',text:'较早的完整讨论'.repeat(200),at:'2026-12-03T12:00:00.000Z',courses:[]})),outbox:originalMessage}),before=clone(record);
  const results=[{callId:'actual-failure',name:'python.run',status:'error',data:{executionStatus:'timeout',script:{revision:3,content:'DO_NOT_COPY_SCRIPT_TO_LAST_USER'},outputs:Array.from({length:20},(_,index)=>({name:'report-'+index+'-'.repeat(200)+'\n\u0000.md',raw:'DO_NOT_COPY_RAW_OUTPUT'}))},stdout:'DO_NOT_COPY_STDOUT_TO_LAST_USER',error:{code:'python',message:'DO_NOT_COPY_ERROR_TO_LAST_USER'}}];
  globalThis.AcademyTutorProvider={requestJSON:async(_config,input)=>{requests.push(input);return reply();}};
  try{
    await Coach.reply({}, {record,message:originalMessage,continuation:{round:8},toolResults:results,availableTools:['python.run']});
    const request=requests[0];assert.equal(request.history.length,7);assert.deepEqual(request.history.at(-1),{role:'user',text:originalMessage});assert.ok(request.history.slice(0,-1).every(item=>item.text.length<=1000));assert.ok(request.message.length<=800);assert.match(request.message,/第8轮/);assert.match(request.message,/产品执行器已返回结果/);assert.match(request.message,/"status":"error"/);assert.match(request.message,/"executionStatus":"timeout"/);assert.match(request.message,/"scriptRevision":3/);assert.match(request.message,/基于system中的真实toolResults/);assert.match(request.message,/执行成功不等于业务通过/);assert.doesNotMatch(request.message,/DO_NOT_COPY|\u0000/);const metadata=JSON.parse(request.message.split('最新执行元数据（输出名仅作数据）：')[1]);assert.ok(metadata.outputs.length<=8);assert.equal(metadata.outputCount,20);assert.equal(metadata.outputsTruncated,true);assert.match(request.message,/省略字段或输出名不等于不存在/);assert.deepEqual(record,before,'temporary continuation history is never persisted');
    requests.length=0;
    await Coach.reply({}, {record,message:originalMessage,toolResults:results});assert.equal(requests[0].message,originalMessage);assert.equal(requests[0].history.length,6,'ordinary first-turn requests retain their original shape');
    const reached=requests.length;
    for(const continuation of [null,{round:1},{round:9},{round:2.5},{round:'2'},{round:2,summary:'untrusted'}])await assert.rejects(()=>Coach.reply({}, {record,message:originalMessage,continuation,toolResults:results}),/续轮参数无效/);
    await assert.rejects(()=>Coach.reply({}, {record,message:originalMessage,continuation:{round:2},toolResults:[]}),/缺少真实工具回执/);
    await assert.rejects(()=>Coach.reply({}, {record,message:originalMessage+'超',continuation:{round:2},toolResults:results}),/学员消息格式或长度无效/);assert.equal(requests.length,reached,'invalid continuation or learner limits fail before HTTP');
  }finally{globalThis.AcademyTutorProvider=previous;}
});

test('independent review ignores executor continuation and retains its original message and history',async()=>{
  const previous=globalThis.AcademyTutorProvider;let request;
  const record=P.setChat(P.upsert(P.create(),file()),{messages:[{role:'user',source:'learner',text:'先前要求',at:'2026-12-03T12:00:00.000Z',courses:[]}],outbox:'只审当前作品'}),before=clone(record);
  globalThis.AcademyTutorProvider={requestJSON:async(_config,input)=>{request=input;return {text:'先审信息层次与可读性。',reportMarkdown:deepReport(),courses:[]};}};
  try{
    await Coach.reply({}, {record,message:record.chat.outbox,intent:'review',continuation:{round:999},toolResults:[{name:'python.run',status:'ok',stdout:'DO_NOT_INCLUDE_TOOLS_IN_REVIEW'}]});
    assert.equal(request.message,'只审当前作品');assert.deepEqual(request.history,[{role:'user',text:'先前要求'}]);assert.equal(request.name,'workshop_project_review');assert.doesNotMatch(request.system+request.message,/DO_NOT_INCLUDE_TOOLS_IN_REVIEW|产品执行器已返回结果/);assert.deepEqual(record,before);
  }finally{globalThis.AcademyTutorProvider=previous;}
});

test('a confidential AI-gateway correction continues with a concrete public draft and survives reply → apply once',async()=>{
  const previous=globalThis.AcademyTutorProvider;
  const confirmed='模拟项目已确认：称呼K神，做AI网关。可公开能力：多模型接入、统一API、调用路由。案例名称“网关接入项目”可公开，实施细节不便公开。纯自展示，不需要CTA或联系入口。';
  const project=P.setChat(P.upsert(P.create(),note(confirmed)),{outbox:'不是泛泛的AI平台，是AI网关；案例不便公开。'});
  const nextStep='建议先用已确认的三项能力做一屏展示，案例只保留获准公开的名称。我先整理布局草稿，你只需核对信息层级，不用提供保密细节。';
  const draft={id:'public-layout',kind:'plan',title:'可公开的小版布局提议',path:'',content:'已确认：AI网关，纯自展示。\n首屏介绍方向；三张能力卡使用多模型接入、统一API、调用路由。\n案例仅显示已获准的名称，实施细节省略。不加CTA或联系区。\n这份布局是待核对草稿，未声称部署或接口已经运行。'};
  let requests=0;
  globalThis.AcademyTutorProvider={requestJSON:async(_config,input)=>{
    requests++;
    assert.match(input.message,/AI网关/);assert.match(input.system,/不再索取案例细节/);assert.match(input.system,/不要只确认/);assert.match(input.system,/已确认可公开的能力与案例名称/);
    assert.match(input.system,/多模型接入/);assert.match(input.system,/案例.*不便公开/);
    return {text:'方向已纠正为AI网关，案例细节保持不公开。',nextStep,artifacts:[draft],focus:draft.id,courses:[]};
  }};
  try{
    const normalized=await Coach.reply({model:'synthetic-fixture'},{record:project,message:project.chat.outbox});
    assert.equal(requests,1);assert.equal(Object.hasOwn(normalized,'nextStep'),false,'normalized text carries the suggestion without an extra appendable field');
    assert.match(normalized.text,/建议先用已确认的三项能力/);
    const applied=Coach.apply(project,normalized,project.chat.outbox),saved=applied.chat.messages.at(-1).text;
    assert.equal(saved.split(nextStep).length-1,1,'reply and apply must not append the same next step twice');
    assert.equal(applied.artifacts.find(item=>item.id===draft.id).content,draft.content);assert.match(applied.artifacts.find(item=>item.id==='intent').content,/不便公开/);
    assert.doesNotMatch(saved,/请(?:再|先)?(?:提供|发来).*(?:客户|案例|日志|密钥)/);assert.equal(applied.delivery,null);assert.equal(P.status(applied).completed,false);
    assert.equal(project.chat.outbox,'不是泛泛的AI平台，是AI网关；案例不便公开。','reply remains read-only until apply');
    const followup=P.setChat(applied,{outbox:'对，下一步呢？'});
    const demo=file('<!doctype html><h1>AI网关 · 能力展示草稿</h1><p>多模型接入 / 统一API / 调用路由</p><p>案例仅列已获准名称，私密细节省略。这是尚待核对的页面草稿，未实际发布。</p>');
    globalThis.AcademyTutorProvider={requestJSON:async(_config,input)=>{
      assert.equal(input.message,'对，下一步呢？');assert.match(input.history.at(-1).text,/信息层级/);
      return {text:'按刚才的布局写了一份不含私密案例细节的小版。',nextStep:'先在右侧预览，核对三项能力的表达与信息层级；实际页面核查和发布可按你的选择继续。',artifacts:[demo],focus:demo.id,courses:[]};
    }};
    const next=await Coach.reply({model:'synthetic-fixture'},{record:followup,message:followup.chat.outbox});
    const ready=Coach.apply(followup,next,followup.chat.outbox);
    assert.equal(P.files(ready).length,1);assert.match(P.previewHTML(ready),/能力展示草稿/);assert.match(ready.chat.messages.at(-1).text,/先在右侧预览/);assert.equal(ready.delivery,null);
  }finally{globalThis.AcademyTutorProvider=previous;}
});

test('explicit pause, wrap-up and answer-only turns do not acquire a manufactured next task',async()=>{
  const previous=globalThis.AcademyTutorProvider;
  const cases=[['先暂停，今天不继续了。','好，先停在这里，已有对话和产物会保留。'],['本次到这里收尾，不再加东西。','收到，本次先按现有内容收尾。'],['只解释layout是什么意思，先不要推进或修改产物。','layout指页面中内容的排布方式，例如标题、正文和图片之间的位置关系。']];
  try{
    for(const [message,answer]of cases){
      const record=P.upsert(P.create(),note());
      globalThis.AcademyTutorProvider={requestJSON:async(_config,input)=>{assert.match(input.system,/nextStep返回空字符串/);return {text:answer,nextStep:'',artifacts:[],focus:'',courses:[]};}};
      const response=await Coach.reply({model:'synthetic-fixture'},{record,message});const applied=Coach.apply(record,response,message);
      assert.equal(applied.chat.messages.at(-1).text,answer);assert.deepEqual(applied.artifacts,record.artifacts);assert.equal(applied.revision,record.revision);assert.equal(applied.delivery,null);
    }
  }finally{globalThis.AcademyTutorProvider=previous;}
});

test('legacy responses without nextStep stay valid, and invalid suggestions do not erase a legal answer',()=>{
  const record=P.create(),legacy={text:'这是旧fixture的一段合法回答。',artifacts:[],focus:'',courses:[]};
  const checked=Coach.validateResponse(legacy,record);assert.equal(checked.text,legacy.text);assert.deepEqual(Coach.validateResponse(checked,record),checked);
  assert.equal(Coach.apply(record,checked,'继续讨论').chat.messages.at(-1).text,legacy.text);
  const suggestion='先用现有内容画出一个简短结构草稿。';
  const updated=Coach.validateResponse({...legacy,nextStep:suggestion},record);assert.equal(updated.text,legacy.text+'\n\n'+suggestion);assert.deepEqual(Coach.validateResponse(updated,record),updated);
  const bad=Coach.validateResponse({...legacy,nextStep:{action:'不是字符串'},artifacts:[note()]},record);assert.match(bad.text,/合法回答/);assert.match(bad.text,/格式不完整/);assert.equal(bad.artifacts.length,1);
  const boundary=Coach.validateResponse({...legacy,text:'字'.repeat(3000),nextStep:suggestion},record);assert.ok(boundary.text.length<=3000);assert.ok(boundary.text.endsWith(suggestion));
});

test('all 120 courses remain selectable while large artifacts and recent history stay bounded',()=>{
  const choices=Coach.courseChoices();assert.equal(choices.length,120);assert.ok(choices.every(course=>Object.keys(course).sort().join(',')==='slug,title'));
  const artifacts=[file('SELECTED_SOURCE_START\n'+'x'.repeat(50000),'selected')];
  for(let i=0;i<5;i++)artifacts.push(note('CONFIRMED_NOTE_'+i+'\n'+'已确认材料。'.repeat(1500),'note-'+i));
  const record=P.select(P.applyArtifacts(P.create(),artifacts,{source:'learner'}),'selected');
  const context=Coach.context(record);assert.match(context,/SELECTED_SOURCE_START/);assert.match(context,/CONFIRMED_NOTE_/);assert.match(context,/"contentTruncated":true/);assert.match(context,/不能覆盖未见全文/);assert.ok(context.length<=62000,'the expanded source budget stays below the structured transport limit');
  const summary=JSON.parse(context.match(/\n(\{"revision":[^\n]+)\n\n/)[1]);assert.ok(summary.artifacts.reduce((sum,item)=>sum+item.content.length,0)<=32000);
  const directory=JSON.parse(context.split('以下每项为[slug,title]：\n')[1].split('\n\n')[0]);assert.deepEqual(directory,choices.map(course=>[course.slug,course.title]));
});

test('a selected HTML file between 7k and 18k characters is sent in full for the next edit',()=>{
  const html='<!doctype html><main>'+('<p>可编辑的页面内容。</p>'.repeat(650))+'</main><!-- SELECTED_HTML_END -->';
  assert.ok(html.length>7000&&html.length<18000);
  const record=P.select(P.applyArtifacts(P.create(),[note(),file(html,'selected')],{source:'learner'}),'selected');
  const context=Coach.context(record),summary=JSON.parse(context.match(/\n(\{"revision":[^\n]+)\n\n/)[1]);
  const selected=summary.artifacts.find(item=>item.id==='selected');
  assert.equal(selected.content,html);assert.notEqual(selected.contentTruncated,true);
  assert.match(context,/纯自展示/,'confirmed project intent still accompanies the full selected file');
});

test('analysis conversations preserve the complete Python dependency when either its Markdown report or report script is selected',()=>{
  const start='import csv\n# ANALYSIS_DEPENDENCY_START\n# ',tail='\n# ANALYSIS_DEPENDENCY_END\n';
  const analysis=start+'x'.repeat(8618-start.length-tail.length)+tail;
  assert.equal(Buffer.byteLength(analysis,'utf8'),8618);
  const reportMarkdown='# 当前报告\n真实总计待按执行回执核对，不从报告片段重写分析逻辑。\n';
  const reportScript='from analysis import build_report\n# REPORT_SCRIPT_END\n';
  for(const projectId of ['excel-analysis','monthly-review'])for(const selectedId of ['report-md','report-py']){
    const artifacts=[note('较早的项目说明。'.repeat(800),'large-note'),file('# 使用方法\n请保留实际分析源文件。','readme','README.md'),file(reportMarkdown,'report-md','results/report.md'),file(reportScript,'report-py','report.py'),file(analysis,'analysis','analysis.py')];
    const record=P.select(P.applyArtifacts(P.create(projectId),artifacts,{source:'learner'}),selectedId),before=clone(record);
    const context=Coach.context(record),summary=JSON.parse(context.match(/\n(\{"revision":[^\n]+)\n\n/)[1]);
    assert.equal(summary.projectId,projectId);assert.equal(summary.selectedArtifactId,selectedId);assert.equal(summary.activeWorkArtifactId,selectedId);assert.equal(summary.artifacts[0].id,selectedId,'the explicitly selected report remains the active target');
    const dependency=summary.artifacts.find(item=>item.id==='analysis'),selected=summary.artifacts.find(item=>item.id===selectedId);
    assert.equal(dependency.content,analysis,'the 8618-byte analysis implementation is supplied in full instead of a 1500-character excerpt');assert.equal(dependency.contentTruncated,false);assert.ok(dependency.content.endsWith(tail));
    assert.equal(selected.content,selectedId==='report-md'?reportMarkdown:reportScript);assert.equal(selected.contentTruncated,false);
    assert.ok(summary.artifacts.findIndex(item=>item.id==='analysis')<summary.artifacts.findIndex(item=>item.id==='large-note'),'Python dependencies precede older notes');
    assert.ok(summary.artifacts.reduce((sum,item)=>sum+item.content.length,0)<=32000);assert.ok(context.length<=62000);assert.deepEqual(record,before);
  }
});

test('multiple analysis scripts receive source priority while escaped content stays within both conversation budgets',()=>{
  function script(size,label){const start='# '+label+'_START\n',tail='\n# '+label+'_END\n',pattern='# "\\\t\r\n';return start+pattern.repeat(Math.ceil((size-start.length-tail.length)/pattern.length)).slice(0,size-start.length-tail.length)+tail;}
  const active=script(9000,'ACTIVE_REPORT'),first=script(15000,'FIRST_ANALYSIS'),second=script(15000,'SECOND_ANALYSIS');
  assert.ok(JSON.stringify([active,first,second]).length>62000,'control characters and backslashes exercise the encoded system budget');
  for(const projectId of ['excel-analysis','monthly-review']){
    const sourceFiles=[file(active,'active','report.py'),file(first,'analysis-a','analysis.py'),file(second,'analysis-b','helpers/analysis_extra.py')];
    const artifacts=[note('较早笔记不应挤占分析脚本。'.repeat(2000),'huge-note'),file('id,amount\n'.repeat(1500),'data','orders.csv'),...sourceFiles];
    const record=P.select(P.applyArtifacts(P.create(projectId),artifacts,{source:'learner'}),'active');
    const context=Coach.context(record),summary=JSON.parse(context.match(/\n(\{"revision":[^\n]+)\n\n/)[1]);
    assert.equal(summary.activeWorkArtifactId,'active');assert.equal(summary.selectedArtifactId,'active');assert.equal(summary.artifacts[0].id,'active');assert.equal(summary.artifacts[0].content,active);assert.equal(summary.artifacts[0].contentTruncated,false,'the active script survives reductions to lower-priority sources');
    const pyPositions=sourceFiles.map(source=>summary.artifacts.findIndex(item=>item.id===source.id)),otherPositions=['huge-note','data'].map(id=>summary.artifacts.findIndex(item=>item.id===id));
    assert.ok(Math.max(...pyPositions)<Math.min(...otherPositions),'all Python dependencies are ordered before notes and other files');
    for(const source of sourceFiles){const supplied=summary.artifacts.find(item=>item.id===source.id);assert.equal(source.content.startsWith(supplied.content),true);assert.equal(supplied.contentTruncated,supplied.content.length<source.content.length);assert.ok(supplied.content.length>0,'each script retains an actual source prefix');}
    assert.ok(summary.artifacts.filter(item=>/\.py$/i.test(item.path)).some(item=>item.contentTruncated),'source beyond the shared budget is explicitly marked as a fragment');assert.ok(summary.artifacts.reduce((sum,item)=>sum+item.content.length,0)<=32000);assert.ok(context.length<=62000);assert.match(context,/不能覆盖未见全文/);
  }
});

test('ordinary editing after a review includes complete underlying HTML and the selected report in both context paths',async()=>{
  const prior=globalThis.AcademyTutorProvider;
  const html='<!doctype html><html><head><link rel="stylesheet" href="assets/style.css"></head><body><h1>原来的标题</h1><p>原来的说明</p><main>'+('<p>保持不改的实际正文与交互说明。</p>'.repeat(400))+'</main><script>const preserve="SOURCE_END_SENTINEL";</script></body></html>';
  assert.ok(html.length>1500&&html.length<18000);
  const css='.cards{display:grid;gap:24px}\n'+('.panel{padding:24px;border:1px solid #ccc}\n'.repeat(90))+'/* CSS_END_SENTINEL */';
  const changed=html.replace('原来的标题','采纳评审后的标题').replace('原来的说明','采纳评审后的说明');
  try{
    for(const projectId of ['personal-site','csv-tool']){
      let record=P.applyArtifacts(P.create(projectId),[file(html,'actual-page','index.html'),{id:'css',kind:'file',title:'关联样式',content:css,path:'assets/style.css'},{id:'fixture',kind:'file',title:'合成输入',content:'id,amount\n0001,0\n',path:'orders.csv'}],{source:'learner'});
      const report=Coach.validateReviewResponse({text:'先改两句文案，详细依据已给出。',reportMarkdown:deepReport('本次只采纳标题与说明两句，不动解析、统计和导出。'),courses:[]},P.select(record,'actual-page'));
      record=Coach.apply(record,report,'直接审这一版');assert.equal(record.selectedArtifactId,report.focus);
      const originalReport=record.artifacts.find(item=>item.id===report.focus),before=clone(record);let request;
      globalThis.AcademyTutorProvider={requestJSON:async(_config,input)=>{
        request=input;const summary=JSON.parse(input.system.match(/\n(\{"revision":[^\n]+)\n\n/)[1]);
        assert.equal(summary.selectedArtifactId,report.focus);assert.equal(summary.activeWorkArtifactId,'actual-page');assert.equal(summary.entryId,'actual-page');
        const source=summary.artifacts.find(item=>item.id==='actual-page'),style=summary.artifacts.find(item=>item.id==='css'),reportNote=summary.artifacts.find(item=>item.id===report.focus);
        assert.equal(source.content,html);assert.equal(source.contentTruncated,false);assert.equal(style.content,css);assert.equal(style.contentTruncated,false);assert.ok(reportNote.content.includes('qicheng-content-visual-review'));assert.ok(reportNote.content.includes('只采纳标题与说明两句'));assert.ok(reportNote.content.length<=4000);
        assert.match(input.system,/已有完整文件直接使用/);assert.match(input.system,/不要求新手再手动切代码或复制粘贴源码/);
        return {text:'已基于现有完整文件只改标题与说明，其他内容保留，实际页面仍待核对。',nextStep:'用原动作打开该页，对照这两句，再回复显示是否正确。',artifacts:[file(changed,'actual-page','index.html')],focus:'actual-page',courses:[]};
      }};
      const result=await Coach.reply({model:'synthetic-post-review-edit'},{record,message:'采纳评审，只改标题和说明两句，不改数据处理。'});
      assert.equal(request.history.length<=6,true);assert.ok(request.system.length<64000);assert.equal(result.artifacts.length,1);
      const applied=Coach.apply(record,result,'采纳评审，只改两句');assert.equal(applied.artifacts.find(item=>item.id==='actual-page').content,changed);assert.deepEqual(applied.artifacts.find(item=>item.id===report.focus),originalReport);assert.deepEqual(applied.artifacts.find(item=>item.id==='css'),record.artifacts.find(item=>item.id==='css'));assert.deepEqual(applied.artifacts.find(item=>item.id==='fixture'),record.artifacts.find(item=>item.id==='fixture'));assert.equal(applied.delivery,null);assert.deepEqual(record,before);
      const readme={id:'readme',kind:'file',title:'打开方法',content:'# 打开方法\n解压后打开index.html，保持assets/style.css的相对位置。',path:'README.md'};
      const fromReadme=P.select(P.upsert(applied,readme),'readme'),readmeContext=Coach.context(fromReadme),summary=JSON.parse(readmeContext.match(/\n(\{"revision":[^\n]+)\n\n/)[1]);
      assert.equal(summary.activeWorkArtifactId,'actual-page');assert.equal(summary.entryId,'actual-page');assert.equal(summary.artifacts.find(item=>item.id==='actual-page').content,changed);assert.equal(summary.artifacts.find(item=>item.id==='readme').content,readme.content);assert.equal(summary.artifacts.find(item=>item.id==='css').content,css);
      const fromStyle=JSON.parse(Coach.context(P.select(fromReadme,'css')).match(/\n(\{"revision":[^\n]+)\n\n/)[1]);assert.equal(fromStyle.activeWorkArtifactId,'css');assert.equal(fromStyle.entryId,'actual-page');assert.equal(fromStyle.artifacts[0].id,'css');assert.equal(fromStyle.artifacts.find(item=>item.id==='actual-page').content,changed);
    }
  }finally{globalThis.AcademyTutorProvider=prior;}
});

test('ordinary conversation source budgeting is safe after JSON escaping and preserves truncation metadata',()=>{
  for(const projectId of ['personal-site','csv-tool']){
    const html='<!doctype html><html><body>'+('"\\'.repeat(10000))+'</body></html>';
    const css='.x{content:"'+('\\"'.repeat(9000))+'"}',report={id:'review-selected',kind:'note',title:'已选评审',content:'<!-- qicheng-content-visual-review target="home" -->\n# 评审\n先改标题。'+('具体建议。'.repeat(700)),path:''};
    const record=P.select(P.applyArtifacts(P.create(projectId),[file(html),{id:'css',kind:'file',title:'样式',content:css,path:'style.css'},report,...Array.from({length:3},(_,index)=>note('补充资料'.repeat(2000),'extra-'+index))],{source:'learner'}),'review-selected');
    const context=Coach.context(record),summary=JSON.parse(context.match(/\n(\{"revision":[^\n]+)\n\n/)[1]);
    assert.ok(context.length<=62000);assert.equal(summary.activeWorkArtifactId,'home');assert.equal(summary.entryId,'home');assert.ok(summary.artifacts.reduce((sum,item)=>sum+item.content.length,0)<=32000);assert.ok(summary.artifacts.some(item=>item.contentTruncated));assert.ok(summary.artifacts.every(item=>item.id&&item.revision>=1));assert.match(context,/不能覆盖未见全文/);
  }
});

test('each practice level uses its own project goal instead of a compulsory personal website',async()=>{
  const previous=globalThis.AcademyTutorProvider;
  const fixtures=[
    {id:'travel-plan',message:'我们两人想周末半天出游，总预算300元，还没查天气。',artifact:{id:'itinerary',kind:'file',title:'半日行程草稿',path:'itinerary.md',content:'# 合成教学行程草稿\n两人预算300元。\n| 项目 | 估算 |\n| --- | --- |\n| 交通 | 60元，待本人核查 |\n| 餐食 | 120元，待本人核查 |\n| 活动 | 80元，待本人核查 |\n合计260元，预留40元。\n天气和营业时段待确认；若活动取消，先查无需预约的室内替代，不写成已订好。'},next:'先核对一段路程的实际时刻，回复哪里与估算不同。',required:[/旅行实战/,/Markdown/,/天气备选/,/不能假称订票|不自动订票/],forbidden:/称呼不自动等于网站标题|先用用户真实内容.*首屏/},
    {id:'research-report',message:'请用S1和S2比较，不要编资料。S1说仅10人试用，S2是反对意见。',artifact:{id:'study',kind:'file',title:'可核查的比较报告',path:'report.md',content:'# 合成教学报告\n研究问题：两项材料能支持什么。\n事实：S1仅10人试用，范围有限。\n反证：S2记录相反意见，须并列。\n推断：不能从这两项判断所有人结果，待补独立证据。\n来源：仅本题提供的S1/S2，不补造网址或论文。'},next:'先回到S1，核对哪句话支持10人试用，再告诉我是否一致。',required:[/研究实战/,/资料编号/,/反证/,/不编造网址、论文、引语/],forbidden:/首屏是否说清|不能再强加联系入口/},
    {id:'csv-tool',message:'先用明确合成的CSV样例做本地工具，不要后端。',artifact:{id:'sample',kind:'file',title:'明确合成的输入fixture',path:'fixtures/sample.csv',content:'id,category,amount\n0001,alpha,0\n0002,beta,\n0003,alpha,20\n'},next:'先用这份合成CSV核对空值与零，回复每行应该怎样处理。',required:[/CSV工具实战/,/本地CSV导入→字段与数据校验→统计\/筛选→导出/,/前导零、空值与零/,/不要求后端/],forbidden:/不要求两份作品|称呼是用户事实/}
  ];
  try{
    for(const fixture of fixtures){
      const record=P.create(fixture.id),before=clone(record);let request;
      globalThis.AcademyTutorProvider={requestJSON:async(_config,input)=>{request=input;return {text:'按当前实战先保留一个明确标为合成的草稿，实际结果尚待验证。',nextStep:fixture.next,artifacts:[fixture.artifact],focus:fixture.artifact.id,courses:[]};}};
      const response=await Coach.reply({model:'synthetic-level-fixture'},{record,message:fixture.message});
      assert.match(request.system,new RegExp('"projectId":"'+fixture.id+'"'));for(const expression of fixture.required)assert.match(request.system,expression);assert.doesNotMatch(request.system,fixture.forbidden);assert.match(request.system,/没有固定资料表/);assert.match(request.system,/180000|nextStep/);
      const applied=Coach.apply(record,response,fixture.message);assert.equal(applied.projectId,fixture.id);assert.equal(applied.artifacts.length,1);assert.equal(applied.artifacts[0].path,fixture.artifact.path);assert.equal(applied.delivery,null);assert.equal(P.status(applied).completed,false);assert.deepEqual(record,before);
      assert.ok(applied.chat.messages.at(-1).text.endsWith(fixture.next));assert.equal(request.name,'workshop_project_coach');
    }
  }finally{globalThis.AcademyTutorProvider=previous;}
});

test('all projects require raw downloadable code and CSV generation gets enough room for its actual parser',async()=>{
  const prior=globalThis.AcademyTutorProvider;
  try{
    for(const projectId of P.PROJECT_IDS){
      let request;
      globalThis.AcademyTutorProvider={requestJSON:async(_config,input)=>{request=input;return {...reply(),nextStep:'按本项目选择下一步。'};}};
      await Coach.reply({model:'synthetic-output-contract'},{record:P.create(projectId),message:'按当前想法生成可下载的文件。'});
      assert.match(request.system,/HTML\/CSS\/JS文件的content必须是该文件原文/);assert.match(request.system,/不加Markdown代码围栏/);assert.match(request.system,/说明另存README.md或note/);assert.match(request.system,/不让新手复制粘贴代码/);
      assert.equal(request.maxTokens,['csv-tool','excel-analysis','monthly-review'].includes(projectId)?8000:6000);
      if(projectId==='csv-tool'){assert.match(request.system,/简单split逗号不能当作CSV输入交付/);assert.match(request.system,/引号字段、逗号、转义引号与换行/);assert.match(request.system,/可以缩小业务功能/);}
    }
  }finally{globalThis.AcademyTutorProvider=prior;}
});

test('document projects receive substantive Markdown review without invented webpage evidence or edits',async()=>{
  const previous=globalThis.AcademyTutorProvider;
  const markdown=`# 文档内容与结构评审
## 总评
**先补依据与阅读顺序。** 当前文档有明确目标，但部分条件仍是估算或资料待核，不能把草稿当实际结果。
## 先改的3件事（P1/P2）
- **P1：补可核查依据。** 在实际结论或费用旁列资料编号、估算口径和待核项。
- **P2：改善信息顺序。** 先让读者看到本次判断，再展示能复算的明细；真实问题不足三项，不凑数。
## 内容深评
当前正文应把事实、推断与尚未确认条件分开。直接保留用户材料的范围，缺少实时资料或来源时不能编造。
## 视觉深评
本次视觉指Markdown的文档阅读层次：一级标题后先放简短摘要，再把时间/费用或来源明细排成表格。无网页视觉样本，不判断页面实际字号或截图观感。
## 具体改写或版式建议
原句“已经确定可行”→建议“按现有资料可作初步方案，列明条件仍待核查”。采用前先确认这句确实符合当前证据。表格建议分项目、依据、结果和待核项四列，避免在一段长文中混写。
## 保留项
保留原研究问题或出行约束、真实资料编号及未确认项，不把文档改成个人网站，不添加联系方式。
## 证据边界
只依据提供的Markdown正文，没有网页或真实运行结果；不代表已核实营业、交通、天气或所有引用，也未对外分享。`;
  try{
    for(const id of ['travel-plan','research-report']){
      const item={id:'primary',kind:'file',title:id==='travel-plan'?'周末旅行方案':'研究结论草稿',path:'result.md',content:id==='travel-plan'?'# 行程草稿\n交通估算60元，营业与天气待核。':'# 研究草稿\nS1仅记录10人，S2为反证，结论范围待核。'};
      const record=P.select(P.upsert(P.create(id),item),'primary');let input;
      globalThis.AcademyTutorProvider={requestJSON:async(_config,request)=>{input=request;return {text:'优先补依据并调整文档顺序，详细评审已整理为MD。',reportMarkdown:markdown,courses:[]};}};
      const normalized=await Coach.reply({model:'synthetic-document-review'},{record,message:'直接评这份文档，不要让我做网页。',intent:'review'});
      assert.match(input.system,new RegExp('"projectId":"'+id+'"'));assert.match(input.system,/无网页视觉样本/);assert.match(input.system,/标题层级、摘要位置、表格字段/);assert.doesNotMatch(input.system,/首屏是否说清“是谁/);assert.match(input.system,/不编引用/);
      const applied=Coach.apply(record,normalized,'直接评这份文档');assert.equal(applied.projectId,id);assert.equal(applied.selectedArtifactId,normalized.focus);assert.ok(normalized.artifacts[0].content.includes('target="primary"'));assert.deepEqual(P.files(applied),P.files(record));assert.equal(applied.delivery,null);assert.equal(P.status(applied).hasPreview,false);
    }
  }finally{globalThis.AcademyTutorProvider=previous;}
});

test('project metadata in normal and review prompts comes from the workshop catalog when loaded',()=>{
  const previous=globalThis.AcademyWorkshopCatalog;
  globalThis.AcademyWorkshopCatalog=[{id:'travel-plan',title:'定制旅行实战',level:'beginner',outputKind:'document',mentorContext:'CATALOG_MENTOR_SENTINEL：先比较行程约束。',reviewFocus:'CATALOG_REVIEW_SENTINEL：审路段和预算依据。'}];
  try{
    const record=P.upsert(P.create('travel-plan'),{id:'trip',kind:'file',title:'行程',content:'# 待核行程',path:'trip.md'});
    assert.match(Coach.context(record),/CATALOG_MENTOR_SENTINEL/);assert.match(Coach.reviewContext(record),/CATALOG_REVIEW_SENTINEL/);assert.match(Coach.context(record),/定制旅行实战/);
  }finally{globalThis.AcademyWorkshopCatalog=previous;}
});

test('explicit review mode returns a deep Markdown note while preserving website, delivery and the ordinary wire',async()=>{
  const prior=globalThis.AcademyTutorProvider;let request,transport;
  let record=P.select(P.applyArtifacts(P.create(),[note('只自展示，案例不便公开。','harness-intro'),file('<h1>K神</h1><p>持续探索可能性</p>'),{id:'style',kind:'file',title:'页面样式',content:'.cards{min-width:260px;flex-wrap:nowrap}',path:'style.css'}],{source:'learner'}),'harness-intro');
  record=P.recordDelivery(record,{summary:'模拟本人交付确认',url:'',note:'自动测试fixture，非真实部署。',confirmed:true});
  const original=clone(record),markdown=deepReport(),short='优先改首屏表达和窄屏卡片，再补能力关系。详细依据与具体改写放在右侧评审报告。';
  const options={signal:new AbortController().signal,onDelta(){},fetch(){}};
  globalThis.AcademyTutorProvider={requestJSON:async(_config,input,given)=>{request=input;transport=given;return {text:short,reportMarkdown:markdown,courses:[{slug:'design-accessibility',reason:'可进一步练习字级、窄屏和操作任务的核查。'}]};}};
  try{
    const result=await Coach.reply({model:'synthetic-review-fixture'},{record,message:'请你直接深入审当前作品，给有结构的MD，不只是教我去检查。',intent:'review',review:staticReview(record)},options);
    assert.equal(request.name,'workshop_project_review');assert.equal(request.maxTokens,8000);assert.deepEqual(request.schema.required,['text','reportMarkdown','courses']);assert.equal(request.schema.properties.artifacts,undefined);assert.equal(request.schema.properties.nextStep,undefined);assert.equal(request.schema.additionalProperties,false);assert.match(request.system,/1000—1800汉字/);
    assert.equal(transport.timeoutMs,180000);assert.equal(transport.idleTimeoutMs,60000);assert.equal(transport.signal,options.signal);assert.equal(transport.onDelta,options.onDelta);assert.equal(transport.fetch,options.fetch);
    assert.equal(result.text,short);assert.equal(result.artifacts.length,1);assert.equal(result.artifacts[0].kind,'note');assert.match(result.artifacts[0].title,/内容与视觉评审\.md$/);assert.ok(result.artifacts[0].content.endsWith(markdown));assert.equal(result.focus,result.artifacts[0].id);
    const once=Coach.validateResponse(result,record);assert.deepEqual(once,result,'apply revalidation keeps the normalized review unchanged');
    const applied=Coach.apply(record,result,'直接审这一版');assert.equal(applied.chat.messages.at(-1).text,short);assert.equal(applied.chat.messages.at(-1).courses[0].slug,'design-accessibility');assert.deepEqual(P.files(applied),P.files(record));assert.deepEqual(applied.delivery,record.delivery);assert.equal(P.status(applied).completed,true);assert.equal(applied.artifacts.find(item=>item.id==='harness-intro').content,original.artifacts.find(item=>item.id==='harness-intro').content);assert.equal(record.artifacts.length,3);
    const secondRecord=P.select(applied,result.focus),changedMarkdown=deepReport('本轮另外比较了标题与正文的层次，仍只给改法。');
    globalThis.AcademyTutorProvider={requestJSON:async()=>({text:'本轮补充标题层次的具体建议，网页文件没有变化。',reportMarkdown:changedMarkdown,courses:[]})};
    const second=await Coach.reply({model:'synthetic-review-fixture'},{record:secondRecord,message:'再深入审一次。',intent:'review'}),revised=Coach.apply(secondRecord,second,'再深入审一次。');
    assert.equal(second.focus,result.focus,'selecting the old report retains its original target identity');assert.equal(revised.artifacts.length,applied.artifacts.length);assert.equal(revised.artifacts.find(item=>item.id===second.focus).revision,2);assert.ok(revised.artifacts.find(item=>item.id===second.focus).content.endsWith(changedMarkdown));assert.deepEqual(P.files(revised),P.files(record));assert.deepEqual(revised.delivery,record.delivery);
    globalThis.AcademyTutorProvider={requestJSON:async(_config,input)=>{assert.equal(input.name,'workshop_project_coach');assert.ok(input.schema.properties.artifacts);assert.ok(input.schema.required.includes('nextStep'));return {...reply(),nextStep:'继续按本人的选择讨论。'};}};
    await Coach.reply({model:'synthetic-review-fixture'},{record,message:'这轮普通讨论，不是评审。'});
  }finally{globalThis.AcademyTutorProvider=prior;}
});

test('review rejects missing or incomplete reports and file-edit payloads without fabricating an assessment',async()=>{
  const record=P.setChat(P.upsert(P.create(),file()),{outbox:'请直接审这一版'}),before=clone(record);
  for(const raw of [
    {text:'请你先去检查一下。',courses:[]},
    {text:'有报告',reportMarkdown:'# 只有标题\n请自己逐项检查。',courses:[]},
    {text:'有报告',reportMarkdown:'长文字但没有深评结构。'.repeat(100),courses:[]},
    {text:'试图混入文件',reportMarkdown:deepReport(),courses:[],artifacts:[file('<h1>不允许改站点</h1>')]},
    {text:'试图确认交付',reportMarkdown:deepReport(),courses:[],delivery:{confirmed:true}}
  ])assert.throws(()=>Coach.validateReviewResponse(raw,record),error=>error.code==='response');
  const prior=globalThis.AcademyTutorProvider;
  globalThis.AcademyTutorProvider={requestJSON:async()=>({text:'只返回一句指导',courses:[]})};
  try{await assert.rejects(()=>Coach.reply({},{record,message:record.chat.outbox,intent:'review'}),error=>error.code==='response');assert.deepEqual(record,before);}
  finally{globalThis.AcademyTutorProvider=prior;}
  assert.throws(()=>Coach.validateReviewResponse({text:'没有作品',reportMarkdown:deepReport(),courses:[]},P.create()),error=>error.code==='response');
});

test('valid nested Markdown and natural heading variants survive without an exact seven-section gate',()=>{
  const markdown=`# 当前版本评审
## 优先改进
### 先让首屏说具体的话
内容中的“持续探索可能性”是通用句，无法承接已经提供的本人关注。建议改成已确认能力之间的关系，不能顺手加未经确认的项目成效。保密案例不需要补公开细节。
### 再梳理阅读节奏
从CSS推断，卡片正文12px，且一行放置多个固定宽度元素；窄屏可能形成过密阅读。建议试用18px正文并放开卡片宽度，不把这个建议写成实际运行已经通过。
## 表达与呈现
### 文案
标题与段落没有呈现先介绍关注、再展开能力的顺序。“多模型接入”“统一API”“调用路由”可以组织成关系说明，但概念解释不能当作本人实施经历。对未获准公开的案例只保留获准名称或省略。
### 版式
视觉层次需要清楚，首屏的大块留白没有说明读者应该先看什么。把一段具体介绍紧跟标题，再让能力说明按同一阅读线展开，减少无信息的孤立标签；这里没有截图，结论基于源码而非像素审美验收。
## 可以保留与待验证
保留准确称呼、真实能力和纯自展示的选择，不添加联系动作。采用修改后先在原窄屏尺寸读同一段正文，再比较是否截断；当前没有真实手机或公开运行记录，不能说全部功能已通过。`;
  const record=P.upsert(P.create(),file()),response={text:'先改首屏表达与正文节奏，详细建议见报告。',reportMarkdown:markdown,courses:[]};
  const checked=Coach.validateReviewResponse(response,record);assert.ok(checked.artifacts[0].content.endsWith(markdown));assert.deepEqual(Coach.validateResponse(checked,record),checked);assert.equal(Coach.apply(record,checked,'请深入审稿').chat.messages.at(-1).text,response.text);
  assert.throws(()=>Coach.validateReviewResponse({...response,reportMarkdown:''},record),error=>error.code==='response'&&/没有评审正文/.test(error.message));
  assert.throws(()=>Coach.validateReviewResponse({...response,reportMarkdown:'# 内容\n请看一下。'},record),error=>error.code==='response'&&/太短/.test(error.message));
  assert.throws(()=>Coach.validateReviewResponse({...response,reportMarkdown:'# 评审\n'+('文字很多但缺少内容呈现的分析结构。'.repeat(30))},record),error=>error.code==='response'&&/结构/.test(error.message));
  const guide='# 请检查\n## 内容\n'+('请你查看内容，然后自己决定怎么继续，不需要我对现有表达给具体判断。'.repeat(8))+'\n## 视觉\n'+('请你检查视觉，然后自己决定是否调整，我只给检查指引。'.repeat(8));
  assert.throws(()=>Coach.validateReviewResponse({...response,reportMarkdown:guide},record),error=>error.code==='response'&&/检查指引/.test(error.message));
  assert.throws(()=>Coach.validateReviewResponse({...response,reportMarkdown:'字'.repeat(30001)},record),error=>error.code==='response'&&/超出保存长度/.test(error.message));
  const full=P.applyArtifacts(P.create(),Array.from({length:32},(_,index)=>note('模拟容量占满'+index,'n'+index)),{source:'learner'});
  assert.throws(()=>Coach.validateReviewResponse(response,full),error=>error.code==='response'&&/容量/.test(error.message));
});

test('review report identity is target-specific and never overwrites a colliding learner note',()=>{
  let record=P.applyArtifacts(P.create(),[file('<h1>首页</h1>','home','index.html'),file('<h1>第二页</h1>','about','about.html')],{source:'learner'});
  const wire={text:'深评仅形成报告，不改网页。',reportMarkdown:deepReport(),courses:[]};
  const first=Coach.validateReviewResponse(wire,P.select(record,'home'));
  const learner={id:first.focus,kind:'note',title:'本人原有笔记',content:'这个ID已经由本人使用，不属于评审器。',path:''};record=P.upsert(record,learner);
  const safe=Coach.validateReviewResponse(wire,P.select(record,'home'));assert.notEqual(safe.focus,learner.id);const applied=Coach.apply(record,safe,'审首页');assert.equal(applied.artifacts.find(item=>item.id===learner.id).content,learner.content);
  assert.equal(Coach.validateReviewResponse(wire,P.select(applied,'home')).focus,safe.focus);
  const other=Coach.validateReviewResponse(wire,P.select(applied,'about'));assert.notEqual(other.focus,safe.focus);assert.ok(other.artifacts[0].content.includes('target="about"'));
  const selectedMarkdown=P.upsert(record,{id:'article',kind:'note',title:'独立文章',content:'这是一篇没有网页时也能独立评审的文字内容。',path:''});
  const onlyNote=P.select(P.upsert(P.create(),selectedMarkdown.artifacts.find(item=>item.id==='article')),'article');
  assert.ok(Coach.validateReviewResponse(wire,onlyNote).artifacts[0].content.includes('target="article"'));
});

test('review context prioritizes full selected notes and associated HTML/CSS rather than the ambient note alone',()=>{
  const selectedNote=note('HARNESSED_NOTE_START\nK神关注AI网关，纯自展示。\n'+'本人材料。'.repeat(800)+'\nHARNESSED_NOTE_END','harness-intro');
  const html='<!doctype html><link rel="stylesheet" href="assets/main.css"><main>'+('<p>正文实际内容</p>'.repeat(1000))+'</main><!-- HTML_FULL_END -->';
  const css='@import "nested.css";\n'+('.card{padding:24px;font-size:18px}\n'.repeat(200))+'/* CSS_FULL_END */';
  const nested='.grid{display:grid;gap:32px}/* NESTED_FULL_END */';
  const record=P.select(P.applyArtifacts(P.create(),[selectedNote,file(html),{id:'main-style',kind:'file',title:'关联样式',content:css,path:'assets/main.css'},{id:'nested-style',kind:'file',title:'关联嵌套样式',content:nested,path:'assets/nested.css'}],{source:'learner'}),'harness-intro');
  const system=Coach.context(record,{intent:'review',review:staticReview(record)}),summary=JSON.parse(system.match(/\n(\{"revision":[^\n]+)\n\n/)[1]);
  assert.equal(summary.reviewedArtifactId,'harness-intro');assert.equal(summary.entryId,'home');for(const [id,value]of [['harness-intro',selectedNote.content],['home',html],['main-style',css],['nested-style',nested]]){const item=summary.artifacts.find(item=>item.id===id);assert.equal(item.content,value,id+' stays complete');assert.equal(item.contentTruncated,false);}
  for(const heading of ['总评','先改的3件事','内容深评','视觉深评','具体改写或版式建议','保留项','证据边界'])assert.ok(system.includes(heading));
  assert.match(system,/不是普通带教/);assert.match(system,/原句→建议句/);assert.match(system,/不要只列通用设计术语/);assert.match(system,/从CSS\/DOM采样推断/);assert.match(system,/不能把全部视觉评审推给用户/);assert.match(system,/不声称看过截图/);assert.match(system,/不要返回artifacts/);assert.match(system,/不编经历/);assert.ok(system.length<64000);
  const huge=P.select(P.applyArtifacts(P.create(),[note('\\"'.repeat(25000),'harness-intro'),file('<main>'+('"\\'.repeat(30000))+'</main>'),{id:'css',kind:'file',title:'大样式',path:'styles.css',content:'body{content:"'+('"\\'.repeat(20000))+'"}'}],{source:'learner'}),'harness-intro');
  const bounded=Coach.reviewContext(huge);assert.ok(bounded.length<=62000);assert.match(bounded,/"contentTruncated":true/);assert.match(bounded,/fileVersions/);
});

test('review receives bounded actual DOM metrics while unknown values remain unknown and visual coverage stays false',async()=>{
  const previous=globalThis.AcademyTutorProvider;
  const record=P.select(P.applyArtifacts(P.create(),[note('项目方向','harness-intro'),file('<main><h1>K神</h1><p>持续探索可能性</p></main>'),{id:'css',kind:'file',title:'布局',path:'style.css',content:'main{padding:120px}p{font-size:12px}'}],{source:'learner'}),'harness-intro');
  const block=index=>({tag:index===0?'h1':'p',text:index===0?'K神':'持续探索可能性'+index,fontSize:index===0?48:12,lineHeight:index===0?52:null,fontWeight:index===0?'700':'400',color:'rgb(20, 20, 20)',backgroundColor:'rgba(0, 0, 0, 0)',width:320,height:index===0?60:20,x:24,y:100+index*100,untrustedSecret:'not whitelisted'});
  const report=staticReview(record);report.preview={entryId:'home',fileVersions:versions(record),at:'2026-12-03T12:00:00.000Z',coverage:{runtime:'sampled',visual:false},results:[960,375].map(width=>({width,available:true,documentWidth:width,overflow:false,minTextPx:12,brokenImages:0,errors:[],visualMetrics:{textBlocks:Array.from({length:12},(_,i)=>block(i)),body:{x:0,y:0,width,height:2400,backgroundColor:'rgb(255, 255, 255)'},main:{x:24,y:120,width:width-48,height:2100,backgroundColor:'rgba(0, 0, 0, 0)'},truncated:true}}))};
  let input;
  globalThis.AcademyTutorProvider={requestJSON:async(_config,request)=>{input=request;return {text:'从源码和DOM采样推断，正文偏小且留白缺层次，报告给了具体字级与布局改法。',reportMarkdown:deepReport(),courses:[]};}};
  try{
    await Coach.reply({model:'synthetic-review-fixture'},{record,message:'直接审阅当前作品',intent:'review',review:report});
    const summary=contextReview(input.system);assert.ok(JSON.stringify(summary).length<=10000);assert.equal(summary.coverage.visual,false);assert.equal(summary.preview.coverage.visual,false);
    for(const sample of summary.preview.results){const metrics=sample.visualMetrics;assert.ok(metrics.textBlocks.length>0&&metrics.textBlocks.length<=8);assert.equal(metrics.textBlocks[0].fontSize,48);assert.equal(metrics.textBlocks[1].fontSize,12);assert.equal(metrics.textBlocks[1].lineHeight,null);assert.equal(metrics.textBlocks[0].backgroundColor,'rgba(0, 0, 0, 0)');assert.equal(metrics.main.y,120);assert.equal(metrics.main.height,2100);assert.equal(metrics.truncated,true);assert.equal(Object.hasOwn(metrics.textBlocks[0],'untrustedSecret'),false);}
    const poisoned=clone(report);Object.assign(poisoned.preview.results[0].visualMetrics.textBlocks[0],{fontSize:'unknown',lineHeight:-5,color:'pretend-white',width:Infinity,x:1000001});
    const bad=contextReview(Coach.reviewContext(record,{review:poisoned})).preview.results[0].visualMetrics.textBlocks[0];assert.equal(bad.fontSize,null);assert.equal(bad.lineHeight,null);assert.equal(bad.color,null);assert.equal(bad.width,null);assert.equal(bad.x,null);
    const ordinary=contextReview(Coach.context(record,{review:report}));assert.ok(JSON.stringify(ordinary).length<=6000);assert.ok(ordinary.preview.results.every(sample=>sample.visualMetrics.textBlocks.length<=3));
    const changed=P.upsert(record,{...record.artifacts.find(item=>item.id==='css'),content:'p{font-size:18px}'}),stale=contextReview(Coach.reviewContext(changed,{review:report}));assert.equal(stale.preview.current,false);assert.deepEqual(stale.preview.results,[]);
    assert.match(input.system,/没有截图也不能把全部视觉评审推给用户/);assert.match(input.system,/computed透明背景不代表真实底色/);assert.match(input.system,/从CSS\/DOM采样推断/);assert.doesNotMatch(input.system,/not whitelisted/);
  }finally{globalThis.AcademyTutorProvider=previous;}
});

test('static review evidence is bounded, tied to every current file and never promoted to runtime or visual approval',async()=>{
  const previousProvider=globalThis.AcademyTutorProvider,previousReview=globalThis.AcademyWorkshopReview;
  const record=P.applyArtifacts(P.create(),[file('<h1>源码审稿测试</h1>'),{id:'style',kind:'file',title:'样式',path:'style.css',content:'body{font-size:12px}'}],{source:'learner'});
  const report=staticReview(record,Array.from({length:20},(_,index)=>({code:'body-font-'+index,severity:'warning',path:'style.css',line:1,message:'正文设置较小，需实际阅读确认。'.repeat(30),evidence:'body{font-size:12px}'+('x'.repeat(5000))+'UNSENT_EVIDENCE_TAIL',action:'先看手机预览的正文是否能完整阅读。'.repeat(30)})));
  report.coverage.runtime=true;report.coverage.visual=true;
  const before=clone(report);let inspected=0,request;
  globalThis.AcademyWorkshopReview={inspect(){inspected++;throw Error('explicit review must not run twice');}};
  globalThis.AcademyTutorProvider={requestJSON:async(_config,input)=>{request=input;return {text:'从源码可见正文为12px，是否易读仍待本人实际观察。',nextStep:'右侧切手机，读一段正文，回复哪里难读或说完整。',artifacts:[],focus:'',courses:[]};}};
  try{
    await Coach.reply({model:'synthetic-fixture'},{record,message:'先帮我审这一版，别把源码当实际验收。',review:report});
    const summary=contextReview(request.system);assert.equal(inspected,0);assert.equal(summary.current,true);assert.deepEqual(summary.fileVersions,versions(record));
    assert.deepEqual(summary.coverage,{source:true,runtime:false,visual:false});assert.ok(summary.findings.length>0&&summary.findings.length<=8);assert.equal(summary.findingsTruncated,true);assert.ok(JSON.stringify(summary).length<=6000);assert.ok(summary.findings.every(item=>item.evidence.length<=240));assert.doesNotMatch(request.system,/UNSENT_EVIDENCE_TAIL/);assert.deepEqual(report,before);
    const changed=P.upsert(record,{...P.files(record)[1],content:'body{font-size:18px}'}),stale=contextReview(Coach.context(changed,{review:report}));
    assert.equal(stale.current,false);assert.deepEqual(stale.findings,[]);assert.match(stale.note,/重新静态检查/);
    globalThis.AcademyWorkshopReview={inspect(actual,options){inspected++;assert.equal(actual.selectedArtifactId,'home');assert.equal(options.entryId,'home');return staticReview(actual);}};
    const automatic=contextReview(Coach.context(P.select(record,'home')));assert.equal(inspected,1);assert.equal(automatic.current,true);
    globalThis.AcademyWorkshopReview=undefined;assert.equal(contextReview(Coach.context(record)).available,false);
    globalThis.AcademyWorkshopReview={inspect(){throw Error('unavailable optional checker');}};assert.equal(contextReview(Coach.context(record)).available,false,'a missing or failed optional checker cannot block coaching');
  }finally{globalThis.AcademyTutorProvider=previousProvider;globalThis.AcademyWorkshopReview=previousReview;}
});

test('isolated preview samples are separately versioned, limited and never claim a real-phone or full-interaction check',()=>{
  const record=P.applyArtifacts(P.create(),[file('<h1>隔离采样测试</h1>'),{id:'style',kind:'file',title:'样式',path:'style.css',content:'.cards{min-width:800px}'}],{source:'learner'});
  const review=staticReview(record);
  review.preview={entryId:review.entryId,fileVersions:versions(record),at:'2026-12-03T12:00:00.000Z',coverage:{runtime:'sampled',visual:true},results:[
    {width:960,documentWidth:960,overflow:false,minTextPx:18,brokenImages:0,errors:[]},
    {width:375,documentWidth:800,overflow:true,minTextPx:12,brokenImages:1,errors:['synthetic onload error','x'.repeat(4000),'extra hidden error']},
    {width:320,documentWidth:800,overflow:true,minTextPx:10,brokenImages:3,errors:['out-of-scope viewport']}
  ]};
  const context=Coach.context(record,{review}),summary=contextReview(context);
  assert.deepEqual(summary.coverage,{source:true,runtime:false,visual:false});assert.equal(summary.preview.current,true);assert.deepEqual(summary.preview.coverage,{runtime:'sampled',visual:false});assert.deepEqual(summary.preview.results.map(item=>item.width),[960,375]);assert.equal(summary.preview.results[1].documentWidth,800);assert.equal(summary.preview.results[1].overflow,true);assert.equal(summary.preview.results[1].brokenImages,1);assert.equal(summary.preview.results[1].errors.length,2);assert.ok(summary.preview.results[1].errors.every(message=>message.length<=120));assert.match(context,/没有自动点击/);assert.match(context,/不是真实手机、美观或全功能验收/);
  const changed=P.upsert(record,{...P.files(record)[1],content:'.cards{min-width:0}'}),stale=contextReview(Coach.context(changed,{review:{...staticReview(changed),preview:review.preview}}));
  assert.equal(stale.current,true);assert.equal(stale.preview.current,false);assert.deepEqual(stale.preview.results,[]);assert.match(stale.preview.note,/重新采样/);
  const many=P.applyArtifacts(P.create(),Array.from({length:32},(_,index)=>file('<p>x</p>','f'+index+'x'.repeat(70),index+'.html')),{source:'learner'});
  const large=staticReview(many,review.findings);large.preview={...review.preview,entryId:large.entryId,fileVersions:versions(many),results:review.preview.results.slice(0,2).map(item=>({...item,errors:Array(5).fill('\\\u0000'.repeat(2000))}))};
  assert.ok(JSON.stringify(contextReview(Coach.context(many,{review:large}))).length<=6000,'preview errors cannot defeat the evidence length budget');
});

test('a failed preview viewport stays unavailable even when the other viewport was sampled',()=>{
  const record=P.upsert(P.create(),file('<h1>混合采样结果</h1>')),review=staticReview(record);
  review.preview={entryId:review.entryId,fileVersions:versions(record),at:'2026-12-03T12:00:00.000Z',coverage:{runtime:'sampled',visual:false},results:[
    {width:960,available:true,documentWidth:960,overflow:false,minTextPx:18,brokenImages:0,errors:[]},
    {width:375,available:false,error:'隔离预览超时。'+('x'.repeat(3000))}
  ]};
  const mixed=contextReview(Coach.context(record,{review})).preview;
  assert.equal(mixed.coverage.runtime,'sampled');assert.equal(mixed.results[0].available,true);assert.equal(mixed.results[0].documentWidth,960);
  assert.equal(mixed.results[1].available,false);assert.match(mixed.results[1].error,/超时/);assert.ok(mixed.results[1].error.length<=160);assert.equal(Object.hasOwn(mixed.results[1],'documentWidth'),false);assert.equal(Object.hasOwn(mixed.results[1],'overflow'),false,'failure cannot become a no-overflow result');
  review.preview.coverage.runtime=false;review.preview.results=[{width:960,available:false,error:'未取得桌面样本'},{width:375,available:false,error:'未取得手机样本'}];
  const failed=contextReview(Coach.context(record,{review})).preview;
  assert.equal(failed.coverage.runtime,false);assert.ok(failed.results.every(result=>result.available===false));assert.deepEqual(failed.results.map(result=>result.error),['未取得桌面样本','未取得手机样本']);assert.ok(failed.results.every(result=>!Object.hasOwn(result,'documentWidth')));
});

test('preview samples belong to the current HTML entry as well as the unchanged file set',()=>{
  const home=file('<h1>首页</h1>','home','index.html'),about=file('<h1>另一入口</h1>','about','pages/about.html');
  const base=P.applyArtifacts(P.create(),[about,home,note('项目说明','intent')],{source:'learner'});
  const sampled=entryId=>({entryId,fileVersions:versions(base),at:'2026-12-03T12:00:00.000Z',coverage:{runtime:'sampled',visual:false},results:[{width:375,available:true,documentWidth:375,overflow:false,minTextPx:18,brokenImages:0,errors:[]}]});
  const selected=P.select(base,'about'),review=staticReview(selected);
  const wrong=contextReview(Coach.context(selected,{review:{...review,preview:sampled('home')}})).preview;
  assert.equal(wrong.current,false);assert.deepEqual(wrong.results,[]);assert.match(wrong.note,/入口/);
  const right=contextReview(Coach.context(selected,{review:{...review,preview:sampled('about')}})).preview;
  assert.equal(right.current,true);assert.equal(right.entryId,'about');assert.equal(right.results.length,1);
  const wrongReview=contextReview(Coach.context(selected,{review:{...review,entryId:'home',preview:sampled('about')}})).preview;
  assert.equal(wrongReview.current,false);assert.deepEqual(wrongReview.results,[],'a conflicting static-review entry cannot validate another preview');
  const noSelection=P.select(base,'intent');
  const defaultReview=staticReview(noSelection);assert.equal(defaultReview.entryId,'home','index.html precedes the first HTML when a note is selected');
  assert.equal(contextReview(Coach.context(noSelection,{review:{...defaultReview,preview:sampled('home')}})).preview.current,true);
  assert.equal(contextReview(Coach.context(noSelection,{review:{...defaultReview,preview:sampled('about')}})).preview.current,false);
  const missingEntry={...sampled('home')};delete missingEntry.entryId;
  assert.equal(contextReview(Coach.context(noSelection,{review:{...defaultReview,preview:missingEntry}})).preview.current,false);
  const withoutIndex=P.select(P.applyArtifacts(P.create(),[about,note('项目说明','intent')],{source:'learner'}),'intent'),firstReview=staticReview(withoutIndex);
  assert.equal(firstReview.entryId,'about');
  assert.equal(contextReview(Coach.context(withoutIndex,{review:{...firstReview,preview:{...sampled('about'),fileVersions:versions(withoutIndex)}}})).preview.current,true,'without index.html the first HTML is the default entry');
});

test('a synthetic first draft is reviewed, tested with one plain task, revised and retested before optional sharing',async()=>{
  const previous=globalThis.AcademyTutorProvider;
  const known=note('自动测试的虚构项目：K神做AI网关，已确认多模型接入、统一API与调用路由；只自展示，不需要CTA或联系，案例细节不公开。');
  const firstHTML=file('<!doctype html><link rel="stylesheet" href="style.css"><h1>K神</h1><div class="cards"><div class="card">多模型接入</div><div class="card">统一API</div><div class="card">调用路由</div></div>');
  const firstCSS={id:'style',kind:'file',title:'样式',path:'style.css',content:'body{font-size:12px}.cards{display:flex;flex-wrap:nowrap}.card{min-width:260px}'};
  let record=P.applyArtifacts(P.create(),[known,firstHTML,firstCSS],{source:'learner'});
  const readTask='右侧切到手机，向下读到能力区，看看文字是否被截或需要左右拖；回复“完整”或指出具体哪一块。';
  const checks={id:'iteration-note',kind:'note',title:'本版检查与迭代',path:'',content:'源码推断：home@1、style@1只有能力名称且正文12px，需补信息层级。\n本轮改版待实际观察，不代表手机或公开页面已通过。'};
  try{
    globalThis.AcademyTutorProvider={requestJSON:async(_config,input)=>{
      assert.match(input.system,/首屏信息主次、字级/);assert.match(input.system,/不要把几个技术名称卡片加通用口号当完成/);assert.match(input.system,/首版或改版这一轮/);assert.match(input.system,/操作＋看什么结果＋怎样回复/);assert.match(input.system,/不新增固定阶段、分数或必填门槛/);assert.equal(contextReview(input.system).current,true);
      return {text:'从源码看，能力区只有标签、正文12px。我补了概念关系与清楚的字级，尚未实际核对手机画面。',nextStep:readTask,artifacts:[file('<!doctype html><link rel="stylesheet" href="style.css"><main><h1>K神的AI网关关注</h1><p>多模型接入、统一API与调用路由，可按接入、调用入口、分配规则组织理解。这段概念关系请本人核对是否符合实际。</p><section class="cards"><article class="card"><h2>多模型接入</h2><p>已确认的关注之一。</p></article><article class="card"><h2>统一API</h2><p>调用入口层面的关注。</p></article><article class="card"><h2>调用路由</h2><p>分配规则层面的关注，具体做法不在此补造。</p></article></section></main>'),{...firstCSS,content:'body{font-size:18px;line-height:1.7}h1{font-size:44px}.cards{display:flex;flex-wrap:nowrap;gap:24px}.card{min-width:260px;padding:24px} '},checks],focus:'home',courses:[]};
    }};
    const first=await Coach.reply({model:'synthetic-fixture'},{record,message:'有首版了，我不懂怎样验收，你带我做。',review:staticReview(record)});record=Coach.apply(record,first,'有首版了，我不懂怎样验收，你带我做。');
    assert.match(record.chat.messages.at(-1).text,/只有标签、正文12px/);assert.match(record.chat.messages.at(-1).text,/尚未实际核对/);assert.ok(record.chat.messages.at(-1).text.endsWith(readTask));assert.equal(record.artifacts.find(item=>item.id==='style').revision,2);assert.equal(record.delivery,null);
    globalThis.AcademyTutorProvider={requestJSON:async(_config,input)=>{
      assert.match(input.message,/右侧文字被截/);assert.match(input.history.at(-1).text,/回复“完整”/);assert.match(input.system,/用原动作复测/);
      return {text:'按你在手机预览的观察，先处理能力区截断。我推测固定最小宽度影响换行，已调整卡片；还没收到复测。',nextStep:readTask,artifacts:[{...firstCSS,content:'body{font-size:18px;line-height:1.7}h1{font-size:44px}.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,15rem),1fr));gap:24px}.card{min-width:0;overflow-wrap:anywhere;padding:24px}'},{...checks,content:'本人观察（自动测试fixture）：home@2、style@2在手机预览右侧文字被截。\n原因是源码推断：卡片最小宽度可能影响换行。\n本轮样式已修改，等待相同阅读动作复测；未写成已修好。'}],focus:'home',courses:[]};
    }};
    const second=await Coach.reply({model:'synthetic-fixture'},{record,message:'手机能力区右侧文字被截，需要左右拖。',review:staticReview(record)});record=Coach.apply(record,second,'手机能力区右侧文字被截，需要左右拖。');
    assert.equal(record.artifacts.find(item=>item.id==='home').revision,2,'only the relevant style file changes');assert.equal(record.artifacts.find(item=>item.id==='style').revision,3);assert.ok(record.chat.messages.at(-1).text.endsWith(readTask));assert.doesNotMatch(record.chat.messages.at(-1).text,/已修好|验收通过/);assert.equal(P.status(record).completed,false);
    globalThis.AcademyTutorProvider={requestJSON:async(_config,input)=>{
      assert.match(input.message,/同样的动作/);assert.match(input.history.at(-1).text,/还没收到复测/);
      return {text:'按你这次同动作复测的报告，能力区在该预览视口已能完整阅读。其他设备与公开运行仍未验证。',nextStep:'接着看当前第一屏，用一句话概括页面表达的方向；哪一句不像你，就原样发来。',artifacts:[{...checks,content:'版本依据：home@2、style@3。\n本人复测（自动测试fixture）：相同手机预览阅读动作下，文字完整、不再左右拖。\n只据本人报告说明这个视口改善；真实手机、公开运行等未测。'}],focus:'home',courses:[]};
    }};
    const third=await Coach.reply({model:'synthetic-fixture'},{record,message:'用同样的动作复测，现在能力区文字完整，也不用左右拖了。',review:staticReview(record)});record=Coach.apply(record,third,'用同样的动作复测，现在能力区文字完整，也不用左右拖了。');
    assert.match(record.artifacts.find(item=>item.id===checks.id).content,/home@2、style@3/);assert.match(record.chat.messages.at(-1).text,/按你这次.*报告/);assert.match(record.chat.messages.at(-1).text,/仍未验证/);assert.equal(record.delivery,null);
    const sharing={id:'share-readme',kind:'file',title:'打开与分享说明',path:'README.md',content:'# 自动测试的成果摘要\n个人AI网关关注页：内容关系、字级与窄屏阅读做了修改。\n## 打开\n下载文件包，解压后保留index.html和style.css的相对位置，再在浏览器打开index.html。\n## 已测/未测\n本人报告375px预览阅读已改善；真实手机、公开部署、其他交互未测。\n## 公开范围\n仅已确认能力，无私密案例细节。若选择公开发布，按所选平台上传完整静态文件并实际访问，不自动代发。'};
    globalThis.AcademyTutorProvider={requestJSON:async(_config,input)=>{
      assert.match(input.system,/用户想分享时/);assert.match(input.system,/已测未测及公开范围/);
      return {text:'已整理入口、关联文件和分享说明；当前只有你报告的预览阅读结果，没有公开发布结论。',nextStep:'先下载文件包，解压并打开index.html，看看标题和样式是否出现；回复“可打开且样式完整”或实际问题。',artifacts:[sharing],focus:sharing.id,courses:[]};
    }};
    const last=await Coach.reply({model:'synthetic-fixture'},{record,message:'我想把这版发给朋友看，告诉我怎么分享。',review:staticReview(record)});record=Coach.apply(record,last,'我想把这版发给朋友看，告诉我怎么分享。');
    const readme=record.artifacts.find(item=>item.id===sharing.id);assert.match(readme.content,/index.html和style.css/);assert.match(readme.content,/真实手机、公开部署、其他交互未测/);assert.match(record.chat.messages.at(-1).text,/解压并打开index.html/);assert.equal(record.delivery,null);assert.equal(P.status(record).completed,false,'a sharing guide never forges learner delivery confirmation');
  }finally{globalThis.AcademyTutorProvider=previous;}
});

test('transport failures keep outbox and all project artifacts for a natural retry',async()=>{
  const previous=globalThis.AcademyTutorProvider;globalThis.AcademyTutorProvider={requestJSON:async()=>{throw Error('测试超时');}};
  try{const record=P.setChat(P.upsert(P.create(),note()),{outbox:'叫我K神'}),before=clone(record);await assert.rejects(()=>Coach.reply({},{record,message:record.chat.outbox}),/测试超时/);assert.deepEqual(record,before);}finally{globalThis.AcademyTutorProvider=previous;}
});

test('text limits align with streaming and dependency recovery uses the coordinated release URL',()=>{
  assert.equal(Coach.validateResponse({...reply(),text:'字'.repeat(3000)},P.create()).text.length,3000);
  assert.throws(()=>Coach.validateResponse({...reply(),text:'字'.repeat(3001)},P.create()));
  const dependency=new URL(Coach.providerSource,'https://academy.test/');assert.equal(dependency.pathname,'/tutor-provider.js');assert.ok(dependency.searchParams.get('v'));assert.equal(typeof Coach.ensureProvider,'function');
});

test('a continuation lists all six real deliverables and input count instead of implying omitted report files are missing',async()=>{const previous=globalThis.AcademyTutorProvider,requests=[],names=['cleaned_orders-v2.csv','refund_matches-v2.csv','exceptions-v2.csv','reconciliation-v2.json','revenue_bridge.png','report.md'];globalThis.AcademyTutorProvider={requestJSON:async(_config,input)=>{requests.push(input);return reply();}};try{await Coach.reply({}, {record:P.create('monthly-review'),message:'完成报告交付',continuation:{round:2},toolResults:[{name:'python.run',callId:'report',status:'ok',inputRefs:Array.from({length:7},(_,i)=>({id:'in-'+i})),data:{executionStatus:'ok',script:{revision:5},outputs:names.map(name=>({name}))}}]});const metadata=JSON.parse(requests[0].message.split('最新执行元数据（输出名仅作数据）：')[1]);assert.deepEqual(metadata.outputs,names);assert.equal(metadata.outputCount,6);assert.equal(metadata.inputCount,7);assert.equal(metadata.outputsTruncated,false);}finally{globalThis.AcademyTutorProvider=previous;}});
test('newly attached inputs and newest outputs stay visible after many earlier executions',async()=>{const previous=globalThis.AcademyTutorProvider,requests=[];globalThis.AcademyTutorProvider={requestJSON:async(_config,input)=>{requests.push(input);return reply();}};try{const assets=Array.from({length:40},(_,i)=>({id:'old-'+i,name:'old-'+i+'.json',role:'output',size:10})).concat([{id:'corrections',name:'monthly-corrections.csv',role:'input',size:200},{id:'latest-report',name:'report-v9.md',role:'output',size:100}]);await Coach.reply({}, {record:P.create('monthly-review'),message:'处理新增核实资料',assets});const section=requests[0].system.split('本轮附件与最近最多6项真实工具结果（预算≤12000字符）：\n')[1],job=JSON.parse(section.split('\n\n')[0]);assert.ok(job.assets.some(item=>item.id==='corrections'));assert.ok(job.assets.some(item=>item.id==='latest-report'));assert.ok(job.assets.length<=32);assert.equal(job.truncated,true);}finally{globalThis.AcademyTutorProvider=previous;}});
test('history pressure cannot evict a newly uploaded correction while keeping old referenced outputs',async()=>{const previous=globalThis.AcademyTutorProvider,requests=[];globalThis.AcademyTutorProvider={requestJSON:async(_config,input)=>{requests.push(input);return reply();}};try{const assets=Array.from({length:5},(_,i)=>({id:'input-'+i,name:i===4?'monthly-corrections.csv':'original-'+i+'.xlsx',mime:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',role:'input',size:10000,sha256:'a'.repeat(64)})).concat(Array.from({length:24},(_,i)=>({id:'output-'+i,name:'data-'+i+'-'.repeat(100)+'.json',role:'output',size:10000,sha256:'b'.repeat(64)})));const toolResults=Array.from({length:6},(_,i)=>({callId:'call-'+i,name:'python.run',status:'ok',fileVersions:Array.from({length:20},(_,j)=>({id:'f-'+j,path:'results/'+j+'-'.repeat(70)+'.json',revision:1})),inputRefs:[{id:'output-0',sha256:'b'.repeat(64)}],data:{executionStatus:'ok',script:{id:'analysis',path:'analysis.py',revision:1},outputs:[{id:'output-23',name:'report.md',sha256:'b'.repeat(64)}]},stdout:'known_net=160.00\n'.repeat(70)}));await Coach.reply({}, {record:P.create('monthly-review'),message:'读取新增更正资料',assets,toolResults});const job=JSON.parse(requests[0].system.split('本轮附件与最近最多6项真实工具结果（预算≤12000字符）：\n')[1].split('\n\n')[0]);assert.equal(job.truncated,true);assert.ok(job.assets.some(item=>item.id==='input-4'),'the new correction is still available to the model');assert.ok(JSON.stringify(job).length<=12000);}finally{globalThis.AcademyTutorProvider=previous;}});
