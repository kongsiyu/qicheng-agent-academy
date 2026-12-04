const assert=require('node:assert/strict');
const {test}=require('node:test');
const W=require('../course-works.js');
const courses=[{slug:'image-edit-brief'},{slug:'voiceover-script'}];
const record=(id='work-1')=>({id,slug:'image-edit-brief',title:'我的局部修改',text:'保留人物和背景，只调整画面右侧亮度。',note:'核对了保留项。',createdAt:'2026-12-03T01:00:00.000Z',file:null});

test('work snapshots preserve text and validate courses, dates, fields and limits',()=>{
  assert.deepEqual(W.normalize(record(),courses),record());
  for(const change of [r=>r.id=2,r=>r.slug='unknown',r=>r.title='',r=>r.createdAt='bad',r=>r.text='x'.repeat(20001),r=>r.extra=true,r=>{r.text='';r.file=null;}]){
    const value=record();change(value);assert.throws(()=>W.normalize(value,courses));
  }
  assert.throws(()=>W.normalizeAll([record(),record()],courses));
  assert.throws(()=>W.normalizeAll([0,1,2,3].map(index=>record('work-'+index)),courses));
});
test('portable works restore exact media bytes and keep executable types out of preview',async()=>{
  const bytes=Uint8Array.from([137,80,78,71,13,10,26,10,0,123,255]);
  const file={name:'练习.png',type:'image/png',size:bytes.length,blob:new Blob([bytes],{type:'image/png'})};
  const original={...record(),file};
  const backup=JSON.parse(JSON.stringify(await W.portable([original],courses)));
  const [restored]=W.restorePortable(backup,courses);
  assert.equal(restored.title,original.title);
  assert.deepEqual(new Uint8Array(await restored.file.blob.arrayBuffer()),bytes);
  assert.throws(()=>W.restorePortable([{...backup[0],file:{...backup[0].file,type:'text/html'}}],courses));
  assert.throws(()=>W.restorePortable([{...backup[0],file:{...backup[0].file,base64:'<script>'}}],courses));
  assert.throws(()=>W.restorePortable([{...backup[0],file:{...backup[0].file,size:bytes.length-1}}],courses));
  assert.throws(()=>W.normalize({...record(),file:{...file,type:'image/svg+xml',blob:new Blob(['<svg/>'],{type:'image/svg+xml'})}},courses));
});
test('maximum-size media can be exported and restored without a regexp stack overflow',async()=>{
  const bytes=new Uint8Array(W.maxFileBytes);bytes[0]=137;bytes[bytes.length-1]=255;
  const original={...record(),file:{name:'clip.mp4',type:'video/mp4',size:bytes.length,blob:new Blob([bytes],{type:'video/mp4'})}};
  const portable=await W.portable([original],courses);
  const [restored]=W.restorePortable(portable,courses);
  assert.equal(restored.file.size,W.maxFileBytes);
  const decoded=new Uint8Array(await restored.file.blob.arrayBuffer());
  assert.equal(decoded[0],137);assert.equal(decoded.at(-1),255);
  assert.throws(()=>W.restorePortable([{...portable[0],file:{...portable[0].file,base64:portable[0].file.base64.slice(0,-2)+'%='}}],courses));
});
test('file import validates size and can infer a supported extension',async()=>{
  const file=new Blob(['hello'],{type:''});file.name='notes.md';
  const clean=await W.fromFile(file);
  assert.equal(clean.type,'text/markdown');assert.equal(await clean.blob.text(),'hello');
  const empty=new Blob([],{type:'text/plain'});empty.name='empty.txt';
  await assert.rejects(()=>W.fromFile(empty));
  const html=new Blob(['<script>bad</script>'],{type:'text/html'});html.name='page.html';
  await assert.rejects(()=>W.fromFile(html));
});
test('unsupported local storage never pretends to save a work',async()=>{
  const store=W.createStore(courses,null);
  assert.equal(store.available,false);assert.deepEqual(await store.list(),[]);
  assert.deepEqual(await store.exportData(),[]);
  await assert.rejects(()=>store.save(record()));
  await assert.rejects(()=>store.replaceAll([record()]));
  await store.replaceAll([]);
});
test('the 120-course library can keep three text snapshots for every course',()=>{
  const expanded=Array.from({length:120},(_,index)=>({slug:'course-'+index}));
  const snapshots=expanded.flatMap(course=>Array.from({length:3},(_,index)=>({...record(course.slug+'-'+index),slug:course.slug})));
  assert.equal(W.normalizeAll(snapshots,expanded).length,360);
  assert.throws(()=>W.normalizeAll([...snapshots,{...record('overflow'),slug:'course-0'}],expanded));
});
