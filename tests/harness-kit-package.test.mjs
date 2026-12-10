import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {packageHarnessKit,validateLauncher} from '../scripts/package-harness-kit.mjs';

const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const inspectZip=filename=>{
  const script=String.raw`import base64,json,stat,sys,zipfile
with zipfile.ZipFile(sys.argv[1]) as archive:
  print(json.dumps([{'name':item.filename,'mode':item.external_attr>>16,'date':item.date_time,'base64':base64.b64encode(archive.read(item)).decode('ascii'),'size':item.file_size,'compression':item.compress_type,'extra':item.extra.hex(),'comment':item.comment.hex()} for item in archive.infolist()]))`;
  const result=spawnSync('python3',['-c',script,filename],{encoding:'utf8',maxBuffer:4*1024*1024});assert.equal(result.status,0,result.stderr);return JSON.parse(result.stdout);
};
async function fixture(t){
  const temporary=await fs.mkdtemp(path.join(os.tmpdir(),'academy-kit-package-')),directory=await fs.realpath(temporary);t.after(()=>fs.rm(directory,{recursive:true,force:true}));
  const root=path.join(directory,'source repo'),source=path.join(root,'harness','distribution'),artifact=path.join(directory,'artifacts 原件'),output=path.join(directory,'release','academy-offline-r2.zip');await fs.mkdir(source,{recursive:true});await fs.mkdir(artifact);
  const files={'Install.cmd':Buffer.from('@echo off\r\nsetlocal DisableDelayedExpansion\r\n"%academyApp%" --expose-internals "%~dp0install.cjs"\r\nexit /b %academyExit%\r\n','ascii'),'Install.command':Buffer.from('#!/bin/sh\n# Explicit fixture, not a real installation.\nprintf "%s\\n" "合成测试"\n'),'install.cjs':Buffer.from('/* Explicit harmless installer fixture. */\n'),'README.zh-CN.md':Buffer.from('# 安装说明\n这是明确合成测试，不安装软件。\n')};
  for(const [name,bytes]of Object.entries(files))await fs.writeFile(path.join(source,name),bytes);
  const tgz=Buffer.from('Explicit synthetic audited-tarball identity fixture. Packaging does not execute it.'),digest=sha(tgz),pluginFile='qicheng-dsh-academy-0.10.0-dsh-0.2.2-rc.5-offline-'+digest.slice(0,12)+'.tgz';
  const release={schemaVersion:1,runtime:'0.2.2-rc.5',packageName:'@qicheng/dsh-academy',packageVersion:'0.10.0',pluginFile,sha256:digest,offline:true,bytes:tgz.length,testedPlatform:'darwin-arm64',browserPrerequisite:'Existing Chrome, Edge or Chromium.'},manifest=path.join(artifact,'release-manifest.json'),manifestBytes=Buffer.from(JSON.stringify(release,null,2)+'\n');
  await fs.writeFile(manifest,manifestBytes);await fs.writeFile(path.join(artifact,pluginFile),tgz);return {directory,root,source,artifact,output,manifest,manifestBytes,release,tgz,files};
}
test('the actual deterministic ZIP preserves ASCII CRLF Windows bytes, LF executable Unix launcher and complete checksums',async t=>{
  const f=await fixture(t),result=await packageHarnessKit(f),archive=await fs.readFile(f.output),entries=inspectZip(f.output),names=entries.map(item=>item.name);
  const expected=[...Object.keys(f.files),'release-manifest.json',f.release.pluginFile,'SHA256SUMS'].sort();assert.deepEqual(names,expected.map(name=>'qicheng-academy-offline/'+name));assert.equal(result.sha256,sha(archive));assert.equal(result.size,archive.length);
  const unpacked=new Map(entries.map(item=>[item.name.split('/').slice(1).join('/'),Buffer.from(item.base64,'base64')]));
  for(const [name,bytes]of Object.entries(f.files))assert.deepEqual(unpacked.get(name),bytes,name+' source bytes stay exact');assert.deepEqual(unpacked.get('release-manifest.json'),f.manifestBytes);assert.deepEqual(unpacked.get(f.release.pluginFile),f.tgz);
  const cmd=unpacked.get('Install.cmd');assert.ok(cmd.every(byte=>byte<=127));assert.equal(cmd.includes(Buffer.from([0xef,0xbb,0xbf])),false);assert.equal(/(?:^|[^\r])\n|\r(?!\n)/.test(cmd.toString('ascii')),false);assert.ok(cmd.toString('ascii').endsWith('\r\n'));
  const command=entries.find(item=>item.name.endsWith('/Install.command'));assert.equal(command.mode&0o777,0o755);assert.equal(unpacked.get('Install.command').includes(13),false);
  for(const item of entries){assert.deepEqual(item.date,[2020,1,1,0,0,0]);assert.equal(item.mode&0o170000,0o100000);assert.equal(item.compression,0,'already-compressed plugin bytes use STORE, avoiding zlib-version output variance');assert.equal(item.extra,'');assert.equal(item.comment,'');if(!item.name.endsWith('/Install.command'))assert.equal(item.mode&0o777,0o644);}
  const checksums=unpacked.get('SHA256SUMS').toString('utf8').trimEnd().split('\n');assert.equal(checksums.length,expected.length-1);assert.equal(checksums.some(line=>line.endsWith('  SHA256SUMS')),false);for(const line of checksums){const match=/^([a-f0-9]{64})  ([^/]+)$/.exec(line);assert.ok(match);assert.equal(match[1],sha(unpacked.get(match[2])),match[2]);}
  const again=path.join(f.directory,'another','same-content-different-name.zip');await fs.utimes(path.join(f.source,'Install.command'),new Date(),new Date());await packageHarnessKit({...f,output:again});assert.deepEqual(await fs.readFile(again),archive,'source mtime, staging and output path never affect release bytes');
});
test('source launcher encoding faults refuse packaging without repairing bytes or creating a misleading ZIP',async t=>{
  const f=await fixture(t);for(const bad of [Buffer.from('@echo off\nexit /b 0\n'),Buffer.from('@echo off\r\n中文\r\n'),Buffer.concat([Buffer.from([0xef,0xbb,0xbf]),f.files['Install.cmd']]),Buffer.from('@echo off\r\nexit /b 0')]){
    await fs.writeFile(path.join(f.source,'Install.cmd'),bad);await assert.rejects(packageHarnessKit(f),/ASCII|CRLF/);assert.deepEqual(await fs.readFile(path.join(f.source,'Install.cmd')),bad,'packaging never hides an encoding defect by rewriting source');await assert.rejects(fs.stat(f.output),{code:'ENOENT'});
  }
  await fs.writeFile(path.join(f.source,'Install.cmd'),f.files['Install.cmd']);await fs.writeFile(path.join(f.source,'Install.command'),'#!/bin/sh\r\nexit 0\r\n');await assert.rejects(packageHarnessKit(f),/LF shebang/);
});
test('the public whitelist rejects accidental tests, private paths and source symlinks',async t=>{
  const f=await fixture(t);await fs.writeFile(path.join(f.source,'private-key.json'),'DO_NOT_PUBLISH');await assert.rejects(packageHarnessKit(f),/only the four public/);await fs.rm(path.join(f.source,'private-key.json'));
  await fs.mkdir(path.join(f.source,'tests'));await fs.writeFile(path.join(f.source,'tests','fixture.json'),'DO_NOT_PUBLISH');await assert.rejects(packageHarnessKit(f),/only the four public/);await fs.rm(path.join(f.source,'tests'),{recursive:true});
  await fs.rename(path.join(f.source,'README.zh-CN.md'),path.join(f.directory,'private-readme.md'));await fs.symlink(path.join(f.directory,'private-readme.md'),path.join(f.source,'README.zh-CN.md'));await assert.rejects(packageHarnessKit(f),/only the four public/);await assert.rejects(fs.stat(f.output),{code:'ENOENT'});
});
test('wrong plugin identities, corrupted bytes and missing offline artifacts cannot produce a release',async t=>{
  const f=await fixture(t);await fs.writeFile(path.join(f.artifact,f.release.pluginFile),'corrupt');await assert.rejects(packageHarnessKit(f),/SHA256\/size/);await fs.writeFile(path.join(f.artifact,f.release.pluginFile),f.tgz);
  for(const patch of [{offline:false},{runtime:'0.2.3-alpha.3'},{pluginFile:'../private.tgz'},{bytes:f.tgz.length+1},{privateKey:'DO_NOT_PUBLISH'}]){await fs.writeFile(f.manifest,JSON.stringify({...f.release,...patch}));await assert.rejects(packageHarnessKit(f),/invalid|verification/);}
  await fs.writeFile(f.manifest,f.manifestBytes);await fs.rm(path.join(f.artifact,f.release.pluginFile));await assert.rejects(packageHarnessKit(f),{code:'ENOENT'});await assert.rejects(fs.stat(f.output),{code:'ENOENT'});
});
test('existing archives and repository output paths are preserved instead of overwritten or mixed with source',async t=>{
  const f=await fixture(t);await fs.mkdir(path.dirname(f.output));await fs.writeFile(f.output,'preserve previous release');await assert.rejects(packageHarnessKit(f),/already exists/);assert.equal(await fs.readFile(f.output,'utf8'),'preserve previous release');await assert.rejects(packageHarnessKit({...f,output:path.join(f.root,'release.zip')}),/outside/);
  assert.throws(()=>validateLauncher('Install.cmd',Buffer.from([0,13,10])),/ASCII/);
});
