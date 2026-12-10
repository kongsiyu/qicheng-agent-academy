import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {createHash} from 'node:crypto';
import {stageSite,validateRelease} from '../scripts/stage-site.mjs';

async function fixture(t){
  const directory=await fs.mkdtemp(path.join(os.tmpdir(),'academy-site-release-'));t.after(()=>fs.rm(directory,{recursive:true,force:true}));
  const root=path.join(directory,'repo'),output=path.join(directory,'site'),artifact=path.join(directory,'fixture.zip'),bytes=Buffer.from('explicit synthetic distribution bytes');
  await fs.mkdir(path.join(root,'downloads'),{recursive:true});await fs.mkdir(path.join(root,'.git'));await fs.writeFile(path.join(root,'.git','config'),'private repository metadata');await fs.writeFile(path.join(root,'.env'),'do not publish');await fs.writeFile(path.join(root,'index.html'),'<h1>public shell</h1>');await fs.writeFile(path.join(root,'app.js'),'/* public */');await fs.writeFile(path.join(root,'server.cjs'),'private backend');await fs.mkdir(path.join(root,'harness'));await fs.writeFile(path.join(root,'harness','private.json'),'private runtime');
  const manifest={schemaVersion:1,pluginVersion:'0.10.0',harnessVersion:'0.2.2-rc.5',file:'qicheng-harness-academy-0.10.0-dsh-0.2.2-rc.5-offline.zip',sha256:createHash('sha256').update(bytes).digest('hex'),size:bytes.length,publishedAt:'2026-12-05T00:00:00.000Z',verifiedPlatforms:['darwin-arm64']},source={repository:'kongsiyu/qicheng-agent-academy',releaseTag:'harness-academy-v0.10.0'},checksums=manifest.sha256+'  '+manifest.file+'\n';
  for(const [name,value]of [['manifest.json',JSON.stringify(manifest)],['release-source.json',JSON.stringify(source)],['SHA256SUMS',checksums],['index.html','<h1>download</h1>']])await fs.writeFile(path.join(root,'downloads',name),value);
  await fs.writeFile(artifact,bytes);return {directory,root,output,artifact,bytes,manifest,source,checksums};
}
test('public stage contains the checksum-verified offline download and frontend, excluding backend and developer files',async t=>{
  const f=await fixture(t);const result=await stageSite(f);assert.equal(result.sha256,f.manifest.sha256);assert.deepEqual(await fs.readFile(path.join(f.output,'downloads',f.manifest.file)),f.bytes);assert.equal(await fs.readFile(path.join(f.output,'index.html'),'utf8'),'<h1>public shell</h1>');
  for(const name of ['.git','.env','harness','server.cjs','downloads/release-source.json'])await assert.rejects(fs.stat(path.join(f.output,name)),{code:'ENOENT'});
});
test('a missing or corrupted release refuses deployment before any public file is copied',async t=>{
  const f=await fixture(t);await fs.writeFile(f.artifact,'damaged');await assert.rejects(stageSite(f),/SHA256/);assert.deepEqual(await fs.readdir(f.output),[]);
});
test('release metadata cannot redirect downloads elsewhere, mismatch checksums or overwrite existing staging files',async t=>{
  const f=await fixture(t);assert.throws(()=>validateRelease(f.manifest,{...f.source,repository:'another/account'},f.checksums));assert.throws(()=>validateRelease({...f.manifest,file:'../outside.zip'},f.source,f.checksums));assert.throws(()=>validateRelease(f.manifest,f.source,'0'.repeat(64)+'  '+f.manifest.file));
  await fs.mkdir(f.output);await fs.writeFile(path.join(f.output,'preserve.txt'),'keep');await assert.rejects(stageSite(f),/empty/);assert.equal(await fs.readFile(path.join(f.output,'preserve.txt'),'utf8'),'keep');
});
test('release filenames must match the supported plugin and Harness versions even when checksums agree',async t=>{
  const f=await fixture(t);assert.equal(validateRelease(f.manifest,f.source,f.checksums),'https://github.com/'+f.source.repository+'/releases/download/'+f.source.releaseTag+'/'+f.manifest.file);
  for(const file of ['academy-offline.zip','qicheng-harness-academy-0.5.0-dsh-0.2.2-rc.5-offline.zip','qicheng-harness-academy-0.10.0-dsh-0.2.3-offline.zip'])assert.throws(()=>validateRelease({...f.manifest,file},f.source,f.manifest.sha256+'  '+file+'\n'),/manifest is invalid/);
});
