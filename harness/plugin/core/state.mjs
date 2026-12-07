import fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID,randomBytes} from 'node:crypto';

export class DeviceState {
  #file;#value;#saveChain=Promise.resolve();
  constructor(directory){this.directory=directory;this.#file=path.join(directory,'device.json');}
  async load(cryptoAPI){
    if(this.#value)return this;
    await fs.mkdir(this.directory,{recursive:true,mode:0o700});const dir=await fs.lstat(this.directory);if(dir.isSymbolicLink()||!dir.isDirectory())throw Error('设备状态目录无效。');await fs.chmod(this.directory,0o700);
    // Windows chmod/stat do not represent POSIX group/other permissions: a
    // writable 0600 file reports 0666. Keep the file/link checks on every OS;
    // only enforce POSIX permission bits on systems that implement them.
    try{const stat=await fs.lstat(this.#file);if(stat.isSymbolicLink()||!stat.isFile())throw Error('设备状态文件必须是普通文件且不能是符号链接。');if(process.platform!=='win32'&&(stat.mode&0o077)!==0)throw Error('设备状态文件必须是0600普通文件。');const value=JSON.parse(await fs.readFile(this.#file,'utf8'));if(value.version!==1||!value.privateKeyJwk||!value.publicKeyJwk||!value.runs||await cryptoAPI.fingerprint(value.publicKeyJwk)!==value.fingerprint)throw Error('设备身份损坏，原状态已保留。');this.#value=value;}
    catch(error){if(error.code!=='ENOENT')throw error;this.#value={version:1,...await cryptoAPI.generateDeviceKeyPair(),deviceId:'',deviceToken:'',runs:{}};await this.save();}
    return this;
  }
  publicIdentity(){const {deviceId,publicKeyJwk,fingerprint}=this.#value;return {deviceId,publicKeyJwk,fingerprint};}
  privateKey(){return this.#value.privateKeyJwk;}
  credential(){return this.#value.deviceToken;}
  async ensureLocalIdentity(name='这台电脑的启程学院'){
    if(!this.#value)throw Error('设备身份尚未准备好。');
    if(this.#value.identityMode&&this.#value.identityMode!=='local'||this.#value.serverURL)throw Error('本机桥必须使用新的本地身份目录，原远程身份保持不变。');
    if(!this.#value.deviceId||!this.#value.deviceToken){this.#value.deviceId=randomUUID();this.#value.deviceToken=randomBytes(32).toString('base64url');this.#value.identityMode='local';await this.save();}
    return {...this.publicIdentity(),deviceToken:this.#value.deviceToken,name};
  }
  serverURL(){return this.#value.serverURL||'';}
  async pair(result,serverURL){if(typeof result.deviceId!=='string'||typeof result.deviceToken!=='string')throw Error('设备配对响应无效。');this.#value.deviceId=result.deviceId;this.#value.deviceToken=result.deviceToken;this.#value.serverURL=serverURL;await this.save();}
  mapping(runId){return this.#value.runs[runId];}
  mappings(){return Object.entries(this.#value.runs).map(([runId,value])=>({runId,...structuredClone(value)}));}
  async ensureRun(run){
    if(!/^[0-9a-f-]{36}$/i.test(run?.id||''))throw Error('实战身份无效。');
    if(!this.#value.runs[run.id]){this.#value.runs[run.id]={claimId:randomUUID(),sessionId:randomUUID(),courseId:run.courseId,courseVersion:run.courseVersion,started:false,workspaceRef:'',lastSubmissionHash:''};await this.save();}
    const record=this.#value.runs[run.id];if(record.courseId!==run.courseId||record.courseVersion!==run.courseVersion)throw Error('同一实战的课程身份发生变化。');return record;
  }
  async update(runId,changes){const allowed=['started','workspaceRef','lastSubmissionHash','sessionId','openingRequestId','lastGrantId'];if(Object.keys(changes).some(k=>!allowed.includes(k)))throw Error('不能把模型配置写入设备状态。');Object.assign(this.#value.runs[runId],changes);await this.save();}
  save(){const snapshot=JSON.stringify(this.#value);const pending=this.#saveChain.then(()=>this.#saveSnapshot(snapshot));this.#saveChain=pending.catch(()=>{});return pending;}
  async #saveSnapshot(text){
    const temp=this.#file+'.'+randomUUID()+'.tmp',file=await fs.open(temp,'wx',0o600);try{await file.writeFile(text);await file.sync();}finally{await file.close();}
    try{const stat=await fs.lstat(this.#file);if(stat.isSymbolicLink())throw Error('设备状态不能是符号链接。');}catch(e){if(e.code!=='ENOENT'){await fs.unlink(temp);throw e;}}
    await fs.rename(temp,this.#file);await fs.chmod(this.#file,0o600);
  }
}
