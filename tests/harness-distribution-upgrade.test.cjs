'use strict';

/* Real installer filesystem transactions, portable to native Windows. Only
 * the official CLI's version/extraction result is an explicit fixture here;
 * this suite does not represent a real Harness installation or GUI flow. */
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const Installer=require('../harness/distribution/install.cjs');

async function fixture(t,{oldVersion='0.2.0',nextVersion='0.2.1'}={}){
  const directory=await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(),'Academy upgrade 中文 '))),kit=path.join(directory,'完整 安装包'),home=path.join(directory,'原客户端配置'),profile=path.join(home,'profiles','desktop'),module=path.join(profile,'node_modules','@qicheng','dsh-academy');
  t.after(()=>fs.rm(directory,{recursive:true,force:true}));await fs.mkdir(kit,{recursive:true});await fs.mkdir(profile,{recursive:true});
  const archive=Buffer.from('EXPLICIT_CLI_EXTRACTION_FIXTURE_'+nextVersion),pluginFile='academy-'+nextVersion+'.tgz',manifest={schemaVersion:1,runtime:Installer.RUNTIME,packageName:Installer.PACKAGE,packageVersion:nextVersion,pluginFile,sha256:crypto.createHash('sha256').update(archive).digest('hex'),offline:true};
  await fs.writeFile(path.join(kit,pluginFile),archive);await fs.writeFile(path.join(kit,'release-manifest.json'),JSON.stringify(manifest));
  const before={name:'dsh-profile-desktop',private:true,dependencies:{'unrelated-plugin':'9.8.7',...(oldVersion?{[Installer.PACKAGE]:'file:/old-retained-academy.tgz'}:{})},dsh:{profile:{bundles:['@deepseek-ai/dsh-base','@deepseek-ai/dsh-web-app',...(oldVersion?[Installer.PACKAGE]:[]),'unrelated-plugin']}},marker:'KEEP_PROFILE_CUSTOM_PROPERTIES'};
  await fs.writeFile(path.join(profile,'package.json'),JSON.stringify(before));
  if(oldVersion){await fs.mkdir(module,{recursive:true});await fs.writeFile(path.join(module,'package.json'),JSON.stringify({name:Installer.PACKAGE,version:oldVersion,engines:{dsh:Installer.RUNTIME}}));await fs.writeFile(path.join(module,'old-code.js'),'KEEP_OLD_CODE_IN_BACKUP');}
  const sentinels=new Map([
    [path.join(profile,'cordis.patch.yml'),'# KEEP_USER_DEFAULT_MODEL_AND_UI_PATCH\n- id: ui-chat\n  config:\n    transcriptView: detailed\n'],
    [path.join(profile,'pnpm-lock.yaml'),'# KEEP_UNRELATED_LOCK_BYTES\nlockfileVersion: 9\n'],
    [path.join(profile,'pnpm-workspace.yaml'),'# KEEP_WORKSPACE_BYTES\nnodeLinker: hoisted\n'],
    [path.join(profile,'node_modules','unrelated-plugin','keep.bin'),'KEEP_OTHER_PLUGIN_BYTES'],
    [path.join(home,'ordinary-model-credentials.json'),'EXPLICIT_PRIVATE_MODEL_FIXTURE_NOT_A_REAL_KEY'],
    [path.join(home,'qicheng-academy','local','identity','device.json'),'KEEP_DEVICE_ID_SESSION_MAPPINGS_AND_FINGERPRINT_BYTES'],
    [path.join(home,'qicheng-academy','local','server','state.json'),'KEEP_LEARNING_HISTORY_AND_ARCHIVE_INDEX_BYTES'],
    [path.join(directory,'Documents','qicheng-academy','local','existing-run','project','index.html'),'<h1>KEEP_EXISTING_LEARNER_WORK</h1>']
  ]);
  for(const [file,bytes]of sentinels){await fs.mkdir(path.dirname(file),{recursive:true});await fs.writeFile(file,bytes);}
  const platform=process.platform==='win32'?'win32':'darwin',app=path.join(directory,'非默认 自定义安装',platform==='win32'?'DeepSeek Harness.exe':'DeepSeek Harness.app'),installation=Installer.installationAt(app,{platform});
  let extractions=0,stageFailure=false;
  const execute=async(command,options)=>{
    if(command.args.includes('--version'))return {code:0,output:Installer.RUNTIME+'\n'};
    if(!command.args.includes('plugin'))return {code:0,output:''};
    extractions++;assert.equal(command.file,installation.executable);assert.ok(command.args.includes('--offline'));assert.ok(command.args.includes('--ignore-scripts'));assert.notEqual(options.env.DSH_HOME,home);
    if(stageFailure)return {code:1,output:'ERR_PNPM_FIXTURE_OFFLINE_STAGE'};
    const staged=path.join(options.env.DSH_HOME,'profiles','desktop','node_modules','@qicheng','dsh-academy');await fs.mkdir(staged,{recursive:true});await fs.writeFile(path.join(staged,'package.json'),JSON.stringify({name:Installer.PACKAGE,version:nextVersion,engines:{dsh:Installer.RUNTIME}}));await fs.writeFile(path.join(staged,'new-code.js'),'EXPLICIT_NEW_CODE_'+extractions);return {code:0,output:'Explicit CLI extraction fixture; no real Harness package execution.'};
  };
  async function preserved(){for(const [file,bytes]of sentinels)assert.equal(await fs.readFile(file,'utf8'),bytes,file);assert.equal((await fs.readdir(profile)).includes('.academy-offline-install.lock'),false);}
  const install=()=>Installer.install({kitDirectory:kit,home,installation,platform,execute});
  return {directory,kit,home,profile,module,before,sentinels,install,preserved,get extractions(){return extractions;},failStage(){stageFailure=true;}};
}

