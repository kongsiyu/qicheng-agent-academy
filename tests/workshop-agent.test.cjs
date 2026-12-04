const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {spawnSync}=require('node:child_process');
const P=require('../workshop-project.js'),Coach=require('../workshop-coach.js'),Agent=require('../workshop-agent.js');
const Provider=require('../tutor-provider.js');
const Tools=require('../workshop-tools.js');
const clone=value=>JSON.parse(JSON.stringify(value));
const file=(id,content,path=id+'.py')=>({id,kind:'file',title:id,content,path});
const call=(id,name,args)=>({id,name,arguments:JSON.stringify(args)});
const reply=(artifacts=[],toolCalls=[],text='依据当前材料继续处理，不把尚未运行说成完成。')=>({text,nextStep:'',artifacts,focus:artifacts[0]?.id||'',courses:[],toolCalls});
const parseJob=system=>JSON.parse(system.split('本轮附件与最近最多6项真实工具结果（预算≤12000字符）：\n')[1].split('\n\n')[0]);
const python=process.env.QICHENG_TEST_PYTHON||'python3';
const pythonReady=spawnSync(python,['-c','import csv, decimal, json'],{encoding:'utf8'}).status===0;

test('the product runner reads executor evidence, repairs a real Python calculation and exports actual output in one user turn',{skip:!pythonReady},async()=>{
  const previous=globalThis.AcademyTutorProvider,temp=fs.mkdtempSync(path.join(os.tmpdir(),'qicheng-agent-test-'));
  const csv='order_id,channel,amount\n0001,社群,100\n0002,搜索,0\n0003,社群,\n0004,搜索,25.5\n';
  const inputFile=path.join(temp,'orders.csv');fs.writeFileSync(inputFile,csv);
  const digest=value=>crypto.createHash('sha256').update(value).digest('hex');
  const assets=[{id:'input-orders',name:'orders.csv',mime:'text/csv',size:Buffer.byteLength(csv),sha256:digest(csv),role:'input'}];
  const script=(fixed)=>`import csv, json, sys\nfrom decimal import Decimal\nrows=list(csv.DictReader(open('orders.csv',encoding='utf-8')))\nknown=[Decimal(r['amount']) for r in rows if r['amount']!='']\nunknown=${fixed?"sum(r['amount']=='' for r in rows)":'0'}\nwith open('cleaned.csv','w',encoding='utf-8',newline='') as f:\n w=csv.DictWriter(f,fieldnames=['order_id','channel','amount'])\n w.writeheader()\n w.writerows(rows)\nprint(json.dumps({'knownTotal':str(sum(known)),'unknown':unknown,'ids':[r['order_id'] for r in rows]},ensure_ascii=False))\n`;
  const working=P.upsert(P.create('csv-tool'),{id:'intent',kind:'note',title:'测试方向',content:'自动测试fixture：保留编号文本、零与未知，生成可核对CSV。',path:''});
  const original=clone(working),snapshots=[],events=[],executed=[];let turn=0;
  globalThis.AcademyTutorProvider={requestJSON:async(_config,input)=>{
    const job=parseJob(input.system);turn++;
    assert.ok(input.schema.properties.toolCalls);assert.ok(input.schema.required.includes('toolCalls'));assert.match(input.system,/只有执行器真实结果/);
    if(turn===1){assert.equal(job.assets[0].id,'input-orders');return reply([],[call('inspect-1','excel.inspect',{assetId:'input-orders',maxRows:20})]);}
    if(turn===2){assert.equal(job.toolResults.at(-1).data.rows,4);return reply([file('analysis',script(false),'analysis.py')],[call('calc-1','python.run',{scriptArtifactId:'analysis',inputIds:['input-orders'],packages:[],outputPaths:['cleaned.csv']})]);}
    if(turn===3){const result=job.toolResults.at(-1);assert.equal(result.name,'python.run');assert.equal(result.checks[0].passed,false);assert.equal(result.checks[0].actual,0);assert.equal(result.checks[0].expected,1);return reply([file('analysis',script(true),'analysis.py')],[call('calc-2','python.run',{scriptArtifactId:'analysis',inputIds:['input-orders'],packages:[],outputPaths:['cleaned.csv']})]);}
    assert.equal(job.toolResults.at(-1).checks[0].passed,true);assert.equal(job.toolResults.at(-1).data.knownTotal,'125.5');assert.ok(job.assets.some(item=>item.role==='output'));
    return reply([{id:'evidence',kind:'note',title:'实际计算与核对结果',content:'工具实际返回4行、已知合计125.5、未知1，输出编号0001等保留。',path:''}],[],'已按实际工具结果修正未知计数，保留输出文件与核对记录。');
  }};
  try{
    const final=await Agent.run({model:'synthetic-decision-fixture'},{record:working,message:'用这份fixture做清理并实际核对后导出。',assets},{
      onEvent:event=>events.push(event),
      onRecord(record,meta){snapshots.push({record:clone(record),phase:meta.phase});if(meta.phase!=='final'){assert.equal(record.chat.outbox,'用这份fixture做清理并实际核对后导出。');assert.equal(record.chat.messages.length,0);}},
      async executeTool({call,record,signal}){
        assert.equal(signal.aborted,false);executed.push({id:call.id,name:call.name,revision:record.artifacts.find(item=>item.id==='analysis')?.revision});
        if(call.name==='excel.inspect')return {status:'ok',data:{sheets:['orders'],rows:4,columns:['order_id','channel','amount'],sample:csv}}; // inspection adapter fixture; Python below actually runs.
        const scriptFile=record.artifacts.find(item=>item.id==='analysis');const process=spawnSync(python,['-c',scriptFile.content],{cwd:temp,encoding:'utf8',timeout:10000});
        if(process.status!==0)return {status:'error',error:{code:'python',message:process.stderr}};
        const data=JSON.parse(process.stdout),out=fs.readFileSync(path.join(temp,'cleaned.csv'));
        return {status:'ok',stdout:process.stdout,data,checks:[{name:'unknown count',expected:1,actual:data.unknown,passed:data.unknown===1}],outputs:[{id:'output-cleaned',name:'cleaned.csv',mime:'text/csv',size:out.length,sha256:digest(out)}],artifacts:[file('cleaned',out.toString('utf8'),'cleaned.csv')]};
      }
    });
    assert.equal(turn,4);assert.equal(executed.length,3);assert.deepEqual(executed.filter(item=>item.name==='python.run').map(item=>item.revision),[1,2]);
    assert.equal(final.chat.outbox,'');assert.equal(final.chat.messages.filter(item=>item.role==='user').length,1);assert.equal(final.chat.messages.filter(item=>item.source==='model').length,1);assert.equal(final.delivery,null);
    const exported=final.artifacts.find(item=>item.id==='cleaned').content;assert.match(exported,/0001,社群,100/);assert.match(exported,/0002,搜索,0/);assert.match(exported,/0003,社群,/);assert.equal(final.artifacts.find(item=>item.id==='analysis').content,script(true));
    assert.deepEqual(working,original);assert.equal(events.filter(item=>item.type==='tool-start').length,3);assert.equal(events.at(-1).type,'complete');assert.ok(snapshots.some(item=>item.phase==='tool'));assert.ok(final.history.length>0);
    const undone=P.undo(final);assert.deepEqual(undone.artifacts.map(item=>item.id),['intent'],'one undo reverts the complete tool-and-repair turn');
  }finally{globalThis.AcademyTutorProvider=previous;fs.rmSync(temp,{recursive:true,force:true});}
});

