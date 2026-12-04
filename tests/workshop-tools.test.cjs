const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {webcrypto,createHash}=require('node:crypto');
if(!globalThis.crypto?.subtle)Object.defineProperty(globalThis,'crypto',{value:webcrypto,configurable:true});
const A=require('../workshop-assets.js'),P=require('../workshop-project.js'),T=require('../workshop-tools.js');
let IDBFactory;try{({IDBFactory}=require('fake-indexeddb'));}catch{if(process.env.QICHENG_TEST_DEPS_ROOT)({IDBFactory}=require(path.join(process.env.QICHENG_TEST_DEPS_ROOT,'node_modules/fake-indexeddb')));}
const idbTest=(name,fn)=>test(name,{skip:!IDBFactory},fn),encode=value=>new TextEncoder().encode(value).buffer,decode=bytes=>new TextDecoder().decode(bytes),sha=bytes=>createHash('sha256').update(new Uint8Array(bytes)).digest('hex');
const file=(id,path,content)=>({id,kind:'file',title:path,path,content});
let counter=0;
function asset(name,content,{role='output',runId='',generatedPath,projectId='excel-analysis',id='asset-test-'+(++counter),createdAt='2026-12-04T00:00:00.000Z'}={}){
 const bytes=typeof content==='string'?encode(content):content,mime={csv:'text/csv',md:'text/markdown',png:'image/png',json:'application/json',py:'text/x-python'}[name.split('.').at(-1)];
 return {id,projectId,name,mime,size:bytes.byteLength,sha256:sha(bytes),role,runId,createdAt,bytes,metadata:generatedPath?{generatedPath}:{}};
}
function receipt(runId,outputs,{status='ok',startedAt='2026-12-04T00:00:00.000Z',script,inputRefs=[]}={}){
 const refs=outputs.map(item=>({id:item.id,name:item.name,mime:item.mime,size:item.size,sha256:item.sha256,...(item.metadata.generatedPath?{generatedPath:item.metadata.generatedPath,metadata:item.metadata}:{})}));
 return asset('execution-'+runId+'.json',JSON.stringify({callId:runId,name:'python.run',status,startedAt,inputRefs,data:{runId,executionStatus:status,script},outputs:refs}),{runId:'call-'+runId});
}
function unpack(files){return Object.fromEntries(files.map(item=>[item.name,item.bytes]));}

test('delivery package restores latest successful report and nested PNG names, preserving inputs and older runs',()=>{
 let record=P.applyArtifacts(P.create('excel-analysis'),[file('analysis','analysis.py','print("v1")'),file('readme','README.md','Read input/orders.csv'),file('tool-old','results/report-old.md','# Older text preview')],{source:'model'});
 record=P.checkpoint(record,'earlier version');record=P.upsert(record,file('analysis','analysis.py','print("v2")'),{source:'model'});
 const input=asset('orders.csv','id,amount\n0001,0.10\n',{role:'input'}),oldReport=asset('report.md','# Old\n',{runId:'run-old',generatedPath:'report.md'}),oldPNG=asset('chart.png',Uint8Array.of(137,80,78,71,0).buffer,{runId:'run-old',generatedPath:'figures/chart.png'});
 const currentReport=asset('report-v2.md','# Latest\n\n![Chart](figures/chart.png)\n',{runId:'run-new',generatedPath:'report.md'}),currentPNG=asset('chart-v2.png',Uint8Array.of(137,80,78,71,1).buffer,{runId:'run-new',generatedPath:'figures/chart.png'}),stray=asset('report-v3.md','# Not a successful run\n',{runId:'run-failed',generatedPath:'report.md'});
 const script={id:'analysis',path:'analysis.py',revision:2,sha256:sha(encode('print("v2")'))},oldReceipt=receipt('run-old',[oldReport,oldPNG]),latestReceipt=receipt('run-new',[currentReport,currentPNG],{startedAt:'2026-12-04T01:00:00.000Z',script}),failedReceipt=receipt('run-failed',[stray],{status:'error',startedAt:'2026-12-04T02:00:00.000Z'});
 const files=T.packageFiles(record,[stray,input,failedReceipt,oldPNG,currentReport,oldReceipt,currentPNG,latestReceipt,oldReport]),contents=unpack(files),manifest=JSON.parse(decode(contents['manifest.json']));
 assert.equal(decode(contents['results/report.md']),'# Latest\n\n![Chart](figures/chart.png)\n');assert.deepEqual(new Uint8Array(contents['results/figures/chart.png']),new Uint8Array(currentPNG.bytes));assert.equal(contents['results/report-v2.md'],undefined);assert.equal(contents['results/chart-v2.png'],undefined);
 assert.deepEqual(new Uint8Array(contents['input/orders.csv']),new Uint8Array(input.bytes));assert.equal(decode(contents['analysis.py']),'print("v2")');assert.ok(files.some(item=>item.name.startsWith('history/outputs/')&&decode(item.bytes)==='# Old\n'));assert.ok(files.some(item=>item.name.startsWith('history/outputs/')&&decode(item.bytes).includes('Not a successful run')));assert.ok(files.some(item=>item.name.startsWith('history/artifacts/')&&decode(item.bytes)==='# Older text preview'));assert.ok(files.some(item=>item.name.startsWith('history/versions/')&&decode(item.bytes)==='print("v1")'));
 assert.equal(files.filter(item=>item.name.startsWith('evidence/')).length,3);assert.equal(manifest.latestSuccessfulRun.runId,'run-new');assert.equal(manifest.latestSuccessfulRun.script.sha256,script.sha256);assert.ok(manifest.files.every(item=>item.id&&item.sha256===sha(contents[item.path])&&item.version));
 assert.match(decode(contents['START-HERE.md']),/results\/report\.md/);assert.match(decode(contents['START-HERE.md']),/不代表用户已经验收/);assert.equal(A.zip(files).slice(0,2).toString(),'80,75');
});

