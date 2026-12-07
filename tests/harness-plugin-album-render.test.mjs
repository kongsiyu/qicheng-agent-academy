import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {renderAlbum,renderSelection} from '../harness/plugin/core/album-render.mjs';
const fixturePdf=Buffer.from('%PDF-1.7\n% explicit service fixture\n%%EOF');
const fixturePng=Buffer.from([137,80,78,71,13,10,26,10,1,2,3]);
async function setup(t){const root=await fs.mkdtemp(path.join(os.tmpdir(),'academy-pdf-pages-'));await fs.mkdir(path.join(root,'outputs'));await fs.writeFile(path.join(root,'outputs/memory-album.pdf'),fixturePdf);t.after(()=>fs.rm(root,{recursive:true,force:true}));return root;}
const limits={maxImagesPerMessage:3,maxImagePixels:4*1024*1024,maxImageDimension:2400,maxImageBytes:2*1024*1024,maxMessageImageBytes:6*1024*1024};
test('PDF page selection refuses external paths, duplicates and resource expansion',()=>{
  assert.deepEqual(renderSelection({}),{pages:[1],dpi:120});
  for(const args of [{path:'/private/outside.pdf'},{pages:[]},{pages:[0]},{pages:[1,1]},{pages:[1,2,3,4]},{pages:[1.5]},{pages:[1001]},{dpi:600},{dpi:10}])assert.throws(()=>renderSelection(args));
});
test('rendering fixed PDF rejects symlinks and missing Host engines without attaching a fake image',async t=>{
  const root=await setup(t),file=path.join(root,'outputs/memory-album.pdf');await assert.rejects(renderAlbum(root,{runId:'run',sessionId:'session',kit:undefined,attachments:{imageLimits:limits,saveImages:async()=>[]}}),/没有可用PDF/);
  await fs.rename(file,path.join(root,'outside.pdf'));await fs.symlink(path.join(root,'outside.pdf'),file);await assert.rejects(renderAlbum(root,{runId:'run',sessionId:'session',kit:{renderImages:async()=>{throw Error('must not run');}},attachments:{imageLimits:limits,saveImages:async()=>[]}}),/符号链接/);
});
test('a PDF revised during Host rendering cannot attach cached old page images as current evidence',async t=>{
  const root=await setup(t);let attachments=0;const kit={async renderImages(request,signal){const input=await request.source.read(signal,8*1024*1024);assert.deepEqual(input.bytes,fixturePdf);await fs.writeFile(path.join(root,'outputs/memory-album.pdf'),Buffer.from('%PDF-1.7\n% changed fixture\n%%EOF'));return {pageCount:1,dpi:120,missingFonts:[],images:[{page:1,png:fixturePng,width:10,height:10}]};}};
  await assert.rejects(renderAlbum(root,{runId:'run',sessionId:'session',kit,attachments:{imageLimits:limits,saveImages:async()=>{attachments++;return [];}}}),/PDF在检查期间已更新/);assert.equal(attachments,0);
});
test('invalid page identity or oversized Host results are rejected before attachment admission',async t=>{
  const root=await setup(t);let attached=false;const attachments={imageLimits:limits,saveImages:async()=>{attached=true;return [];}};
  for(const image of [{page:2,png:fixturePng,width:10,height:10},{page:1,png:fixturePng,width:3000,height:3000},{page:1,png:Buffer.alloc(2*1024*1024+1),width:10,height:10}])await assert.rejects(renderAlbum(root,{runId:'run',sessionId:'session',kit:{renderImages:async()=>({pageCount:2,dpi:120,images:[image],missingFonts:[]})},attachments}),/页图/);
  assert.equal(attached,false);
});