test('successful fingerprints run once, changed script revisions may run, and reused ids never repeat side effects',async()=>{
  const previous=globalThis.AcademyTutorProvider;let round=0,runs=0;
  globalThis.AcademyTutorProvider={requestJSON:async()=>{
    round++;
    if(round===1)return reply([file('script','print(1)')],[call('first','python.run',{scriptArtifactId:'script',inputIds:[],packages:[]})]);
    if(round===2)return reply([],[call('same-success','python.run',{scriptArtifactId:'script',inputIds:[],packages:[]})]);
    if(round===3)return reply([file('script','print(2)')],[call('first','python.run',{scriptArtifactId:'script',inputIds:[],packages:[]})]);
    if(round===4)return reply([],[call('changed','python.run',{scriptArtifactId:'script',inputIds:[],packages:[]})]);
    return reply();
  }};
  try{const final=await Agent.run({}, {record:P.create(),message:'按输入版本去重执行。'}, {executeTool:async()=>{runs++;return {status:'ok',data:{runs}};}});assert.equal(runs,2);assert.equal(final.artifacts[0].content,'print(2)');assert.equal(final.chat.messages.length,2);}
  finally{globalThis.AcademyTutorProvider=previous;}
});

test('changing an auto-injected definitions file reruns the unchanged Python script and preserves caching for identical inputs',{skip:!pythonReady},async()=>{
  const previous=globalThis.AcademyTutorProvider,temp=fs.mkdtempSync(path.join(os.tmpdir(),'qicheng-definitions-test-'));
  const bytes=new TextEncoder().encode('amount\n10\n20\n').buffer;
  const source={id:'input-orders',name:'orders.csv',mime:'text/csv',size:bytes.byteLength,sha256:crypto.createHash('sha256').update(new Uint8Array(bytes)).digest('hex'),role:'input',bytes};
  const {bytes:rawInput,...manifest}=source,receipts=[],runs=[];let round=0;
  const script='import csv, json\nfrom pathlib import Path\nmultiplier=int(Path("input/definitions.md").read_text().split("=")[1])\namount=sum(int(row["amount"]) for row in csv.DictReader(open("input/orders.csv")))\nprint(json.dumps({"total":amount*multiplier,"multiplier":multiplier}))\n';
  const args={scriptArtifactId:'analysis',inputIds:[source.id],packages:[]};
  const tools=Tools.create({
    store:{
      async read(projectId,id){assert.equal(projectId,'excel-analysis');assert.equal(id,source.id);return {...source,bytes:rawInput.slice(0)};},
      async putBatch(_projectId,files,options){assert.deepEqual(files,[]);receipts.push(JSON.parse(new TextDecoder().decode(options.receipt([]).bytes)));return {files:[]};}
    },
    python:{async run(request){
      const directory=path.join(temp,'run-'+(runs.length+1));fs.mkdirSync(path.join(directory,'input'),{recursive:true});
      for(const input of request.inputs)fs.writeFileSync(path.join(directory,'input',input.name),Buffer.from(input.bytes));
      const process=spawnSync(python,['-c',request.code],{cwd:directory,encoding:'utf8',timeout:10000});
      assert.equal(process.status,0,process.stderr);const data=JSON.parse(process.stdout);runs.push({data,code:request.code,names:request.inputs.map(item=>item.name)});
      return {status:'ok',runId:'definitions-'+runs.length,runtimeVersion:'local-python-test',stdout:process.stdout,stderr:process.stderr,files:[]};
    }}
  });
  globalThis.AcademyTutorProvider={requestJSON:async(_config,input)=>{
    round++;const last=parseJob(input.system).toolResults.at(-1);
    if(round===1)return reply([file('analysis',script,'analysis.py'),file('definitions','multiplier=2','definitions.md')],[call('initial','python.run',args)]);
    if(round===2){assert.equal(JSON.parse(last.stdout).total,60);return reply([],[call('unchanged-before-edit','python.run',args)]);}
    if(round===3){assert.equal(last.cached,true);return reply([file('definitions','multiplier=3','definitions.md')],[call('new-definitions','python.run',args)]);}
    if(round===4){assert.equal(last.cached,undefined);assert.equal(JSON.parse(last.stdout).total,90);return reply([],[call('unchanged-after-edit','python.run',args)]);}
    assert.equal(last.cached,true);assert.equal(JSON.parse(last.stdout).total,90);return reply([],[],'新口径实际计算为90，未复用旧口径60。');
  }};
  try{
    const final=await Agent.run({}, {record:P.create('excel-analysis'),message:'改口径后重新计算，同样输入无需重复运行。',assets:[manifest]}, {executeTool:tools.execute,availableTools:tools.available()});
    assert.equal(round,5);assert.equal(runs.length,2);assert.deepEqual(runs.map(run=>run.data.total),[60,90]);assert.ok(runs.every(run=>run.code===script));assert.deepEqual(runs.map(run=>run.names),[['orders.csv','definitions.md'],['orders.csv','definitions.md']]);
    assert.deepEqual(receipts.map(receipt=>receipt.data.script.revision),[1,1]);assert.deepEqual(receipts.map(receipt=>receipt.inputRefs.find(ref=>ref.id==='definitions').revision),[1,2]);assert.notEqual(receipts[0].inputRefs[1].sha256,receipts[1].inputRefs[1].sha256);assert.match(final.chat.messages.at(-1).text,/实际计算为90/);
  }finally{globalThis.AcademyTutorProvider=previous;fs.rmSync(temp,{recursive:true,force:true});}
});

