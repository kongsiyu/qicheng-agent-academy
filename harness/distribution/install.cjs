#!/usr/bin/env node
'use strict';

/* Offline installer. The installed official Desktop owns Node and its CLI;
 * this tool changes only that initialized profile and the Academy bundle. */
const fs=require('node:fs'),fsp=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {spawn}=require('node:child_process');
const RUNTIME='0.2.2-rc.5',PACKAGE='@qicheng/dsh-academy',OFFICIAL_DOWNLOAD='https://www.deepseek.com/download/';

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
  const required=['schemaVersion','runtime','packageName','packageVersion','pluginFile','sha256','offline'],allowed=[...required,'bytes','testedPlatform','browserPrerequisite'];if(!manifest||typeof manifest!=='object'||Array.isArray(manifest)||Object.keys(manifest).some(key=>!allowed.includes(key))||required.some(key=>!Object.hasOwn(manifest,key))||manifest.schemaVersion!==1||manifest.runtime!==RUNTIME||manifest.packageName!==PACKAGE||manifest.offline!==true||typeof manifest.packageVersion!=='string'||!/^\d+\.\d+\.\d+(?:[-.][a-zA-Z0-9.-]+)?$/.test(manifest.packageVersion)||typeof manifest.pluginFile!=='string'||!manifest.pluginFile.endsWith('.tgz')||manifest.pluginFile.length>200||/[\\/\r\n\u0000]/.test(manifest.pluginFile)||typeof manifest.sha256!=='string'||!/^[a-f0-9]{64}$/.test(manifest.sha256)||manifest.bytes!==undefined&&(!Number.isSafeInteger(manifest.bytes)||manifest.bytes<1)||manifest.testedPlatform!==undefined&&!['darwin-arm64','darwin-x64','win32-x64'].includes(manifest.testedPlatform)||manifest.browserPrerequisite!==undefined&&(typeof manifest.browserPrerequisite!=='string'||manifest.browserPrerequisite.length>1000))failure('MANIFEST','本包的课程插件版本或离线清单不匹配，请重新下载适配 rc.5 的完整离线包。');
  const archive=path.join(kit,manifest.pluginFile);let stat,actual;try{stat=await fsp.lstat(archive);actual=await fsp.realpath(archive);}catch{failure('PACKAGE_MISSING','没有找到插件文件。请先完整解压ZIP，不要只打开其中一个脚本。');}
  if(!stat.isFile()||stat.isSymbolicLink()||actual!==archive||stat.size<1||stat.size>512*1024*1024||manifest.bytes!==undefined&&stat.size!==manifest.bytes)failure('PACKAGE_INVALID','离线插件文件类型或大小无效，请重新下载完整ZIP。');
  const digest=crypto.createHash('sha256');for await(const chunk of fs.createReadStream(archive))digest.update(chunk);if(digest.digest('hex')!==manifest.sha256)failure('CHECKSUM','离线插件文件校验失败，尚未修改客户端。请重新下载完整ZIP。');return {kit,archive,manifest};
}
async function profileInfo(home){
  const root=path.resolve(home),directory=path.join(root,'profiles','desktop'),file=path.join(directory,'package.json');let value,stat;
  try{for(const name of [root,path.join(root,'profiles'),directory]){const s=await fsp.lstat(name);if(!s.isDirectory()||s.isSymbolicLink())failure('PROFILE_PATH','客户端配置目录不是普通目录，安装已停止，原配置未修改。');}stat=await fsp.lstat(file);if(!stat.isFile()||stat.isSymbolicLink())failure('PROFILE_PATH','客户端配置文件不是普通文件。');value=JSON.parse(await fsp.readFile(file,'utf8'));}catch(error){if(error instanceof InstallError)throw error;failure('FIRST_LAUNCH','请先打开官方客户端一次：欢迎页点 Add API Key → Set up later，然后彻底退出客户端，再运行本安装工具；无需填写Key。');}
  if(value.name!=='dsh-profile-desktop'||!value.dsh||!Array.isArray(value.dsh.profile?.bundles)||!value.dsh.profile.bundles.includes('@deepseek-ai/dsh-base'))failure('PROFILE_FORMAT','客户端配置格式不匹配，安装已停止，原配置未修改。');return {root,directory,file,value};
}
async function atomicJSON(file,value){const temporary=file+'.academy-'+crypto.randomUUID()+'.tmp',handle=await fsp.open(temporary,'wx',0o600);try{await handle.writeFile(JSON.stringify(value,null,2)+'\n');await handle.sync();}finally{await handle.close();}try{await fsp.rename(temporary,file);}catch(error){await fsp.rm(temporary,{force:true});throw error;}}
async function backUpProfile(profile){
  const directory=path.join(profile.directory,'.academy-install-backups',new Date().toISOString().replace(/[:.]/g,'-')+'-'+crypto.randomBytes(3).toString('hex'));await fsp.mkdir(directory,{recursive:true,mode:0o700});
  for(const name of ['package.json','pnpm-lock.yaml','pnpm-workspace.yaml','cordis.patch.yml']){const source=path.join(profile.directory,name);try{const stat=await fsp.lstat(source);if(!stat.isFile()||stat.isSymbolicLink())failure('PROFILE_PATH','客户端安装配置含非普通文件，原配置未修改。');await fsp.copyFile(source,path.join(directory,name));await fsp.chmod(path.join(directory,name),0o600);}catch(error){if(error.code!=='ENOENT')throw error;}}
  return directory;
}
async function install(options={}){
  const execute=options.execute||run,env={...process.env,...options.env},platform=options.platform||process.platform,kit=await loadManifest(options.kitDirectory||__dirname),installation=options.installation||discoverInstallation({platform,home:options.userHome||os.homedir(),env,app:options.app});
  const commandEnv={...env,ELECTRON_RUN_AS_NODE:'1',COREPACK_ENABLE_NETWORK:'0',npm_config_update_notifier:'false',npm_config_registry:'http://127.0.0.1:9'};
  await ensureStopped(installation,{execute,env:commandEnv});const version=await execute(runtimeCommand(installation,['--version']),{env:commandEnv,timeoutMs:15000});if(version.code!==0||version.output.trim()!==RUNTIME)failure('VERSION','本离线包仅适配官方客户端 '+RUNTIME+'。当前客户端版本不同；尚未安装插件，请从 '+OFFICIAL_DOWNLOAD+' 核对对应版本。');
  const home=options.home||env.DSH_HOME||path.join(options.userHome||os.homedir(),'.dsh'),profile=await profileInfo(home),lock=path.join(profile.directory,'.academy-offline-install.lock');let held;
  try{held=await fsp.open(lock,'wx',0o600);await held.writeFile(String(process.pid));}catch(error){if(error.code==='EEXIST')failure('INSTALL_BUSY','另一项学院安装尚未结束。请等它完成；若上次被中断，请联系维护者核对安装锁，勿删除学习记录。');throw error;}
  let backup;
  try{
    backup=await backUpProfile(profile);const storeDirectory=path.join(backup,'empty-package-store');await fsp.mkdir(storeDirectory,{mode:0o700});
    const result=await execute(runtimeCommand(installation,['plugin','--profile','desktop','add','--offline','--ignore-scripts','--config.auto-install-peers=false','--registry=http://127.0.0.1:9','--store-dir='+storeDirectory,kit.archive]),{env:{...commandEnv,DSH_HOME:profile.root},timeoutMs:180000});
    if(result.code!==0)failure('OFFLINE_INSTALL','离线依赖安装未完成，尚未自动启用学院插件。请保留完整ZIP并联系维护者；安装前配置备份在 '+backup+'。本工具不会联网补装或要求填写Key。');
    const current=await profileInfo(profile.root);if(!current.value.dsh.profile.bundles.includes(PACKAGE)){current.value.dsh.profile.bundles.push(PACKAGE);await atomicJSON(current.file,current.value);}
    return {runtime:RUNTIME,packageVersion:kit.manifest.packageVersion,backupDirectory:backup,profileDirectory:profile.directory,enabled:true,message:'学院插件已离线安装并启用。请重新打开 DeepSeek Harness；欢迎页可点 Add API Key → Set up later。回学院网页点“连接本机客户端”，无需在客户端再次填写Key。'};
  }finally{await held.close();await fsp.rm(lock,{force:true});}
}
function parseArguments(args){const result={};for(let index=0;index<args.length;index++){const key=args[index],value=args[++index];if(!['--app','--kit','--home'].includes(key)||!value)failure('ARGUMENTS','安装参数不完整，请完整解压离线包后双击安装入口。');result[key==='--kit'?'kitDirectory':key.slice(2)]=value;}return result;}
if(require.main===module)install(parseArguments(process.argv.slice(2))).then(result=>{console.log(result.message);console.log('配置备份：'+result.backupDirectory);}).catch(error=>{console.error(error instanceof InstallError?error.message:'安装未完成，原配置备份已保留。请保留完整离线包并联系维护者，不要修改系统安全设置。');process.exitCode=1;});
module.exports={RUNTIME,PACKAGE,InstallError,installationCandidates,installationAt,discoverInstallation,runtimeCommand,processRows,applicationIsRunning,loadManifest,profileInfo,backUpProfile,install,parseArguments};
