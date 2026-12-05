'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),{spawn}=require('node:child_process');
const Installer=require('../harness/distribution/install.cjs');
const root=path.resolve(__dirname,'..'),distribution=path.join(root,'harness/distribution');
const digest=value=>crypto.createHash('sha256').update(value).digest('hex');
async function fixture(t){
  const directory=await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(),'学院离线 安装-'))),kit=path.join(directory,'课程 包 $literal'),home=path.join(directory,'空学习空间'),profile=path.join(home,'profiles/desktop');await fs.mkdir(kit,{recursive:true});await fs.mkdir(profile,{recursive:true});
  const bytes=Buffer.from('EXPLICIT_UNIT_ARCHIVE_BYTES_NOT_A_REAL_PLUGIN'),pluginFile='学院插件 离线.tgz';await fs.writeFile(path.join(kit,pluginFile),bytes);const manifest={schemaVersion:1,runtime:Installer.RUNTIME,packageName:Installer.PACKAGE,packageVersion:'0.2.0',pluginFile,sha256:digest(bytes),offline:true};await fs.writeFile(path.join(kit,'release-manifest.json'),JSON.stringify(manifest));
  const before={name:'dsh-profile-desktop',private:true,dependencies:{'existing-plugin':'1.2.3'},dsh:{profile:{bundles:['@deepseek-ai/dsh-base','@deepseek-ai/dsh-web-app','existing-plugin'],keep:{value:'保留'}}},custom:'ORIGINAL_PROFILE_KEEP'};await fs.writeFile(path.join(profile,'package.json'),JSON.stringify(before));await fs.writeFile(path.join(profile,'cordis.patch.yml'),'# ORIGINAL_PATCH_KEEP\n[]\n');await fs.writeFile(path.join(profile,'pnpm-workspace.yaml'),'nodeLinker: hoisted\nautoInstallPeers: false\n');await fs.writeFile(path.join(home,'ordinary-model-credentials.txt'),'ORIGINAL_MODEL_STATE_NOT_READ_OR_MODIFIED');
  t.after(()=>fs.rm(directory,{recursive:true,force:true}));const installation=Installer.installationAt(path.join(directory,'官方 客户端.app'),{platform:'darwin'});return {directory,kit,home,profile,manifest,before,installation};
}

test('macOS and Windows discovery preserves spaces and Unicode and resolves only official installed resource locations',()=>{
  assert.deepEqual(Installer.installationCandidates({platform:'darwin',home:'/Users/小林 空格',env:{}}),['/Users/小林 空格/Applications/DeepSeek Harness.app','/Applications/DeepSeek Harness.app']);
  const windows=Installer.installationCandidates({platform:'win32',home:'C:\\Users\\小林',env:{LOCALAPPDATA:'C:\\Users\\小林 空格\\AppData\\Local',PROGRAMFILES:'C:\\Program Files'}});assert.equal(windows[0],'C:\\Users\\小林 空格\\AppData\\Local\\Programs\\DeepSeek Harness\\DeepSeek Harness.exe');
  const found=Installer.discoverInstallation({platform:'win32',env:{QICHENG_HARNESS_APP:'D:\\工具 空格\\DeepSeek Harness.exe'},exists:()=>true});assert.equal(found.cliEntry,'D:\\工具 空格\\resources\\app.asar\\dsh\\node_modules\\@deepseek-ai\\dsh-desktop-host\\lib\\cli.js');
  const command=Installer.runtimeCommand(found,['plugin','--profile','desktop','add','C:\\我的 下载\\学院.tgz']);assert.equal(command.file,found.executable);assert.equal(command.args.at(-1),'C:\\我的 下载\\学院.tgz');assert.equal('shell' in command,false);
  assert.throws(()=>Installer.discoverInstallation({platform:'darwin',home:'/Users/none',env:{},exists:()=>false}),error=>error.code==='APP_NOT_FOUND'&&error.message.includes('无需另装 Node'));
  assert.throws(()=>Installer.installationAt('relative.app',{platform:'darwin'}),error=>error.code==='APP_PATH');
});

