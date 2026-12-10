'use strict';
/* Detached, builtin-only helper. No paths, commands or URLs come from a Web
 * request. Normal application Quit owns Host teardown; this helper never kills. */
const fs=require('node:fs/promises'),path=require('node:path'),{execFile}=require('node:child_process'),{promisify}=require('node:util'),{randomUUID}=require('node:crypto');
const runFile=promisify(execFile),UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,VERSION=/^\d{1,6}\.\d{1,6}\.\d{1,6}$/;
const QUIT_SCRIPT='on run argv\n  tell application (item 1 of argv) to quit\nend run';
const messages={restart_invalid_job:'自动重启信息无效，请手动退出并重新打开客户端。',restart_identity_changed:'客户端进程已变化，已停止自动重启；请重新检查客户端状态。',restart_quit_failed:'未能请求客户端正常退出，请手动退出并重新打开。',restart_quit_timeout:'客户端尚未正常退出，自动重启已停止；请处理客户端提示后重试。',restart_open_failed:'客户端已退出，但重新打开失败，请手动打开原客户端。',restart_helper_failed:'自动重启未完成，请手动退出并重新打开客户端。'};
function problem(code){return Object.assign(Error(messages[code]||messages.restart_helper_failed),{code});}
function parseProcess(text){const match=/^\s*(\d+)\s+(\d+)\s+([A-Za-z]{3}\s+[A-Za-z]{3}\s+\d{1,2}\s+\d{2}:\d{2}:\d{2}\s+\d{4})\s+([^\r\n]+)\s*$/.exec(text);return match?{pid:Number(match[1]),ppid:Number(match[2]),startedAt:match[3].replace(/\s+/g,' '),executable:match[4].trim()}:null;}
async function inspectProcess(pid){try{const value=await runFile('/bin/ps',['-p',String(pid),'-o','pid=','-o','ppid=','-o','lstart=','-o','comm='],{encoding:'utf8',maxBuffer:16384,timeout:5000,env:{...process.env,LC_ALL:'C'}});const parsed=parseProcess(value.stdout);if(!parsed)throw problem('restart_identity_changed');return parsed;}catch(error){if(error.code===1)return null;throw error;}}
async function inspectBundle(appPath){const read=key=>runFile('/usr/libexec/PlistBuddy',['-c','Print :'+key,path.join(appPath,'Contents/Info.plist')],{encoding:'utf8',maxBuffer:4096,timeout:5000}).then(value=>value.stdout.trim());return {bundleId:await read('CFBundleIdentifier'),executable:await read('CFBundleExecutable')};}
function sameProcess(actual,expected){return !!actual&&actual.pid===expected.pid&&actual.ppid===expected.ppid&&actual.startedAt===expected.startedAt&&actual.executable===expected.executable;}
function jobLocation(file){if(!path.isAbsolute(file)||path.basename(file)!=='restart-job.json'||!UUID.test(path.basename(path.dirname(file)))||path.basename(path.dirname(path.dirname(file)))!=='restart')throw problem('restart_invalid_job');return {jobDirectory:path.dirname(file),directory:path.dirname(path.dirname(path.dirname(file)))};}
async function regularFile(file,limit){const stat=await fs.lstat(file);if(!stat.isFile()||stat.isSymbolicLink()||stat.size>limit)throw problem('restart_invalid_job');return fs.readFile(file,'utf8');}
async function writeResult(directory,name,value){const temporary=path.join(directory,'.restart-'+randomUUID());try{await fs.writeFile(temporary,JSON.stringify(value)+'\n',{flag:'wx',mode:0o600});await fs.rename(temporary,path.join(directory,name));}finally{await fs.rm(temporary,{force:true}).catch(()=>{});}}
function validateJob(job){
 const keys=['schemaVersion','requestId','targetVersion','createdAt','appPath','executable','bundleId','main','host'];
 if(!job||Object.keys(job).some(key=>!keys.includes(key))||job.schemaVersion!==1||!UUID.test(job.requestId)||!VERSION.test(job.targetVersion)||!Number.isFinite(Date.parse(job.createdAt))||job.bundleId!=='com.deepseek.dsh'||typeof job.appPath!=='string'||!path.isAbsolute(job.appPath)||!job.appPath.endsWith('.app')||/[\u0000-\u001f\u007f]/.test(job.appPath)||job.executable!==path.join(job.appPath,'Contents/MacOS/DeepSeek Harness'))throw problem('restart_invalid_job');
 for(const value of [job.main,job.host])if(!value||Object.keys(value).some(key=>!['pid','ppid','startedAt','executable'].includes(key))||!Number.isSafeInteger(value.pid)||value.pid<=1||!Number.isSafeInteger(value.ppid)||value.ppid<1||typeof value.startedAt!=='string'||!value.startedAt||value.executable!==job.executable)throw problem('restart_invalid_job');
 if(job.host.ppid!==job.main.pid||job.main.pid===job.host.pid)throw problem('restart_invalid_job');return job;
}
async function runRestartJob(file,dependencies={}){
 const {directory,jobDirectory}=jobLocation(file),platform=dependencies.platform||process.platform,inspect=dependencies.inspectProcess||inspectProcess,bundle=dependencies.inspectBundle||inspectBundle,execute=dependencies.execute||runFile,wait=dependencies.wait||((ms)=>new Promise(resolve=>setTimeout(resolve,ms))),now=dependencies.now||Date.now,quitTimeoutMs=dependencies.quitTimeoutMs||90000;
 let job;
 try{
  if(platform!=='darwin')throw problem('restart_invalid_job');
  for(const folder of [directory,path.dirname(jobDirectory),jobDirectory])if((await fs.lstat(folder)).isSymbolicLink())throw problem('restart_invalid_job');
  job=validateJob(JSON.parse(await regularFile(file,16384)));if(path.basename(jobDirectory)!==job.requestId)throw problem('restart_invalid_job');
  const application=await bundle(job.appPath);if(application.bundleId!==job.bundleId||application.executable!=='DeepSeek Harness'||await fs.realpath(job.appPath)!==job.appPath)throw problem('restart_identity_changed');
  if(!sameProcess(await inspect(job.main.pid),job.main)||!sameProcess(await inspect(job.host.pid),job.host))throw problem('restart_identity_changed');
  const cleanEnv={...process.env};for(const name of ['ELECTRON_RUN_AS_NODE','NODE_OPTIONS','NODE_PATH'])delete cleanEnv[name];
  try{await execute('/usr/bin/osascript',['-e',QUIT_SCRIPT,job.appPath],{encoding:'utf8',maxBuffer:4096,timeout:120000,env:cleanEnv});}catch{throw problem('restart_quit_failed');}
  const began=now();let exited=false;
  while(now()-began<quitTimeoutMs){
   const main=await inspect(job.main.pid),host=await inspect(job.host.pid);
   if(main&&!sameProcess(main,job.main)||host&&!sameProcess(host,job.host))throw problem('restart_identity_changed');
   if(!main&&!host){exited=true;break;}await wait(250);
  }
  if(!exited)throw problem('restart_quit_timeout');
  try{await execute('/usr/bin/open',['-a',job.appPath],{encoding:'utf8',maxBuffer:4096,timeout:10000,env:cleanEnv});}catch{throw problem('restart_open_failed');}
  await writeResult(directory,'restart-result.json',{schemaVersion:1,requestId:job.requestId,targetVersion:job.targetVersion,state:'launch_requested',at:new Date().toISOString()});return {state:'launch_requested'};
 }catch(error){const code=messages[error.code]?error.code:'restart_helper_failed';await writeResult(directory,'restart-error.json',{schemaVersion:1,requestId:job?.requestId||path.basename(jobDirectory),targetVersion:job?.targetVersion||null,code,message:messages[code],at:new Date().toISOString()}).catch(()=>{});throw problem(code);}
}
module.exports={parseProcess,inspectProcess,inspectBundle,sameProcess,validateJob,jobLocation,writeResult,runRestartJob};
if(require.main===module){const file=process.argv.length===3?process.argv[2]:'';runRestartJob(file).catch(()=>{process.exitCode=1;});}
