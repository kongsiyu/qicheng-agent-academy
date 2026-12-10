import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {inspectStartupDiscovery,STARTUP_DISCOVERY_PATH} from '../harness/plugin/core/startup-discovery.mjs';
import {reviewStartupDocuments,reviewStartupWorkspace} from '../harness/plugin/core/startup-review.mjs';
import {sha256} from '../harness/plugin/core/safe-files.mjs';
const codes=value=>new Set(value.findings.map(row=>row.code));
const discovery=(extra={})=>({schemaVersion:1,phase:'exploring',currentDecision:'先理解什么生意适合进一步研究',profile:[{key:'time',value:'本人每周6小时',source:'learner',confirmed:true}],candidates:[],shortlistIds:[],decision:{candidateId:null,learnerChoice:null,reasons:[],unresolved:[]},teaching:{whatLearned:'尚未选择方向',nextAIAction:'展开不同经营方式的具体订单例子',learnerQuestion:null},...extra});
const source=(id,type='marketplace')=>({id,sourceType:type,url:'https://market.academy.cn/offers/'+id,title:'明确测试材料',claim:'仅测试引用关系',excerpt:'明确测试摘录，非真实商业证据',observedAt:'2026-12-10T03:00:00Z'});
const candidate=(extra={})=>({id:'service-a',name:'明确测试：附近小店菜单排版',model:'service',customer:'小型咖啡店经营者',problem:'季节菜单改价',offerExample:'整理一页可核价的菜单',founderFit:['愿意文字沟通，专业排版尚未确认'],strengths:['不先压货'],weaknesses:['需求与获客未证实'],capabilitySplit:['AI整理资料，费用与内容由本人核对'],acquisition:{audience:'附近小店',entry:'实际店铺主页待查',action:'先研究公开菜单与付费替代',limits:['不发送消息']},claims:[],deliveryTrial:{status:'not_run',path:null,sha256:null,observation:null,limits:[]},...extra});
test('exploration is valid progress without a selected direction, financial template or registration pack',()=>{
  const docs={[STARTUP_DISCOVERY_PATH]:discovery()},r=reviewStartupDocuments(docs);assert.equal(r.phase,'exploring');assert.equal(r.status,'research_in_progress');assert.equal(r.calculationStatus,'not_requested_for_this_phase');assert.deepEqual(r.computedScenarios,[]);assert.equal(r.findings.some(row=>row.code.startsWith('document:')),false);assert.equal('passed' in r,false);assert.match(r.nextAction,/不急着定方向/);
});
test('early-stage comparison may calculate provisional inputs without making them mandatory or proven',()=>{
  const docs={[STARTUP_DISCOVERY_PATH]:discovery(),'evidence/financials.json':{scenarios:[{id:'early',unitPrice:100,unitCost:20,fulfillmentPerUnit:5,channelFeeRate:0,returnsReservePerUnit:0,acquisitionPerUnit:5,laborPerUnit:30,taxReservePerUnit:2}]}};
  const r=reviewStartupDocuments(docs);assert.equal(r.status,'research_in_progress');assert.equal(r.calculationStatus,'incomplete');assert.equal(r.computedScenarios[0].contributionPerUnit,38);assert.equal(r.computedScenarios[0].startupAndBufferCash,null);assert.equal(r.findings.some(row=>row.code.startsWith('document:')),false);
});
test('a shortlist needs explained tradeoffs, a concrete acquisition route and claim-specific material',()=>{
  const c=candidate({claims:[{id:'price',role:'pricing',kind:'hypothesis',statement:'先假设每单100元',sourceRefs:[],limits:['未取得报价']}]}),r=inspectStartupDiscovery({discovery:discovery({phase:'researching',candidates:[c],shortlistIds:[c.id]})});
  assert.equal(r.decisionEvidence.status,'needs_research');assert.equal(r.decisionEvidence.coverage[0].roles.pricing.status,'hypothesis');assert.ok(codes(r).has('research-coverage:'+c.id));assert.ok(codes(r).has('delivery-not-tried:'+c.id));assert.match(r.nextAction,/真正打开/);
});
test('adding links or a self-declared executed trial cannot manufacture a business verdict',()=>{
  const c=candidate({claims:['demand','alternatives','pricing','acquisition'].map(role=>({id:role,role,kind:'observation',statement:'明确测试主张',sourceRefs:['s1'],limits:['真实性未由测试核验']})),deliveryTrial:{status:'executed',path:'project/sample.html',sha256:'0'.repeat(64),observation:'声称做过',limits:[]}}),d=discovery({phase:'deciding',candidates:[c],shortlistIds:[c.id],decision:{candidateId:c.id,learnerChoice:'本人暂定这项研究',reasons:[],unresolved:[]}});
  const r=inspectStartupDiscovery({discovery:d,sources:{sources:[source('s1')]}});assert.equal(r.decisionEvidence.status,'needs_research');assert.ok(codes(r).has('trial-unbound:'+c.id));assert.equal(r.decisionEvidence.coverage[0].roles.pricing.status,'referenced_material');assert.match(r.decisionEvidence.limits,/没有核验/);
  const actual=inspectStartupDiscovery({discovery:d,sources:{sources:[source('s1')]},trialFiles:[{path:'project/sample.html',sha256:'0'.repeat(64)}]});assert.equal(actual.decisionEvidence.status,'materials_recorded');assert.equal('passed' in actual,false);assert.match(actual.decisionEvidence.limits,/不是商业通过/);
});
test('existing directions are not forced to create arbitrary candidate counts, and unconfirmed choices stay visible',()=>{
  const c=candidate(),r=inspectStartupDiscovery({discovery:discovery({phase:'deciding',candidates:[c],shortlistIds:[c.id],decision:{candidateId:c.id,learnerChoice:null,reasons:[],unresolved:[]}})});assert.ok(codes(r).has('learner-choice-unrecorded'));assert.equal(r.findings.some(row=>/数量不足|至少.*个|六个/.test(row.message)),false);
  const bad=inspectStartupDiscovery({discovery:discovery({phase:'deciding',candidates:[c,c],shortlistIds:[c.id],decision:{candidateId:c.id,learnerChoice:'选这个'}})});assert.ok(codes(bad).has('candidate-duplicate'));assert.ok(codes(bad).has('selected-reference'));
});
test('future, duplicate, missing and explicitly synthetic references never appear as observed material',()=>{
  const c=candidate({claims:[{id:'p',role:'pricing',kind:'observation',statement:'一项报价',sourceRefs:['s1'],limits:[]}]}),d=discovery({phase:'researching',candidates:[c],shortlistIds:[c.id]});
  const now=Date.parse('2026-12-10T04:00:00Z');for(const rows of [[],[source('s1'),source('s1')],[{...source('s1'),observedAt:new Date(now+600000).toISOString()}],[{...source('s1'),isSynthetic:true}]]){const r=inspectStartupDiscovery({discovery:d,sources:{sources:rows},now});assert.notEqual(r.decisionEvidence.coverage[0].roles.pricing.status,'referenced_material');assert.ok(codes(r).has('claim-source:'+c.id+':pricing'));}
});
test('workspace snapshots bind actual trial bytes and retain stale trials as an explicit research gap',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'academy-discovery-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));await fs.mkdir(path.join(root,'project'));await fs.mkdir(path.join(root,'evidence'));const bytes=Buffer.from('<h1>明确测试样例</h1>'),c=candidate({deliveryTrial:{status:'executed',path:'project/sample.html',sha256:sha256(bytes),observation:'实际检查这个测试样例的HTML',limits:['未代表客户交付']}});await fs.writeFile(path.join(root,c.deliveryTrial.path),bytes);await fs.writeFile(path.join(root,STARTUP_DISCOVERY_PATH),JSON.stringify(discovery({phase:'trying_delivery',candidates:[c],shortlistIds:[c.id]})));
  const r=await reviewStartupWorkspace(root);assert.equal(r.reviewedFiles.length,1);assert.equal(r.trialFiles[0].sha256,sha256(bytes));assert.equal(r.decisionEvidence.coverage[0].deliveryTrial,'sample_bytes_matched');assert.equal(r.status,'research_in_progress');
  await fs.writeFile(path.join(root,c.deliveryTrial.path),'<h1>改版后未重新检查</h1>');const changed=await reviewStartupWorkspace(root);assert.ok(codes(changed).has('trial-unbound:'+c.id));assert.equal(changed.decisionEvidence.coverage[0].deliveryTrial,'unbound');
});
test('source records beyond the first 64 remain visible, while any duplicate ID is ambiguous',()=>{
  const c=candidate({claims:[{id:'p',role:'pricing',kind:'observation',statement:'测试范围内第65个来源',sourceRefs:['s64'],limits:[]}]}),d=discovery({phase:'researching',candidates:[c],shortlistIds:[c.id]}),rows=Array.from({length:100},(_,i)=>source('s'+i));
  let r=inspectStartupDiscovery({discovery:d,sources:{sources:rows}});assert.equal(r.decisionEvidence.coverage[0].roles.pricing.status,'referenced_material');
  r=inspectStartupDiscovery({discovery:d,sources:{sources:[{id:'s64',claim:null},source('s64')]}});assert.notEqual(r.decisionEvidence.coverage[0].roles.pricing.status,'referenced_material');
  r=inspectStartupDiscovery({discovery:d,sources:{sources:Array.from({length:129},(_,i)=>source('s'+i))}});assert.ok(codes(r).has('discovery-source-limit'));assert.equal(r.hasErrors,true);
});
test('a linked quote does not erase an assumption in the same financial input',()=>{
  const r=inspectStartupDiscovery({discovery:discovery(),sources:{sources:[source('competitor-price')]},financials:{scenarios:[{id:'base',unitPrice:159,inputBasis:{unitPrice:{sourceRefs:['competitor-price'],assumptionRefs:['own-price-unverified']}}}]}});assert.deepEqual(r.decisionEvidence.sourcedFinancialInputs,[{scenarioId:'base',input:'unitPrice'}]);assert.deepEqual(r.decisionEvidence.assumedFinancialInputs,[{scenarioId:'base',input:'unitPrice'}]);
});
test('an invalid discovery record requests recovery instead of forcing the final planning template',()=>{
  const r=reviewStartupDocuments({[STARTUP_DISCOVERY_PATH]:{schemaVersion:99,phase:'guessed'}});assert.equal(r.status,'needs_revision');assert.equal(r.phase,'unassessed');assert.ok(codes(r).has('discovery-format'));assert.equal(r.findings.some(row=>row.code.startsWith('document:')),false);assert.match(r.nextAction,/不要求补完整商业计划/);
});
