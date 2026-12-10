/* Server-only discovery and scheduling. HTTP callers supply an update identity,
 * never an application path, PID, executable, command or URL. */
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import Helper from './restart-helper.cjs';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,VERSION=/^\d{1,6}\.\d{1,6}\.\d{1,6}$/;
const unsupported='当前客户端尚不支持自动重启，请正常退出并重新打开；已安装更新和学习资料保留。';
export async function resolveDesktopRestartTarget(dependencies={}){
 const platform=dependencies.platform||process.platform;if(platform!=='darwin')return null;
 const executable=await (dependencies.realpath||fs.realpath)(dependencies.execPath||process.execPath),match=/^(.+\.app)\/Contents\/MacOS\/DeepSeek Harness$/.exec(executable);if(!match||/[\u0000-\u001f\u007f]/.test(executable))return null;
 const inspect=dependencies.inspectProcess||Helper.inspectProcess,bundle=dependencies.inspectBundle||Helper.inspectBundle,host=await inspect(dependencies.pid||process.pid),main=await inspect(dependencies.ppid||process.ppid),application=await bundle(match[1]);
 if(!host||!main||host.pid===main.pid||host.ppid!==main.pid||host.executable!==executable||main.executable!==executable||application.bundleId!=='com.deepseek.dsh'||application.executable!=='DeepSeek Harness')return null;
 return {appPath:match[1],executable,bundleId:application.bundleId,main,host};
}
export function createDesktopRestarter(options,dependencies={}){return new DesktopRestarter(options,dependencies);}
export class DesktopRestarter {
 #directory;#busy;#dependencies;#target=null;#scheduled=null;#ready=false;
 constructor({directory,isBusy=()=>false},dependencies={}){if(typeof directory!=='string'||!path.isAbsolute(directory)||typeof isBusy!=='function')throw Error('restart_config');this.#directory=path.resolve(directory);this.#busy=isBusy;this.#dependencies=dependencies;}
 async initialize(){await fs.mkdir(this.#directory,{recursive:true,mode:0o700});if((await fs.lstat(this.#directory)).isSymbolicLink())throw Error('restart_directory');this.#directory=await fs.realpath(this.#directory);try{this.#target=await resolveDesktopRestartTarget(this.#dependencies);}catch{this.#target=null;}this.#ready=true;return this;}
 capability(){return {restartAvailable:this.#ready&&!!this.#target,restartMessage:this.#target?'客户端可正常退出并自动重新打开；如客户端另有任务，系统可能要求确认。':unsupported};}
 async restart(request){
  if(!request||Object.keys(request).some(key=>!['requestId','targetVersion'].includes(key))||!UUID.test(request.requestId)||!VERSION.test(request.targetVersion))throw Error('restart_identity');
  if(!this.#ready||!this.#target)throw Error('restart_unavailable');if(this.#busy())throw Error('restart_busy');await this.#releaseFailedSchedule();if(this.#scheduled?.requestId===request.requestId)return;if(this.#scheduled)throw Error('restart_in_progress');
  const current=await resolveDesktopRestartTarget(this.#dependencies);if(!current||!Helper.sameProcess(current.main,this.#target.main)||!Helper.sameProcess(current.host,this.#target.host))throw Error('restart_identity_changed');
  const jobs=path.join(this.#directory,'restart'),jobDirectory=path.join(jobs,request.requestId);await fs.mkdir(jobs,{recursive:true,mode:0o700});if((await fs.lstat(jobs)).isSymbolicLink())throw Error('restart_directory');await fs.mkdir(jobDirectory,{mode:0o700});
  const helper=path.join(jobDirectory,'restart-helper.cjs'),jobFile=path.join(jobDirectory,'restart-job.json'),source=this.#dependencies.helperSource||fileURLToPath(new URL('./restart-helper.cjs',import.meta.url));await fs.copyFile(source,helper,fs.constants.COPYFILE_EXCL);await fs.chmod(helper,0o600);
  const job={schemaVersion:1,...request,createdAt:new Date().toISOString(),...current};await fs.writeFile(jobFile,JSON.stringify(job)+'\n',{flag:'wx',mode:0o600});await fs.rm(path.join(this.#directory,'restart-error.json'),{force:true});
  if(this.#busy())throw Error('restart_busy');this.#scheduled={...request};
  // A plain detached callback outlives the Academy fiber. Do not register this
  // task as a plugin disposer or await application exit in the HTTP handler.
  (this.#dependencies.schedule||setImmediate)(()=>{
   const env={...process.env,ELECTRON_RUN_AS_NODE:'1'};delete env.NODE_OPTIONS;delete env.NODE_PATH;
   try{const child=(this.#dependencies.spawn||spawn)(this.#dependencies.execPath||process.execPath,[helper,jobFile],{detached:true,stdio:'ignore',env,windowsHide:true});child.once('error',()=>{void this.#failed(request);});child.unref();}catch{void this.#failed(request);}
  });
 }
 async #releaseFailedSchedule(){
  const scheduled=this.#scheduled;if(!scheduled)return;
  try{const file=path.join(this.#directory,'restart-error.json'),stat=await fs.lstat(file);if(!stat.isFile()||stat.isSymbolicLink()||stat.size>8192)return;const failure=JSON.parse(await fs.readFile(file,'utf8'));if(failure.schemaVersion===1&&failure.requestId===scheduled.requestId&&failure.targetVersion===scheduled.targetVersion&&/^restart_(?:invalid_job|identity_changed|quit_failed|quit_timeout|open_failed|helper_failed)$/.test(failure.code)&&this.#scheduled===scheduled)this.#scheduled=null;}catch{}
 }
 async #failed(request){await Helper.writeResult(this.#directory,'restart-error.json',{schemaVersion:1,...request,code:'restart_helper_failed',message:'自动重启未能启动，请手动退出并重新打开客户端。',at:new Date().toISOString()}).catch(()=>{});}
}
