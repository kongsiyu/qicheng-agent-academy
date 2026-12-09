'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto');
const Courses=require('../harness-course.js'),V=require('../harness/server/validation.cjs'),course=Courses.getCourse('xianyu-idle-listing');
test('Xianyu registry keeps the canonical definitions and requires a real publication receipt',()=>{
 const published={'personal-site-delivery':'bf60cc986fd79070931994ba570dd13a8fb883a91384a44f9a78514232ae7eb7','family-memory-album':'c9e51c65c40d59b321fc0909373668a84a8b0a77faed564caf36c2303730c02b','rental-home-setup':'68caa0f40620a66c14136ecbedf1901412cc5b40f72a318f783cd770fd6f387e'};
 for(const [id,hash]of Object.entries(published))assert.equal(crypto.createHash('sha256').update(JSON.stringify(Courses.getCourse(id))).digest('hex'),hash,id+' canonical definition matches the registered version');
 assert.equal(course.browserMode,'visible-isolated');assert.equal(course.instructionHash,crypto.createHash('sha256').update(course.instruction).digest('hex'));
 for(const token of ['挂牌价不等于成交价','同一个本次会话窗口','明确公开发布同意','不能盲目','pending_review','published','submission-attempts.json','不抹瑕疵'])assert.ok(course.instruction.includes(token),token);
 assert.ok(course.expectedOutputs.includes('evidence/publication.json'));assert.ok(course.checkpoints.some(c=>c.id==='publication-consent'));assert.ok(course.checkpoints.some(c=>c.id==='listing-check'));
});
test('explicit private draft testing never escalates to public publication or an invented item URL',()=>{
 assert.ok(course.checkpoints.some(c=>c.id==='draft-save'));
 for(const token of ['actionScope','draftSaveStatus','draftId','draftUrl','isPublic','没有草稿入口或不能确认非公开就停下','不试点发布按钮','草稿ID不放进itemId','publication检查不得记通过','离开再重新打开'])assert.ok(course.instruction.includes(token),token);
 assert.match(course.startAuthorization,/只授权存草稿/);assert.match(course.opening,/不点公开发布/);
 for(const token of ['未见独立标题框或保存草稿','离开再返均未恢复','网页版待上线','智能分类还曾把手机识别为其他服务','不能编造草稿箱或管理页'])assert.ok(course.instruction.includes(token),token);
});
test('the visible browser is a separate official isolated preset; existing courses keep their original preset',()=>{
 const yaml=fs.readFileSync('harness/plugin/cordis.patch.yml','utf8'),blocks=yaml.split('    - id: qicheng-academy-visible-preset');assert.equal(blocks.length,2);assert.match(blocks[0],/headless: true/);assert.match(blocks[1],/id: qicheng-academy-visible\n/);assert.match(blocks[1],/headless: false/);assert.doesNotMatch(yaml,/mode: attach|userDataDir|cdp-endpoint|storageState/);
 const plugin=fs.readFileSync('harness/plugin/index.mjs','utf8');assert.match(plugin,/browserMode==='visible-isolated'\?'qicheng-academy-visible':'qicheng-academy'/);assert.match(plugin,/agentPreset:presetForCourse\(course\)/);assert.match(plugin,/presetForSession\(agent.session\)!==presetForCourse\(t.course\)/);
});
test('real photo inputs are bounded and credentials/source materials cannot become publication artifacts',()=>{
 const bytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAMCAIAAADkharWAAAAFUlEQVR4nGOwSZlGEmIY1TCqATsCANFi6IGwkEqAAAAAAElFTkSuQmCC','base64'),image={path:'photos/001.png',mime:'image/png',base64:bytes.toString('base64'),sha256:crypto.createHash('sha256').update(bytes).digest('hex')};
 assert.equal(V.materials([image],course.inputPolicy).length,1);assert.throws(()=>V.materials([{...image,sha256:'0'.repeat(64)}],course.inputPolicy));assert.throws(()=>V.materials(Array.from({length:13},(_,i)=>({...image,path:'photos/'+i+'.png'})),course.inputPolicy));assert.equal(course.artifactPolicy.allowedRoots.includes('materials'),false);assert.ok(course.artifactPolicy.blockedSegments.includes('auth-state'));assert.equal(course.artifactPolicy.binaryExtensions,undefined);
});
