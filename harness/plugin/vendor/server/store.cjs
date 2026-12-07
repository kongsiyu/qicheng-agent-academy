'use strict';

const fs=require('node:fs');
const fsp=require('node:fs/promises');
const path=require('node:path');
const crypto=require('node:crypto');

const inside=(root,target)=>target===root||target.startsWith(root+path.sep);
function createStore(dataDir,staticRoot){
  if(typeof dataDir!=='string'||!dataDir)throw new Error('必须指定仓库外的数据目录。');
  const resolved=path.resolve(dataDir),root=staticRoot&&fs.realpathSync.native(staticRoot);
  if(root&&inside(root,resolved))throw new Error('协调器数据目录必须位于静态网站及仓库之外。');
  // Match promises.realpath used when reading archives. On Windows the legacy
  // JS realpathSync may retain an 8.3 alias or casing that native realpath
  // expands, making a valid archive fail the exact no-link path check below.
  fs.mkdirSync(resolved,{recursive:true,mode:0o700});const directory=fs.realpathSync.native(resolved);if(root&&inside(root,directory))throw new Error('数据目录不能通过符号链接指向静态网站。');fs.chmodSync(directory,0o700);
  const statePath=path.join(directory,'state.json');let state;
  if(fs.existsSync(statePath)){const stat=fs.lstatSync(statePath);if(!stat.isFile()||stat.isSymbolicLink()||stat.size>64*1024*1024)throw new Error('协调器状态文件不可读取。');state=JSON.parse(fs.readFileSync(statePath,'utf8'));if(state.schemaVersion!==1||!['learners','pairings','devices','runs','requests'].every(key=>state[key]&&typeof state[key]==='object'&&!Array.isArray(state[key])))throw new Error('协调器状态文件格式不兼容。');fs.chmodSync(statePath,0o600);}
  else state={schemaVersion:1,learners:{},pairings:{},devices:{},runs:{},requests:{}};
  const resultsDir=path.join(directory,'results'),stagingDir=path.join(directory,'staging');for(const target of [resultsDir,stagingDir]){fs.mkdirSync(target,{recursive:true,mode:0o700});if(fs.lstatSync(target).isSymbolicLink())throw new Error('数据子目录不能是符号链接。');}
  for(const name of fs.readdirSync(stagingDir))fs.rmSync(path.join(stagingDir,name),{recursive:true,force:true});
  let chain=Promise.resolve();
  async function syncDirectory(target){try{const dir=await fsp.open(target,'r');try{await dir.sync();}finally{await dir.close();}}catch{}}
  const serial=fn=>{const next=chain.then(fn);chain=next.catch(()=>{});return next;};
  async function save(next){
    const json=JSON.stringify(next);if(Buffer.byteLength(json)>64*1024*1024)throw new Error('协调器状态容量已满。');const temporary=path.join(directory,'.state-'+crypto.randomUUID()+'.tmp');let file;
    try{file=await fsp.open(temporary,'wx',0o600);await file.writeFile(json);await file.sync();await file.close();file=null;await fsp.rename(temporary,statePath);state=next;try{const dir=await fsp.open(directory,'r');try{await dir.sync();}finally{await dir.close();}}catch{}}
    finally{if(file)await file.close().catch(()=>{});await fsp.rm(temporary,{force:true}).catch(()=>{});}
  }
  async function archive(runId,artifacts){
    const archiveId=crypto.randomUUID(),staging=path.join(stagingDir,archiveId),relative=path.join('results',runId,archiveId),destination=path.join(directory,relative);await fsp.mkdir(staging,{mode:0o700});
    try{
      const entries=[];for(const artifact of artifacts){const id=crypto.randomUUID(),file=await fsp.open(path.join(staging,id),'wx',0o600);try{await file.writeFile(artifact.bytes);await file.sync();}finally{await file.close();}entries.push({id,path:artifact.path,mime:artifact.mime,sha256:artifact.sha256,size:artifact.bytes.length,storage:path.join(relative,id)});}
      await syncDirectory(staging);await fsp.mkdir(path.dirname(destination),{recursive:true,mode:0o700});await fsp.rename(staging,destination);await syncDirectory(path.dirname(destination));return {entries,directory:destination};
    }catch(error){await fsp.rm(staging,{recursive:true,force:true}).catch(()=>{});throw error;}
  }
  async function bytes(storage){const target=path.resolve(directory,storage);if(!inside(resultsDir,target))throw new Error('文件记录路径无效。');const actual=await fsp.realpath(target);if(actual!==target||!inside(resultsDir,actual))throw new Error('文件记录路径无效。');return fsp.readFile(actual);}
  return {directory,get state(){return state;},serial,save,archive,bytes,idle:()=>chain,removeArchive:target=>fsp.rm(target,{recursive:true,force:true})};
}
module.exports={createStore,inside};