test('running-app detection ignores only this installer process and refuses the real macOS or Windows client',()=>{
  const mac=Installer.installationAt('/Users/小林/Applications/DeepSeek Harness.app',{platform:'darwin'}),rows='101 '+mac.executable+' --expose-internals /tmp/install.cjs\n202 '+mac.executable+'\n303 /usr/bin/other '+mac.executable+'\n';assert.equal(Installer.applicationIsRunning(mac,rows,101),true);assert.equal(Installer.applicationIsRunning(mac,'101 '+mac.executable+' --expose-internals /tmp/install.cjs',101),false);
  const win=Installer.installationAt('C:\\工具\\DeepSeek Harness.exe',{platform:'win32'});assert.equal(Installer.applicationIsRunning(win,'"DeepSeek Harness.exe","101","Console","1","10 K"\r\n"DeepSeek Harness.exe","202","Console","1","20 K"',101),true);assert.equal(Installer.applicationIsRunning(win,'"DeepSeek Harness.exe","101","Console","1","10 K"',101),false);
});

test('the archive checksum and exact runtime manifest are checked before any client/profile command',async t=>{
  const f=await fixture(t);assert.equal((await Installer.loadManifest(f.kit)).archive,path.join(f.kit,f.manifest.pluginFile));await fs.appendFile(path.join(f.kit,f.manifest.pluginFile),'corrupt');let reached=false;
  await assert.rejects(Installer.install({kitDirectory:f.kit,home:f.home,installation:f.installation,execute:async()=>{reached=true;}}),error=>error.code==='CHECKSUM');assert.equal(reached,false);
  await fs.writeFile(path.join(f.kit,'release-manifest.json'),JSON.stringify({...f.manifest,runtime:'0.2.3-alpha.3'}));await assert.rejects(Installer.loadManifest(f.kit),error=>error.code==='MANIFEST');
  await fs.writeFile(path.join(f.kit,'release-manifest.json'),JSON.stringify({...f.manifest,pluginFile:'../other.tgz'}));await assert.rejects(Installer.loadManifest(f.kit),error=>error.code==='MANIFEST');
});

test('a running or wrong-version client is rejected before altering even an initialized profile',async t=>{
  const f=await fixture(t),before=await fs.readFile(path.join(f.profile,'package.json'),'utf8');let commands=[];
  const running=async command=>{commands.push(command);return {code:0,output:'999 '+f.installation.executable};};await assert.rejects(Installer.install({kitDirectory:f.kit,home:f.home,installation:f.installation,execute:running}),error=>error.code==='APP_RUNNING');assert.equal(commands.length,1);
  commands=[];const wrong=async command=>{commands.push(command);return command.args.includes('--version')?{code:0,output:'0.2.3-alpha.3\n'}:{code:0,output:''};};await assert.rejects(Installer.install({kitDirectory:f.kit,home:f.home,installation:f.installation,execute:wrong}),error=>error.code==='VERSION');assert.equal(commands.length,2);assert.equal(await fs.readFile(path.join(f.profile,'package.json'),'utf8'),before);assert.equal((await fs.readdir(f.profile)).includes('.academy-install-backups'),false);
});

test('an empty home receives the real first-launch instruction instead of a fabricated Desktop profile',async t=>{
  const f=await fixture(t),empty=path.join(f.directory,'全新 home');await fs.mkdir(empty);await assert.rejects(Installer.install({kitDirectory:f.kit,home:empty,installation:f.installation,execute:async command=>({code:0,output:command.args.includes('--version')?Installer.RUNTIME:''})}),error=>error.code==='FIRST_LAUNCH'&&error.message.includes('Set up later'));assert.deepEqual(await fs.readdir(empty),[]);
});

