import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import Courses from '../harness-course.js';
import {putMaterial,collectArtifacts,sha256} from '../harness/plugin/core/safe-files.mjs';
const album=Courses.getCourse('family-memory-album');
test('binary imports write exact exclusive copies, retain originals, and refuse paths/symlinks/secret text',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'academy-photo-copy-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const bytes=Buffer.from([255,216,255,224,1,2,3,255,217]),item={path:'photos/01.jpg',mime:'image/jpeg',base64:bytes.toString('base64'),sha256:sha256(bytes)},options={policy:album.inputPolicy};
  await putMaterial(root,item,undefined,options);assert.deepEqual(await fs.readFile(path.join(root,'materials/photos/01.jpg')),bytes);assert.equal((await fs.stat(path.join(root,'materials/photos/01.jpg'))).mode&0o777,0o600);
  await assert.rejects(putMaterial(root,item,undefined,options),{code:'EEXIST'});await assert.rejects(putMaterial(root,item),/课程/);
  await assert.rejects(putMaterial(root,'facts.md','MODEL-SECRET',{policy:album.inputPolicy,secrets:['MODEL-SECRET']}),/凭据/);
  await fs.symlink(root,path.join(root,'materials/link'));await assert.rejects(putMaterial(root,{...item,path:'link/01.jpg'},undefined,options),/符号链接/);
  await fs.mkdir(path.join(root,'outputs'));const pdf=Buffer.from('%PDF-1.7\n% fixture only\n%%EOF');await fs.writeFile(path.join(root,'outputs/memory-album.pdf'),pdf);const artifacts=await collectArtifacts(root,['outputs/memory-album.pdf'],album.artifactPolicy);assert.equal(artifacts[0].mime,'application/pdf');assert.deepEqual(Buffer.from(artifacts[0].base64,'base64'),pdf);
  await assert.rejects(collectArtifacts(root,['outputs/memory-album.pdf'],Courses.getCourse('personal-site-delivery').artifactPolicy),/不支持/);await fs.writeFile(path.join(root,'outputs/memory-album.pdf'),'renamed binary');await assert.rejects(collectArtifacts(root,['outputs/memory-album.pdf'],album.artifactPolicy),/PDF/);
});