test('mismatched receipt hashes refuse all current projection rather than selecting an older run',()=>{
 const old=asset('report.md','# Old',{runId:'old',generatedPath:'report.md'}),latest=asset('report-v2.md','# New',{runId:'new',generatedPath:'report.md'}),badReceipt=receipt('new',[{...latest,sha256:'0'.repeat(64)}],{startedAt:'2026-12-04T01:00:00.000Z'});
 const contents=unpack(T.packageFiles(P.create('excel-analysis'),[old,receipt('old',[old]),latest,badReceipt])),manifest=JSON.parse(decode(contents['manifest.json']));
 assert.equal(contents['results/report.md'],undefined);assert.equal(manifest.latestSuccessfulRun.runId,'new');assert.equal(manifest.latestSuccessfulRun.projected,false);assert.match(decode(contents['START-HERE.md']),/哈希不一致/);assert.equal(manifest.files.filter(item=>item.source==='asset').length,4);
});

test('legacy receipts keep stored -v2 names and explicitly explain the missing generatedPath',()=>{
 const old=asset('report-v2.md','# Legacy report',{runId:'legacy'}),contents=unpack(T.packageFiles(P.create('excel-analysis'),[old,receipt('legacy',[old])]));
 assert.equal(contents['results/report.md'],undefined);assert.ok(Object.keys(contents).some(name=>/^history\/outputs\/\d+\/report-v2\.md$/.test(name)));assert.match(decode(contents['START-HERE.md']),/不猜测去掉 -v2/);
});

test('package checks actual bytes, project boundaries, run ownership and malformed receipts',()=>{
 const record=P.create('excel-analysis'),source=asset('report.md','# Original',{runId:'one',generatedPath:'report.md'});
 const changed={...source,bytes:encode('# Mutated!'),size:10};assert.throws(()=>T.packageFiles(record,[changed]),/校验不一致/);
 assert.throws(()=>T.packageFiles(record,[{...source,projectId:'monthly-review'}]),/其他项目/);
 const wrongRun=receipt('different',[source]),invalid=asset('execution-invalid.json','not JSON',{runId:'call-invalid'}),files=T.packageFiles(record,[source,wrongRun,invalid]);assert.ok(files.some(item=>item.name==='evidence/execution-invalid.json'));assert.equal(files.some(item=>item.name==='results/report.md'),false);assert.match(decode(unpack(files)['START-HERE.md']),/运行归属不一致/);
});

