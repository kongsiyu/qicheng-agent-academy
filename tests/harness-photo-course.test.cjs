'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const Courses=require('../harness-course.js');
const Catalog=require('../tutor-catalog.js');
const album=Courses.getCourse('family-memory-album');
const site=Courses.getCourse('personal-site-delivery');
const sha=value=>crypto.createHash('sha256').update(value,'utf8').digest('hex');

test('adding the family album preserves every field of the published website course',()=>{
  assert.equal(sha(JSON.stringify(site)),'bf60cc986fd79070931994ba570dd13a8fb883a91384a44f9a78514232ae7eb7','existing runs retain their exact course definition and instruction identity');
  assert.ok(album);assert.equal(album.version,'2026-12-06.1');assert.equal(album.runtime,'deepseek-harness');assert.equal(album.level,'中级 · 新手可跟做');
  assert.notEqual(album.instructionHash,site.instructionHash);assert.equal(sha(album.instruction),album.instructionHash);
  assert.notEqual(album.checkpoints,site.checkpoints);assert.notEqual(album.artifactPolicy,site.artifactPolicy);
});

test('photo input and PDF output permissions belong only to the album course',()=>{
  assert.deepEqual(album.inputPolicy,{textExtensions:['.json','.md','.txt'],imageExtensions:['.jpg','.jpeg','.png','.webp'],imageMimeTypes:['image/jpeg','image/png','image/webp'],maxImageFiles:12,maxImageBytes:1048576,maxImageTotalBytes:8388608});
  assert.equal(Object.hasOwn(site,'inputPolicy'),false,'website materials keep the original text-only contract');
  assert.deepEqual(album.artifactPolicy.binaryExtensions,['.pdf']);assert.equal(Object.hasOwn(site.artifactPolicy,'binaryExtensions'),false);
  assert.equal(album.artifactPolicy.maxFiles,32);assert.equal(album.artifactPolicy.maxFileBytes,8*1024*1024);assert.equal(album.artifactPolicy.maxTotalBytes,24*1024*1024);
  assert.deepEqual(album.artifactPolicy.allowedRoots,['project','outputs','evidence']);
  for(const filename of ['project/index.html','outputs/memory-album.pdf','outputs/delivery.md','evidence/photo-index.json','evidence/checks.json'])assert.ok(album.expectedOutputs.includes(filename),filename);
  assert.equal(album.expectedOutputs.some(filename=>filename.startsWith('materials/')),false);
  assert.throws(()=>{album.inputPolicy.imageExtensions.push('.svg');},TypeError);assert.throws(()=>{album.artifactPolicy.binaryExtensions.push('.exe');},TypeError);
});

test('album teaching preserves provenance and requires actual image, PDF and learner revision evidence',()=>{
  const text=album.instruction;
  for(const field of ['originalFilename','originalSha256','importedPath','importedSha256','albumPlacements','captionFacts','learner_confirmed','exif_clue','unknown','synthetic_demo'])assert.ok(text.includes(field),'the photo mapping retains '+field);
  assert.match(text,/EXIF只是线索/);assert.match(text,/禁止脸识别/);assert.match(text,/不得删除、覆盖、移动或修改设备上的原图/);
  assert.match(text,/read_image/);assert.match(text,/data:image\/jpeg/);assert.match(text,/academy_export_album\{\}/);assert.match(text,/实际渲染册页并查看画面/);
  assert.match(text,/每批最多3张，图像真正返回模型后先记录各张具体观察，再继续下一批/);assert.match(text,/工具执行成功或被卸载占位不等于看过/);
  assert.ok(text.includes('academy_render_album({pages:[1],dpi:120})'));assert.match(text,/真实image blocks/);assert.match(text,/HTML截图不能充当PDF渲染证据/);
  assert.match(text,/project目录启动仅监听127\.0\.0\.1的本地HTTP服务/);assert.match(text,/先修正本地服务\/URL并重试，不把环境排查交给新手/);assert.match(text,/制作备注、待检查事项、证据和课堂笔记留在outputs\/evidence/);
  assert.match(text,/每轮一般2—4句/);assert.match(text,/再提出一项可执行动作/);assert.match(text,/不等于本人手机已经打开/);assert.match(text,/实际生成第二版HTML与PDF/);assert.match(text,/默认本地制作，不自动公开上传/);
  const required=['photo-facts','visual-and-pdf','revision','own-update','phone-read'];
  for(const id of required){const checkpoint=album.checkpoints.find(check=>check.id===id);assert.ok(checkpoint,id);assert.equal(Object.hasOwn(checkpoint,'passed'),false);}
  assert.match(album.startAuthorization,/模型服务/);assert.match(album.startAuthorization,/原图不删除、不修改/);assert.match(album.opening,/合成示例/);
});

test('every remedial course link names an existing lesson and the album is discoverable without changing old identities',()=>{
  const slugs=[...album.instruction.matchAll(/https:\/\/learn\.weavcloud\.com\/#\/tutor\/([a-z0-9-]+)/g)].map(match=>match[1]);
  assert.ok(slugs.length>=3);assert.equal(new Set(slugs).size,slugs.length);
  for(const slug of slugs)assert.ok(Catalog.some(item=>item.slug===slug),'missing remedial course '+slug);
  assert.ok(slugs.includes('photo-selection'));assert.ok(slugs.includes('memory-album'));
  const listed=Courses.listCourses();assert.equal(listed.find(item=>item.id===album.id),album);assert.equal(listed.find(item=>item.id===site.id),site);listed.pop();assert.equal(Courses.getCourse(album.id),album);
});