test('a selected asset filename change invalidates a successful Python run even when its id and bytes stay the same',async()=>{
  const previous=globalThis.AcademyTutorProvider;let round=0,runs=0;
  const asset={id:'input-orders',name:'orders.csv',mime:'text/csv',size:12,sha256:'a'.repeat(64),role:'input'},args={scriptArtifactId:'script',inputIds:[asset.id],packages:[]};
  globalThis.AcademyTutorProvider={requestJSON:async(_config,input)=>{
    round++;const job=parseJob(input.system);
    if(round===1)return reply([file('script','print("same code, renamed input")')],[call('before-rename','python.run',args)]);
    assert.equal(job.assets.find(item=>item.id===asset.id).name,'renamed.csv');
    if(round===2)return reply([],[call('after-rename','python.run',args)]);
    if(round===3){assert.equal(job.toolResults.at(-1).cached,undefined);return reply([],[call('same-new-name','python.run',args)]);}
    assert.equal(job.toolResults.at(-1).cached,true);return reply();
  }};
  try{
    await Agent.run({}, {record:P.create(),message:'输入名称也是脚本实际依赖。',assets:[asset]}, {executeTool:async()=>{runs++;return {status:'ok',outputs:[{...asset,name:'renamed.csv'}]};}});
    assert.equal(runs,2,'renaming a selected runtime path requires one new execution; unchanged names can reuse it');
  }finally{globalThis.AcademyTutorProvider=previous;}
});