test('author paths colliding with generated guide are preserved in an explicit conflict backup',()=>{
 const record=P.applyArtifacts(P.create('excel-analysis'),[file('authored-guide','START-HERE.md','My guide'),file('nested','folder/data.csv','id\n0001\n')],{source:'learner'}),files=T.packageFiles(record,[]),contents=unpack(files);
 assert.equal(decode(contents['folder/data.csv']),'id\n0001\n');assert.ok(files.some(item=>item.name.startsWith('history/path-conflicts/')&&decode(item.bytes)==='My guide'));assert.match(decode(contents['START-HERE.md']),/路径冲突/);assert.doesNotThrow(()=>A.zip(files));
});

idbTest('Python byte outputs and receipt commit atomically with generatedPath, script SHA and all actual input refs',async()=>{
 const store=A.createStore(new IDBFactory()),input=await store.put('excel-analysis',{name:'orders.csv',bytes:encode('id,amount\n0001,0.10\n')});
 const record=P.applyArtifacts(P.create('excel-analysis'),[file('script','analysis.py','print("真实 UTF8 脚本")'),file('definitions','definitions.md','有效订单排除取消；空白为未知。'),file('collision','orders.csv','SHOULD NOT REPLACE ACTUAL INPUT'),file('nested','notes/nested.md','not automatically injected')],{source:'model'});
 let request;const tools=T.create({store,python:{run:async value=>{request=value;return {status:'ok',runId:'run-one',runtimeVersion:'test-fixture',files:[{name:'report.md',bytes:encode('# Report\n![Chart](figures/chart.png)')},{name:'figures/chart.png',bytes:Uint8Array.of(137,80,78,71).buffer}],stdout:'fixture',stderr:''};}}});
 const result=await tools.execute({call:{id:'one',name:'python.run',arguments:JSON.stringify({scriptArtifactId:'script',inputIds:[input.id]})},record});
 assert.equal(result.status,'ok');assert.deepEqual(request.inputs.map(item=>item.name),['orders.csv','definitions.md']);assert.equal(result.data.script.sha256,sha(encode(record.artifacts.find(item=>item.id==='script').content)));assert.equal(result.inputRefs.length,2);assert.equal(result.inputRefs[0].source,'asset');assert.equal(result.inputRefs[1].source,'artifact');assert.equal(result.inputRefs[1].id,'definitions');assert.equal(result.inputRefs[1].sha256,sha(request.inputs[1].bytes));assert.equal(result.inputRefs[1].runtimePath,'/input/definitions.md');assert.equal(result.data.outputs.find(item=>item.name==='chart.png').generatedPath,'figures/chart.png');
 const saved=await store.list('excel-analysis'),receiptAsset=saved.find(item=>item.name==='execution-one.json'),evidence=JSON.parse(decode(receiptAsset.bytes));assert.equal(saved.length,4);assert.deepEqual(evidence.inputRefs,result.inputRefs);assert.equal(evidence.data.script.sha256,result.data.script.sha256);assert.equal(evidence.outputs.find(item=>item.name==='chart.png').metadata.generatedPath,'figures/chart.png');assert.equal(JSON.stringify(evidence).includes('SHOULD NOT'),false);assert.equal(saved.find(item=>item.name==='chart.png').metadata.generatedPath,'figures/chart.png');
 assert.ok(T.packageFiles(record,saved).some(item=>item.name==='results/figures/chart.png'));
});

idbTest('quota failure cannot leave early Python outputs without a receipt',async()=>{
 const store=A.createStore(new IDBFactory()),existing=[];for(let i=0;i<99;i++)existing.push(asset('existing-'+i+'.csv','x',{role:'input',id:'asset-existing-'+i}));await store.replaceBundle(existing);
 const record=P.applyArtifacts(P.create('excel-analysis'),[file('script','analysis.py','print("fixture")')],{source:'model'}),tools=T.create({store,python:{run:async()=>({status:'ok',runId:'quota-run',files:[{name:'first.csv',bytes:encode('first')},{name:'second.csv',bytes:encode('second')}],stdout:'',stderr:''})}});
 const result=await tools.execute({call:{id:'quota',name:'python.run',arguments:JSON.stringify({scriptArtifactId:'script',inputIds:[]})},record});assert.equal(result.status,'error');assert.deepEqual(result.outputs,[]);assert.equal((await store.list()).length,99);assert.equal((await store.list()).some(item=>item.runId==='quota-run'),false);
});

