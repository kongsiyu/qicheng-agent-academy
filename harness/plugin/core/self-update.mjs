/* Independent of teaching/model admission. The official Host owns package
 * installation; this service downloads only the Academy's pinned release. */
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {gunzipSync} from 'node:zlib';

export const UPDATE_SOURCE='https://learn.weavcloud.com/downloads/';
const MAX_BYTES=100*1024*1024,STATES=new Set(['idle','checking','current','available','downloading','installing','restart_required','restarting','completed','failed','busy']);
const version=value=>typeof value==='string'&&/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(value);
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const newer=(a,b)=>{const x=a.split('.').map(Number),y=b.split('.').map(Number);for(let i=0;i<3;i++)if(x[i]!==y[i])return x[i]>y[i];return false;};
const jobStates=new Set(['downloading','installing','restart_required','restarting']);
const messages={idle:'点击检查更新。',checking:'正在检查学院插件更新。',current:'当前插件已是最新发布版本。',available:'可直接更新；客户端会下载、校验并安装，无需手动解压。',downloading:'客户端正在下载并校验更新包。',installing:'正在由官方Harness安装更新。',restart_required:'更新已安装，官方Harness要求重启。请退出并重新打开客户端，再回本页连接。',completed:'客户端重启后已确认新版生效，可以重新连接课程。',failed:'更新未完成，原学习资料保留。可重新检查，或使用离线安装包恢复。',busy:'客户端仍有任务或归档在执行，请等结束后再更新。'};
messages.restarting='正在正常退出并重新打开Harness，请稍候；原会话和文件保留。';

