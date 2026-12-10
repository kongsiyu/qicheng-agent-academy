/* Real application routing, local bridge HTTP, encryption and IndexedDB.
 * The learner, business facts and device results are explicit fixtures.
 * This suite does not validate a real market or register a company. */
'use strict';
const assert=require('node:assert/strict'),{createHash,randomUUID}=require('node:crypto');
const F=require('./harness-practice-dom.cjs'),Crypto=require('../../harness-crypto.js'),Courses=require('../../harness-course.js');
const course=Courses.getCourse('company-launch-plan'),sha=bytes=>createHash('sha256').update(bytes).digest('hex');
assert.ok(course,'the startup course is registered in the shared authoritative catalog');
(async()=>{
 const identity=await Crypto.generateDeviceKeyPair();await F.boot(identity,{courseId:course.id,actualApp:true});const e=F.getEnvironment(),d=e.w.document;
 assert.equal(d.querySelector('h1').textContent,course.title);assert.match(d.querySelector('label[for="harness-goal"]').textContent,/预算.*时间/);assert.equal(d.querySelector('[data-harness-photos]'),null);assert.equal(d.querySelector('[data-harness-carry]'),null);assert.equal(d.querySelector('.harness-start-authorization').textContent,course.startAuthorization);assert.match(d.querySelector('.harness-client-role').textContent,/客户端/);
 e.w.location.hash='#/workshop';await F.waitFor(()=>d.querySelector('a[href="#/workshop/'+course.id+'"]'),'startup course appears in the production workshop directory');const directory=d.querySelector('a[href="#/workshop/'+course.id+'"]').closest('.harness-directory-card');assert.ok(directory.textContent.includes(course.title));assert.match(directory.textContent,/客户端/);
 e.w.location.hash='#/workshop/'+course.id;await F.waitFor(()=>d.querySelector('#harness-goal'),'production startup route reopens');
 F.goal('明确合成测试：预算3000元，每周8小时，还没有方向。只做可执行方案，不注册、购买或对外联系。');await F.connect();await F.clickAndWait('start');const starts=e.requests.filter(r=>r.path==='/academy/v1/runs'&&r.method==='POST');assert.equal(starts.length,1);const body=starts[0].body;
 assert.equal(body.courseId,course.id);assert.equal(body.courseVersion,course.version);assert.deepEqual(body.materials,[],'a business course never carries the learner’s personal website');assert.equal(JSON.stringify(body).includes(F.syntheticKey),false);const authorization=await Crypto.decryptAuthorization(body.envelope,identity.privateKeyJwk,body.envelope.metadata);assert.equal(authorization.model,F.model.model);assert.equal(authorization.key,F.syntheticKey);assert.equal(authorization.reasoningEffort,'high');
 const claim=await F.claimRun(body),files=[
  ['project/index.html','text/html','<!doctype html><html lang="zh-CN"><head><style>body{font-size:18px}</style></head><body><h1>明确模拟创业方案</h1><p>条件可执行：先验证，再决定投入。</p><script>parent.startupInjected=true</script><a href="https://blocked-fixture.invalid/">不可在预览导航</a></body></html>'],
  ['outputs/business-plan.md','text/markdown','# 明确模拟商业计划\n\n**先小样验证，再决定是否投入。**\n\n| 项目 | 数值 |\n|---|---|\n| 首轮预算 | 300元 |\n\n未验证销量不承诺利润。<script>parent.startupInjected=true</script>'],
  ['outputs/registration-pack.md','text/markdown','# 明确模拟注册准备\n\n公司名称是候选，未通过核名；域名未购买，公司未注册。'],
  ['outputs/action-plan.csv','text/csv','任务,预算,状态\n低成本验证,300,待执行\n'],
  ['outputs/mentor-review.md','text/markdown','# 导师审查\n\n缺口：供应商运费尚未确认。'],
  ['evidence/checks.json','application/json','[]']
 ].map(([path,mime,text])=>{const bytes=Buffer.from(text);return {path,mime,base64:bytes.toString('base64'),sha256:sha(bytes)};});
 await F.deviceJSON('/runs/'+body.envelope.metadata.runId+'/submissions',{leaseToken:claim.leaseToken,submissionId:randomUUID(),sessionId:'same-fixture-session',courseVersion:course.version,status:'awaiting_review',summary:'# 条件方案\n\n当前没有真实成交、未验证需求，也未注册公司。下一步核实运费，再跑首轮验证。',checks:[{id:course.checkpoints[0].id,status:'not_run',source:'source',detail:'明确模拟文件；真实市场未验证。'}],artifacts:files});await F.refresh();
 assert.match(d.querySelector('.harness-result-header').textContent,/创业方案.*待你核对/);assert.ok(d.querySelector('[data-harness-plan-delivery]'));assert.match(d.querySelector('[data-harness-plan-delivery]').textContent,/不代表.*注册/);assert.match(d.querySelector('.harness-rental-evidence').textContent,/下一步核实运费/);assert.equal(d.querySelector('.harness-rental-evidence').open,false);
 const action=text=>[...d.querySelectorAll('[data-harness-plan-delivery] button')].find(node=>node.textContent===text);
 F.clickElement(action('查看创业方案'));await F.settleInteraction();const frame=d.querySelector('.harness-result-preview');assert.equal(frame.getAttribute('sandbox'),'');assert.match(frame.srcdoc,/明确模拟创业方案/);assert.equal(frame.srcdoc.includes('<script'),false);assert.equal(new e.w.DOMParser().parseFromString(frame.srcdoc,'text/html').querySelector('a').hasAttribute('href'),false);assert.equal(e.w.startupInjected,undefined);
 F.clickElement(action('阅读商业计划'));await F.settleInteraction();assert.match(d.querySelector('dialog').textContent,/先小样验证/);assert.ok(d.querySelector('dialog table'),'structured Markdown is rendered');assert.equal(d.querySelector('dialog script'),null);
 F.clickElement(action('查看注册准备'));await F.settleInteraction();assert.match(d.querySelector('dialog').textContent,/未通过核名.*未注册/);
 F.clickElement(d.querySelector('.harness-rental-evidence [data-harness-read]'));await F.settleInteraction();assert.match(d.querySelector('dialog').textContent,/供应商运费尚未确认/);
 F.clickElement(action('下载行动计划'));await F.settleInteraction();assert.equal(e.downloads.at(-1).name,'action-plan.csv');assert.match(await e.downloads.at(-1).blob.text(),/待执行/);
 await F.waitFor(async()=>(await e.cacheStore.list()).some(item=>item.run.courseId===course.id),'complete startup package caches');e.online=false;await F.refresh();const before=e.requests.length;F.clickElement(d.querySelector('[data-harness-export]'));await F.settleInteraction();assert.equal(e.downloads.at(-1).name,'business-plan.html');assert.match(await e.downloads.at(-1).blob.text(),/明确模拟创业方案/);assert.equal(e.requests.length,before,'offline export reads only authenticated cached bytes');await F.protectedRecords();await F.close();
 console.log('PASS: Startup production directory and route, scoped shared model grant, no website/photo carry, honest plan status, sandbox HTML, structured Markdown, registration checklist, CSV and offline export; existing records preserved. Business facts and device actions are fixtures.');
})().catch(async error=>{console.error(error);try{await F.close();}catch{}process.exitCode=1;});
