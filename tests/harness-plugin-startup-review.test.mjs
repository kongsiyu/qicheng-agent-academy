import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {calculateStartupScenario,reviewStartupDocuments,reviewStartupWorkspace,STARTUP_INPUT_PATHS,STARTUP_REVIEW_PATH} from '../harness/plugin/core/startup-review.mjs';
import {sha256} from '../harness/plugin/core/safe-files.mjs';

function fixture(){
  const base={id:'base',unitPrice:100,unitCost:20,fulfillmentPerUnit:5,channelFeeRate:0.05,returnsReservePerUnit:5,acquisitionPerUnit:10,laborPerUnit:15,taxReservePerUnit:2,fixedMonthly:1000,startupCash:500,monthlyUnits:100,workingCapitalCny:2000,cashReserveMonths:3};
  const fields=Object.keys(base).filter(k=>k!=='id');base.inputBasis=Object.fromEntries(fields.map(key=>[key,{sourceRefs:[],assumptionRefs:['a1']}]));
  const plan={schemaVersion:1,version:'v1',status:'conditional',decision:'proceed',businessType:'service',goal:{region:'深圳',budgetCny:10000,hoursPerWeek:10},selectedDirection:{name:'样例服务',customer:'指定社区养宠住户',problem:'出差喂养',offer:'固定片区预约服务',revenueModel:'单次服务费',channel:'本人获准的社区渠道',rationale:'先限定半径验证'},registration:{jurisdiction:'深圳',entityType:'个体户或公司待比较',officialSourceRefs:['s1'],names:[{name:'仅候选名称',status:'candidate',sourceRefs:[]}],domains:[{domain:'candidate.example',status:'candidate',sourceRefs:[]}],pending:['地址条件待核']},nextActions:[{action:'准备访谈提纲',owner:'本人',dependsOn:[],budgetCny:0,doneWhen:'提纲已复核',stopWhen:'不愿继续'}],blockingUnknowns:['未实际访谈']};
  return {'outputs/venture-plan.json':plan,'evidence/sources.json':{schemaVersion:1,sources:[{id:'s1',sourceType:'official',url:'https://www.gov.cn/zhengce/',title:'明确测试资料',claim:'仅测试引用关系',excerpt:'测试摘录不证明创业事实',observedAt:'2026-12-10T02:00:00Z'}]},'evidence/assumptions.json':{schemaVersion:1,assumptions:[{id:'a1',claim:'全部测算为测试假设',status:'unverified',sourceRefs:[],impact:'会改变盈利与执行选择',nextTest:'用报价和小样本测试替换'}]},'evidence/financials.json':{schemaVersion:1,currency:'CNY',scenarios:[base,{...structuredClone(base),id:'downside',monthlyUnits:20,acquisitionPerUnit:25}]},'evidence/validation.json':{schemaVersion:1,experiments:[{id:'e1',hypothesis:'有人愿意按目标价预约',method:'先做访谈，不真实发送',status:'planned',successCriterion:'提前约定的意愿门槛',budgetCny:100,observations:null,sourceRefs:[],nextAction:'本人执行访谈后带回真实观察'}],decision:'proceed',reason:'先验证'}};
}
const codes=r=>new Set(r.findings.map(x=>x.code));
test('recalculates contribution, losses, break-even and startup cash without implying market validation',()=>{
  const report=reviewStartupDocuments(fixture()),base=report.computedScenarios[0],down=report.computedScenarios[1];
  assert.equal(report.status,'needs_research');assert.equal(report.calculationStatus,'calculated_with_assumptions');assert.equal(report.decisionEvidence.status,'needs_research');assert.ok(codes(report).has('all-financial-inputs-assumed'));assert.equal(base.contributionPerUnit,38);assert.equal(base.monthlyOperatingSurplus,2800);assert.equal(base.monthlyRevenue,10000);assert.equal(base.breakEvenUnits,27);assert.equal(base.startupAndBufferCash,5500);assert.equal(down.monthlyOperatingSurplus,-540);assert.ok(codes(report).has('loss:downside'));assert.ok(codes(report).has('validation-pending:e1'));assert.ok(codes(report).has('untested:a1'));assert.ok(report.limitations.some(x=>x.includes('不证明')));assert.equal('passed' in report,false);
});
test('unknown or invalid costs are never converted to zero profit inputs',()=>{
  for(const value of [null,undefined,'20',-1,NaN,Infinity]){const row=fixture()['evidence/financials.json'].scenarios[0];row.unitCost=value;const computed=calculateStartupScenario(row);assert.ok(computed.missing.includes('unitCost'));assert.equal(computed.contributionPerUnit,null);assert.equal(computed.monthlyOperatingSurplus,null);}
  const row=fixture()['evidence/financials.json'].scenarios[0];row.channelFeeRate=5;assert.ok(calculateStartupScenario(row).missing.includes('channelFeeRate'));
});
test('negative contribution cannot claim a reachable break-even point or fixed volume cure',()=>{
  const docs=fixture(),row=docs['evidence/financials.json'].scenarios[0];row.acquisitionPerUnit=100;const report=reviewStartupDocuments(docs);assert.equal(report.computedScenarios[0].breakEvenUnits,null);assert.ok(codes(report).has('contribution:base'));
});
test('detects fake ready state, missing cost basis, copied downside and inconsistent claimed profit',()=>{
  const docs=fixture(),plan=docs['outputs/venture-plan.json'],financials=docs['evidence/financials.json'];plan.status='ready';financials.scenarios[0].inputBasis.laborPerUnit={sourceRefs:[],assumptionRefs:[]};financials.scenarios[0].monthlyOperatingSurplus=8000;financials.scenarios[1]={...structuredClone(financials.scenarios[0]),id:'downside'};
  const report=reviewStartupDocuments(docs);for(const code of ['false-ready','basis:base:laborPerUnit','claimed:base:monthlyOperatingSurplus','identical-downside'])assert.ok(codes(report).has(code),code);assert.equal(report.status,'needs_revision');
});
test('rejects dangling evidence, unsupported assumptions, fabricated experiments and unsupported registration checks',()=>{
  const docs=fixture();docs['evidence/assumptions.json'].assumptions[0].status='supported';docs['evidence/financials.json'].scenarios[0].inputBasis.unitCost.sourceRefs=['missing'];docs['evidence/validation.json'].experiments[0].status='completed';docs['outputs/venture-plan.json'].registration.names[0].status='checked';const report=reviewStartupDocuments(docs);
  for(const code of ['unsupported:a1','refs:base:unitCost:sourceRefs','experiment-evidence:e1','registration-check:names:0'])assert.ok(codes(report).has(code),code);
});
test('ecommerce needs a supply path, while service and digital plans do not inherit the ecommerce checklist',()=>{
  const docs=fixture();docs['outputs/venture-plan.json'].businessType='commerce';assert.ok(codes(reviewStartupDocuments(docs)).has('supply-options'));for(const type of ['service','digital']){docs['outputs/venture-plan.json'].businessType=type;assert.equal(codes(reviewStartupDocuments(docs)).has('supply-options'),false);}
});
test('budget pressure and a rejected assumption produce actionable findings',()=>{
  const docs=fixture();docs['outputs/venture-plan.json'].goal.budgetCny=100;docs['evidence/assumptions.json'].assumptions[0].status='rejected';const report=reviewStartupDocuments(docs);assert.ok(codes(report).has('budget:base'));assert.ok(codes(report).has('rejected:base:unitPrice'));assert.equal(report.status,'needs_revision');
});
async function workspace(t,docs=fixture()){const root=await fs.mkdtemp(path.join(os.tmpdir(),'academy-startup-review-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));for(const [file,doc]of Object.entries(docs)){await fs.mkdir(path.dirname(path.join(root,file)),{recursive:true});await fs.writeFile(path.join(root,file),JSON.stringify(doc));}return root;}
test('workspace tool creates actual byte-bound reports, and recomputes after changed costs',async t=>{
  const docs=fixture(),root=await workspace(t,docs),report=await reviewStartupWorkspace(root);assert.equal(report.reviewedFiles.length,5);for(const file of report.reviewedFiles)assert.equal(file.sha256,sha256(await fs.readFile(path.join(root,file.path))));assert.deepEqual(JSON.parse(await fs.readFile(path.join(root,STARTUP_REVIEW_PATH))),report);
  docs['evidence/financials.json'].scenarios[0].unitCost=30;await fs.writeFile(path.join(root,'evidence/financials.json'),JSON.stringify(docs['evidence/financials.json']));const second=await reviewStartupWorkspace(root);assert.equal(second.computedScenarios[0].contributionPerUnit,28);assert.notDeepEqual(second.reviewedFiles,report.reviewedFiles);
});
test('partial work has specific next steps, and a self-authored success file is overwritten',async t=>{
  const root=await workspace(t,{});await fs.mkdir(path.join(root,'evidence'));await fs.writeFile(path.join(root,STARTUP_REVIEW_PATH),'{"status":"passed"}');const report=await reviewStartupWorkspace(root);assert.equal(report.status,'needs_revision');assert.equal(report.reviewedFiles.length,0);assert.ok(report.findings.some(x=>x.code==='document:outputs/venture-plan.json'));assert.equal(JSON.parse(await fs.readFile(path.join(root,STARTUP_REVIEW_PATH))).status,'needs_revision');
});
test('malformed and oversized files, symlinks, secrets and revoked authorization are handled honestly',async t=>{
  const root=await workspace(t),file=path.join(root,STARTUP_INPUT_PATHS[0]);await fs.writeFile(file,'{bad');assert.equal((await reviewStartupWorkspace(root)).status,'needs_revision');await fs.writeFile(file,'x'.repeat(512*1024+1));await assert.rejects(()=>reviewStartupWorkspace(root),/512KiB/);
  await fs.writeFile(file,'EXPLICIT_TEST_SECRET');await assert.rejects(()=>reviewStartupWorkspace(root,{secrets:['EXPLICIT_TEST_SECRET']}),/凭据/);await fs.rename(file,file+'.original');await fs.symlink(file+'.original',file);await assert.rejects(()=>reviewStartupWorkspace(root),/符号链接/);await fs.rm(file);await fs.rename(file+'.original',file);
  await assert.rejects(()=>reviewStartupWorkspace(root,{assertAuthorized:()=>{throw Error('revoked');}}),/revoked/);const c=new AbortController();c.abort();await assert.rejects(()=>reviewStartupWorkspace(root,{signal:c.signal}),{name:'AbortError'});
});

test('unrelated unknown cash inputs preserve known margins, while claimed zero cannot conceal an uncomputable result',()=>{
  const docs=fixture(),row=docs['evidence/financials.json'].scenarios[0];row.workingCapitalCny=null;let report=reviewStartupDocuments(docs);assert.equal(report.computedScenarios[0].contributionPerUnit,38);assert.equal(report.computedScenarios[0].monthlyRevenue,10000);assert.equal(report.computedScenarios[0].startupAndBufferCash,null);
  row.unitCost=null;row.contributionPerUnit=0;row.monthlyOperatingSurplus=0;row.breakEvenUnits=0;report=reviewStartupDocuments(docs);for(const field of ['contributionPerUnit','monthlyOperatingSurplus','breakEvenUnits'])assert.ok(codes(report).has('claimed:base:'+field),field);
  row.unitCost=20;row.workingCapitalCny=2000;for(const field of ['contributionPerUnit','monthlyOperatingSurplus','breakEvenUnits'])row[field]=null;report=reviewStartupDocuments(docs);assert.equal([...codes(report)].some(code=>code.startsWith('claimed:')),false,'optional absent claims are not invented assertions');
});
test('non-positive margins cannot claim a zero break-even, and negative real calculations remain legitimate',()=>{
  const docs=fixture(),row=docs['evidence/financials.json'].scenarios[0];row.acquisitionPerUnit=100;row.breakEvenUnits=0;row.contributionPerUnit=-52;row.monthlyOperatingSurplus=-6200;const report=reviewStartupDocuments(docs);assert.ok(codes(report).has('claimed:base:breakEvenUnits'));assert.equal(codes(report).has('claimed:base:contributionPerUnit'),false);assert.equal(codes(report).has('claimed:base:monthlyOperatingSurplus'),false);
});
test('an improved case or a changed buffer policy cannot masquerade as downside; real working-capital pressure can',()=>{
  const docs=fixture(),base=docs['evidence/financials.json'].scenarios[0];docs['evidence/financials.json'].scenarios[1]={...structuredClone(base),id:'downside',cashReserveMonths:4};assert.ok(codes(reviewStartupDocuments(docs)).has('non-adverse-downside'));
  docs['evidence/financials.json'].scenarios[1]={...structuredClone(base),id:'downside',monthlyUnits:200,acquisitionPerUnit:5};assert.ok(codes(reviewStartupDocuments(docs)).has('non-adverse-downside'));
  docs['evidence/financials.json'].scenarios[1]={...structuredClone(base),id:'downside',workingCapitalCny:4000};assert.equal(codes(reviewStartupDocuments(docs)).has('non-adverse-downside'),false);
});
test('service and digital plans may defer their website, and ordinary prose dependencies need no extra template',()=>{
  const docs=fixture(),plan=docs['outputs/venture-plan.json'];plan.registration.domains=[];plan.nextActions[0].dependsOn='本人先确认允许的时间范围';for(const type of ['service','digital']){plan.businessType=type;const report=reviewStartupDocuments(docs);assert.equal(report.status,'needs_research');assert.equal(codes(report).has('registration:domains'),false);assert.equal(codes(report).has('action:0'),false);}
  plan.nextActions[0].dependsOn=[null];assert.ok(codes(reviewStartupDocuments(docs)).has('action:0'));
});
test('invalid, duplicate and future sources cannot supply supported assumptions, completed tests or checked names',()=>{
  const docs=fixture(),s=docs['evidence/sources.json'].sources[0];s.excerpt=null;docs['evidence/assumptions.json'].assumptions[0].status='supported';docs['evidence/assumptions.json'].assumptions[0].sourceRefs=['s1'];const e=docs['evidence/validation.json'].experiments[0];Object.assign(e,{status:'completed',observations:'明确声称有观察，但该来源记录无效',sourceRefs:['s1']});Object.assign(docs['outputs/venture-plan.json'].registration.names[0],{status:'checked',sourceRefs:['s1']});const report=reviewStartupDocuments(docs);for(const code of ['source-basis:s1','unsupported:a1','experiment-evidence:e1','registration-check:names:0'])assert.ok(codes(report).has(code),code);
  const duplicate=fixture();duplicate['evidence/sources.json'].sources.push({...duplicate['evidence/sources.json'].sources[0]});assert.ok(codes(reviewStartupDocuments(duplicate)).has('refs:registration:officialSourceRefs'));
  const future=fixture(),now=Date.parse('2026-12-10T04:00:00Z');future['evidence/sources.json'].sources[0].observedAt=new Date(now+6*60*1000).toISOString();assert.ok(codes(reviewStartupDocuments(future,{now})).has('source-time:s1'));
});
test('estimates require no invented observation time and cannot impersonate an actual lookup',()=>{
  const docs=fixture();docs['evidence/sources.json'].sources.push({id:'estimate',sourceType:'estimate',title:'仅规划估计',claim:'待验证的单量假设',observedAt:null,url:null});for(const row of docs['evidence/financials.json'].scenarios)row.inputBasis.monthlyUnits={sourceRefs:['estimate'],assumptionRefs:[]};assert.equal(reviewStartupDocuments(docs).status,'needs_research');Object.assign(docs['outputs/venture-plan.json'].registration.names[0],{status:'checked',sourceRefs:['estimate']});assert.ok(codes(reviewStartupDocuments(docs)).has('registration-check:names:0'));
});
test('ready cannot hide a planned or blocked validation, and an explicit stop need not invent registration details',()=>{
  for(const status of ['planned','running','blocked']){const docs=fixture();docs['outputs/venture-plan.json'].status='ready';docs['outputs/venture-plan.json'].blockingUnknowns=[];docs['evidence/validation.json'].experiments[0].status=status;assert.ok(codes(reviewStartupDocuments(docs)).has('ready-validation-pending'),status);}
  const docs=fixture();docs['outputs/venture-plan.json'].decision='stop';docs['evidence/validation.json'].decision='stop';delete docs['outputs/venture-plan.json'].registration;let report=reviewStartupDocuments(docs);assert.equal(report.status,'needs_research');assert.ok(report.findings.filter(item=>item.code.startsWith('registration')).every(item=>item.severity==='warning'));
  docs['evidence/financials.json'].scenarios[0].monthlyOperatingSurplus=99999;report=reviewStartupDocuments(docs);assert.equal(report.status,'needs_revision','a stop decision cannot waive incorrect calculations');
});
test('many early warnings never suppress later errors or manufacture an error-free status',()=>{
  const docs=fixture();docs['evidence/assumptions.json'].assumptions=Array.from({length:100},(_,i)=>({...docs['evidence/assumptions.json'].assumptions[0],id:i===0?'a1':'a'+(i+1)}));docs['evidence/financials.json'].scenarios[0].unitCost=null;const report=reviewStartupDocuments(docs);assert.equal(report.status,'needs_revision');assert.ok(report.findings.length<=80);assert.ok(codes(report).has('inputs:base'));assert.equal(report.findings[0].severity,'error');
});
