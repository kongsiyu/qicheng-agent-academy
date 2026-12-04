/* Optional IDB regressions: set QICHENG_TEST_DEPS_ROOT to the jsdom/fake-indexeddb bundle. */
const assert=require('node:assert/strict');
const {test}=require('node:test');
const path=require('node:path');
const fs=require('node:fs');
const {webcrypto}=require('node:crypto');
if(!globalThis.crypto?.subtle)Object.defineProperty(globalThis,'crypto',{value:webcrypto,configurable:true});
const A=require('../workshop-assets.js'),W=require('../course-works.js'),L=require('../course-library.js');
let IDBFactory;
try{({IDBFactory}=require('fake-indexeddb'));}catch{if(process.env.QICHENG_TEST_DEPS_ROOT)({IDBFactory}=require(path.join(process.env.QICHENG_TEST_DEPS_ROOT,'node_modules/fake-indexeddb')));}
const idbTest=(name,fn)=>test(name,{skip:!IDBFactory},fn);
const encoder=new TextEncoder(),decode=bytes=>new TextDecoder().decode(bytes);
const content=value=>encoder.encode(value).buffer;
const courses=[{slug:'image-edit-brief'}];
const work=(id='work-old')=>({id,slug:'image-edit-brief',title:'课程作品 '+id,text:'本人保存的课程作品正文，不是工具输出。',note:'实际核查待确认。',createdAt:'2026-12-04T00:00:00.000Z',file:null});
async function record(id='asset-fixture',projectId='excel-analysis',name='orders.csv',text='order_id,amount\n0001,0.10\n'){
 const bytes=content(text);return {id,projectId,name,mime:'text/csv',size:bytes.byteLength,sha256:await A.hash(bytes),role:'input',createdAt:'2026-12-04T00:00:00.000Z',runId:'',bytes};
}
function localStore(){const data=new Map([['learning','old learning'],['project','old project']]);return {data,getItem:key=>data.has(key)?data.get(key):null,setItem:(key,value)=>data.set(key,value),removeItem:key=>data.delete(key)};}