test('tool errors return to the model and repeated identical errors stop with preserved outbox and drafts',async()=>{
  const previous=globalThis.AcademyTutorProvider;let round=0,runs=0;
  globalThis.AcademyTutorProvider={requestJSON:async()=>reply(round++?[]:[file('script','raise RuntimeError("fixture")')],[call('attempt-'+round,'python.run',{scriptArtifactId:'script',inputIds:[],packages:[]})])};
  try{await assert.rejects(()=>Agent.run({}, {record:P.create(),message:'需要返工，不能假成功。'}, {executeTool:async()=>{runs++;return {status:'error',error:{code:'same-fixture-error',message:'same failure'}};}}),failure=>{assert.equal(failure.code,'repeated-tool-error');assert.equal(failure.record.chat.outbox,'需要返工，不能假成功。');assert.equal(failure.record.artifacts.length,1);assert.equal(failure.record.chat.messages.length,0);assert.equal(failure.toolResults.length,3);assert.ok(failure.turnId);return true;});assert.equal(runs,3);}
  finally{globalThis.AcademyTutorProvider=previous;}
});

test('cancellation really aborts the executor signal and prevents late output or final chat',async()=>{
  const previous=globalThis.AcademyTutorProvider,controller=new AbortController();let finish,started,aborted=false,persisted;
  const start=new Promise(resolve=>{started=resolve;});
  globalThis.AcademyTutorProvider={requestJSON:async()=>reply([file('script','print("fixture")')],[call('slow','python.run',{scriptArtifactId:'script',inputIds:[],packages:[]})])};
  try{
    const pending=Agent.run({}, {record:P.create(),message:'运行中稍后停止。'}, {signal:controller.signal,onRecord:record=>{persisted=clone(record);},executeTool:({signal})=>new Promise(resolve=>{finish=resolve;signal.addEventListener('abort',()=>{aborted=true;},{once:true});started();})});
    await start;controller.abort();await assert.rejects(pending,failure=>{assert.equal(failure.code,'cancelled');assert.equal(failure.record.chat.outbox,'运行中稍后停止。');assert.equal(failure.record.chat.messages.length,0);return true;});
    finish({status:'ok',artifacts:[file('late','not saved','late.csv')]});await new Promise(resolve=>setTimeout(resolve,0));assert.equal(aborted,true);assert.equal(persisted.artifacts.some(item=>item.id==='late'),false);assert.equal(persisted.chat.outbox,'运行中稍后停止。');
  }finally{globalThis.AcademyTutorProvider=previous;}
});

