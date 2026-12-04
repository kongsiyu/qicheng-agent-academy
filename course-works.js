/* Local course works, including media blobs. Independent of model configuration. */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.AcademyCourseWorks = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';
  const maxFileBytes = 8 * 1024 * 1024, maxTotalBytes = 24 * 1024 * 1024, maxRecords = 360;
  const mimeTypes = ['image/png','image/jpeg','image/webp','image/gif','audio/mpeg','audio/wav','audio/x-wav','audio/ogg','audio/mp4','video/mp4','video/webm','text/plain','text/markdown','text/csv'];
  const extensions = {png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif',mp3:'audio/mpeg',wav:'audio/wav',ogg:'audio/ogg',m4a:'audio/mp4',mp4:'video/mp4',webm:'video/webm',txt:'text/plain',md:'text/markdown',csv:'text/csv'};
  const accept = Object.keys(extensions).map(ext=>'.'+ext).join(',');
  const object = value => value && typeof value === 'object' && !Array.isArray(value);
  function fields(value, allowed, label) {
    if (!object(value) || Object.keys(value).some(key=>!allowed.includes(key))) throw new Error(label+'格式无效');
  }
  function text(value, max, label, required = false) {
    if (typeof value !== 'string' || value.length > max || required && !value.trim()) throw new Error(label+'无效或超出长度');
    return value;
  }
  function normalizeFile(file) {
    fields(file,['name','type','size','blob'],'作品文件');
    text(file.name,180,'文件名',true);
    if (!mimeTypes.includes(file.type) || !Number.isInteger(file.size) || file.size<=0 || file.size>maxFileBytes ||
        !(file.blob instanceof root.Blob) || file.blob.size!==file.size || file.blob.type!==file.type) throw new Error('作品文件类型或大小无效');
    return {name:file.name,type:file.type,size:file.size,blob:file.blob};
  }
  function normalize(record, courses) {
    fields(record,['id','slug','title','text','note','createdAt','file'],'作品');
    if (typeof record.id!=='string' || !/^[a-zA-Z0-9-]{1,80}$/.test(record.id) || !courses.some(course=>course.slug===record.slug)) throw new Error('作品 ID 或课程无效');
    if (typeof record.createdAt!=='string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(record.createdAt) || !Number.isFinite(Date.parse(record.createdAt))) throw new Error('作品日期无效');
    const clean={id:record.id,slug:record.slug,title:text(record.title,100,'作品标题',true),text:text(record.text,20000,'作品正文'),note:text(record.note,2000,'检查记录'),createdAt:record.createdAt,file:record.file===null?null:normalizeFile(record.file)};
    if (!clean.text.trim() && !clean.file) throw new Error('请填写作品正文或选择一个文件');
    return clean;
  }
  function normalizeAll(records, courses) {
    if (!Array.isArray(records) || records.length>maxRecords) throw new Error('作品数量超过上限');
    const clean=records.map(record=>normalize(record,courses));
    if (new Set(clean.map(record=>record.id)).size!==clean.length) throw new Error('作品 ID 重复');
    if (clean.reduce((total,record)=>total+(record.file?.size || 0),0)>maxTotalBytes) throw new Error('作品文件合计超过 24 MB');
    if (courses.some(course=>clean.filter(record=>record.slug===course.slug).length>3)) throw new Error('每门课最多保存 3 份作品');
    return clean;
  }
  async function fromFile(file) {
    if (!file) return null;
    const type=mimeTypes.includes(file.type)?file.type:extensions[file.name.split('.').pop().toLowerCase()];
    const blob=file.slice(0,file.size,type || 'application/octet-stream');
    return normalizeFile({name:file.name,type,size:file.size,blob});
  }
  async function portable(records, courses) {
    const clean=normalizeAll(records,courses);
    return Promise.all(clean.map(async record=>{
      if (!record.file) return {...record};
      const {blob,...file}=record.file, bytes=new Uint8Array(await blob.arrayBuffer());
      let binary='';
      for (let offset=0;offset<bytes.length;offset+=16384) binary+=String.fromCharCode(...bytes.subarray(offset,offset+16384));
      return {...record,file:{...file,base64:root.btoa(binary)}};
    }));
  }
  function restorePortable(records, courses) {
    if (!Array.isArray(records) || records.length>maxRecords) throw new Error('作品备份格式无效');
    let total=0;
    const restored=records.map(record=>{
      fields(record,['id','slug','title','text','note','createdAt','file'],'作品备份');
      if (record.file===null) return normalize(record,courses);
      const file=record.file;
      fields(file,['name','type','size','base64'],'作品文件备份');
      if (!Number.isInteger(file.size) || file.size<=0 || file.size>maxFileBytes || typeof file.base64!=='string' || file.base64.length!==4*Math.ceil(file.size/3)) throw new Error('作品文件编码无效');
      const padding=(3-file.size%3)%3, body=file.base64.slice(0,file.base64.length-padding);
      if (/[^A-Za-z0-9+/]/.test(body) || file.base64.slice(body.length)!=='='.repeat(padding)) throw new Error('作品文件编码无效');
      total+=file.size;
      if (total>maxTotalBytes) throw new Error('作品文件合计超过 24 MB');
      const binary=root.atob(file.base64);
      if (binary.length!==file.size) throw new Error('作品文件长度无效');
      const blob=new root.Blob([Uint8Array.from(binary,char=>char.charCodeAt(0))],{type:file.type});
      return normalize({...record,file:{name:file.name,type:file.type,size:file.size,blob}},courses);
    });
    return normalizeAll(restored,courses);
  }
  function createStore(courses, indexedDB = root.indexedDB) {
    let connection;
    const available=Boolean(indexedDB);
    async function database() {
      if (!available) throw new Error('浏览器无法保存作品，请允许此站点使用本地存储');
      if (!connection) connection=new Promise((resolve,reject)=>{
        const request=indexedDB.open('qicheng.course-works.v1',2);
        request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains('works'))request.result.createObjectStore('works',{keyPath:'id'});if(!request.result.objectStoreNames.contains('workshop-assets'))request.result.createObjectStore('workshop-assets',{keyPath:'id'});};
        request.onsuccess=()=>{request.result.onversionchange=()=>{request.result.close();connection=null;};resolve(request.result);};
        request.onerror=()=>{connection=null;reject(new Error('作品存储未能打开'));};
        request.onblocked=()=>{connection=null;reject(new Error('请关闭旧版作品页面后重试'));};
      });
      return connection;
    }
    async function transaction(mode, action, rollback) {
      const db=await database();
      return new Promise((resolve,reject)=>{
        const tx=db.transaction('works',mode), store=tx.objectStore('works');
        let result, failure;
        tx.oncomplete=()=>resolve(result);
        tx.onabort=()=>{
          try { rollback?.(); } catch(error) { failure=error; }
          reject(failure || new Error('作品未能保存，原记录已保留'));
        };
        tx.onerror=()=>{};
        try { action(store,value=>{result=value;},error=>{failure=error;tx.abort();}); }
        catch(error) { failure=error;tx.abort(); }
      });
    }
    async function list() {
      if (!available) return [];
      return transaction('readonly',(store,done,fail)=>{
        const request=store.getAll();
        request.onsuccess=()=>{try{done(normalizeAll(request.result,courses).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)));}catch(error){fail(error);}};
      });
    }
    async function save(record) {
      const clean=normalize(record,courses);
      return transaction('readwrite',(store,done,fail)=>{
        const request=store.getAll();
        request.onsuccess=()=>{
          try { normalizeAll([...request.result.filter(item=>item.id!==clean.id),clean],courses);store.put(clean);done(clean); }
          catch(error){fail(error);}
        };
      });
    }
    async function replaceWith(records, effect, rollback) {
      const clean=normalizeAll(records,courses);
      if (!available && !clean.length) { effect?.();return; }
      let applied=false;
      return transaction('readwrite',(store,done,fail)=>{
        store.clear();for(const record of clean)store.put(record);
        // The readwrite transaction serializes concurrent saves. Apply the small
        // synchronous storage change only after all queued blob writes succeed.
        const final=store.count();
        final.onsuccess=()=>{try{effect?.();applied=true;done();}catch(error){fail(error);}};
      },()=>{if(applied)rollback?.();});
    }
    const replaceAll=records=>replaceWith(records);
    const remove=id=>transaction('readwrite',store=>store.delete(id));
    return {available,list,save,remove,replaceAll,replaceWith,exportData:async()=>portable(await list(),courses)};
  }
  return {maxFileBytes,maxTotalBytes,maxRecords,mimeTypes,accept,normalize,normalizeAll,fromFile,portable,restorePortable,createStore};
});
