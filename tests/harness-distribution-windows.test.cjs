'use strict';

/* Actual Windows cmd/PowerShell parser and scoped registry tests. Picker tests
 * replace only OpenFileDialog construction; no GUI mouse acceptance is inferred. */
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),{randomUUID}=require('node:crypto'),{spawn}=require('node:child_process');
const {inlinePowerShell,buildLauncher}=require('../scripts/build-windows-launcher.cjs');
const windows=process.platform==='win32',ps=path.win32.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
const registryPrefix='Software\\Microsoft\\Windows\\CurrentVersion';
function command(file,args,options={}){return new Promise((resolve,reject)=>{
  const child=spawn(file,args,{stdio:['pipe','pipe','pipe'],shell:false,windowsHide:true,...options});let output='';
  for(const stream of [child.stdout,child.stderr])stream.on('data',chunk=>{output+=chunk.toString('utf8');});
  const deadline=setTimeout(()=>{
    // Killing only cmd.exe leaves a descendant PowerShell dialog holding the
    // inherited pipes open. The fixture must also stop its own process tree.
    if(child.pid){const stop=spawn(path.win32.join(process.env.SystemRoot,'System32','taskkill.exe'),['/PID',String(child.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'});stop.on('error',()=>child.kill());}
    reject(Error('Windows fixture exceeded its 30-second deadline. Output: '+output));
  },30000);
  child.on('error',error=>{clearTimeout(deadline);reject(error);});child.stdin.end('\r\n');
  child.on('close',(code,signal)=>{clearTimeout(deadline);signal?reject(Error('Windows fixture stopped: '+signal+'. Output: '+output)):resolve({code,output});});
});}
const psCommand=(script,options={})=>command(ps,['-NoProfile','-STA','-Command',script],options);
async function fixture(t){
  const directory=await fs.mkdtemp(path.join(os.tmpdir(),'Academy custom 字面 !&()^% ')),kit=path.join(directory,'Kit 空格 !&()^%'),application=path.join(directory,'Installed elsewhere, with spaces !&()^%'),exe=path.join(application,'DeepSeek Harness.exe'),capture=path.join(directory,'argv.json'),namespace='Software\\QichengAcademyLauncherTests\\'+randomUUID();await fs.mkdir(kit);await fs.mkdir(application);await fs.copyFile(process.execPath,exe);await fs.writeFile(path.join(kit,'install.cjs'),'require("node:fs").writeFileSync(process.env.ACADEMY_CMD_CAPTURE,JSON.stringify({args:process.argv.slice(2),electron:process.env.ELECTRON_RUN_AS_NODE}));process.exitCode=17;\n');
  const environment={...process.env,academyKit:kit+path.sep+'.',ACADEMY_CMD_CAPTURE:capture,ACADEMY_REGISTRY_NAMESPACE:namespace,QICHENG_HARNESS_APP:path.join(directory,'Missing.exe'),LOCALAPPDATA:directory,PROGRAMFILES:directory,'PROGRAMFILES(X86)':directory};
  const clear=()=>psCommand('foreach($v in @([Microsoft.Win32.RegistryView]::Registry64,[Microsoft.Win32.RegistryView]::Registry32)) { $k=[Microsoft.Win32.RegistryKey]::OpenBaseKey([Microsoft.Win32.RegistryHive]::CurrentUser,$v); try { $k.DeleteSubKeyTree($env:ACADEMY_REGISTRY_NAMESPACE,$false) } finally { $k.Dispose() } };',{env:environment});t.after(async()=>{await clear();await fs.rm(directory,{recursive:true,force:true});});
  async function setRegistry(values,{kind='uninstall',view='Registry64'}={}){
    // WinPS 5.1 cannot ConvertFrom-Json an object with an empty property name.
    // The registry's default value uses that name, so pass explicit entry pairs.
    const entries=Object.entries(values).map(([name,value])=>({name,value}));
    const result=await psCommand('$ErrorActionPreference=\'Stop\'; $v=ConvertFrom-Json $env:ACADEMY_REGISTRY_VALUES; $b=[Microsoft.Win32.RegistryKey]::OpenBaseKey([Microsoft.Win32.RegistryHive]::CurrentUser,[Microsoft.Win32.RegistryView]::'+view+'); try { $k=$b.CreateSubKey($env:ACADEMY_REGISTRY_NAMESPACE+\''+(kind==='app'?'\\App Paths\\DeepSeek Harness.exe':'\\Uninstall\\fixture-entry')+'\'); try { foreach($p in $v) { $k.SetValue([string]$p.name,[string]$p.value) } } finally { $k.Dispose() } } finally { $b.Dispose() };',{env:{...environment,ACADEMY_REGISTRY_VALUES:JSON.stringify(entries)}});assert.equal(result.code,0,result.output);
  }
  function scoped(source){return source.split(registryPrefix).join(namespace);}
  async function discovered(){
    const script=scoped(inlinePowerShell()),pickerStart=script.indexOf('if(-not $exe) { try { Add-Type');assert.ok(pickerStart>0);
    const result=await psCommand(script.slice(0,pickerStart)+'[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); [Console]::Write($exe);',{env:environment});assert.equal(result.code,0,result.output);return result.output;
  }
  async function runLauncher({picker}={}){
    let source=scoped(buildLauncher());const stub=picker===undefined?"function New-Object { [Console]::Error.WriteLine('Registry fixture was not discovered; refusing to open a real dialog.'); exit 91 }; ":"function New-Object { param([string]$TypeName); if($TypeName -ne 'System.Windows.Forms.OpenFileDialog') { throw 'Unexpected fixture service' }; $o=[pscustomobject]@{Title='';Filter='';CheckFileExists=$false;Multiselect=$false;FileName=$env:ACADEMY_PICKER_FILE}; $o | Add-Member -MemberType ScriptMethod -Name ShowDialog -Value { if($env:ACADEMY_PICKER_FILE) { return [System.Windows.Forms.DialogResult]::OK }; return [System.Windows.Forms.DialogResult]::Cancel }; $o | Add-Member -MemberType ScriptMethod -Name Dispose -Value {}; return $o }; ";source=source.replace('-Command "','-Command "'+stub);
    await fs.writeFile(path.join(kit,'Install.cmd'),source,'ascii');const response=await command(process.env.ComSpec||path.win32.join(process.env.SystemRoot,'System32','cmd.exe'),['/d','/c','Install.cmd'],{cwd:kit,env:{...environment,...(picker===undefined?{}:{ACADEMY_PICKER_FILE:picker})}});return response;
  }
  async function captured(){return JSON.parse(await fs.readFile(capture,'utf8'));}
  return {directory,kit,application,exe,capture,namespace,environment,setRegistry,scoped,discovered,runLauncher,captured,clear};
}

test('the visible inline fallback searches exact registry identities and never runs an uninstaller or a script file',()=>{
  const source=inlinePowerShell();assert.match(source,/RegistryHive\]::CurrentUser/);assert.match(source,/RegistryHive\]::LocalMachine/);assert.match(source,/RegistryView\]::Registry64/);assert.match(source,/RegistryView\]::Registry32/);assert.match(source,/GetValue\('DisplayName'\)\)\.Trim\(\) -ieq 'DeepSeek Harness'/);assert.match(source,/GetValue\('InstallLocation'\)/);assert.match(source,/GetValue\('DisplayIcon'\)/);assert.match(source,/GetValue\('UninstallString'\)/);assert.match(source,/& \$exe '--expose-internals' \$script '--app' \$exe '--kit' \$env:academyKit/);assert.doesNotMatch(source,/&\s*\$uninstaller|Invoke-Expression|ScriptBlock|ReadAllText|ExecutionPolicy|EncodedCommand|\.ps1\b|DownloadFile|WebClient|Invoke-WebRequest|SetValue|CreateSubKey/i);assert.ok(source.length<7000);
});