idbTest('returned Python errors retain one failed receipt and never save partial runtime files',async()=>{
 const store=A.createStore(new IDBFactory()),record=P.applyArtifacts(P.create('excel-analysis'),[file('script','analysis.py','raise ValueError("bad")')],{source:'model'}),tools=T.create({store,python:{run:async()=>({status:'error',runId:'error-run',files:[{name:'partial.csv',bytes:encode('partial')}],stdout:'started',stderr:'ValueError: bad'})}});
 const result=await tools.execute({call:{id:'failure',name:'python.run',arguments:JSON.stringify({scriptArtifactId:'script',inputIds:[]})},record}),saved=await store.list();assert.equal(result.status,'error');assert.equal(saved.length,1);assert.equal(saved[0].name,'execution-failure.json');const evidence=JSON.parse(decode(saved[0].bytes));assert.equal(evidence.status,'error');assert.equal(evidence.data.script.sha256,sha(encode('raise ValueError("bad")')));assert.deepEqual(evidence.outputs,[]);
});

idbTest('identical text in different generated paths retains separate asset and artifact identities',async()=>{
 const store=A.createStore(new IDBFactory()),record=P.applyArtifacts(P.create('excel-analysis'),[file('script','analysis.py','print("fixture")')],{source:'model'}),tools=T.create({store,python:{run:async()=>({status:'ok',runId:'same-bytes',files:[{name:'a/report.md',bytes:encode('# Identical')},{name:'b/report.md',bytes:encode('# Identical')}],stdout:'',stderr:''})}});
 const result=await tools.execute({call:{id:'same-text',name:'python.run',arguments:JSON.stringify({scriptArtifactId:'script',inputIds:[]})},record});assert.equal(result.status,'ok');assert.equal(result.artifacts.length,2);assert.notEqual(result.artifacts[0].id,result.artifacts[1].id);assert.doesNotThrow(()=>P.applyArtifacts(record,result.artifacts,{source:'model'}));
 const packageContents=unpack(T.packageFiles(record,await store.list()));assert.equal(decode(packageContents['results/a/report.md']),'# Identical');assert.equal(decode(packageContents['results/b/report.md']),'# Identical');
});
test('a website package leads with its actual HTML entry and does not require a Python run',()=>{const record=P.applyArtifacts(P.create('personal-site'),[file('web-entry','index.html','<h1>My page</h1>')],{source:'learner'}),contents=unpack(T.packageFiles(record,[])),guide=decode(contents['START-HERE.md']);assert.match(guide,/网页入口：\[index\.html\]/);assert.doesNotMatch(guide,/没有可核实的成功 Python|需要 Python/);assert.equal(decode(contents['index.html']),'<h1>My page</h1>');});
idbTest('the selected version of a prior output is mounted under its original name and duplicate versions are rejected',async()=>{const store=A.createStore(new IDBFactory()),first=await store.put('excel-analysis',{name:'reconciliation.json',bytes:encode('{"net":160}'),role:'output',runId:'one',metadata:{generatedPath:'reconciliation.json'}}),second=await store.put('excel-analysis',{name:'reconciliation.json',bytes:encode('{"net":193}'),role:'output',runId:'two',metadata:{generatedPath:'reconciliation.json'}}),record=P.applyArtifacts(P.create('excel-analysis'),[file('script','report.py','print("fixture")')],{source:'model'});assert.equal(second.name,'reconciliation-v2.json');let calls=0;const tools=T.create({store,python:{run:async request=>{calls++;assert.equal(request.inputs[0].name,'reconciliation.json');assert.equal(decode(request.inputs[0].bytes),'{"net":193}');return {status:'ok',runId:'report',files:[],stdout:'193',stderr:''};}}});const args=inputIds=>({id:'use-version-'+inputIds.length,name:'python.run',arguments:JSON.stringify({scriptArtifactId:'script',inputIds})}),result=await tools.execute({call:args([second.id]),record});assert.equal(result.status,'ok');assert.equal(result.inputRefs[0].name,'reconciliation-v2.json');assert.equal(result.inputRefs[0].runtimePath,'/input/reconciliation.json');assert.equal(result.inputRefs[0].sha256,second.sha256);const duplicate=await tools.execute({call:args([first.id,second.id]),record});assert.equal(duplicate.status,'error');assert.match(duplicate.error.message,/多个版本/);assert.equal(calls,1);});