test('upgrade replaces only Academy, records old and new versions, and a repeat install retains the previous copy',async t=>{
  const f=await fixture(t),original=await fs.readFile(path.join(f.profile,'package.json')),old=await fs.readFile(path.join(f.module,'package.json'));
  const upgraded=await f.install();assert.equal(upgraded.operation,'upgrade');assert.equal(upgraded.installerRevision,2);assert.equal(upgraded.previousVersion,'0.2.0');assert.equal(upgraded.packageVersion,'0.2.1');assert.match(upgraded.message,/升级.*0\.2\.0 → 0\.2\.1/);await f.preserved();
  assert.equal((await fs.readFile(path.join(f.module,'new-code.js'),'utf8')),'EXPLICIT_NEW_CODE_1');await assert.rejects(fs.stat(path.join(f.module,'old-code.js')),{code:'ENOENT'});assert.deepEqual(await fs.readFile(path.join(upgraded.backupDirectory,'previous-academy-module','package.json')),old);assert.deepEqual(await fs.readFile(path.join(upgraded.backupDirectory,'package.json')),original);
  const profile=JSON.parse(await fs.readFile(path.join(f.profile,'package.json')));assert.equal(profile.dependencies['unrelated-plugin'],f.before.dependencies['unrelated-plugin']);assert.equal(profile.marker,f.before.marker);assert.deepEqual(profile.dsh,f.before.dsh);assert.ok(profile.dependencies[Installer.PACKAGE].startsWith('file:'+path.join(f.profile,'.academy-packages')));
  const transaction=JSON.parse(await fs.readFile(path.join(upgraded.backupDirectory,'transaction-result.json')));assert.equal(transaction.installerRevision,2);assert.equal(transaction.operation,'upgrade');assert.equal(transaction.previousVersion,'0.2.0');assert.equal(transaction.previousModuleRetained,true);
  const repeated=await f.install();assert.equal(repeated.operation,'reinstall');assert.equal(repeated.previousVersion,'0.2.1');assert.match(repeated.message,/重新安装.*0\.2\.1 → 0\.2\.1/);assert.notEqual(repeated.backupDirectory,upgraded.backupDirectory);assert.equal(await fs.readFile(path.join(repeated.backupDirectory,'previous-academy-module','new-code.js'),'utf8'),'EXPLICIT_NEW_CODE_1');assert.equal(await fs.readFile(path.join(f.module,'new-code.js'),'utf8'),'EXPLICIT_NEW_CODE_2');assert.equal(JSON.parse(await fs.readFile(path.join(f.profile,'package.json'))).dsh.profile.bundles.filter(id=>id===Installer.PACKAGE).length,1);await f.preserved();
  if(process.platform==='win32')t.diagnostic('Native Windows exercised real module rename, backup, replacement and repeat-install operations; official CLI extraction is an explicit fixture.');
});

