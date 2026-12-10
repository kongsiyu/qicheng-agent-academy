'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const Courses=require('../harness-course.js');
const {LIMITS}=require('../harness/server/index.cjs');
const root=path.resolve(__dirname,'..'),course=Courses.getCourse('personal-site-delivery');

test('the course registry preserves the pilot and gives every course a distinct canonical instruction identity',()=>{
  assert.ok(course);assert.equal(course.id,'personal-site-delivery');assert.match(course.version,/^\d{4}-\d{2}-\d{2}\.\d+$/);
  const all=Courses.listCourses();assert.ok(all.length>=2);assert.equal(new Set(all.map(item=>item.id)).size,all.length);assert.equal(new Set(all.map(item=>item.instructionHash)).size,all.length);
  for(const item of all){assert.equal(Courses.getCourse(item.id),item);assert.match(item.version,/^\d{4}-\d{2}-\d{2}\.\d+$/);assert.match(item.instructionHash,/^[0-9a-f]{64}$/);assert.equal(crypto.createHash('sha256').update(item.instruction,'utf8').digest('hex'),item.instructionHash,'changing teaching instructions requires updating '+item.id+' canonical identity');}
  assert.equal(course.version,'2026-12-05.1');assert.equal(course.instructionHash,'14ceb81ed13cb41a3c71579b45d1b1e530fd6a48227342b1c2f471df91faccd1');assert.equal(Courses.getCourse('personal-site'),null,'the old browser workshop is a separate data identity');for(const unknown of ['__proto__','constructor','unknown',null,undefined,{}])assert.equal(Courses.getCourse(unknown),null);
  const detached=Courses.listCourses();detached.reverse();detached.length=0;assert.equal(Courses.listCourses()[0],course,'a caller cannot erase or reorder the registry through its returned array');
});

test('course instructions, checkpoints and nested publication policy cannot be mutated by any consumer',()=>{
  function frozen(value){if(!value||typeof value!=='object')return;assert.equal(Object.isFrozen(value),true);for(const child of Object.values(value))frozen(child);}
  for(const item of Courses.listCourses())frozen(item);assert.equal(Object.isFrozen(Courses),true);
  assert.throws(()=>{course.version='tampered';},TypeError);assert.throws(()=>{course.checkpoints[0].id='fake';},TypeError);assert.throws(()=>{course.artifactPolicy.allowedRoots.push('credentials');},TypeError);assert.throws(()=>{course.modelPurposes.push('session-title');},TypeError);
  assert.equal(Courses.getCourse(course.id).instructionHash,crypto.createHash('sha256').update(course.instruction).digest('hex'));
});

test('browser, coordinator and distributable plugin receive the same canonical course without ambient credentials',()=>{
  const context={};vm.runInNewContext(fs.readFileSync(path.join(root,'harness-course.js'),'utf8'),context);const bundled=require('../harness/plugin/vendor/harness-course.cjs');
  assert.deepEqual(Array.from(context.AcademyHarnessCourses.listCourses(),item=>item.id),Courses.listCourses().map(item=>item.id));assert.deepEqual(bundled.listCourses().map(item=>item.id),Courses.listCourses().map(item=>item.id),'run the bundle build when the authoritative registry changes');
  for(const item of Courses.listCourses()){
    const browser=context.AcademyHarnessCourses.getCourse(item.id);assert.deepEqual(JSON.parse(JSON.stringify(browser)),item);assert.equal(Object.isFrozen(browser.checkpoints),true);
    assert.deepEqual(bundled.getCourse(item.id),item,'run the bundle build when '+item.id+' changes');
    for(const key of ['model','key','apiKey','baseUrl','credentials','deviceToken','sessionId'])assert.equal(Object.hasOwn(item,key),false,item.id+' '+key);
  }
});