test('onRecord conflict guards stop before tools and limits never clear the pending user turn',async()=>{
  const previous=globalThis.AcademyTutorProvider;let executed=0;
  globalThis.AcademyTutorProvider={requestJSON:async()=>reply([file('script','print(1)')],[call('first','python.run',{scriptArtifactId:'script',inputIds:[],packages:[]})])};
  try{
    await assert.rejects(()=>Agent.run({}, {record:P.create(),message:'不要覆盖后续手改。'}, {onRecord:(_record,meta)=>meta.round===0,executeTool:async()=>{executed++;return {status:'ok'};}}),failure=>failure.code==='stale');assert.equal(executed,0);
    await assert.rejects(()=>Agent.run({}, {record:P.create(),message:'模型轮次要有界。'}, {limits:{modelTurns:1},executeTool:async()=>({status:'ok'})}),failure=>{assert.equal(failure.code,'model-limit');assert.equal(failure.record.chat.outbox,'模型轮次要有界。');assert.equal(failure.record.chat.messages.length,0);return true;});
    globalThis.AcademyTutorProvider={requestJSON:async()=>reply([],[call('one','excel.inspect',{assetId:'a'}),call('two','excel.inspect',{assetId:'b'})])};
    await assert.rejects(()=>Agent.run({}, {record:P.create(),message:'工具次数要有界。'}, {limits:{toolCalls:1},executeTool:async()=>({status:'ok'})}),failure=>failure.code==='tool-limit');
    globalThis.AcademyTutorProvider={requestJSON:async()=>new Promise(()=>{})};
    await assert.rejects(()=>Agent.run({}, {record:P.create(),message:'总时限要中断。'}, {limits:{totalMs:15}}),failure=>{assert.equal(failure.code,'timeout');assert.equal(failure.record.chat.outbox,'总时限要中断。');return true;});
  }finally{globalThis.AcademyTutorProvider=previous;}
});

test('read-only report mode never executes tool calls or accepts site changes',async()=>{
  const previous=globalThis.AcademyTutorProvider;let executed=0;
  globalThis.AcademyTutorProvider={requestJSON:async()=>({text:'混入运行请求',reportMarkdown:'# 不应保存',courses:[],toolCalls:[call('no','python.run',{})]})};
  try{await assert.rejects(()=>Agent.run({}, {record:P.upsert(P.create(),file('home','<h1>原网页</h1>','index.html')),message:'只审阅',intent:'review'},{executeTool:async()=>{executed++;return {status:'ok'};}}),failure=>{assert.equal(failure.code,'response');assert.equal(failure.record.artifacts.length,1);assert.equal(failure.record.chat.outbox,'只审阅');return true;});assert.equal(executed,0);}
  finally{globalThis.AcademyTutorProvider=previous;}
});

test('bad tool provenance and unavailable capabilities return real errors rather than a fabricated success',async()=>{
  const previous=globalThis.AcademyTutorProvider;let round=0,executed=0;const observed=[];
  globalThis.AcademyTutorProvider={requestJSON:async(_config,input)=>{
    round++;const job=parseJob(input.system);
    if(round===1)return reply([],[call('inspect','excel.inspect',{assetId:'a'}),call('not-ready','preview.run',{entryId:'home',width:375,actions:[]})]);
    observed.push(...job.toolResults);return reply([],[],'这一轮先保留结果并解释卡点。');
  }};
  try{
    const record=await Agent.run({}, {record:P.create(),message:'不能把别的调用结果当成功。'}, {availableTools:['excel.inspect'],executeTool:async()=>{executed++;return {status:'ok',callId:'a-different-call',data:{invented:true}};}});
    assert.equal(executed,1);assert.equal(observed[0].status,'error');assert.equal(observed[0].error.code,'tool-result');assert.equal(observed[1].status,'error');assert.equal(observed[1].error.code,'tool-unavailable');assert.match(record.chat.messages.at(-1).text,/最近一次工具操作或核对仍未成功/);assert.equal(record.delivery,null);
  }finally{globalThis.AcademyTutorProvider=previous;}
});

test('a successful cached calculation is re-executed if a later model edit changed the actual output file',async()=>{
  const previous=globalThis.AcademyTutorProvider;let round=0,runs=0;
  globalThis.AcademyTutorProvider={requestJSON:async()=>{
    round++;
    if(round===1)return reply([file('script','print("output")')],[call('first','python.run',{scriptArtifactId:'script',inputIds:[],packages:[]})]);
    if(round===2)return reply([file('output','model altered this output','output.csv')],[call('again','python.run',{scriptArtifactId:'script',inputIds:[],packages:[]})]);
    return reply();
  }};
  try{const final=await Agent.run({}, {record:P.create(),message:'结果文件变了应重新核对。'}, {executeTool:async()=>{runs++;return {status:'ok',artifacts:[file('output','actual executor output','output.csv')]};}});assert.equal(runs,2);assert.equal(final.artifacts.find(item=>item.id==='output').content,'actual executor output');}
  finally{globalThis.AcademyTutorProvider=previous;}
});

