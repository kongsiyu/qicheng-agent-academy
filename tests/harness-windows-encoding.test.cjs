'use strict';

/* Real cmd.exe + Windows PowerShell 5.1 native-output decoding. The copied
 * Node executable is a transport fixture, not an official Harness install. */
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),{randomUUID}=require('node:crypto'),{spawn}=require('node:child_process');
const {buildLauncher}=require('../scripts/build-windows-launcher.cjs');
const windows=process.platform==='win32',ps=path.win32.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
const message='学院插件已离线安装并启用。请重新打开 DeepSeek Harness；Add API Key → Set up later。',backup='配置备份：C:\\Users\\学员\\.dsh\\profiles\\desktop\\.academy-install-backups\\升级测试';
function command(file,args,options={}){return new Promise((resolve,reject)=>{
  const child=spawn(file,args,{stdio:['pipe','pipe','pipe'],shell:false,windowsHide:true,...options}),chunks=[];let settled=false;
  const timer=setTimeout(()=>{if(child.pid){const stop=spawn(path.win32.join(process.env.SystemRoot,'System32','taskkill.exe'),['/PID',String(child.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'});stop.on('error',()=>child.kill());}finish(Error('Native encoding fixture exceeded its 30-second deadline.'));},30000);
  function finish(error,code){if(settled)return;settled=true;clearTimeout(timer);if(error)reject(error);else resolve({code,output:Buffer.concat(chunks).toString('utf8')});}
  for(const stream of [child.stdout,child.stderr])stream.on('data',chunk=>chunks.push(chunk));child.on('error',error=>finish(error));child.on('close',code=>finish(null,code));child.stdin.end('\r\n');
});}
const psCommand=(script,env)=>command(ps,['-NoProfile','-STA','-Command',script],{env});

async function fixture(t){
  const directory=await fs.mkdtemp(path.join(os.tmpdir(),'Academy encoding 中文 !&()^% ')),kit=path.join(directory,'Kit 空格'),app=path.join(directory,'自定义安装目录'),exe=path.join(app,'DeepSeek Harness.exe'),namespace='Software\\QichengAcademyEncodingTests\\'+randomUUID(),capture=path.join(directory,'argv.json');await fs.mkdir(kit);await fs.mkdir(app);await fs.copyFile(process.execPath,exe);
  const env={...process.env,ACADEMY_ENCODING_APP:app,ACADEMY_ENCODING_NAMESPACE:namespace,ACADEMY_ENCODING_MESSAGE:message,ACADEMY_ENCODING_BACKUP:backup,ACADEMY_ENCODING_CAPTURE:capture,ACADEMY_ENCODING_TRANSCRIPT:path.join(directory,'unicode-transcript.txt'),QICHENG_HARNESS_APP:path.join(directory,'Missing.exe'),LOCALAPPDATA:directory,PROGRAMFILES:directory,'PROGRAMFILES(X86)':directory};
  await fs.writeFile(path.join(kit,'install.cjs'),'require("node:fs").writeFileSync(process.env.ACADEMY_ENCODING_CAPTURE,JSON.stringify(process.argv.slice(2))); console.log(process.env.ACADEMY_ENCODING_MESSAGE); console.log(process.env.ACADEMY_ENCODING_BACKUP); process.exitCode=17;\n');
  t.after(async()=>{await psCommand('$b=[Microsoft.Win32.RegistryKey]::OpenBaseKey([Microsoft.Win32.RegistryHive]::CurrentUser,[Microsoft.Win32.RegistryView]::Registry64); try { $b.DeleteSubKeyTree($env:ACADEMY_ENCODING_NAMESPACE,$false) } finally { $b.Dispose() };',env);await fs.rm(directory,{recursive:true,force:true});});
  return {directory,kit,app,exe,namespace,capture,env};
}

for(const route of ['direct','registry-fallback'])test('Windows native '+route+' preserves Chinese UTF-8 output and literal Unicode paths',{skip:!windows},async t=>{
  const f=await fixture(t);let source=buildLauncher(),env=f.env;
  if(route==='direct')env={...env,QICHENG_HARNESS_APP:f.exe};
  else{
    const registered=await psCommand('$ErrorActionPreference=\'Stop\'; $b=[Microsoft.Win32.RegistryKey]::OpenBaseKey([Microsoft.Win32.RegistryHive]::CurrentUser,[Microsoft.Win32.RegistryView]::Registry64); try { $k=$b.CreateSubKey($env:ACADEMY_ENCODING_NAMESPACE+\'\\Uninstall\\fixture\'); try { $k.SetValue(\'DisplayName\',\'DeepSeek Harness\'); $k.SetValue(\'InstallLocation\',$env:ACADEMY_ENCODING_APP) } finally { $k.Dispose() } } finally { $b.Dispose() };',env);assert.equal(registered.code,0,registered.output);
    source=source.split('Software\\Microsoft\\Windows\\CurrentVersion').join(f.namespace);
    // Force the historical Chinese Windows decoding setting even if this
    // hosted runner defaults to UTF-8. The launcher must handle the boundary.
    // Capture the Unicode string reaching the host, before console re-encoding.
    // Merely comparing pipe bytes would miss a GBK decode/re-encode round trip.
    source=source.replace('-Command "','-Command "[Console]::OutputEncoding=[Text.Encoding]::GetEncoding(936); function Out-Host { process { [IO.File]::AppendAllText($env:ACADEMY_ENCODING_TRANSCRIPT,([string]$_)+[Environment]::NewLine,[Text.UTF8Encoding]::new($false)); $_ | Microsoft.PowerShell.Core\\Out-Host } }; ');
  }
  await fs.writeFile(path.join(f.kit,'Install.cmd'),source,'ascii');const result=await command(process.env.ComSpec||path.win32.join(process.env.SystemRoot,'System32','cmd.exe'),['/d','/c','Install.cmd'],{cwd:f.kit,env});
  assert.equal(result.code,17,result.output);assert.ok(result.output.includes(message),'Exact Chinese success output must survive native decoding: '+result.output);assert.ok(result.output.includes(backup),'Exact Unicode backup path must survive native decoding: '+result.output);
  if(route==='registry-fallback')assert.equal(await fs.readFile(env.ACADEMY_ENCODING_TRANSCRIPT,'utf8'),message+'\r\n'+backup+'\r\n','PowerShell host must receive the original Unicode, not GBK mojibake hidden by byte re-encoding');
  assert.deepEqual(JSON.parse(await fs.readFile(f.capture,'utf8')),['--app',f.exe,'--kit',f.kit+path.sep+'.']);
});
