'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const V=require('../harness/server/validation.cjs');
const {createServer}=require('../harness/server/index.cjs');
const Courses=require('../harness-course.js');
const album=Courses.getCourse('family-memory-album'),policy=album.inputPolicy;
const jpg=size=>Buffer.concat([Buffer.from([255,216,255,224]),Buffer.alloc(size-6,1),Buffer.from([255,217])]);
const photo=(bytes=jpg(32),name='photos/01.jpg')=>({path:name,mime:'image/jpeg',sha256:V.hash(bytes),base64:bytes.toString('base64')});

test('binary materials require the course image policy and exact bytes/hash/mime/extension/signature',()=>{
  const item=photo();assert.deepEqual(V.materials([item],policy),[item]);assert.throws(()=>V.materials([item]),/课程/);
  assert.deepEqual(V.materials([{path:'draft.md',content:'旧网站文本资料'}]),[{path:'draft.md',content:'旧网站文本资料'}]);
  for(const patch of [{sha256:'0'.repeat(64)},{mime:'image/png'},{path:'photos/01.png'},{base64:'=AAA'},{base64:item.base64+'\n'},{content:'ambiguous'},{path:'../outside.jpg'}])assert.throws(()=>V.materials([{...item,...patch}],policy));
  assert.throws(()=>V.materials([photo(Buffer.from('renamed executable has no JPEG signature'))],policy),/字节/);
  assert.throws(()=>V.materials([item,{path:'PHOTOS/01.JPG',content:'duplicate across input formats'}],policy));
  assert.throws(()=>V.materials([{path:'script.js',content:'no'}],policy),/类型/);
  assert.throws(()=>V.materials([{path:'facts.md',content:'汉'.repeat(50000)}],policy),/文字/,'UTF-8 bytes, not character count');
});

test('image material budgets cap each image, count and total bytes separately from text',()=>{
  assert.throws(()=>V.materials([photo(jpg(1024*1024+1))],policy));
  assert.throws(()=>V.materials(Array.from({length:13},(_,i)=>photo(jpg(32),'photos/'+i+'.jpg')),policy),/数量/);
  const maximum=Array.from({length:8},(_,i)=>photo(jpg(1024*1024),'photos/'+i+'.jpg'));
  assert.equal(V.materials(maximum,policy).length,8);assert.throws(()=>V.materials([...maximum,photo(jpg(32),'photos/extra.jpg')],policy),/总字节/);
});

test('PDF archive is course scoped and validates MIME plus actual binary signature',()=>{
  const bytes=Buffer.from('%PDF-1.7\n% explicit synthetic validation fixture\n%%EOF\n'),artifact={path:'outputs/memory-album.pdf',mime:'application/pdf',sha256:V.hash(bytes),base64:bytes.toString('base64')};
  const body={leaseToken:'fixture',submissionId:'fixture',sessionId:'fixture',courseVersion:album.version,status:'awaiting_review',summary:'Explicit protocol fixture, no visual/learner acceptance.',checks:[],artifacts:[artifact]};
  assert.deepEqual(V.submission(body,album.artifactPolicy).artifacts[0].bytes,bytes);
  assert.throws(()=>V.submission(body,Courses.getCourse('personal-site-delivery').artifactPolicy),/类型/);
  assert.throws(()=>V.submission({...body,artifacts:[{...artifact,mime:'text/plain'}]},album.artifactPolicy),/PDF/);
  const bad=Buffer.from('not a PDF with valid declared hash');assert.throws(()=>V.submission({...body,artifacts:[{...artifact,sha256:V.hash(bad),base64:bad.toString('base64')}]},album.artifactPolicy),/PDF/);
});

test('run JSON allows photo base64 overhead but rejects UTF-8 request bytes beyond 12MiB before parsing',async t=>{
  const directory=await fs.mkdtemp(path.join(os.tmpdir(),'academy-material-http-')),server=createServer({dataDir:path.join(directory,'private')});await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(async()=>{await new Promise(r=>server.close(r));await server.coordinator.idle();await fs.rm(directory,{recursive:true,force:true});});
  const url='http://127.0.0.1:'+server.address().port+'/academy/v1/runs';
  const under=JSON.stringify({materials:Array.from({length:8},(_,i)=>photo(jpg(1024*1024),'photos/'+i+'.jpg'))}),small=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:under});assert.ok(Buffer.byteLength(under)>10*1024*1024);assert.notEqual(small.status,413,'full 8MiB photo payload plus base64/JSON overhead fits run HTTP budget');
  const body=JSON.stringify({text:'汉'.repeat(4300000)});assert.ok(Buffer.byteLength(body)>12*1024*1024&&body.length<12*1024*1024);const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body});assert.equal(response.status,413);assert.equal((await response.json()).error.code,'body_limit');
});