test('HTTP continuation uses executor state after tool success while retaining the full original learner request only once in formal chat',async()=>{
  const previous=globalThis.AcademyTutorProvider,requests=[],snapshots=[];let executed=0;
  const prefix='请按完整原始要求读取、计算并核对结果，保留零值和未知：',suffix='最后这条要求也必须保留。';
  const message=prefix+'学'.repeat(1200-prefix.length-suffix.length)+suffix;
  assert.equal(message.length,1200);
  const previousMessage={role:'user',source:'learner',text:'之前确认的需求。',at:'2026-12-04T00:00:00.000Z'};
  const initial=P.setChat(P.create('excel-analysis'),{messages:[previousMessage]});
  const returnedOutputs=[{id:'report-output',name:'report.md',mime:'text/markdown',size:50,sha256:'b'.repeat(64)},...Array.from({length:5},(_,index)=>({id:'output-'+index,name:'very-long-file-'+index+'-'+('name'.repeat(40))+'.csv',mime:'text/csv',size:100,sha256:'c'.repeat(64)}))];
  const json=value=>Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(value)}}]});
  globalThis.AcademyTutorProvider=Provider;
  try{
    const final=await Agent.run({baseUrl:'https://continuation-fixture.test/v1',model:'fixture'}, {record:initial,message}, {
      onRecord:record=>{snapshots.push(clone(record));},
      fetch:async(_url,init)=>{
        const request=JSON.parse(init.body);requests.push(request);
        if(requests.length===1)return json(reply([file('analysis','print("executor fixture")','analysis.py')],[call('run-analysis','python.run',{scriptArtifactId:'analysis',inputIds:[],packages:[]})]));
        return json(reply([],[],'执行器确已返回计算结果125.5；业务是否符合预期仍按实际核对项判断。'));
      },
      executeTool:async()=>{executed++;return {status:'ok',data:{executionStatus:'ok',script:{id:'analysis',path:'analysis.py',revision:1},actualTotal:125.5,outputs:returnedOutputs},stdout:'ARBITRARY_EXECUTOR_STDOUT actual_total=125.5',outputs:returnedOutputs};}
    });
    assert.equal(executed,1);assert.equal(requests.length,2,'one successful tool result needs one subsequent model decision');
    assert.equal(requests[0].messages.at(-1).content,message,'the first HTTP request still ends with the exact original requirement');assert.equal(requests[0].messages.filter(item=>item.content===message).length,1);
    const request=requests[1],last=request.messages.at(-1),original=request.messages.at(-3),decision=request.messages.at(-2);
    assert.equal(decision.role,'assistant');const plan=JSON.parse(decision.content);assert.equal(plan.toolCalls[0].name,'python.run');assert.equal(plan.toolCalls[0].scriptArtifactId,'analysis');assert.match(last.content,/availableTools/);assert.match(last.content,/不需要学员再启用/);assert.equal(original.role,'user');assert.equal(original.content,message,'all 1200 characters remain intact in temporary HTTP history');
    assert.equal(last.role,'user');assert.notEqual(last.content,message);assert.match(last.content,/第\s*2\s*轮/);assert.match(last.content,/ok/);assert.match(last.content,/report\.md/);assert.match(last.content,/(?:revision|版本|修订)[^\d]{0,5}1/i);
    assert.ok(last.content.length<=800,'the product continuation fits its own bound without using the learner message budget');assert.match(last.content,/继续|收束/);assert.match(last.content,/成功/);assert.doesNotMatch(last.content,/ARBITRARY_EXECUTOR_STDOUT/);
    assert.equal(request.messages.filter(item=>item.role==='user'&&item.content===message).length,1);
    const job=parseJob(request.messages[0].content),receipt=job.toolResults.at(-1);
    assert.equal(receipt.callId,'run-analysis');assert.equal(receipt.status,'ok');assert.equal(receipt.data.script.revision,1);assert.equal(receipt.data.actualTotal,125.5);assert.match(receipt.stdout,/ARBITRARY_EXECUTOR_STDOUT/,'actual executor evidence remains in system rather than being replaced by a fabricated summary');
    assert.equal(final.chat.messages.filter(item=>item.role==='user'&&item.text===message).length,1);assert.equal(final.chat.messages.filter(item=>item.source==='model').length,1);assert.equal(final.chat.messages[0].text,previousMessage.text);assert.equal(final.chat.outbox,'');
    for(const snapshot of snapshots)assert.equal(snapshot.chat.messages.some(item=>/第\s*2\s*轮/.test(item.text)),false,'internal continuation instructions never become formal learner messages');
  }finally{globalThis.AcademyTutorProvider=previous;}
});