for(const variant of ['install-location','quoted-icon','unquoted-icon','uninstaller-directory','app-paths'])test('Windows native discovery uses '+variant+' at a non-default path with literal arguments',{skip:!windows},async t=>{
  console.error('[Windows fixture] '+variant+': creating scoped registry entry');
  const f=await fixture(t);if(variant==='install-location')await f.setRegistry({DisplayName:'DeepSeek Harness',InstallLocation:f.application});if(variant==='quoted-icon')await f.setRegistry({DisplayName:'DeepSeek Harness',DisplayIcon:'"'+f.exe+'",0'});if(variant==='unquoted-icon')await f.setRegistry({DisplayName:'DeepSeek Harness',DisplayIcon:f.exe+',-2'});if(variant==='uninstaller-directory')await f.setRegistry({DisplayName:'DeepSeek Harness',UninstallString:'"'+path.join(f.application,'Uninstall DeepSeek Harness.exe')+'" /currentuser /S'});if(variant==='app-paths')await f.setRegistry({'':f.exe},{kind:'app'});
  console.error('[Windows fixture] '+variant+': checking PowerShell discovery');assert.equal(await f.discovered(),f.exe);
  console.error('[Windows fixture] '+variant+': launching real CMD and PowerShell');
  const result=await f.runLauncher();assert.equal(result.code,17,result.output);assert.deepEqual(await f.captured(),{args:['--app',f.exe,'--kit',f.kit+path.sep+'.'],electron:'1'});
});

test('Windows registry32 and registry64 are both readable through isolated fixture views',{skip:!windows},async t=>{
  const f=await fixture(t);for(const view of ['Registry32','Registry64']){await f.clear();await f.setRegistry({DisplayName:'DeepSeek Harness',InstallLocation:f.application},{view});const script=f.scoped(inlinePowerShell()),beforePicker=script.slice(0,script.indexOf('if(-not $exe) { try { Add-Type'));const result=await psCommand(beforePicker+'[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); [Console]::Write($exe);',{env:f.environment});assert.equal(result.code,0,result.output);assert.equal(result.output,f.exe);}
});

test('Windows fallback file selection passes a chosen installed executable without requiring environment setup',{skip:!windows},async t=>{
  const f=await fixture(t),result=await f.runLauncher({picker:f.exe});assert.equal(result.code,17,result.output);assert.deepEqual(await f.captured(),{args:['--app',f.exe,'--kit',f.kit+path.sep+'.'],electron:'1'});
});

test('Windows file selection cancellation exits without starting Node or touching an installation profile',{skip:!windows},async t=>{
  const f=await fixture(t);await f.setRegistry({DisplayName:'Different application',InstallLocation:f.application});const result=await f.runLauncher({picker:''});assert.equal(result.code,1,result.output);assert.match(result.output,/Selection cancelled\. No changes were made/);await assert.rejects(fs.stat(f.capture),{code:'ENOENT'});assert.equal((await fs.readdir(f.directory)).includes('profiles'),false);
});
