const {test}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {createHash,webcrypto}=require('node:crypto');if(!globalThis.crypto?.subtle)Object.defineProperty(globalThis,'crypto',{value:webcrypto});
let IDB;try{IDB=require('fake-indexeddb');}catch{if(process.env.QICHENG_TEST_DEPS_ROOT)IDB=require(path.join(process.env.QICHENG_TEST_DEPS_ROOT,'node_modules/fake-indexeddb'));}
const Store=require('../harness-store.js'),idbTest=(name,fn)=>test(name,{skip:!IDB},fn),bytes=text=>new TextEncoder().encode(text).buffer;
const digest=value=>createHash('sha256').update(new Uint8Array(value)).digest('hex');
function snapshot(revision=1,{bridgeId='bridge-one',runId='run-one',content='<!doctype html><h1>Version '+revision+'</h1>'}={}){
 const data=bytes(content),file={id:'artifact-'+revision,path:'project/index.html',mime:'text/html',sha256:digest(data),size:data.byteLength};
 return {bridgeId,run:{id:runId,courseId:'personal-site-delivery',courseVersion:'2026-12-05.1',deviceId:'device-one',goal:'A synthetic website for friends.',status:'awaiting_review',sessionId:'same-session',resultRevision:revision,updatedAt:'2026-12-05T00:00:00.000Z'},result:{id:'result-'+revision,revision,sessionId:'same-session',courseVersion:'2026-12-05.1',status:'awaiting_review',summary:'Actual cached result fixture.',checks:[{id:'local-run',status:'not_run',source:'source',detail:'No real client task was executed.'}],artifacts:[{...file,url:'/academy/v1/runs/'+runId+'/artifacts/'+file.id}]},artifacts:[{...file,bytes:data}]};
}
idbTest('real IndexedDB stores exact verified bytes and public identities while dropping transient download URLs',async()=>{
 const indexedDB=new IDB.IDBFactory(),store=Store.createStore({indexedDB}),first=snapshot();await store.save(first);new Uint8Array(first.artifacts[0].bytes)[0]=0;
 const read=await store.read('bridge-one','run-one');assert.equal(new TextDecoder().decode(read.artifacts[0].bytes),'<!doctype html><h1>Version 1</h1>');assert.equal(read.artifacts[0].sha256,digest(read.artifacts[0].bytes));assert.equal('url' in read.result.artifacts[0],false);
 assert.equal((await store.list()).length,1);assert.equal('artifacts' in (await store.list())[0],false,'listing does not materialize the binary payload');
 const second=Store.createStore({indexedDB});assert.deepEqual((await second.read('bridge-one','run-one')).artifacts,read.artifacts,'a new Web instance reads the offline cache');await store.close();await second.close();
});
idbTest('a corrupt or incomplete new result cannot partially replace the last complete offline version',async()=>{
 const store=Store.createStore({indexedDB:new IDB.IDBFactory()});await store.save(snapshot());
 const corrupted=snapshot(2);corrupted.artifacts[0].bytes=bytes('corrupted');await assert.rejects(store.save(corrupted),/哈希|字节/);
 const incomplete=snapshot(2);incomplete.artifacts=[];await assert.rejects(store.save(incomplete),/完整读取/);
 assert.equal((await store.read('bridge-one','run-one')).result.revision,1);await store.save(snapshot(2));await assert.rejects(store.save(snapshot()),/较旧/);assert.equal((await store.read('bridge-one','run-one')).result.revision,2);await store.close();
});
idbTest('actual IndexedDB transaction abort on quota failure preserves the entire previous snapshot',async()=>{
 const store=Store.createStore({indexedDB:new IDB.IDBFactory()});await store.save(snapshot());const before=await store.read('bridge-one','run-one'),original=IDB.IDBObjectStore.prototype.put;
 let rejected=false;IDB.IDBObjectStore.prototype.put=function(value,...rest){if(this.name==='results'&&!rejected){rejected=true;throw new DOMException('Explicit synthetic storage quota failure.','QuotaExceededError');}return original.call(this,value,...rest);};
 try{await assert.rejects(store.save(snapshot(2)));}finally{IDB.IDBObjectStore.prototype.put=original;}
 assert.equal(rejected,true);assert.deepEqual(await store.read('bridge-one','run-one'),before);await store.close();
});
idbTest('cache boundaries reject credentials, unsafe paths, too many files and file/total byte overages',async()=>{
 const store=Store.createStore({indexedDB:new IDB.IDBFactory()});
 for(const patch of [{bridgeToken:'PRIVATE_BRIDGE_TOKEN'},{envelope:{}},{model:{key:'PRIVATE_KEY'}}])await assert.rejects(store.save({...snapshot(),...patch}),/格式/);
 const unsafe=snapshot();unsafe.result.artifacts[0].path=unsafe.artifacts[0].path='../escape.html';await assert.rejects(store.save(unsafe),/路径/);
 const secret=snapshot();secret.run.key='PRIVATE_KEY';await assert.rejects(store.save(secret),/格式/);
 const huge=snapshot();huge.result.artifacts[0].size=huge.artifacts[0].size=Store.maxFileBytes+1;await assert.rejects(store.save(huge),/长度/);
 const tooMany=snapshot();tooMany.result.artifacts=Array(33).fill(tooMany.result.artifacts[0]);await assert.rejects(store.save(tooMany),/数量/);
 const total=snapshot();total.result.artifacts=Array.from({length:4},(_,i)=>({...total.result.artifacts[0],id:'large-'+i,path:'project/large-'+i+'.txt',size:8*1024*1024}));await assert.rejects(store.save(total),/24MiB/);
 assert.deepEqual(await store.list(),[]);await store.close();
});
idbTest('separate bridge identities never overwrite or migrate an earlier local client cache',async()=>{
 const store=Store.createStore({indexedDB:new IDB.IDBFactory()});await store.save(snapshot());await store.save(snapshot(1,{bridgeId:'bridge-two',content:'Another client.'}));assert.equal((await store.list()).length,2);assert.equal(new TextDecoder().decode((await store.read('bridge-one','run-one')).artifacts[0].bytes),'<!doctype html><h1>Version 1</h1>');assert.equal(await store.read('bridge-three','run-one'),null);await store.close();
});
idbTest('list reads only the lightweight metadata store and a v1 upgrade preserves full offline bytes',async()=>{
 const indexedDB=new IDB.IDBFactory(),legacy=snapshot(),entry={...legacy,syncedAt:'2026-12-05T00:00:00.000Z',cacheKey:'bridge-one/run-one'};delete entry.result.artifacts[0].url;
 await new Promise((resolve,reject)=>{const request=indexedDB.open('qicheng.harness.local-cache.v1',1);request.onupgradeneeded=()=>request.result.createObjectStore('results',{keyPath:'cacheKey'});request.onsuccess=()=>{const db=request.result,tx=db.transaction('results','readwrite');tx.objectStore('results').put(entry);tx.oncomplete=()=>{db.close();resolve();};tx.onabort=reject;};request.onerror=reject;});
 const store=Store.createStore({indexedDB});assert.equal((await store.list())[0].result.revision,1);assert.deepEqual((await store.read('bridge-one','run-one')).artifacts[0].bytes,entry.artifacts[0].bytes);
 const original=IDB.IDBObjectStore.prototype.getAll;IDB.IDBObjectStore.prototype.getAll=function(...args){assert.notEqual(this.name,'results','listing must not materialize all cached files');return original.apply(this,args);};try{assert.equal((await store.list()).length,1);}finally{IDB.IDBObjectStore.prototype.getAll=original;}await store.close();
});