test('a malformed final model message is repaired after a successful tool without executing that tool again',async()=>{
  const previous=globalThis.AcademyTutorProvider;let network=0,executed=0;
  globalThis.AcademyTutorProvider=Provider;
  const json=value=>Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(value)}}]});
  const natural='已读取工作表：4行，已知金额125.5，未知1。这是实际工具结果，不需要再次读取。';
  try{
    const final=await Agent.run({baseUrl:'https://model-fixture.test/v1',model:'fixture'},{record:P.create(),message:'先实际读取再总结。',assets:[{id:'xlsx',name:'fixture.xlsx',size:10,sha256:'a'.repeat(64)}]},{
      fetch:async(_url,init)=>{network++;const request=JSON.parse(init.body);if(network===1)return json(reply([],[call('inspect','excel.inspect',{assetId:'xlsx'})]));if(network===2){assert.match(request.messages[0].content,/125.5/);return Response.json({choices:[{finish_reason:'stop',message:{content:natural}}]});}assert.equal(network,3);assert.equal(request.stream,false);assert.equal(request.messages.at(-2).content,natural);assert.match(request.messages.at(-1).content,/不要重新规划或提出新工具操作/);return json(reply([],[],'实际读取4行，金额125.5，未知1；没有重复执行。'));},
      executeTool:async()=>{executed++;return {status:'ok',data:{rows:4,total:'125.5',unknown:1}};}
    });
    assert.equal(executed,1);assert.equal(network,3);assert.equal(final.chat.outbox,'');assert.equal(final.chat.messages.filter(item=>item.role==='user').length,1);assert.match(final.chat.messages.at(-1).text,/没有重复执行/);
  }finally{globalThis.AcademyTutorProvider=previous;}
});

test('an explicit retry can reuse the previous successful executor results without a cross-turn execution cache',async()=>{
  const previous=globalThis.AcademyTutorProvider;let executed=0;
  const priorResults=Array.from({length:8},(_,index)=>({turnId:'earlier-turn',callId:'earlier-'+index,name:'excel.inspect',status:'ok',data:{rows:4,total:'125.5',unknown:1}}));
  globalThis.AcademyTutorProvider={requestJSON:async(_config,input)=>{const job=parseJob(input.system);assert.equal(job.toolResults.length,6);assert.equal(job.toolResults[0].callId,'earlier-2');assert.equal(job.toolResults.at(-1).data.total,'125.5');return reply([],[],'依据已保留的实际结果总结，未声称前轮完全没有执行。');}};
  try{const final=await Agent.run({}, {record:P.create(),message:'继续刚才失败的总结。',toolResults:priorResults},{executeTool:async()=>{executed++;return {status:'ok'};}});assert.equal(executed,0);assert.match(final.chat.messages.at(-1).text,/已保留的实际结果/);assert.equal(priorResults.length,8);}
  finally{globalThis.AcademyTutorProvider=previous;}
});