test('an old ZIP cannot silently downgrade a newer installed plugin',async t=>{
  const f=await fixture(t,{oldVersion:'0.3.0',nextVersion:'0.2.1'}),before=await fs.readFile(path.join(f.profile,'package.json')),module=await fs.readFile(path.join(f.module,'package.json'));
  await assert.rejects(f.install(),error=>error.code==='NEWER_VERSION'&&error.message.includes('0.3.0')&&error.message.includes('0.2.1'));assert.equal(f.extractions,0);assert.deepEqual(await fs.readFile(path.join(f.profile,'package.json')),before);assert.deepEqual(await fs.readFile(path.join(f.module,'package.json')),module);await assert.rejects(fs.stat(path.join(f.profile,'.academy-install-backups')),{code:'ENOENT'});await f.preserved();
});

test('fresh installation and missing-module repair are identified without resetting learner files',async t=>{
  const fresh=await fixture(t,{oldVersion:null}),installed=await fresh.install();assert.equal(installed.operation,'install');assert.equal(installed.previousVersion,null);await fresh.preserved();
  await fs.rm(fresh.module,{recursive:true});const repaired=await fresh.install();assert.equal(repaired.operation,'repair');assert.equal(repaired.previousVersion,null);assert.match(repaired.message,/修复安装/);await fresh.preserved();
});

test('failed offline staging leaves the existing plugin and all learner data intact',async t=>{
  const f=await fixture(t),before=await fs.readFile(path.join(f.profile,'package.json')),module=await fs.readFile(path.join(f.module,'package.json'));f.failStage();await assert.rejects(f.install(),error=>error.code==='OFFLINE_INSTALL');assert.deepEqual(await fs.readFile(path.join(f.profile,'package.json')),before);assert.deepEqual(await fs.readFile(path.join(f.module,'package.json')),module);assert.equal(await fs.readFile(path.join(f.module,'old-code.js'),'utf8'),'KEEP_OLD_CODE_IN_BACKUP');await f.preserved();
});

test('failed upgrade commit restores the original module before allowing a successful retry',async t=>{
  const f=await fixture(t),before=await fs.readFile(path.join(f.profile,'package.json')),module=await fs.readFile(path.join(f.module,'package.json')),rename=fs.rename;let injected=false;
  fs.rename=async function(source,destination){if(!injected&&destination===path.join(f.profile,'package.json')&&String(source).includes('.academy-')){injected=true;throw Object.assign(Error('Explicit upgrade commit failure after module promotion.'),{code:'EIO'});}return rename.apply(this,arguments);};
  try{await assert.rejects(f.install(),error=>error.code==='COMMIT_RESTORED');}finally{fs.rename=rename;}
  assert.equal(injected,true);assert.deepEqual(await fs.readFile(path.join(f.profile,'package.json')),before);assert.deepEqual(await fs.readFile(path.join(f.module,'package.json')),module);assert.equal(await fs.readFile(path.join(f.module,'old-code.js'),'utf8'),'KEEP_OLD_CODE_IN_BACKUP');await f.preserved();const retried=await f.install();assert.equal(retried.operation,'upgrade');await f.preserved();
});
