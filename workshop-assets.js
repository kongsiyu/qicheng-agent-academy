/* Workbook inputs and actual tool outputs. Bytes stay local; prompts receive manifests/previews. */
(function(root,factory){const api=factory(root);if(typeof module==='object'&&module.exports)module.exports=api;else root.AcademyWorkshopAssets=api;})(typeof globalThis!=='undefined'?globalThis:this,function(root){
  'use strict';
  const DB='qicheng.course-works.v1',VERSION=2,STORE='workshop-assets',MAX_FILE=8*1024*1024,MAX_TOTAL=24*1024*1024,MAX_COUNT=600,MAX_PROJECT_COUNT=100;
  const mime={xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',csv:'text/csv',txt:'text/plain',md:'text/markdown',json:'application/json',py:'text/x-python',png:'image/png',zip:'application/zip'};
  const projects=['personal-site','travel-plan','research-report','csv-tool','excel-analysis','monthly-review'];
  const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k),fail=message=>{throw new Error(message);};
  function fields(value,allowed,required=allowed){if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!allowed.includes(k))||required.some(k=>!own(value,k)))fail('工具文件记录格式无效');for(const k of Object.keys(value)){const d=Object.getOwnPropertyDescriptor(value,k);if(d.get||d.set)fail('工具文件不能包含动态字段');}}
  function bytes(value){if(Object.prototype.toString.call(value)==='[object ArrayBuffer]')return new Uint8Array(value);if(ArrayBuffer.isView(value))return new Uint8Array(value.buffer,value.byteOffset,value.byteLength);fail('文件字节无效');}
  function filename(value){if(typeof value!=='string'||!value.trim()||value.length>200||/[\\/:\u0000-\u001f\u007f]/.test(value)||value==='.'||value==='..')fail('文件名无效');const name=value.normalize('NFC');if(!mime[name.split('.').pop().toLowerCase()])fail('请使用 XLSX、CSV、TXT、MD、JSON、PY、PNG 或 ZIP 文件');return name;}
  function metadata(raw){
    if(raw===undefined)return {};
    fields(raw,['generatedPath'],[]);
    if(raw.generatedPath===undefined)return {};
    const path=raw.generatedPath;
    if(typeof path!=='string'||!path||path.length>240||/^[\\/]|[\\:\u0000-\u001f\u007f]/.test(path)||path.split('/').some(part=>!part||part==='.'||part==='..'))fail('输出文件来源路径无效');
    return {generatedPath:path.normalize('NFC')};
  }
  async function hash(value){const digest=await root.crypto.subtle.digest('SHA-256',bytes(value));return [...new Uint8Array(digest)].map(v=>v.toString(16).padStart(2,'0')).join('');}
  const SHA256_K=Uint32Array.from([0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2]);
  function hashSync(value){
    const input=bytes(value),padded=new Uint8Array(Math.ceil((input.length+9)/64)*64),data=new DataView(padded.buffer),state=Uint32Array.from([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]),words=new Uint32Array(64),rotate=(v,n)=>(v>>>n)|(v<<(32-n));
    padded.set(input);padded[input.length]=0x80;data.setUint32(padded.length-8,Math.floor(input.length/0x20000000),false);data.setUint32(padded.length-4,(input.length*8)>>>0,false);
    for(let offset=0;offset<padded.length;offset+=64){
      for(let i=0;i<16;i++)words[i]=data.getUint32(offset+i*4,false);
      for(let i=16;i<64;i++){const a=words[i-15],b=words[i-2],s0=rotate(a,7)^rotate(a,18)^(a>>>3),s1=rotate(b,17)^rotate(b,19)^(b>>>10);words[i]=(words[i-16]+s0+words[i-7]+s1)>>>0;}
      let [a,b,c,d,e,f,g,h]=state;
      for(let i=0;i<64;i++){const s1=rotate(e,6)^rotate(e,11)^rotate(e,25),choose=(e&f)^(~e&g),t1=(h+s1+choose+SHA256_K[i]+words[i])>>>0,s0=rotate(a,2)^rotate(a,13)^rotate(a,22),majority=(a&b)^(a&c)^(b&c),t2=(s0+majority)>>>0;h=g;g=f;f=e;e=(d+t1)>>>0;d=c;c=b;b=a;a=(t1+t2)>>>0;}
      const block=[a,b,c,d,e,f,g,h];for(let i=0;i<8;i++)state[i]=(state[i]+block[i])>>>0;
    }
    return [...state].map(word=>word.toString(16).padStart(8,'0')).join('');
  }
  function normalize(raw){
    fields(raw,['id','projectId','name','mime','size','sha256','role','createdAt','runId','bytes','metadata'],['id','projectId','name','mime','size','sha256','role','createdAt','runId','bytes']);
    if(typeof raw.id!=='string'||!/^asset-[a-z0-9-]{1,70}$/.test(raw.id)||!projects.includes(raw.projectId)||!['input','output'].includes(raw.role)||typeof raw.runId!=='string'||raw.runId.length>100||typeof raw.sha256!=='string'||!/^[a-f0-9]{64}$/.test(raw.sha256)||typeof raw.createdAt!=='string'||!Number.isFinite(Date.parse(raw.createdAt)))fail('工具文件身份或日期无效');
    const name=filename(raw.name),data=bytes(raw.bytes),type=mime[name.split('.').pop().toLowerCase()];
    if(raw.mime!==type||!Number.isSafeInteger(raw.size)||raw.size!==data.byteLength||raw.size>MAX_FILE||raw.size<1||raw.role==='input'&&raw.size>5*1024*1024)fail('工具文件类型或大小无效（输入最多5MB，输出最多8MB）');
    return {id:raw.id,projectId:raw.projectId,name,mime:type,size:raw.size,sha256:raw.sha256,role:raw.role,createdAt:raw.createdAt,runId:raw.runId,bytes:data.slice().buffer,metadata:metadata(raw.metadata)};
  }
  function normalizeAll(raw){if(!Array.isArray(raw)||raw.length>MAX_COUNT)fail('工具文件数量过多');const records=raw.map(normalize),counts=new Map();for(const record of records){const count=(counts.get(record.projectId)||0)+1;counts.set(record.projectId,count);if(count>MAX_PROJECT_COUNT)fail('每个实战最多保存100份资料与运行文件；其它实战的文件不占用本项目份数');}if(new Set(records.map(r=>r.id)).size!==records.length||records.reduce((sum,r)=>sum+r.size,0)>MAX_TOTAL)fail('工具文件重复或合计超过24MB');return records;}
  const manifest=record=>{const {bytes,...summary}=normalize(record);return summary;};
  async function portable(records){return Promise.all(normalizeAll(records).map(async record=>{const {bytes:data,...summary}=record;let binary='';const view=bytes(data);for(let i=0;i<view.length;i+=16384)binary+=String.fromCharCode(...view.subarray(i,i+16384));return {...summary,base64:root.btoa(binary)};}));}
  async function restorePortable(raw){
    if(!Array.isArray(raw)||raw.length>MAX_COUNT)fail('工具文件备份无效');let total=0;
    const records=[];for(const item of raw){fields(item,['id','projectId','name','mime','size','sha256','role','createdAt','runId','base64','metadata'],['id','projectId','name','mime','size','sha256','role','createdAt','runId','base64']);if(!Number.isSafeInteger(item.size)||item.size<1||item.size>MAX_FILE||typeof item.base64!=='string'||item.base64.length!==4*Math.ceil(item.size/3))fail('工具文件备份大小无效');total+=item.size;if(total>MAX_TOTAL)fail('工具文件备份超过24MB');const padding=(3-item.size%3)%3,body=item.base64.slice(0,item.base64.length-padding);if(/[^A-Za-z0-9+/]/.test(body)||item.base64.slice(body.length)!=='='.repeat(padding))fail('工具文件编码无效');const decoded=Uint8Array.from(root.atob(item.base64),c=>c.charCodeAt(0));if(decoded.length!==item.size||await hash(decoded)!==item.sha256)fail('工具文件内容校验不一致');const {base64,...rest}=item;records.push(normalize({...rest,bytes:decoded.buffer}));}return normalizeAll(records);
  }
  function zip(files){
    if(!Array.isArray(files)||!files.length||files.length>512)fail('文件包内容无效');const names=new Set(),encoder=new TextEncoder(),local=[],central=[];let offset=0,centralSize=0,total=0;
    const crcTable=Array.from({length:256},(_,index)=>{let value=index;for(let bit=0;bit<8;bit++)value=value&1?0xedb88320^(value>>>1):value>>>1;return value>>>0;});
    const crc=data=>{let value=0xffffffff;for(const byte of data)value=crcTable[(value^byte)&255]^(value>>>8);return (value^0xffffffff)>>>0;};
    for(const file of files){const path=file.name;if(typeof path!=='string'||!path||path.length>300||path.startsWith('/')||/[\\:\u0000-\u001f\u007f]/.test(path)||path.split('/').some(part=>!part||part==='.'||part==='..')||names.has(path.toLowerCase()))fail('文件包路径重复或无效');names.add(path.toLowerCase());const name=encoder.encode(path),data=bytes(file.bytes);total+=data.length;if(total>26*1024*1024)fail('文件包超过本机导出容量');const checksum=crc(data),header=new Uint8Array(30+name.length),view=new DataView(header.buffer);view.setUint32(0,0x04034b50,true);view.setUint16(4,20,true);view.setUint16(6,0x800,true);view.setUint16(12,0x21,true);view.setUint32(14,checksum,true);view.setUint32(18,data.length,true);view.setUint32(22,data.length,true);view.setUint16(26,name.length,true);header.set(name,30);local.push(header,data);
      const directory=new Uint8Array(46+name.length),d=new DataView(directory.buffer);d.setUint32(0,0x02014b50,true);d.setUint16(4,20,true);d.setUint16(6,20,true);d.setUint16(8,0x800,true);d.setUint16(14,0x21,true);d.setUint32(16,checksum,true);d.setUint32(20,data.length,true);d.setUint32(24,data.length,true);d.setUint16(28,name.length,true);d.setUint32(42,offset,true);directory.set(name,46);central.push(directory);offset+=header.length+data.length;centralSize+=directory.length;
    }
    const end=new Uint8Array(22),e=new DataView(end.buffer);e.setUint32(0,0x06054b50,true);e.setUint16(8,files.length,true);e.setUint16(10,files.length,true);e.setUint32(12,centralSize,true);e.setUint32(16,offset,true);const out=new Uint8Array(offset+centralSize+22);let position=0;for(const part of [...local,...central,end]){out.set(part,position);position+=part.length;}return out;
  }
  function createStore(indexedDB=root.indexedDB){
    let connection;
    async function db(){if(!indexedDB)fail('浏览器不能保存工具文件，请使用支持本地存储的页面');if(!connection)connection=new Promise((resolve,reject)=>{const request=indexedDB.open(DB,VERSION);request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains('works'))request.result.createObjectStore('works',{keyPath:'id'});if(!request.result.objectStoreNames.contains(STORE))request.result.createObjectStore(STORE,{keyPath:'id'});};request.onsuccess=()=>{request.result.onversionchange=()=>{request.result.close();connection=null;};resolve(request.result);};request.onerror=()=>{connection=null;reject(Error('工具文件存储未能打开'));};request.onblocked=()=>{connection=null;reject(Error('请刷新旧版学习页面后重试文件操作'));};});return connection;}
    async function transact(names,mode,action,rollback){const connection=await db();return new Promise((resolve,reject)=>{const tx=connection.transaction(names,mode);let result,failure;tx.oncomplete=()=>resolve(result);tx.onerror=()=>{};tx.onabort=()=>{try{rollback?.();}catch(e){failure=e;}reject(failure||Error('工具文件未能保存，原文件已保留'));};try{action(tx,value=>{result=value;},error=>{failure=error;tx.abort();});}catch(error){failure=error;tx.abort();}});}
    async function list(projectId){if(!indexedDB)return [];return transact([STORE],'readonly',(tx,done,abort)=>{const r=tx.objectStore(STORE).getAll();r.onsuccess=()=>{try{done(normalizeAll(r.result).filter(item=>!projectId||item.projectId===projectId).sort((a,b)=>a.createdAt.localeCompare(b.createdAt)));}catch(e){abort(e);}};});}
    async function read(projectId,id){const all=await list(projectId),found=all.find(item=>item.id===id);if(!found)fail('未找到这个项目中的文件，请重新选择');return found;}
    function prepare(projectId,input){
      if(!projects.includes(projectId))fail('工具文件项目无效');fields(input,['name','bytes','role','runId','metadata'],['name','bytes']);
      const data=bytes(input.bytes).slice(),name=filename(input.name);
      return normalize({id:'asset-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10),projectId,name,mime:mime[name.split('.').pop().toLowerCase()],size:data.byteLength,sha256:'0'.repeat(64),role:input.role||'input',createdAt:new Date().toISOString(),runId:input.runId||'',bytes:data.buffer,metadata:metadata(input.metadata)});
    }
    async function putBatch(projectId,items,{receipt:buildReceipt}={}){
      if(!projects.includes(projectId)||!Array.isArray(items)||items.length>MAX_COUNT||Array.from({length:items.length},(_,i)=>i).some(i=>!own(items,i))||Object.keys(items).some(key=>!/^\d+$/.test(key))||buildReceipt!==undefined&&typeof buildReceipt!=='function')fail('批量工具文件无效');
      // Copy every caller-owned buffer synchronously, before hashing yields.
      const prepared=items.map(input=>prepare(projectId,input));
      await Promise.all(prepared.map(async record=>{record.sha256=await hash(record.bytes);}));
      return transact([STORE],'readwrite',(tx,done,abort)=>{const store=tx.objectStore(STORE),request=store.getAll();request.onsuccess=()=>{try{
        const all=normalizeAll(request.result),writes=[],files=[];
        function allocate(record){
          const same=all.find(item=>item.projectId===projectId&&item.name===record.name&&item.sha256===record.sha256&&item.role===record.role&&(record.role==='input'||item.runId===record.runId)&&(item.metadata?.generatedPath||'')===(record.metadata?.generatedPath||''));if(same)return same;
          const base=record.name;let candidate=base,index=2;while(all.some(item=>item.projectId===projectId&&item.name===candidate)){const dot=base.lastIndexOf('.');candidate=base.slice(0,dot)+'-v'+index+++base.slice(dot);}const saved={...record,name:candidate};all.push(saved);writes.push(saved);return saved;
        }
        for(const record of prepared)files.push(allocate(record));
        let receipt=null;
        if(buildReceipt){const raw=buildReceipt(files.map(manifest));if(raw&&typeof raw.then==='function')fail('执行回执构建必须同步完成');const preparedReceipt=prepare(projectId,raw);preparedReceipt.sha256=hashSync(preparedReceipt.bytes);receipt=allocate(preparedReceipt);}
        normalizeAll(all);for(const record of writes)store.put(record);done({files,receipt});
      }catch(error){abort(error);}};});
    }
    async function put(projectId,input){const result=await putBatch(projectId,[input]);return result.files[0];}
    async function remove(projectId,id){const found=await read(projectId,id);return transact([STORE],'readwrite',tx=>tx.objectStore(STORE).delete(found.id));}
    async function replaceBundle(records,{works=null,effect,rollback}={}){
      const clean=normalizeAll(records);if(!indexedDB&&!clean.length&&works===null){effect?.();return;}
      let applied=false;return transact(works===null?[STORE]:[STORE,'works'],'readwrite',(tx,done,abort)=>{const store=tx.objectStore(STORE);store.clear();for(const record of clean)store.put(record);if(works!==null){const media=tx.objectStore('works');media.clear();for(const record of works)media.put(record);}const final=store.count();final.onsuccess=()=>{try{effect?.();applied=true;done();}catch(e){abort(e);}};},()=>{if(applied)rollback?.();});
    }
    return {list,read,put,putBatch,remove,replaceBundle,exportData:async()=>portable(await list())};
  }
  return {createStore,normalize,normalizeAll,manifest,portable,restorePortable,hash,hashSync,zip,accept:'.xlsx,.csv,.txt,.md,.json',maxFileBytes:MAX_FILE,maxTotalBytes:MAX_TOTAL};
});