test('asset SHA and portable backups preserve exact selected bytes while manifests omit raw content',async()=>{
 assert.equal(await A.hash(content('abc')),'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
 const original=await record(),portable=await A.portable([original]),restored=await A.restorePortable(JSON.parse(JSON.stringify(portable)));
 assert.equal(restored.length,1);assert.deepEqual(new Uint8Array(restored[0].bytes),new Uint8Array(original.bytes));assert.equal(restored[0].sha256,original.sha256);
 const summary=A.manifest(original);assert.equal(own(summary,'bytes'),false);assert.equal(own(summary,'base64'),false);assert.equal(JSON.stringify(summary).includes('0001'),false);
 const normalized=A.normalize(original);new Uint8Array(original.bytes)[0]=0;assert.equal(decode(normalized.bytes).startsWith('order_id'),true,'normalized bytes are a defensive copy');
});
const own=(value,key)=>Object.prototype.hasOwnProperty.call(value,key);

test('corrupt base64, hashes, identity and size cannot pass the asset restore boundary',async()=>{
 const portable=await A.portable([await record()]);
 const mutations=[item=>item.sha256='0'.repeat(64),item=>item.base64=item.base64.replace(/[A-Za-z]/,'!'),item=>item.size++,item=>item.projectId='unknown',item=>item.name='../orders.csv',item=>item.mime='text/html',item=>item.unexpected=true,item=>{const bytes=content('different valid content');item.base64=Buffer.from(bytes).toString('base64');item.size=bytes.byteLength;}];
 for(const mutate of mutations){const raw=JSON.parse(JSON.stringify(portable));mutate(raw[0]);await assert.rejects(()=>A.restorePortable(raw));}
 await assert.rejects(()=>A.restorePortable([portable[0],portable[0]]));
});

idbTest('assets and preexisting course works share database v2 without losing a v1 work record',async()=>{
 const db=new IDBFactory();
 await new Promise((resolve,reject)=>{const request=db.open('qicheng.course-works.v1',1);request.onupgradeneeded=()=>request.result.createObjectStore('works',{keyPath:'id'});request.onerror=()=>reject(request.error);request.onsuccess=()=>{const tx=request.result.transaction('works','readwrite');tx.objectStore('works').put(work());tx.oncomplete=()=>{request.result.close();resolve();};tx.onabort=()=>reject(tx.error);};});
 const assets=A.createStore(db),works=W.createStore(courses,db);const saved=await assets.put('excel-analysis',{name:'orders.csv',bytes:content('id,amount\n0001,0.10\n')});
 assert.equal(saved.projectId,'excel-analysis');assert.deepEqual(await works.list(),[work()]);assert.equal((await assets.list('excel-analysis')).length,1);
 await works.save(work('work-next'));assert.equal((await assets.list('excel-analysis')).length,1);assert.equal((await works.list()).length,2);
});

idbTest('project file reads, removals and same-name versions remain isolated across projects',async()=>{
 const store=A.createStore(new IDBFactory());
 const source=content('id\n0001\n'),first=await store.put('excel-analysis',{name:'orders.csv',bytes:source});new Uint8Array(source)[0]=0;
 const repeated=await store.put('excel-analysis',{name:'orders.csv',bytes:content('id\n0001\n')});assert.equal(repeated.id,first.id,'identical input uploads are idempotent');
 const other=await store.put('monthly-review',{name:'orders.csv',bytes:content('id\n0001\n')});assert.notEqual(other.id,first.id);assert.equal(other.name,'orders.csv');
 const changed=await store.put('excel-analysis',{name:'orders.csv',bytes:content('id\n0002\n')});assert.equal(changed.name,'orders-v2.csv');
 assert.equal(decode((await store.read('excel-analysis',first.id)).bytes),'id\n0001\n');
 await assert.rejects(()=>store.read('monthly-review',first.id));await assert.rejects(()=>store.remove('monthly-review',first.id));assert.equal((await store.list('excel-analysis')).length,2);
 await store.remove('excel-analysis',changed.id);assert.equal((await store.list('monthly-review')).length,1);
 const out1=await store.put('excel-analysis',{name:'report.md',bytes:content('# First\n'),role:'output',runId:'python-run-1'}),out2=await store.put('excel-analysis',{name:'report.md',bytes:content('# Second\n'),role:'output',runId:'python-run-2'});
 assert.equal(out1.name,'report.md');assert.equal(out2.name,'report-v2.md');assert.equal(out2.runId,'python-run-2');
 const identicalNewRun=await store.put('excel-analysis',{name:'report.md',bytes:content('# First\n'),role:'output',runId:'python-run-3'});
 assert.notEqual(identicalNewRun.id,out1.id);assert.equal(identicalNewRun.name,'report-v3.md');assert.equal(identicalNewRun.runId,'python-run-3','matching bytes from a new actual run retain that run provenance');
});

idbTest('successful replaceBundle commits assets, course works and learning storage together',async()=>{
 const db=new IDBFactory(),assets=A.createStore(db),works=W.createStore(courses,db),storage=localStore();
 await assets.put('excel-analysis',{name:'old.csv',bytes:content('old')});await works.save(work());
 const replacement=await record('asset-new','monthly-review','new.csv','new');
 let before;
 await assets.replaceBundle([replacement],{works:[work('work-new')],effect:()=>{before=[...storage.data];L.replaceStorage(storage,[['learning','new learning'],['project','new project']]);},rollback:()=>L.replaceStorage(storage,before)});
 assert.equal((await assets.list()).length,1);assert.equal((await assets.list())[0].id,'asset-new');assert.deepEqual(await works.list(),[work('work-new')]);assert.equal(storage.getItem('learning'),'new learning');assert.equal(storage.getItem('project'),'new project');
});

idbTest('a localStorage quota rejection aborts both IDB stores and preserves concurrent asset/work saves',async()=>{
 const db=new IDBFactory(),assets=A.createStore(db),works=W.createStore(courses,db),storage=localStore();
 const old=await assets.put('excel-analysis',{name:'old.csv',bytes:content('old')});await works.save(work());
 const replacement=await record('asset-replacement','monthly-review','replacement.csv','replacement');
 const write=storage.setItem;let blocked=false;
 storage.setItem=(key,value)=>{if(value==='new project'&&!blocked){blocked=true;throw Error('quota');}write(key,value);};
 let previous;
 const replacing=assets.replaceBundle([replacement],{works:[work('work-replacement')],effect:()=>{previous=[...storage.data];L.replaceStorage(storage,[['learning','new learning'],['project','new project']]);},rollback:()=>L.replaceStorage(storage,previous)});
 const rejected=assert.rejects(replacing,/quota/);
 const assetSave=assets.put('excel-analysis',{name:'concurrent.csv',bytes:content('concurrent')});
 const workSave=works.save(work('work-concurrent'));
 await rejected;const concurrent=await assetSave;await workSave;
 assert.deepEqual((await assets.list()).map(item=>item.id).sort(),[old.id,concurrent.id].sort());assert.deepEqual((await works.list()).map(item=>item.id).sort(),['work-concurrent','work-old']);
 assert.equal(storage.getItem('learning'),'old learning');assert.equal(storage.getItem('project'),'old project');
});

idbTest('an abort after the synchronous side effect rolls localStorage back as well as blob stores',async()=>{
 const db=new IDBFactory(),assets=A.createStore(db),works=W.createStore(courses,db),storage=localStore();
 const old=await assets.put('excel-analysis',{name:'before.csv',bytes:content('before')});await works.save(work());
 const originalTransaction=db.open.bind(db);let captured;
 // Wrap this factory's connection transaction just for the fault-injection
 // fixture; the effect succeeds, then a simulated late IDB failure aborts it.
 const injected={open(...args){const request=originalTransaction(...args);request.addEventListener('success',()=>{const connection=request.result,transaction=connection.transaction.bind(connection);connection.transaction=(...call)=>{const tx=transaction(...call);if(call[1]==='readwrite'&&Array.isArray(call[0])&&call[0].includes('workshop-assets'))captured=tx;return tx;};});return request;}};
 const changing=A.createStore(injected);let previous;
 await assert.rejects(changing.replaceBundle([await record('asset-late')],{works:[work('work-late')],effect:()=>{previous=[...storage.data];L.replaceStorage(storage,[['learning','new learning']]);captured.abort();},rollback:()=>L.replaceStorage(storage,previous)}));
 assert.equal(storage.getItem('learning'),'old learning');assert.equal((await assets.list())[0].id,old.id);assert.deepEqual(await works.list(),[work()]);
});

idbTest('corrupt portable files are rejected before a bundle can touch existing assets or works',async()=>{
 const db=new IDBFactory(),assets=A.createStore(db),works=W.createStore(courses,db);const old=await assets.put('excel-analysis',{name:'protected.csv',bytes:content('keep')});await works.save(work());
 const exported=await assets.exportData(),bad=JSON.parse(JSON.stringify(exported));bad[0].sha256='0'.repeat(64);let reached=false;
 await assert.rejects(async()=>{const restored=await A.restorePortable(bad);reached=true;await assets.replaceBundle(restored,{works:[]});});
 assert.equal(reached,false);assert.equal((await assets.list())[0].id,old.id);assert.deepEqual(await works.list(),[work()]);
 await assets.replaceBundle([],{works:null});assert.equal((await assets.list()).length,0);assert.deepEqual(await works.list(),[work()],'asset-only replacement keeps course media');
});

idbTest('input/output size and aggregate quota failures leave earlier assets intact',async()=>{
 const store=A.createStore(new IDBFactory());
 const first=await store.put('excel-analysis',{name:'large.csv',bytes:new ArrayBuffer(5*1024*1024),role:'input'});
 await assert.rejects(()=>store.put('excel-analysis',{name:'input-too-big.csv',bytes:new ArrayBuffer(5*1024*1024+1),role:'input'}));
 await store.put('monthly-review',{name:'output1.csv',bytes:new ArrayBuffer(8*1024*1024),role:'output',runId:'one'});
 await store.put('monthly-review',{name:'output2.csv',bytes:new ArrayBuffer(8*1024*1024),role:'output',runId:'two'});
 await assert.rejects(()=>store.put('monthly-review',{name:'output3.csv',bytes:new ArrayBuffer(4*1024*1024),role:'output',runId:'three'}),/24MB/);
 const remaining=await store.list();assert.equal(remaining.length,3);assert.ok(remaining.some(item=>item.id===first.id));assert.equal(remaining.reduce((total,item)=>total+item.size,0),21*1024*1024);
});

test('binary delivery ZIP stores real XLSX/PNG bytes and UTF-8 paths with matching local/central CRC records',()=>{
 const workbook=fs.readFileSync(path.join(__dirname,'..','assets/practice/messy-orders.xlsx'));
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a8GQAAAAASUVORK5CYII=','base64');
 const padded=Buffer.concat([Buffer.from([99,88]),png,Buffer.from([77])]);
 const files=[{name:'inputs/原始订单.xlsx',bytes:workbook},{name:'outputs/实际图表.png',bytes:new Uint8Array(padded.buffer,padded.byteOffset+2,png.length)},{name:'README.md',bytes:content('# 完整交付包\n包含原始文件、实际结果与执行回执。\n')},{name:'receipts/execution.json',bytes:content('{"status":"ok","note":"仅合成测试"}')}];
 const before=files.map(file=>Buffer.from(new Uint8Array(file.bytes.buffer||file.bytes,file.bytes.byteOffset||0,file.bytes.byteLength)));
 const archive=A.zip(files),view=new DataView(archive.buffer,archive.byteOffset,archive.byteLength),decoded=[],crc=data=>{let value=0xffffffff;for(const byte of data){value^=byte;for(let bit=0;bit<8;bit++)value=value&1?(value>>>1)^0xedb88320:value>>>1;}return (value^0xffffffff)>>>0;};
 let offset=0;
 while(view.getUint32(offset,true)===0x04034b50){
  assert.equal(view.getUint16(offset+6,true),0x800);assert.equal(view.getUint16(offset+8,true),0,'ZIP STORE must not alter/compress binary bytes');
  const size=view.getUint32(offset+18,true),nameSize=view.getUint16(offset+26,true),extraSize=view.getUint16(offset+28,true),name=new TextDecoder().decode(archive.slice(offset+30,offset+30+nameSize)),start=offset+30+nameSize+extraSize,data=archive.slice(start,start+size);
  assert.equal(view.getUint32(offset+14,true),crc(data));decoded.push({name,data:Buffer.from(data),localOffset:offset,crc:crc(data)});offset=start+size;
 }
 assert.equal(decoded.length,files.length);
 for(let index=0;index<files.length;index++){assert.equal(decoded[index].name,files[index].name);assert.deepEqual(decoded[index].data,before[index]);}
 const directoryStart=offset;
 for(const entry of decoded){assert.equal(view.getUint32(offset,true),0x02014b50);assert.equal(view.getUint16(offset+8,true),0x800);assert.equal(view.getUint32(offset+16,true),entry.crc);assert.equal(view.getUint32(offset+42,true),entry.localOffset);const nameSize=view.getUint16(offset+28,true);assert.equal(new TextDecoder().decode(archive.slice(offset+46,offset+46+nameSize)),entry.name);offset+=46+nameSize+view.getUint16(offset+30,true)+view.getUint16(offset+32,true);}
 assert.equal(view.getUint32(offset,true),0x06054b50);assert.equal(view.getUint16(offset+10,true),files.length);assert.equal(view.getUint32(offset+16,true),directoryStart);assert.equal(offset+22,archive.length);
 assert.deepEqual(Buffer.from(workbook),before[0]);assert.deepEqual(Buffer.from(new Uint8Array(files[1].bytes.buffer,files[1].bytes.byteOffset,files[1].bytes.byteLength)),png,'offset typed-array inputs are preserved exactly');
});

test('delivery ZIP rejects unsafe or colliding paths and malformed byte payloads before producing a package',()=>{
 for(const name of ['/absolute.xlsx','../escape.xlsx','safe/../escape.xlsx','a//result.png','a/./result.png','C:/result.xlsx','folder\\file.csv','bad\nfile.md','bad\u0000file.csv'])assert.throws(()=>A.zip([{name,bytes:content('x')}]),undefined,name);
 assert.throws(()=>A.zip([{name:'inputs/File.xlsx',bytes:content('one')},{name:'inputs/file.xlsx',bytes:content('two')}]),/路径重复/);
 assert.throws(()=>A.zip([{name:'result.png',bytes:{fake:'bytes'}}]),/字节/);assert.throws(()=>A.zip([]));
 assert.throws(()=>A.zip([{name:'large.bin',bytes:new ArrayBuffer(26*1024*1024+1)}]),/容量/);
});

test('synchronous receipt SHA matches WebCrypto for standard vectors, UTF-8, block boundaries and maximum-size bytes',async()=>{
 assert.equal(A.hashSync(content('')),'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
 assert.equal(A.hashSync(content('abc')),'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
 for(const value of ['中文回执😀',...'55,56,63,64,65,127,128,129'.split(',').map(size=>'a'.repeat(Number(size)))])assert.equal(A.hashSync(content(value)),await A.hash(content(value)));
 const buffer=new Uint8Array(8*1024*1024+4);buffer.fill(217);buffer[2]=137;buffer[buffer.length-3]=255;
 const view=buffer.subarray(2,buffer.length-2);assert.equal(A.hashSync(view),await A.hash(view),'typed-array offsets and an eight-MiB body use the same digest as the browser');
});

idbTest('asset hashing snapshots all input bytes before an asynchronous digest can observe caller mutations',async()=>{
 const store=A.createStore(new IDBFactory()),first=encoder.encode('original-file'),second=encoder.encode('second-file'),originals=[first.slice(),second.slice()];
 const saving=store.putBatch('excel-analysis',[{name:'first.csv',bytes:first},{name:'second.csv',bytes:second}]);first.fill(88);second.fill(89);
 const result=await saving;
 for(let i=0;i<2;i++){assert.deepEqual(new Uint8Array(result.files[i].bytes),originals[i]);assert.equal(await A.hash(result.files[i].bytes),result.files[i].sha256);}
 const single=encoder.encode('single-snapshot'),singleBefore=single.slice(),pending=store.put('excel-analysis',{name:'single.csv',bytes:single});single.fill(90);
 const saved=await pending;assert.deepEqual(new Uint8Array(saved.bytes),singleBefore);assert.equal(await A.hash(saved.bytes),saved.sha256);
});

idbTest('putBatch assigns output versions then saves matching receipt references and source paths in one transaction',async()=>{
 const store=A.createStore(new IDBFactory());await store.put('excel-analysis',{name:'report.md',bytes:content('# Existing'),role:'output',runId:'prior'});
 let references;
 const bundle=await store.putBatch('excel-analysis',[{name:'report.md',bytes:content('# Current'),role:'output',runId:'new-run',metadata:{generatedPath:'reports/report.md'}},{name:'chart.png',bytes:Uint8Array.from([137,80,78,71]),role:'output',runId:'new-run',metadata:{generatedPath:'figures/chart.png'}}],{receipt:refs=>{references=refs;return {name:'execution.json',bytes:content(JSON.stringify({runId:'new-run',outputs:refs})),role:'output',runId:'call-new'};}});
 assert.equal(bundle.files[0].name,'report-v2.md');assert.equal(bundle.files[0].metadata.generatedPath,'reports/report.md');assert.equal(references[0].id,bundle.files[0].id);assert.equal(own(references[0],'bytes'),false);
 const receipt=JSON.parse(decode(bundle.receipt.bytes));assert.deepEqual(receipt.outputs,references);assert.equal(bundle.receipt.sha256,await A.hash(bundle.receipt.bytes));assert.equal(bundle.receipt.sha256,A.hashSync(bundle.receipt.bytes));
 assert.equal((await store.list('excel-analysis')).length,4);assert.ok(bundle.files.every(file=>receipt.outputs.some(ref=>ref.id===file.id&&ref.sha256===file.sha256&&ref.name===file.name)));
 const roundTrip=await A.restorePortable(await store.exportData());assert.equal(roundTrip.find(file=>file.id===bundle.files[0].id).metadata.generatedPath,'reports/report.md');
});

idbTest('receipt builder errors and final count limits never leave partial batch outputs behind',async()=>{
 const store=A.createStore(new IDBFactory()),protectedFile=await store.put('excel-analysis',{name:'protected.csv',bytes:content('keep')});
 const input={name:'new.csv',bytes:content('new'),role:'output',runId:'attempt'};
 await assert.rejects(store.putBatch('excel-analysis',[input],{receipt:()=>{throw Error('receipt build failed');}}),/receipt build failed/);
 await assert.rejects(store.putBatch('excel-analysis',[input],{receipt:async()=>({name:'r.json',bytes:content('{}'),role:'output'})}),/同步/);
 assert.deepEqual((await store.list()).map(file=>file.id),[protectedFile.id]);
 await store.putBatch('excel-analysis',Array.from({length:98},(_,i)=>({name:'existing-'+i+'.csv',bytes:content('x'),role:'output',runId:'old'})));
 await assert.rejects(store.putBatch('excel-analysis',[input],{receipt:refs=>({name:'execution.json',bytes:content(JSON.stringify(refs)),role:'output',runId:'attempt'})}),/每个实战最多保存100/);
 assert.equal((await store.list()).length,99);assert.equal((await store.list()).some(file=>file.name==='new.csv'||file.name==='execution.json'),false);
});

idbTest('concurrent batches serialize name allocation so each receipt matches its own actual output version',async()=>{
 const store=A.createStore(new IDBFactory());
 const save=run=>store.putBatch('monthly-review',[{name:'report.md',bytes:content('# '+run),role:'output',runId:run}],{receipt:refs=>({name:'execution.json',bytes:content(JSON.stringify({run,outputs:refs})),role:'output',runId:run})});
 const bundles=await Promise.all([save('first'),save('second'),save('third')]);
 assert.deepEqual(bundles.map(bundle=>bundle.files[0].name).sort(),['report-v2.md','report-v3.md','report.md']);
 for(const bundle of bundles){const parsed=JSON.parse(decode(bundle.receipt.bytes));assert.equal(parsed.outputs[0].id,bundle.files[0].id);assert.equal(parsed.outputs[0].name,bundle.files[0].name);assert.equal(parsed.outputs[0].sha256,await A.hash(bundle.files[0].bytes));}
 assert.equal((await store.list()).length,6);
});

idbTest('same-run files with identical basenames and bytes still preserve distinct generated directories',async()=>{
 const store=A.createStore(new IDBFactory()),bytes=Uint8Array.from([137,80,78,71]);
 const saved=await store.putBatch('monthly-review',[{name:'chart.png',bytes,role:'output',runId:'same-run',metadata:{generatedPath:'a/chart.png'}},{name:'chart.png',bytes,role:'output',runId:'same-run',metadata:{generatedPath:'b/chart.png'}}]);
 assert.equal(saved.files.length,2);assert.notEqual(saved.files[0].id,saved.files[1].id);assert.deepEqual(saved.files.map(file=>file.name),['chart.png','chart-v2.png']);assert.deepEqual(saved.files.map(file=>file.metadata.generatedPath),['a/chart.png','b/chart.png']);
 assert.equal((await store.list()).length,2);
});

test('new source-path metadata stays optional for old backups and rejects directory traversal',async()=>{
 const old=await record();assert.deepEqual(A.normalize(old).metadata,{});
 const portable=await A.portable([old]);delete portable[0].metadata;assert.deepEqual((await A.restorePortable(portable))[0].metadata,{});
 for(const metadata of [{generatedPath:'../secret.csv'},{generatedPath:'/absolute.csv'},{generatedPath:'a\\file.csv'},{generatedPath:'a/../file.csv'},{generatedPath:'a/file.csv',extra:'not allowed'}])assert.throws(()=>A.normalize({...old,metadata}));
 const archive=A.zip(Array.from({length:294},(_,i)=>({name:'history/'+i+'/report.md',bytes:content('small')})));assert.equal(new DataView(archive.buffer).getUint16(archive.length-12,true),294,'bounded history/input/output/receipt delivery packages may exceed the old 132-entry limit');
});
idbTest('file counts are isolated per project and a full project cannot prevent another project from saving or restoring',async()=>{const store=A.createStore(new IDBFactory()),full=await Promise.all(Array.from({length:100},(_,i)=>record('asset-full-'+i,'excel-analysis','source-'+i+'.csv')));await store.replaceBundle(full);await store.put('monthly-review',{name:'new.csv',bytes:content('actual new project bytes')});await store.putBatch('monthly-review',[{name:'second.csv',bytes:content('second')},{name:'third.csv',bytes:content('third')}]);assert.equal((await store.list()).length,103);assert.equal((await store.list('excel-analysis')).length,100);await assert.rejects(store.put('excel-analysis',{name:'over.csv',bytes:content('over')}),/每个实战最多保存100/);assert.equal((await store.list()).length,103);assert.equal((await store.list('monthly-review')).length,3);const restored=await A.restorePortable(await store.exportData());assert.equal(restored.length,103);assert.equal(restored.filter(item=>item.projectId==='monthly-review').length,3);assert.deepEqual(new Uint8Array(restored.find(item=>item.name==='new.csv').bytes),new Uint8Array(content('actual new project bytes')));});