async function readBounded(response,limit){
  if(!response.ok||Number(response.headers.get('content-length'))>limit)throw Error('release_response');
  const chunks=[];let size=0;for await(const chunk of response.body){size+=chunk.length;if(size>limit)throw Error('release_size');chunks.push(Buffer.from(chunk));}return Buffer.concat(chunks);
}
export function validateUpdateRelease(data,sums,runtime){
  if(data?.schemaVersion!==1||!version(data.pluginVersion)||data.harnessVersion!==runtime||data.file!==`qicheng-harness-academy-${data.pluginVersion}-dsh-${runtime}-offline.zip`||!Number.isSafeInteger(data.size)||data.size<1||data.size>MAX_BYTES||!/^[a-f0-9]{64}$/.test(data.sha256||''))throw Error('release_identity');
  const checks=String(sums).split(/\r?\n/).map(line=>/^([a-f0-9]{64})[ \t]+\*?([^\s]+)[ \t]*$/.exec(line)).filter(match=>match?.[2]===data.file);if(checks.length!==1||checks[0][1]!==data.sha256)throw Error('release_checksum_list');
  return {pluginVersion:data.pluginVersion,harnessVersion:runtime,file:data.file,size:data.size,sha256:data.sha256};
}
export function unpackUpdate(bytes,release){
  if(bytes.length!==release.size||hash(bytes)!==release.sha256)throw Error('zip_checksum');
  // Academy kits use ZIP_STORED. Inspect members, never extract paths from a
  // downloaded archive. Only the verified TGZ is retained for the official API.
  const entries=new Map();let offset=0;
  while(offset+4<=bytes.length&&bytes.readUInt32LE(offset)===0x04034b50){
    if(offset+30>bytes.length||entries.size>=20)throw Error('zip_header');
    const flags=bytes.readUInt16LE(offset+6),method=bytes.readUInt16LE(offset+8),packed=bytes.readUInt32LE(offset+18),size=bytes.readUInt32LE(offset+22),nameLength=bytes.readUInt16LE(offset+26),extra=bytes.readUInt16LE(offset+28),start=offset+30+nameLength+extra,end=start+packed;
    const name=bytes.subarray(offset+30,offset+30+nameLength).toString('utf8');
    if(flags&9||method!==0||size!==packed||end>bytes.length||!/^qicheng-academy-offline\/[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/.test(name)||entries.has(name))throw Error('zip_member');entries.set(name,bytes.subarray(start,end));offset=end;
  }
  if(offset+4>bytes.length||bytes.readUInt32LE(offset)!==0x02014b50)throw Error('zip_directory');
  const manifestBytes=entries.get('qicheng-academy-offline/release-manifest.json');if(!manifestBytes||manifestBytes.length>16384)throw Error('kit_manifest');
  const manifest=JSON.parse(manifestBytes.toString('utf8'));
  if(manifest.packageName!=='@qicheng/dsh-academy'||manifest.packageVersion!==release.pluginVersion||manifest.runtime!==release.harnessVersion||manifest.offline!==true||!/^[a-f0-9]{64}$/.test(manifest.sha256||'')||manifest.pluginFile!==`qicheng-dsh-academy-${manifest.packageVersion}-dsh-${manifest.runtime}-offline-${manifest.sha256.slice(0,12)}.tgz`)throw Error('kit_identity');
  const tgz=entries.get('qicheng-academy-offline/'+manifest.pluginFile);if(!tgz||tgz.length!==manifest.bytes||hash(tgz)!==manifest.sha256)throw Error('plugin_checksum');
  const tar=gunzipSync(tgz,{maxOutputLength:150*1024*1024});let packageManifest=null;
  for(let at=0;at+512<=tar.length;){const header=tar.subarray(at,at+512);if(header.every(value=>value===0))break;const name=header.subarray(0,100).toString().replace(/\0.*$/s,''),size=parseInt(header.subarray(124,136).toString().replace(/\0.*$/s,'').trim(),8),start=at+512;if(!Number.isSafeInteger(size)||size<0||start+size>tar.length)throw Error('tar_header');if(name==='package/package.json'){if(packageManifest||size>65536)throw Error('package_manifest');packageManifest=JSON.parse(tar.subarray(start,start+size).toString());}at=start+Math.ceil(size/512)*512;}
  if(packageManifest?.name!==manifest.packageName||packageManifest.version!==manifest.packageVersion||packageManifest.engines?.dsh!==manifest.runtime||Object.keys(packageManifest.scripts||{}).length||Object.keys(packageManifest.dependencies||{}).length)throw Error('package_identity');
  return {manifest,tgz};
}

export class AcademySelfUpdate {
  #directory;#installed;#runtime;#fetch;#source;#install;#busy;#lock;#value={state:'idle'};#release=null;#checking;#job;#closed=false;#revision=0;#saving=0;#restarter;#restarting=false;#restartError='';
  constructor({directory,installedVersion,runtime,install,isBusy=()=>false,setLocked=()=>{},fetchImpl=fetch,source=UPDATE_SOURCE,restarter}){
    if(!version(installedVersion)||typeof install!=='function')throw Error('updater_config');
    const url=new URL(source);if(url.href!==UPDATE_SOURCE&&!(url.protocol==='http:'&&url.hostname==='127.0.0.1'&&url.pathname==='/downloads/'&&!url.search&&!url.hash))throw Error('updater_source');
    this.#directory=path.resolve(directory);this.#installed=installedVersion;this.#runtime=runtime;this.#fetch=fetchImpl;this.#source=url;this.#install=install;this.#busy=isBusy;this.#lock=setLocked;this.#restarter=restarter;
  }
  async initialize(){
    await fs.mkdir(this.#directory,{recursive:true,mode:0o700});if((await fs.lstat(this.#directory)).isSymbolicLink())throw Error('updater_directory');
    await this.#read();
    if(jobStates.has(this.#value.state)){
      if(this.#value.targetVersion===this.#installed&&this.#value.hostPid!==process.pid)this.#value={...this.#value,state:'completed'};
      else if(this.#value.hostPid!==process.pid)this.#value={state:'failed'};
      else this.#lock(true);
      await this.#save();
    }
    if(this.#value.state==='completed')this.#lock(false);return this;
  }
  async #read(){if(this.#job||this.#checking||this.#saving)return;const revision=this.#revision;try{const file=path.join(this.#directory,'status.json'),stat=await fs.lstat(file);if(!stat.isFile()||stat.isSymbolicLink()||stat.size>8192)throw Error();const value=JSON.parse(await fs.readFile(file,'utf8'));if(revision===this.#revision&&!this.#saving&&!this.#job&&!this.#checking&&STATES.has(value.state))this.#value=value;}catch(error){if(revision===this.#revision&&!this.#saving&&!this.#job&&!this.#checking&&error.code!=='ENOENT')this.#value={state:'failed'};}}
  async #save(){this.#revision++;this.#saving++;const temporary=path.join(this.#directory,'.status-'+randomUUID()),bytes=JSON.stringify(this.#value)+'\n';try{await fs.writeFile(temporary,bytes,{mode:0o600,flag:'wx'});await fs.rename(temporary,path.join(this.#directory,'status.json'));}finally{this.#saving--;await fs.rm(temporary,{force:true}).catch(()=>{});}}
  bootstrap(){return this.status();}
  whenIdle(){return this.#job||Promise.resolve();}
  blocksCourseRequests(){return jobStates.has(this.#value.state);}
  async status(){await this.#read();if(this.#value.state==='restarting'&&!this.#restarting){try{const file=path.join(this.#directory,'restart-error.json'),stat=await fs.lstat(file);if(stat.isFile()&&!stat.isSymbolicLink()&&stat.size<=8192){const failure=JSON.parse(await fs.readFile(file,'utf8'));if(failure.requestId===this.#value.restartRequestId){this.#value={...this.#value,state:'restart_required'};this.#restartError='未能自动重启，请手动退出并重新打开Harness。';await this.#save();}}}catch{}}
    const capability=this.#restarter?.capability()||{restartAvailable:false,restartMessage:'这版客户端尚未提供自动重启，请退出并重新打开Harness。'};
    return {installedVersion:this.#installed,harnessVersion:this.#runtime,state:this.#value.state,targetVersion:this.#value.targetVersion||null,releaseId:this.#value.releaseId||null,message:this.#value.state==='restart_required'&&capability.restartAvailable?'更新已安装，确认后可自动重启完成更新。':messages[this.#value.state],busy:this.#busy(),requestId:this.#value.requestId||null,restartAvailable:capability.restartAvailable===true,restartMessage:this.#restartError||capability.restartMessage||''};}
  async #get(file,limit){const url=new URL(file,this.#source);url.searchParams.set('update-check',Date.now().toString(36));const response=await this.#fetch(url,{credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(limit>16384?120000:15000)});if(response.url&&new URL(response.url).origin!==this.#source.origin)throw Error('release_redirect');return readBounded(response,limit);}
  async check(){
    if(this.#checking)return this.#checking;if(this.#job||jobStates.has(this.#value.state))return this.status();
    this.#checking=(async()=>{try{this.#release=null;this.#value={state:'checking'};await this.#save();const [manifest,sums]=await Promise.all([this.#get('manifest.json',16384),this.#get('SHA256SUMS',16384)]);const release=validateUpdateRelease(JSON.parse(manifest.toString()),sums.toString(),this.#runtime);this.#release={...release,checkedAt:Date.now()};this.#value={state:newer(release.pluginVersion,this.#installed)?'available':'current',targetVersion:release.pluginVersion,releaseId:release.sha256};}catch{this.#release=null;this.#value={state:'failed'};}await this.#save();return this.status();})().finally(()=>{this.#checking=null;});return this.#checking;
  }
  async apply({requestId,releaseId}){
    if(this.#value.requestId===requestId&&this.#value.releaseId===releaseId)return this.status();
    if(this.#checking||this.#job||jobStates.has(this.#value.state))return this.status();
    const release=this.#release;if(this.#closed||!release||release.sha256!==releaseId||!newer(release.pluginVersion,this.#installed)||Date.now()-release.checkedAt>30*60000)return {...await this.status(),state:'failed',message:'请重新检查更新后再安装。'};
    if(this.#busy())return {...await this.status(),state:'busy',message:messages.busy};
    this.#lock(true);this.#value={state:'downloading',hostPid:process.pid,requestId,releaseId,targetVersion:release.pluginVersion};
    try{await this.#save();}catch{this.#value={state:'failed'};this.#lock(false);return {installedVersion:this.#installed,harnessVersion:this.#runtime,state:'failed',targetVersion:null,releaseId:null,message:messages.failed,busy:this.#busy(),requestId:null};}
    // Reply to the initiating HTTP request before a self reload disposes the
    // old bridge. The official manager outlives this plugin instance.
    this.#job=new Promise(resolve=>setImmediate(resolve)).then(()=>this.#perform(release)).finally(()=>{this.#job=null;});return this.status();
  }
  async #perform(release){
    try{
      const bytes=await this.#get(release.file,MAX_BYTES),{manifest,tgz}=unpackUpdate(bytes,release);
      if(this.#closed||this.#busy())throw Error('update_busy');
      const directory=path.join(this.#directory,manifest.sha256);await fs.mkdir(directory,{mode:0o700}).catch(error=>{if(error.code!=='EEXIST')throw error;});if((await fs.lstat(directory)).isSymbolicLink())throw Error('update_directory');
      const archive=path.join(directory,manifest.pluginFile);await fs.writeFile(archive,tgz,{mode:0o600,flag:'wx'}).catch(async error=>{if(error.code!=='EEXIST'||hash(await fs.readFile(archive))!==manifest.sha256)throw error;});
      this.#value={...this.#value,state:'installing'};await this.#save();
      const result=await this.#install(archive,{name:manifest.packageName,version:manifest.packageVersion});
      if(result?.application==='failed'||result?.application==='cancelled'||result?.version!==manifest.packageVersion)throw Error('install_failed');
      // Honor the Host's restart requirement even if an Academy row has already
      // reloaded. A new PID confirms the complete Host restart on initialize.
      this.#value={...this.#value,state:result.application==='applied'?'completed':'restart_required'};await this.#save();if(this.#value.state==='completed')this.#lock(false);
    }catch{this.#value={...this.#value,state:'failed'};await this.#save().catch(()=>{});this.#lock(false);}
  }
  async restart({requestId}){
    await this.whenIdle();await this.#read();
    if(this.#restarting||this.#value.state==='restarting')return this.status();
    const capability=this.#restarter?.capability();
    if(this.#value.state!=='restart_required'||!version(this.#value.targetVersion)||!capability?.restartAvailable)return this.status();
    if(this.#busy())return {...await this.status(),busy:true,message:messages.busy};
    this.#restarting=true;this.#restartError='';const previous={...this.#value};
    try{this.#value={...previous,state:'restarting',restartRequestId:requestId};await this.#save();
      // The response and UI acknowledgement precede any attempt to close the
      // app. The detached helper then waits for a normal application exit.
      setImmediate(async()=>{try{if(this.#busy())throw Error('restart_busy');await this.#restarter.restart({requestId,targetVersion:previous.targetVersion});}catch{this.#value={...previous,state:'restart_required'};this.#restartError='未能自动重启，请稍后重试或手动退出并重新打开Harness。';await this.#save().catch(()=>{});}finally{this.#restarting=false;}});
      return this.status();
    }catch{this.#value=previous;this.#restarting=false;this.#restartError='暂时无法准备重启，已有文件保留。';return this.status();}
  }
  close(){this.#closed=true;/* Do not await self-reloading installation here. */}
}
