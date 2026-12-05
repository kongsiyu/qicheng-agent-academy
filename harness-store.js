/* Offline copies of this browser's local Harness results; never model credentials. */
(function(root,factory){const api=factory(root);if(typeof module==='object'&&module.exports)module.exports=api;else root.AcademyHarnessStore=api;})(typeof globalThis!=='undefined'?globalThis:this,function(root){
  'use strict';
  const DB='qicheng.harness.local-cache.v1',STORE='results',SUMMARIES='summaries',MAX_FILE=8*1024*1024,MAX_TOTAL=24*1024*1024,MAX_FILES=32;
  const own=(value,key)=>Object.prototype.hasOwnProperty.call(value,key);
  const fail=message=>{throw Error(message);};
  function object(value){if(!value||typeof value!=='object'||Array.isArray(value))return false;const prototype=Object.getPrototypeOf(value);return prototype===null||Object.getPrototypeOf(prototype)===null;}
  function fields(value,allowed,required=allowed){if(!object(value)||Reflect.ownKeys(value).some(key=>typeof key!=='string'||!allowed.includes(key))||required.some(key=>!own(value,key)))fail('客户端成果缓存格式无效。');for(const key of Object.keys(value)){const descriptor=Object.getOwnPropertyDescriptor(value,key);if(descriptor.get||descriptor.set)fail('客户端成果缓存不能包含动态字段。');}}
  function text(value,max,min=0){if(typeof value!=='string'||value.length>max||value.trim().length<min||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value))fail('客户端成果文字或身份无效。');return value;}
  function id(value){text(value,200,1);if(!/^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(value))fail('客户端成果身份无效。');return value;}
  function path(value){text(value,240,1);if(value!==value.normalize('NFC')||/^[\/]|[\\:?#%]/.test(value)||value.split('/').some(part=>!part||part==='.'||part==='..'||part.startsWith('.'))||value.split('/').some(part=>/^(?:node_modules|credentials?|secrets?|sessions?|session[-_.]?state|model[-_.]?config|auth(?:entication)?)(?:\.[^/]*)?$/i.test(part)))fail('客户端成果路径无效。');return value;}
  function stamp(value){text(value,40,1);if(!Number.isFinite(Date.parse(value))||new Date(value).toISOString()!==value)fail('客户端成果日期无效。');return value;}
  function bytes(value){if(Object.prototype.toString.call(value)==='[object ArrayBuffer]')return new Uint8Array(value).slice();if(ArrayBuffer.isView(value))return new Uint8Array(value.buffer,value.byteOffset,value.byteLength).slice();fail('成果文件尚未读取完整字节。');}
  async function hash(value){if(!root.crypto?.subtle)fail('当前浏览器无法核对成果文件。');return [...new Uint8Array(await root.crypto.subtle.digest('SHA-256',value))].map(byte=>byte.toString(16).padStart(2,'0')).join('');}
  function runOf(raw){
    fields(raw,['id','courseId','courseVersion','deviceId','goal','status','createdAt','updatedAt','cancelRequested','authorizationExpiresAt','workspaceRef','sessionId','message','resultRevision'],['id','courseId','courseVersion','deviceId','goal','status']);
    const clean={id:id(raw.id),courseId:id(raw.courseId),courseVersion:id(raw.courseVersion),deviceId:id(raw.deviceId),goal:text(raw.goal,4000),status:text(raw.status,60,1)};
    for(const key of ['createdAt','updatedAt','authorizationExpiresAt'])if(raw[key]!==undefined)clean[key]=stamp(raw[key]);
    for(const key of ['workspaceRef','sessionId','message'])if(raw[key]!==undefined)clean[key]=text(raw[key],key==='message'?2000:500);
    if(raw.cancelRequested!==undefined){if(typeof raw.cancelRequested!=='boolean')fail('客户端运行状态无效。');clean.cancelRequested=raw.cancelRequested;}
    if(raw.resultRevision!==undefined){if(!Number.isSafeInteger(raw.resultRevision)||raw.resultRevision<0)fail('成果版本无效。');clean.resultRevision=raw.resultRevision;}
    return clean;
  }
  function descriptor(raw){
    fields(raw,['id','path','mime','sha256','size','url'],['id','path','mime','sha256','size']);
    if(typeof raw.sha256!=='string'||!/^[a-f0-9]{64}$/.test(raw.sha256)||!Number.isSafeInteger(raw.size)||raw.size<0||raw.size>MAX_FILE||typeof raw.mime!=='string'||raw.mime.length>120||!/^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+(?:;\s*charset=utf-8)?$/i.test(raw.mime))fail('成果文件类型、长度或哈希无效。');
    // URLs and local bridge credentials are deliberately not persisted. The
    // file's verified bytes are sufficient for offline viewing and downloads.
    return {id:id(raw.id),path:path(raw.path),mime:raw.mime,sha256:raw.sha256,size:raw.size};
  }
  function resultOf(raw){
    if(raw===null)return null;
    fields(raw,['id','revision','submissionId','sessionId','courseVersion','status','summary','checks','artifacts','createdAt'],['id','revision','sessionId','courseVersion','status','summary','checks','artifacts']);
    if(!Number.isSafeInteger(raw.revision)||raw.revision<1||raw.status!=='awaiting_review'||!Array.isArray(raw.checks)||raw.checks.length>64||!Array.isArray(raw.artifacts)||raw.artifacts.length<1||raw.artifacts.length>MAX_FILES)fail('成果版本或文件数量无效。');
    const checks=raw.checks.map(check=>{fields(check,['id','status','source','detail']);if(!['passed','failed','not_run'].includes(check.status)||!['tool','learner','source'].includes(check.source))fail('成果检查来源无效。');return {id:id(check.id),status:check.status,source:check.source,detail:text(check.detail,3000)};});
    const artifacts=raw.artifacts.map(descriptor);if(new Set(artifacts.map(item=>item.id)).size!==artifacts.length||new Set(artifacts.map(item=>item.path.toLowerCase())).size!==artifacts.length||artifacts.reduce((sum,item)=>sum+item.size,0)>MAX_TOTAL)fail('成果文件重复或超过24MiB。');
    const clean={id:id(raw.id),revision:raw.revision,sessionId:id(raw.sessionId),courseVersion:id(raw.courseVersion),status:raw.status,summary:text(raw.summary,6000),checks,artifacts};
    if(raw.submissionId!==undefined)clean.submissionId=id(raw.submissionId);if(raw.createdAt!==undefined)clean.createdAt=stamp(raw.createdAt);return clean;
  }
  async function normalize(raw){
    fields(raw,['bridgeId','run','result','artifacts','syncedAt'],['bridgeId','run','result','artifacts']);
    const bridgeId=id(raw.bridgeId),run=runOf(raw.run),result=resultOf(raw.result);
    if(result&&(result.courseVersion!==run.courseVersion||run.sessionId&&result.sessionId!==run.sessionId)||!Array.isArray(raw.artifacts)||raw.artifacts.length!==(result?.artifacts.length||0))fail('成果文件不属于当前运行或并未完整读取。');
    const descriptors=new Map((result?.artifacts||[]).map(item=>[item.id,item])),seen=new Set(),artifacts=[];
    for(const file of raw.artifacts){fields(file,['id','path','mime','sha256','size','bytes']);const expected=descriptors.get(file.id);if(!expected||seen.has(file.id)||['path','mime','sha256','size'].some(key=>file[key]!==expected[key]))fail('成果文件身份与归档清单不一致。');seen.add(file.id);const data=bytes(file.bytes);if(data.byteLength!==expected.size||await hash(data)!==expected.sha256)fail('成果文件字节与归档哈希不一致，旧缓存已保留。');artifacts.push({...expected,bytes:data.buffer});}
    return {bridgeId,run,result,artifacts,syncedAt:raw.syncedAt===undefined?new Date().toISOString():stamp(raw.syncedAt)};
  }
  function createStore(options={}){
    const indexedDB=options.indexedDB??root.indexedDB;let connection;
    const summary=({artifacts,...entry})=>entry;
    async function database(){if(!indexedDB)fail('浏览器无法缓存客户端成果；文件仍保留在客户端。');if(!connection)connection=new Promise((resolve,reject)=>{const request=indexedDB.open(DB,2);request.onupgradeneeded=()=>{const db=request.result;if(!db.objectStoreNames.contains(STORE))db.createObjectStore(STORE,{keyPath:'cacheKey'});if(!db.objectStoreNames.contains(SUMMARIES)){const metadata=db.createObjectStore(SUMMARIES,{keyPath:'cacheKey'}),cursor=request.transaction.objectStore(STORE).openCursor();cursor.onsuccess=()=>{const current=cursor.result;if(current){metadata.put(summary(current.value));current.continue();}};}};request.onsuccess=()=>{request.result.onversionchange=()=>{request.result.close();connection=null;};resolve(request.result);};request.onerror=request.onblocked=()=>{connection=null;reject(Error('客户端成果缓存未能打开；客户端文件和旧缓存仍保留。'));};});return connection;}
    async function transaction(mode,operation){const db=await database();return new Promise((resolve,reject)=>{const tx=db.transaction([STORE,SUMMARIES],mode);let result,failure;tx.oncomplete=()=>resolve(result);tx.onabort=()=>reject(failure||Error('成果未能完整写入浏览器，客户端和旧缓存仍保留。'));tx.onerror=()=>{};try{operation(tx.objectStore(STORE),value=>{result=value;},error=>{failure=error;tx.abort();},tx.objectStore(SUMMARIES));}catch(error){failure=error;tx.abort();}});}
    const cacheKey=(bridgeId,runId)=>id(bridgeId)+'/'+id(runId);
    async function list(){if(!indexedDB)return [];return transaction('readonly',(_store,done,_reject,metadata)=>{const request=metadata.getAll();request.onsuccess=()=>done(request.result.map(({cacheKey,...entry})=>entry).sort((a,b)=>b.syncedAt.localeCompare(a.syncedAt)));});}
    async function read(bridgeId,runId){return transaction('readonly',(store,done)=>{const request=store.get(cacheKey(bridgeId,runId));request.onsuccess=()=>{const found=request.result;if(!found){done(null);return;}const {cacheKey:ignored,...entry}=found;done(entry);};});}
    async function save(raw){const clean=await normalize(raw),key=cacheKey(clean.bridgeId,clean.run.id);return transaction('readwrite',(store,done,reject,metadata)=>{const request=metadata.get(key);request.onsuccess=()=>{try{const previous=request.result;if(previous?.result&&(!clean.result||previous.result.revision>clean.result.revision))fail('较旧的客户端成果不能覆盖已同步的新版。');if(previous?.result&&clean.result&&previous.result.revision===clean.result.revision&&JSON.stringify(previous.result)!==JSON.stringify(clean.result))fail('相同成果版本不能替换为另一份内容。');const entry={...clean,cacheKey:key};store.put(entry);metadata.put(summary(entry));done(clean);}catch(error){reject(error);}};});}
    async function close(){if(connection){const db=await connection;db.close();connection=null;}}
    return {list,read,save,close,available:!!indexedDB};
  }
  return {createStore,maxFileBytes:MAX_FILE,maxTotalBytes:MAX_TOTAL,maxFiles:MAX_FILES};
});