test('offline installation uses argv arrays and a fresh store, keeps the existing profile and backs up only installation configuration',async t=>{
  const f=await fixture(t),calls=[];
  const execute=async(command,options)=>{calls.push({command,options});if(command.args.includes('--version'))return {code:0,output:Installer.RUNTIME+'\n'};if(command.args.includes('plugin')){const p=JSON.parse(await fs.readFile(path.join(f.profile,'package.json'),'utf8'));p.dependencies[Installer.PACKAGE]='file:'+path.join(f.kit,f.manifest.pluginFile);await fs.writeFile(path.join(f.profile,'package.json'),JSON.stringify(p));return {code:0,output:'explicit installer unit fixture; no real package execution'};}return {code:0,output:''};};
  const result=await Installer.install({kitDirectory:f.kit,home:f.home,installation:f.installation,execute});assert.equal(result.enabled,true);const command=calls.find(call=>call.command.args.includes('plugin'));for(const flag of ['--offline','--ignore-scripts','--config.auto-install-peers=false','--registry=http://127.0.0.1:9'])assert.ok(command.command.args.includes(flag),flag);assert.equal(command.command.args.at(-1),path.join(f.kit,f.manifest.pluginFile));assert.equal(command.options.env.ELECTRON_RUN_AS_NODE,'1');assert.equal(command.options.env.DSH_HOME,f.home);assert.deepEqual(await fs.readdir(command.command.args.find(arg=>arg.startsWith('--store-dir=')).slice('--store-dir='.length)),[]);
  const after=JSON.parse(await fs.readFile(path.join(f.profile,'package.json'),'utf8'));assert.equal(after.custom,f.before.custom);assert.deepEqual(after.dsh.profile.keep,f.before.dsh.profile.keep);assert.equal(after.dependencies['existing-plugin'],'1.2.3');assert.deepEqual(after.dsh.profile.bundles,[...f.before.dsh.profile.bundles,Installer.PACKAGE]);assert.deepEqual(JSON.parse(await fs.readFile(path.join(result.backupDirectory,'package.json'),'utf8')),f.before);assert.equal(await fs.readFile(path.join(f.profile,'cordis.patch.yml'),'utf8'),'# ORIGINAL_PATCH_KEEP\n[]\n');assert.equal(await fs.readFile(path.join(f.home,'ordinary-model-credentials.txt'),'utf8'),'ORIGINAL_MODEL_STATE_NOT_READ_OR_MODIFIED');assert.equal((await fs.readdir(result.backupDirectory)).some(name=>name.includes('credential')),false);assert.equal((await fs.stat(path.join(result.backupDirectory,'package.json'))).mode&0o777,0o600);assert.equal((await fs.readdir(f.profile)).includes('.academy-offline-install.lock'),false);
});

test('a missing offline closure never falls back to the network or enables the bundle',async t=>{
  const f=await fixture(t);await assert.rejects(Installer.install({kitDirectory:f.kit,home:f.home,installation:f.installation,execute:async command=>command.args.includes('--version')?{code:0,output:Installer.RUNTIME}:command.args.includes('plugin')?{code:1,output:'missing uncached package'}:{code:0,output:''}}),error=>error.code==='OFFLINE_INSTALL'&&error.message.includes('不会联网'));const p=JSON.parse(await fs.readFile(path.join(f.profile,'package.json'),'utf8'));assert.deepEqual(p.dsh.profile.bundles,f.before.dsh.profile.bundles);assert.ok((await fs.readdir(f.profile)).includes('.academy-install-backups'));
});

test('the Mac double-click launcher passes hostile-looking spaces, quotes, Unicode and shell characters literally',async t=>{
  if(process.platform==='win32')return;const f=await fixture(t),kit=path.join(f.directory,'我的 包 $(touch SHOULD_NOT_RUN) `literal`'),app=path.join(f.directory,"官方 客户端 '字面'.app"),binary=path.join(app,'Contents/MacOS/DeepSeek Harness'),capture=path.join(f.directory,'argv.txt');await fs.mkdir(kit,{recursive:true});await fs.mkdir(path.dirname(binary),{recursive:true});await fs.copyFile(path.join(distribution,'Install.command'),path.join(kit,'Install.command'));await fs.writeFile(path.join(kit,'install.cjs'),'// explicit launcher fixture');await fs.writeFile(binary,'#!/bin/sh\nprintf "%s\\n" "$@" > "$ACADEMY_TEST_CAPTURE"\n',{mode:0o755});
  const code=await new Promise((resolve,reject)=>{const child=spawn('/bin/sh',[path.join(kit,'Install.command')],{env:{...process.env,QICHENG_HARNESS_APP:app,ACADEMY_TEST_CAPTURE:capture},stdio:['ignore','pipe','pipe'],shell:false});child.on('error',reject);child.on('exit',resolve);});assert.equal(code,0);assert.deepEqual((await fs.readFile(capture,'utf8')).trimEnd().split('\n'),['--expose-internals',path.join(kit,'install.cjs'),'--app',app,'--kit',kit]);await assert.rejects(fs.stat(path.join(f.directory,'SHOULD_NOT_RUN')),{code:'ENOENT'});
});

test('Windows launcher preserves literal arguments and never adds downloads or security-policy bypasses',async()=>{
  const source=await fs.readFile(path.join(distribution,'Install.cmd'),'utf8');assert.match(source,/DisableDelayedExpansion/);assert.match(source,/"%academyApp%" --expose-internals "%~dp0install\.cjs" --app "%academyApp%" --kit "%~dp0\."/);assert.doesNotMatch(source,/\bcall\b|powershell|ExecutionPolicy|curl|wget|npm\s+install|node\s+install/i);assert.match(source,/尚未经过实机验收/);
});