test('every course requests only its declared scope and keeps its declared artifacts within protocol limits',()=>{
  for(const item of Courses.listCourses()){
    assert.deepEqual(item.requiredCapabilities,['workspace-files','shell','browser-use']);assert.deepEqual(item.modelPurposes,['conversation','compaction']);
    assert.equal(new Set(item.checkpoints.map(check=>check.id)).size,item.checkpoints.length);assert.ok(item.checkpoints.some(check=>['own-update','revision'].includes(check.id)),item.id+' retains an explicit revision checkpoint');
    for(const check of item.checkpoints){assert.match(check.id,/^[a-z][a-z0-9-]+$/);assert.ok(check.title.trim()&&check.evidence.trim());assert.equal(Object.hasOwn(check,'passed'),false);assert.equal(Object.hasOwn(check,'score'),false);}
    const policy=item.artifactPolicy;assert.deepEqual(policy.allowedRoots,['project','outputs','evidence']);assert.ok(policy.maxFiles<=LIMITS.artifactFiles&&policy.maxFileBytes<=LIMITS.artifactBytes&&policy.maxTotalBytes<=LIMITS.artifactTotalBytes);
    for(const segment of ['.git','.env','node_modules','credentials','browser-state','auth-state'])assert.ok(policy.blockedSegments.includes(segment),segment);
    const extensions=[...policy.textExtensions,...policy.imageExtensions,...(policy.binaryExtensions||[])];
    for(const filename of item.expectedOutputs){const parts=filename.split('/');assert.ok(parts.length>1&&policy.allowedRoots.includes(parts[0]));assert.equal(parts.some(part=>!part||part==='.'||part==='..'||policy.blockedSegments.includes(part)),false);assert.ok(extensions.includes(path.extname(filename)),item.id+' '+filename);}
    assert.ok(item.expectedOutputs.includes('project/index.html'));assert.equal(policy.allowedRoots.includes('materials'),false,'source materials must not be uploaded as public course artifacts');
  }
  assert.ok(course.checkpoints.some(item=>item.id==='publication'));assert.equal(Object.hasOwn(course.artifactPolicy,'binaryExtensions'),false,'the website policy does not silently gain binary uploads');
});

test('the shipped preset supplies real declared tools, one platform shell and isolated compaction without ordinary model credentials',()=>{
  const packageDir=path.join(root,'harness/plugin'),manifest=JSON.parse(fs.readFileSync(path.join(packageDir,'package.json'),'utf8')),preset=fs.readFileSync(path.join(packageDir,manifest.dsh.bundle.patch),'utf8'),lines=preset.split('\n');
  const names=[...preset.matchAll(/^\s+name:\s*'([^']+)'\s*$/gm)].map(match=>match[1]);
  for(const name of ['@qicheng/dsh-academy','@deepseek-ai/dsh-agent-preset','@deepseek-ai/dsh-persona','@deepseek-ai/dsh-tool-fs','@deepseek-ai/dsh-tool-fs-search','@deepseek-ai/dsh-tool-bash','@deepseek-ai/dsh-tool-pwsh','@deepseek-ai/dsh-tool-jobs','@deepseek-ai/dsh-tool-ask-user','@deepseek-ai/dsh-compaction-basic','@deepseek-ai/dsh-browser-use','@qicheng/dsh-academy/browser-provider'])assert.ok(names.includes(name),name);
  const browserEntry=manifest.exports['./browser-provider'];assert.equal(typeof browserEntry,'string');assert.ok(manifest.files.includes(browserEntry.replace('./','')));
  const browserSource=fs.readFileSync(path.join(packageDir,browserEntry),'utf8');assert.match(browserSource,/from '@deepseek-ai\/dsh-experimental-browser-use-playwright-mcp'/);assert.match(browserSource,/Official\.apply\(ctx,/);assert.match(browserSource,/mode:'launch'/);
  function block(name){const index=lines.findIndex(line=>line.trim()==="name: '"+name+"'");assert.ok(index>=0);const indent=lines[index].match(/^\s*/)[0].length-2;let end=index+1;while(end<lines.length){const next=lines[end].match(/^(\s*)- /);if(next&&next[1].length<=indent)break;end++;}return lines.slice(index,end).join('\n');}
  const bash=block('@deepseek-ai/dsh-tool-bash').match(/disabled:\s*!!js (.+)/)[1],pwsh=block('@deepseek-ai/dsh-tool-pwsh').match(/disabled:\s*!!js (.+)/)[1];
  for(const platform of ['win32','darwin','linux']){const disabled=[bash,pwsh].map(expression=>vm.runInNewContext(expression,{process:{platform}}));assert.equal(disabled.filter(value=>value===false).length,1,'exactly one native shell on '+platform);assert.equal(disabled[0],platform==='win32');}
  assert.match(preset,/isolate:\s*\n\s+compaction: true/);assert.doesNotMatch(preset,/^\s*(?:apiKey|api_key|credentials|authorization|model|provider)\s*:/m,'the run-scoped model must not be replaced by a global preset credential');
  assert.equal(manifest.engines.dsh,require('../downloads/install.js').harnessVersion);assert.equal(manifest.engines.dsh,require('../harness/distribution/install.cjs').RUNTIME);assert.equal(manifest.version,require('../downloads/install.js').pluginVersion);for(const [name,version] of Object.entries(manifest.peerDependencies).filter(([name])=>name.startsWith('@deepseek-ai/dsh-')))assert.equal(version,manifest.engines.dsh,name);
  assert.ok(fs.existsSync(path.join(packageDir,manifest.main)));assert.ok(manifest.files.includes('vendor'));assert.ok(manifest.files.includes('cordis.patch.yml'));
});
