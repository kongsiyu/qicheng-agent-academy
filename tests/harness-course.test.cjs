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

test('the pilot has a distinct versioned identity and a canonical hash of its exact UTF-8 teaching instructions',()=>{
  assert.ok(course);assert.equal(course.id,'personal-site-delivery');assert.match(course.version,/^\d{4}-\d{2}-\d{2}\.\d+$/);
  assert.equal(crypto.createHash('sha256').update(course.instruction,'utf8').digest('hex'),course.instructionHash,'changing teaching instructions requires updating the published canonical identity');
  assert.match(course.instructionHash,/^[0-9a-f]{64}$/);assert.equal(Courses.getCourse('personal-site'),null,'the old browser workshop is a separate data identity');assert.equal(Courses.getCourse('__proto__'),null);assert.equal(Courses.getCourse('unknown'),null);
  assert.deepEqual(Courses.listCourses().map(item=>item.id),['personal-site-delivery']);const detached=Courses.listCourses();detached.length=0;assert.equal(Courses.listCourses()[0],course,'a caller cannot erase the registry through its returned array');
});

test('course instructions, checkpoints and nested publication policy cannot be mutated by any consumer',()=>{
  function frozen(value){if(!value||typeof value!=='object')return;assert.equal(Object.isFrozen(value),true);for(const child of Object.values(value))frozen(child);}
  frozen(course);assert.equal(Object.isFrozen(Courses),true);
  assert.throws(()=>{course.version='tampered';},TypeError);assert.throws(()=>{course.checkpoints[0].id='fake';},TypeError);assert.throws(()=>{course.artifactPolicy.allowedRoots.push('credentials');},TypeError);assert.throws(()=>{course.modelPurposes.push('session-title');},TypeError);
  assert.equal(Courses.getCourse(course.id).instructionHash,crypto.createHash('sha256').update(course.instruction).digest('hex'));
});

test('browser, coordinator and distributable plugin receive the same canonical course without ambient credentials',()=>{
  const context={};vm.runInNewContext(fs.readFileSync(path.join(root,'harness-course.js'),'utf8'),context);const browser=context.AcademyHarnessCourses.getCourse(course.id);
  assert.deepEqual(JSON.parse(JSON.stringify(browser)),course);assert.equal(Object.isFrozen(browser.checkpoints),true);
  const bundled=require('../harness/plugin/vendor/harness-course.cjs');assert.deepEqual(bundled.getCourse(course.id),course,'run the bundle build when the authoritative course changes');
  for(const key of ['model','key','apiKey','baseUrl','credentials','deviceToken','sessionId'])assert.equal(Object.hasOwn(course,key),false,key);
});

test('the pilot requests only its declared execution/purpose scope and keeps artifacts within protocol limits',()=>{
  assert.deepEqual(course.requiredCapabilities,['workspace-files','shell','browser-use']);assert.deepEqual(course.modelPurposes,['conversation','compaction']);
  assert.equal(new Set(course.checkpoints.map(item=>item.id)).size,course.checkpoints.length);assert.ok(course.checkpoints.some(item=>item.id==='own-update'));assert.ok(course.checkpoints.some(item=>item.id==='publication'));
  for(const check of course.checkpoints){assert.match(check.id,/^[a-z][a-z0-9-]+$/);assert.ok(check.title.trim()&&check.evidence.trim());assert.equal(Object.hasOwn(check,'passed'),false);assert.equal(Object.hasOwn(check,'score'),false);}
  const policy=course.artifactPolicy;assert.deepEqual(policy.allowedRoots,['project','outputs','evidence']);assert.ok(policy.maxFiles<=LIMITS.artifactFiles&&policy.maxFileBytes<=LIMITS.artifactBytes&&policy.maxTotalBytes<=LIMITS.artifactTotalBytes);
  for(const segment of ['.git','.env','node_modules','credentials','browser-state','auth-state'])assert.ok(policy.blockedSegments.includes(segment),segment);
  for(const filename of course.expectedOutputs){const parts=filename.split('/');assert.ok(parts.length>1&&policy.allowedRoots.includes(parts[0]));assert.equal(parts.some(part=>!part||part==='.'||part==='..'||policy.blockedSegments.includes(part)),false);assert.ok(policy.textExtensions.includes(path.extname(filename)));}
  assert.ok(course.expectedOutputs.includes('project/index.html'));assert.equal(policy.allowedRoots.includes('materials'),false,'source materials must not be uploaded as public course artifacts');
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