test('analysis final focus prefers the actual current report over a script without changing the model summary',async()=>{
  const prior=globalThis.AcademyTutorProvider;
  const report=file('tool-report','# 实际计算报告\n合计125.5，未知1。','results/report.md'),cleaned=file('tool-cleaned','id,amount\n0001,100\n0002,0\n0003,\n0004,25.5\n','results/cleaned.csv');
  const finalText='已实际读取订单并执行脚本，报告与清理CSV已生成；合计125.5，未知1。尚未用下载包复跑。';
  try{
    for(const projectId of ['excel-analysis','monthly-review']){
      let round=0;
      globalThis.AcademyTutorProvider={requestJSON:async(_config,input)=>{
        round++;
        if(round===1)return reply([file('analysis','print("actual executor fixture")','analysis.py')],[call('run','python.run',{scriptArtifactId:'analysis',inputIds:[],packages:[]})]);
        const job=parseJob(input.system),run=job.latestReceiptFacts.find(item=>item.name==='python.run');assert.equal(run.script.current,true);assert.equal(run.executionStatus,'ok');assert.ok(run.registeredFiles.some(item=>item.path==='results/report.md'));return {...reply([],[],finalText),focus:'analysis'};
      }};
      const completed=await Agent.run({}, {record:P.create(projectId),message:'分析这些资料并给报告。'},{executeTool:async()=>({status:'ok',data:{executionStatus:'ok',script:{id:'analysis',path:'analysis.py',revision:1},outputs:[{id:'binary-report',name:'report.md',mime:'text/markdown',size:50,sha256:'c'.repeat(64)}]},stdout:'known_total=125.5 unknown=1',artifacts:[report,cleaned]})});
      assert.equal(completed.selectedArtifactId,'tool-report');assert.equal(completed.chat.messages.at(-1).text,finalText,'selection does not fabricate or rewrite the final summary');assert.equal(completed.artifacts.find(item=>item.id==='analysis').content,'print("actual executor fixture")');assert.equal(completed.delivery,null);
    }
    const seeded=P.applyArtifacts(P.create('excel-analysis'),[file('analysis','print(1)','analysis.py'),report,cleaned,{id:'followup',kind:'note',title:'需要本人决定的事项',content:'先确认下一轮业务范围。',path:''}],{source:'learner'});
    const receipts=[{name:'python.run',callId:'earlier-run',status:'ok',data:{executionStatus:'ok',script:{id:'analysis',path:'analysis.py',revision:1}},artifactRefs:[{id:'tool-report',path:'results/report.md',revision:1}]}];
    globalThis.AcademyTutorProvider={requestJSON:async()=>({...reply([],[],finalText),focus:'analysis'})};
    const source=await Agent.run({}, {record:seeded,message:'请给我看分析脚本源码。',toolResults:receipts});assert.equal(source.selectedArtifactId,'analysis','explicit source requests are respected');
    const notSource=await Agent.run({}, {record:seeded,message:'不要给我源码，显示分析结果。',toolResults:receipts});assert.equal(notSource.selectedArtifactId,'tool-report');
    globalThis.AcademyTutorProvider={requestJSON:async()=>({...reply([],[],finalText),focus:'followup'})};
    const chosen=await Agent.run({}, {record:seeded,message:'先给需要我决定的范围说明。',toolResults:receipts});assert.equal(chosen.selectedArtifactId,'followup','an intentionally chosen non-technical artifact is not blindly replaced');
    const changedReport=P.upsert(seeded,{...report,content:'# 本人后来改的报告，还没重跑验证。'});
    globalThis.AcademyTutorProvider={requestJSON:async()=>({...reply([],[],finalText),focus:'analysis'})};
    const stale=await Agent.run({}, {record:changedReport,message:'继续说明当前状态。',toolResults:receipts});assert.equal(stale.selectedArtifactId,'analysis','an out-of-date report receipt cannot auto-focus a later report version');
  }finally{globalThis.AcademyTutorProvider=prior;}
});
test('formatting a pending coach operation preserves its tool call and executes it once before the final summary',async()=>{const previous=globalThis.AcademyTutorProvider,requests=[];let executed=0;globalThis.AcademyTutorProvider=Provider;const json=content=>Response.json({choices:[{finish_reason:'stop',message:{content}}]});try{const result=await Agent.run({baseUrl:'https://format-pending-fixture.test/v1',model:'fixture'}, {record:P.create('excel-analysis'),message:'请运行脚本并据实际结果给报告。'}, {availableTools:['python.run'],fetch:async(_url,init)=>{const body=JSON.parse(init.body);requests.push(body);if(requests.length===1)return json('我会运行脚本，并根据实际结果总结。');if(requests.length===2){assert.match(body.messages.at(-1).content,/工具尚未执行/);assert.match(body.messages.at(-1).content,/保留对应待执行toolCalls/);return json(JSON.stringify(reply([file('script','print("real executor fixture")','analysis.py')],[call('pending-run','python.run',{scriptArtifactId:'script',inputIds:[],packages:[]})])));}return json(JSON.stringify(reply([],[],'实际执行器已返回125.50，结果文件已保存。')));},executeTool:async()=>{executed++;return {status:'ok',data:{executionStatus:'ok',script:{id:'script',path:'analysis.py',revision:1},total:'125.50'},artifacts:[file('report','# 实际结果125.50','results/report.md')]};}});assert.equal(executed,1);assert.equal(requests.length,3);assert.match(result.chat.messages.at(-1).text,/执行器已返回/);assert.equal(result.chat.messages.filter(item=>item.role==='user').length,1);}finally{globalThis.AcademyTutorProvider=previous;}});
