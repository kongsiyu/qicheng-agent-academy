#!/usr/bin/env node
'use strict';

/* Offline installer. The installed official Desktop owns Node and its CLI;
 * this tool changes only that initialized profile and the Academy bundle. */
const fs=require('node:fs'),fsp=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {spawn}=require('node:child_process');
const RUNTIME='0.3.0-rc.4',PACKAGE='@qicheng/dsh-academy',INSTALLER_REVISION=2,OFFICIAL_DOWNLOAD='https://www.deepseek.com/download/';

class InstallError extends Error{constructor(code,message){super(message);this.code=code;}}
const failure=(code,message)=>{throw new InstallError(code,message);};
const pth=platform=>platform==='win32'?path.win32:path.posix;
function installationCandidates({platform=process.platform,home=os.homedir(),env=process.env}={}){
  if(env.QICHENG_HARNESS_APP)return [env.QICHENG_HARNESS_APP];
  if(platform==='darwin')return [path.posix.join(home,'Applications','DeepSeek Harness.app'),'/Applications/DeepSeek Harness.app'];
  if(platform==='win32')return [...new Set([env.LOCALAPPDATA&&path.win32.join(env.LOCALAPPDATA,'Programs','DeepSeek Harness','DeepSeek Harness.exe'),env.LOCALAPPDATA&&path.win32.join(env.LOCALAPPDATA,'DeepSeek Harness','DeepSeek Harness.exe'),env.PROGRAMFILES&&path.win32.join(env.PROGRAMFILES,'DeepSeek Harness','DeepSeek Harness.exe'),env['PROGRAMFILES(X86)']&&path.win32.join(env['PROGRAMFILES(X86)'],'DeepSeek Harness','DeepSeek Harness.exe')].filter(Boolean))];
  return [];
}
function installationAt(root,{platform=process.platform}={}){
  const p=pth(platform);if(typeof root!=='string'||!p.isAbsolute(root)||/[\r\n\u0000]/.test(root))failure('APP_PATH','客户端路径无效，请使用官方安装后的完整路径。');
  if(platform==='darwin'){const app=p.normalize(root);return {platform,app,executable:p.join(app,'Contents','MacOS','DeepSeek Harness'),resources:p.join(app,'Contents','Resources'),cliEntry:p.join(app,'Contents','Resources','app.asar','dsh','node_modules','@deepseek-ai','dsh-desktop-host','lib','cli.js')};}
  if(platform==='win32'){const executable=p.normalize(root.toLowerCase().endsWith('.exe')?root:p.join(root,'DeepSeek Harness.exe')),app=p.dirname(executable);return {platform,app,executable,resources:p.join(app,'resources'),cliEntry:p.join(app,'resources','app.asar','dsh','node_modules','@deepseek-ai','dsh-desktop-host','lib','cli.js')};}
  failure('PLATFORM','本离线包仅提供 macOS 与 Windows 安装入口。');
}
function discoverInstallation(options={}){
  const exists=options.exists||fs.existsSync;
  for(const candidate of options.app?[options.app]:installationCandidates(options)){const found=installationAt(candidate,options);if(exists(found.executable)&&exists(pth(found.platform).join(found.resources,'app.asar')))return found;}
  failure('APP_NOT_FOUND','没有找到官方 DeepSeek Harness。请先从 '+OFFICIAL_DOWNLOAD+' 安装客户端，再解压本包并重试；无需另装 Node。');
}
function runtimeCommand(installation,args){return {file:installation.executable,args:['--expose-internals',installation.cliEntry,...args]};}
function processRows(platform,output){
  if(platform==='win32')return output.split(/\r?\n/).flatMap(line=>{const cells=[...line.matchAll(/"((?:[^"]|"")*)"/g)].map(match=>match[1].replaceAll('""','"'));return cells.length>=2&&/^\d+$/.test(cells[1])?[{pid:Number(cells[1]),command:cells[0]}]:[];});
  return output.split(/\r?\n/).flatMap(line=>{const match=/^\s*(\d+)\s+(.+)$/.exec(line);return match?[{pid:Number(match[1]),command:match[2]}]:[];});
}
function applicationIsRunning(installation,output,ownPid=process.pid){
  return processRows(installation.platform,output).some(row=>row.pid!==ownPid&&(installation.platform==='win32'?row.command.toLowerCase()==='deepseek harness.exe':row.command===installation.executable||row.command.startsWith(installation.executable+' ')));
}
async function run(command,{env=process.env,cwd,timeoutMs=120000}={}){
  return new Promise((resolve,reject)=>{const child=spawn(command.file,command.args,{env,cwd,windowsHide:true,stdio:['ignore','pipe','pipe'],shell:false});let output='',size=0,settled=false;
    const timer=setTimeout(()=>{child.kill();finish(new InstallError('COMMAND_TIMEOUT','安装操作超时，客户端配置备份已保留。请确认客户端已退出后重试。'));},timeoutMs);
    function finish(error,code){if(settled)return;settled=true;clearTimeout(timer);if(error)reject(error);else resolve({code,output});}
    const capture=chunk=>{size+=chunk.length;if(size<=1024*1024)output+=chunk.toString('utf8');};child.stdout.on('data',capture);child.stderr.on('data',capture);child.on('error',()=>finish(new InstallError('COMMAND_START','无法启动官方客户端自带的安装命令。请检查客户端安装位置，勿关闭系统安全保护。')));child.on('exit',code=>finish(null,code));
  });
}
async function ensureStopped(installation,{execute=run,env=process.env}={}){
  const command=installation.platform==='win32'?{file:path.win32.join(env.SystemRoot||'C:\\Windows','System32','tasklist.exe'),args:['/FO','CSV','/NH']}:{file:'/bin/ps',args:['-axo','pid=,args=']};
  const observed=await execute(command,{env,timeoutMs:10000});if(observed.code!==0)failure('PROCESS_CHECK','未能确认客户端已退出。请彻底退出 DeepSeek Harness 后重试，不会强行结束你的任务。');
  if(applicationIsRunning(installation,observed.output))failure('APP_RUNNING','DeepSeek Harness 仍在运行。请从应用菜单选择“退出”（Windows也要退出托盘），等任务停止后再运行本安装工具。');
}
async function loadManifest(kitDirectory){
  const kit=await fsp.realpath(kitDirectory);let manifest;try{manifest=JSON.parse(await fsp.readFile(path.join(kit,'release-manifest.json'),'utf8'));}catch{failure('MANIFEST','离线包不完整：缺少有效的 release-manifest.json。请重新下载并完整解压ZIP。');}
  const required=['schemaVersion','runtime','packageName','packageVersion','pluginFile','sha256','offline'],allowed=[...required,'bytes','testedPlatform','browserPrerequisite'];if(!manifest||typeof manifest!=='object'||Array.isArray(manifest)||Object.keys(manifest).some(key=>!allowed.includes(key))||required.some(key=>!Object.hasOwn(manifest,key))||manifest.schemaVersion!==1||manifest.runtime!==RUNTIME||manifest.packageName!==PACKAGE||manifest.offline!==true||typeof manifest.packageVersion!=='string'||!/^\d+\.\d+\.\d+(?:[-.][a-zA-Z0-9.-]+)?$/.test(manifest.packageVersion)||typeof manifest.pluginFile!=='string'||!manifest.pluginFile.endsWith('.tgz')||manifest.pluginFile.length>200||/[\\/\r\n\u0000]/.test(manifest.pluginFile)||typeof manifest.sha256!=='string'||!/^[a-f0-9]{64}$/.test(manifest.sha256)||manifest.bytes!==undefined&&(!Number.isSafeInteger(manifest.bytes)||manifest.bytes<1)||manifest.testedPlatform!==undefined&&!['darwin-arm64','darwin-x64','win32-x64'].includes(manifest.testedPlatform)||manifest.browserPrerequisite!==undefined&&(typeof manifest.browserPrerequisite!=='string'||manifest.browserPrerequisite.length>1000))failure('MANIFEST','本包的课程插件版本或离线清单不匹配，请重新下载适配 '+RUNTIME+' 的完整离线包。');
  const archive=path.join(kit,manifest.pluginFile);let stat,actual;try{stat=await fsp.lstat(archive);actual=await fsp.realpath(archive);}catch{failure('PACKAGE_MISSING','没有找到插件文件。请先完整解压ZIP，不要只打开其中一个脚本。');}
  if(!stat.isFile()||stat.isSymbolicLink()||actual!==archive||stat.size<1||stat.size>512*1024*1024||manifest.bytes!==undefined&&stat.size!==manifest.bytes)failure('PACKAGE_INVALID','离线插件文件类型或大小无效，请重新下载完整ZIP。');
  const digest=crypto.createHash('sha256');for await(const chunk of fs.createReadStream(archive))digest.update(chunk);if(digest.digest('hex')!==manifest.sha256)failure('CHECKSUM','离线插件文件校验失败，尚未修改客户端。请重新下载完整ZIP。');return {kit,archive,manifest};
}
async function profileInfo(home){
  const root=path.resolve(home),directory=path.join(root,'profiles','desktop'),file=path.join(directory,'package.json');let value,stat;
  try{for(const name of [root,path.join(root,'profiles'),directory]){const s=await fsp.lstat(name);if(!s.isDirectory()||s.isSymbolicLink())failure('PROFILE_PATH','客户端配置目录不是普通目录，安装已停止，原配置未修改。');}stat=await fsp.lstat(file);if(!stat.isFile()||stat.isSymbolicLink())failure('PROFILE_PATH','客户端配置文件不是普通文件。');value=JSON.parse(await fsp.readFile(file,'utf8'));}catch(error){if(error instanceof InstallError)throw error;failure('FIRST_LAUNCH','请先打开官方客户端一次：欢迎页点 Add API Key → Set up later，然后彻底退出客户端，再运行本安装工具；无需填写Key。');}
  if(value.name!=='dsh-profile-desktop'||!value.dsh||!Array.isArray(value.dsh.profile?.bundles)||!value.dsh.profile.bundles.includes('@deepseek-ai/dsh-base'))failure('PROFILE_FORMAT','客户端配置格式不匹配，安装已停止，原配置未修改。');return {root,directory,file,value};
}
function compareVersions(left,right){
  const parse=value=>{const match=/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/.exec(value||'');if(!match)return null;const numbers=match.slice(1,4).map(Number);return numbers.every(Number.isSafeInteger)?{numbers,pre:match[4]?.split('.')||[]}:null;};
  const a=parse(left),b=parse(right);if(!a||!b)return null;
  for(let index=0;index<3;index++)if(a.numbers[index]!==b.numbers[index])return a.numbers[index]>b.numbers[index]?1:-1;
  if(!a.pre.length||!b.pre.length)return a.pre.length===b.pre.length?0:a.pre.length?-1:1;
  for(let index=0;index<Math.max(a.pre.length,b.pre.length);index++){
    const x=a.pre[index],y=b.pre[index];if(x===y)continue;if(x===undefined)return -1;if(y===undefined)return 1;
    const xn=/^\d+$/.test(x),yn=/^\d+$/.test(y);if(xn&&yn){const nx=BigInt(x),ny=BigInt(y);if(nx!==ny)return nx>ny?1:-1;continue;}if(xn!==yn)return xn?-1:1;return x>y?1:-1;
  }
  return 0;
}
async function installedAcademy(profile,nextVersion){
  const target=path.join(profile.directory,'node_modules','@qicheng','dsh-academy');let descriptor;
  try{const stat=await fsp.lstat(target);if(!stat.isDirectory()||stat.isSymbolicLink())failure('PROFILE_PATH','原学院插件不是普通目录，原版本尚未替换。');try{descriptor=JSON.parse(await fsp.readFile(path.join(target,'package.json'),'utf8'));}catch(error){if(error.code!=='ENOENT'&&!(error instanceof SyntaxError))throw error;}}
  catch(error){if(error.code!=='ENOENT')throw error;}
  if(descriptor?.name&&descriptor.name!==PACKAGE)failure('INSTALLED_PACKAGE','原学院目录中的插件身份不匹配，原文件尚未替换。');
  const previousVersion=typeof descriptor?.version==='string'?descriptor.version:null,order=compareVersions(previousVersion,nextVersion);
  if(order===1)failure('NEWER_VERSION','已安装学院插件 '+previousVersion+'，高于本包的 '+nextVersion+'。为避免误降级，原版本未替换；请使用最新安装包。');
  const registered=Object.hasOwn(profile.value.dependencies||{},PACKAGE)||profile.value.dsh.profile.bundles.includes(PACKAGE);
  return {previousVersion,operation:order===-1?'upgrade':order===0?'reinstall':descriptor||registered?'repair':'install'};
}
async function atomicJSON(file,value){const temporary=file+'.academy-'+crypto.randomUUID()+'.tmp';let handle;try{handle=await fsp.open(temporary,'wx',0o600);await handle.writeFile(JSON.stringify(value,null,2)+'\n');await handle.sync();await handle.close();handle=null;await fsp.rename(temporary,file);}finally{if(handle)await handle.close().catch(()=>{});await fsp.rm(temporary,{force:true}).catch(()=>{});}}
async function backUpProfile(profile){
  const directory=path.join(profile.directory,'.academy-install-backups',new Date().toISOString().replace(/[:.]/g,'-')+'-'+crypto.randomBytes(3).toString('hex'));await fsp.mkdir(directory,{recursive:true,mode:0o700});
  for(const name of ['package.json','pnpm-lock.yaml','pnpm-workspace.yaml','cordis.patch.yml']){const source=path.join(profile.directory,name);try{const stat=await fsp.lstat(source);if(!stat.isFile()||stat.isSymbolicLink())failure('PROFILE_PATH','客户端安装配置含非普通文件，原配置未修改。');await fsp.copyFile(source,path.join(directory,name));await fsp.chmod(path.join(directory,name),0o600);}catch(error){if(error.code!=='ENOENT')throw error;}}
  return directory;
}
async function hashFile(file){const hash=crypto.createHash('sha256');for await(const chunk of fs.createReadStream(file))hash.update(chunk);return hash.digest('hex');}
async function ensureDirectory(directory){try{await fsp.mkdir(directory,{mode:0o700});}catch(error){if(error.code!=='EEXIST')throw error;}const stat=await fsp.lstat(directory);if(!stat.isDirectory()||stat.isSymbolicLink())failure('PROFILE_PATH','学院安装目录不是普通目录，原配置未修改。');}
async function retainArchive(profile,kit){
  const root=path.join(profile.directory,'.academy-packages');await ensureDirectory(root);const directory=path.join(root,kit.manifest.sha256);await ensureDirectory(directory);const target=path.join(directory,kit.manifest.pluginFile);
  try{const stat=await fsp.lstat(target);if(!stat.isFile()||stat.isSymbolicLink()||await hashFile(target)!==kit.manifest.sha256)failure('ARCHIVE_CACHE','客户端内保留的学院安装包校验失败，原版本未替换。');return target;}catch(error){if(error.code!=='ENOENT')throw error;}
  const temporary=path.join(directory,'.archive-'+crypto.randomUUID()+'.tmp');try{await fsp.copyFile(kit.archive,temporary,fs.constants.COPYFILE_EXCL);await fsp.chmod(temporary,0o600);if(await hashFile(temporary)!==kit.manifest.sha256)failure('CHECKSUM','复制后的离线包校验失败，原版本未替换。');await fsp.rename(temporary,target);}finally{await fsp.rm(temporary,{force:true});}return target;
}
async function prepareStage(backup,archive){
  const home=path.join(backup,'stage-home'),directory=path.join(home,'profiles','desktop');await fsp.mkdir(directory,{recursive:true,mode:0o700});
  await atomicJSON(path.join(directory,'package.json'),{name:'dsh-profile-desktop',private:true,dependencies:{[PACKAGE]:'file:'+archive},dsh:{profile:{bundles:['@deepseek-ai/dsh-base','@deepseek-ai/dsh-web-app']}}});
  await fsp.writeFile(path.join(directory,'pnpm-workspace.yaml'),'packages:\n  - .\nnodeLinker: hoisted\nautoInstallPeers: false\n',{mode:0o600});await fsp.writeFile(path.join(directory,'cordis.yml'),'[]\n',{mode:0o600});await fsp.writeFile(path.join(directory,'cordis.patch.yml'),'[]\n',{mode:0o600});return {home,directory,module:path.join(directory,'node_modules','@qicheng','dsh-academy')};
}
async function unchangedConfiguration(profile,backup){
  for(const name of ['package.json','pnpm-lock.yaml','pnpm-workspace.yaml','cordis.patch.yml']){
    let before=null,current=null;try{before=await fsp.readFile(path.join(backup,name));}catch(error){if(error.code!=='ENOENT')throw error;}try{current=await fsp.readFile(path.join(profile.directory,name));}catch(error){if(error.code!=='ENOENT')throw error;}
    if(before===null?current!==null:current===null||!before.equals(current))failure('PROFILE_CHANGED','安装暂存期间客户端配置已有变化，学院尚未替换原版本。请停止其它插件操作后重试。');
  }
}
async function promoteStage(profile,stage,archive,backup,manifest,existing){
  const descriptor=JSON.parse(await fsp.readFile(path.join(stage.module,'package.json'),'utf8')),sourceStat=await fsp.lstat(stage.module);if(!sourceStat.isDirectory()||sourceStat.isSymbolicLink()||descriptor.name!==PACKAGE||descriptor.version!==manifest.packageVersion||descriptor.engines?.dsh!==RUNTIME)failure('STAGED_PACKAGE','暂存的插件身份不匹配，原版本尚未替换。');
  await unchangedConfiguration(profile,backup);
  const modules=path.join(profile.directory,'node_modules'),scope=path.join(modules,'@qicheng'),target=path.join(scope,'dsh-academy'),previous=path.join(backup,'previous-academy-module'),rejected=path.join(backup,'uncommitted-academy-module');await ensureDirectory(modules);await ensureDirectory(scope);
  const original=await fsp.readFile(path.join(backup,'package.json')),value=JSON.parse(original.toString('utf8'));value.dependencies={...value.dependencies,[PACKAGE]:'file:'+archive};if(!value.dsh.profile.bundles.includes(PACKAGE))value.dsh.profile.bundles.push(PACKAGE);
  let movedPrevious=false,movedNew=false,committedManifest=false;
  try{
    try{await fsp.lstat(target);await fsp.rename(target,previous);movedPrevious=true;}catch(error){if(error.code!=='ENOENT')throw error;}
    await fsp.rename(stage.module,target);movedNew=true;await atomicJSON(profile.file,value);committedManifest=true;
    await atomicJSON(path.join(backup,'transaction-result.json'),{status:'committed',runtime:RUNTIME,installerRevision:INSTALLER_REVISION,packageVersion:manifest.packageVersion,...existing,sha256:manifest.sha256,previousModuleRetained:movedPrevious,lockFilesChanged:false});
  }catch(error){
    let restored=true;
    try{if(committedManifest||!(await fsp.readFile(profile.file)).equals(original)){const temporary=profile.file+'.academy-restore-'+crypto.randomUUID()+'.tmp';await fsp.writeFile(temporary,original,{mode:0o600,flag:'wx'});await fsp.rename(temporary,profile.file);}}catch{restored=false;}
    try{if(movedNew)await fsp.rename(target,rejected);if(movedPrevious)await fsp.rename(previous,target);}catch{restored=false;}
    if(!restored)failure('RESTORE_REQUIRED','安装提交未完成，自动恢复也未完全成功。请不要启动客户端；原配置和原学院模块仍在 '+backup+'，请联系维护者恢复，勿清除学习文件。');
    failure('COMMIT_RESTORED','安装提交未完成，已恢复原配置和原学院模块。备份在 '+backup+'；其它插件与锁文件没有替换，请联系维护者后重试。');
  }
}
async function install(options={}){
  const execute=options.execute||run,env={...process.env,...options.env},platform=options.platform||process.platform,kit=await loadManifest(options.kitDirectory||__dirname),installation=options.installation||discoverInstallation({platform,home:options.userHome||os.homedir(),env,app:options.app});
  const commandEnv={...env,ELECTRON_RUN_AS_NODE:'1',COREPACK_ENABLE_NETWORK:'0',npm_config_update_notifier:'false',npm_config_registry:'http://127.0.0.1:9'};
  await ensureStopped(installation,{execute,env:commandEnv});const version=await execute(runtimeCommand(installation,['--version']),{env:commandEnv,timeoutMs:15000});if(version.code!==0||version.output.trim()!==RUNTIME)failure('VERSION','本离线包仅适配官方客户端 '+RUNTIME+'。当前客户端版本不同；尚未安装插件，请从 '+OFFICIAL_DOWNLOAD+' 核对对应版本。');
  const home=options.home||env.DSH_HOME||path.join(options.userHome||os.homedir(),'.dsh'),profile=await profileInfo(home),lock=path.join(profile.directory,'.academy-offline-install.lock');let held;
  try{held=await fsp.open(lock,'wx',0o600);await held.writeFile(String(process.pid));}catch(error){if(error.code==='EEXIST')failure('INSTALL_BUSY','另一项学院安装尚未结束。请等它完成；若上次被中断，请联系维护者核对安装锁，勿删除学习记录。');throw error;}
  let backup;
  try{
    const existing=await installedAcademy(profile,kit.manifest.packageVersion);
    backup=await backUpProfile(profile);const archive=await retainArchive(profile,kit),stage=await prepareStage(backup,archive),storeDirectory=path.join(backup,'empty-package-store');await fsp.mkdir(storeDirectory,{mode:0o700});
    const result=await execute(runtimeCommand(installation,['plugin','--profile','desktop','add','--offline','--ignore-scripts','--config.auto-install-peers=false','--registry=http://127.0.0.1:9','--store-dir='+storeDirectory,archive]),{env:{...commandEnv,DSH_HOME:stage.home},timeoutMs:180000});
    if(result.code!==0){const diagnostic=result.output?.match(/\bERR_(?:PNPM|DSH)_[A-Z0-9_]+\b/)?.[0]||'EXIT_'+String(result.code);await atomicJSON(path.join(backup,'transaction-result.json'),{status:'stage-failed',diagnostic,originalConfigurationUntouched:true});failure('OFFLINE_INSTALL','离线依赖暂存失败（'+diagnostic+'），原配置和原学院模块未替换。请保留完整ZIP并联系维护者；备份在 '+backup+'。本工具不会联网补装或要求填写Key。');}
    await promoteStage(profile,stage,archive,backup,kit.manifest,existing);
    const action={install:'安装',upgrade:'升级',reinstall:'重新安装',repair:'修复安装'}[existing.operation],versions=existing.previousVersion?existing.previousVersion+' → '+kit.manifest.packageVersion:kit.manifest.packageVersion;
    return {runtime:RUNTIME,installerRevision:INSTALLER_REVISION,packageVersion:kit.manifest.packageVersion,...existing,backupDirectory:backup,profileDirectory:profile.directory,enabled:true,message:'学院插件已'+action+'并启用（'+versions+'）。原学习记录、设备身份和作品保持原位。请重新打开 DeepSeek Harness；欢迎页可点 Add API Key → Set up later。回学院网页点“连接本机客户端”，无需在客户端再次填写Key。'};
  }finally{await held.close();await fsp.rm(lock,{force:true});}
}
function parseArguments(args){const result={};for(let index=0;index<args.length;index++){const key=args[index],value=args[++index];if(!['--app','--kit','--home'].includes(key)||!value)failure('ARGUMENTS','安装参数不完整，请完整解压离线包后双击安装入口。');result[key==='--kit'?'kitDirectory':key.slice(2)]=value;}return result;}
if(require.main===module)install(parseArguments(process.argv.slice(2))).then(result=>{console.log('安装工具修订：'+result.installerRevision);console.log(result.message);console.log('配置备份：'+result.backupDirectory);}).catch(error=>{console.error(error instanceof InstallError?error.message:'安装未完成，原配置备份已保留。请保留完整离线包并联系维护者，不要修改系统安全设置。');process.exitCode=1;});
module.exports={RUNTIME,PACKAGE,INSTALLER_REVISION,InstallError,installationCandidates,installationAt,discoverInstallation,runtimeCommand,processRows,applicationIsRunning,loadManifest,profileInfo,backUpProfile,install,parseArguments};
