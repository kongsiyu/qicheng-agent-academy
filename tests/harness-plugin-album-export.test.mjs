import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {exportAlbum} from '../harness/plugin/core/album-export.mjs';
import {sha256} from '../harness/plugin/core/safe-files.mjs';
async function workspace(t){const directory=await fs.mkdtemp(path.join(os.tmpdir(),'academy-print-test-'));for(const sub of ['project','outputs'])await fs.mkdir(path.join(directory,sub));t.after(()=>fs.rm(directory,{recursive:true,force:true}));return directory;}
test('PDF exporter rejects symlink HTML and an aborted export preserves the previous PDF',async t=>{
  const root=await workspace(t),outside=path.join(root,'private.html');await fs.writeFile(outside,'<h1>must not read through link</h1>');await fs.symlink(outside,path.join(root,'project/index.html'));await assert.rejects(exportAlbum(root),/符号链接/);await fs.unlink(path.join(root,'project/index.html'));await fs.writeFile(path.join(root,'project/index.html'),'<h1>allowed current HTML</h1>');const previous=Buffer.from('%PDF-1.7\n% previous file\n%%EOF');await fs.writeFile(path.join(root,'outputs/memory-album.pdf'),previous);const controller=new AbortController();controller.abort();await assert.rejects(exportAlbum(root,{signal:controller.signal}),/停止/);assert.deepEqual(await fs.readFile(path.join(root,'outputs/memory-album.pdf')),previous);
});
test('actual independent browser exports static pages while remote/local resources and scripts are blocked',{skip:process.env.QICHENG_DSH_PDF_TEST!=='1',timeout:60000},async t=>{
  const root=await workspace(t);let requests=0;const spy=http.createServer((_req,res)=>{requests++;res.end('must not load');});await new Promise(r=>spy.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>spy.close(r)));const address='http://127.0.0.1:'+spy.address().port;
  const html='<!doctype html><meta charset="utf-8"><style>@page{size:A5;margin:15mm}body{color:#234;background:#eee}p{break-before:page}</style><h1>明确隔离导出测试</h1><img src="'+address+'/external-image"><iframe src="'+address+'/frame"></iframe><script>fetch("'+address+'/script")</script><p>第二页，非本人验收</p>';await fs.writeFile(path.join(root,'project/index.html'),html);const result=await exportAlbum(root);assert.equal(requests,0,'page cannot request other loopback services');const bytes=await fs.readFile(path.join(root,result.path));assert.equal(bytes.subarray(0,5).toString(),'%PDF-');assert.equal(result.sha256,sha256(bytes));assert.equal(result.sourceSha256,sha256(Buffer.from(html)));assert.ok(bytes.length>1000);
});
