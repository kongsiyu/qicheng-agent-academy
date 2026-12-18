/* Real cold-installed official Host, file tools, visible isolated browser,
 * startup calculator and archives. Model decisions and all business inputs are
 * explicit local fixtures. No real market, registration or customer test. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {randomUUID,createHash} from 'node:crypto';
import Crypto from '../harness-crypto.js';
import Courses from '../harness-course.js';

const runtime=process.env.QICHENG_DSH_RUNTIME,archive=process.env.QICHENG_DSH_PACKAGE;
const installedRuntimeVersion=runtime?JSON.parse(await fs.readFile(path.join(runtime,'node_modules/@deepseek-ai/dsh/package.json'),'utf8')).version:undefined;
const node=process.env.QICHENG_DSH_NODE||process.execPath,course=Courses.getCourse('company-launch-plan');
const sha=b=>createHash('sha256').update(b).digest('hex'),quote=s=>"'"+s.replaceAll("'","'\\''")+"'";
async function listen(server){await new Promise(r=>server.listen(0,'127.0.0.1',r));return 'http://127.0.0.1:'+server.address().port;}
async function until(fn,label,timeout=120000){const start=Date.now();while(Date.now()-start<timeout){const value=await fn();if(value)return value;await new Promise(r=>setTimeout(r,100));}throw Error('Startup runtime timeout: '+label);}
async function execute(args,options){return new Promise((resolve,reject)=>{let output='';const child=spawn(node,args,options);child.stdout.on('data',b=>output+=b);child.stderr.on('data',b=>output+=b);child.once('error',reject);child.once('exit',code=>code===0?resolve(output):reject(Error(output.slice(-3000))));});}
function fixture(version,{broken=false,cost=20}={}){
  const base={id:'base',unitPrice:100,unitCost:cost,fulfillmentPerUnit:broken?null:6,channelFeeRate:0.05,returnsReservePerUnit:5,acquisitionPerUnit:10,laborPerUnit:15,taxReservePerUnit:2,fixedMonthly:1000,startupCash:500,monthlyUnits:100,workingCapitalCny:2000,cashReserveMonths:3};
  base.inputBasis=Object.fromEntries(Object.keys(base).filter(k=>k!=='id').map(k=>[k,{sourceRefs:[],assumptionRefs:['a1']}]));
  const plan={schemaVersion:1,version,status:broken?'ready':'conditional',decision:'proceed',businessType:'service',goal:{region:'深圳',budgetCny:10000,hoursPerWeek:10},selectedDirection:{name:'明确合成：宠物照片整理',customer:'测试社区养宠住户',problem:'照片难整理',offer:'整理与排版一组照片',revenueModel:'按单收费',channel:'待本人验证的社区渠道',rationale:'全部商业事实为测试假设，不是真实创业建议'},registration:{jurisdiction:'深圳',entityType:'个体户或有限公司待比较',officialSourceRefs:['s1'],names:[{name:'仅测试候选名称',status:'candidate',sourceRefs:[]}],domains:[{domain:'synthetic-candidate.example',status:'candidate',sourceRefs:[]}],pending:['真实地址及业务资质未核']},nextActions:[{action:'准备小额需求访谈方案，不发送',owner:'本人',dependsOn:[],budgetCny:100,doneWhen:'本人确认提纲与测试标准',stopWhen:'预算或时间不接受'}],blockingUnknowns:broken?[]:['需求、供应成本和本地注册尚未实际核实']};
  return {'outputs/venture-plan.json':plan,'evidence/sources.json':{schemaVersion:1,sources:[{id:'s1',sourceType:'official',url:'https://www.gov.cn/yaowen/liebiao/202312/content_6923395.htm',title:'明确fixture引用，仅测引用关系',claim:'本测试未实际读取此官方页面，不据此判断可注册',excerpt:'本段为明确测试占位，不是实际法律摘录',observedAt:new Date().toISOString()}]},'evidence/assumptions.json':{schemaVersion:1,assumptions:[{id:'a1',claim:'所有金额、产能与需求是明确测试假设',status:'unverified',sourceRefs:[],impact:'改变测算及执行选择',nextTest:'实际报价与小额客户测试后替换，不在本测试执行'}]},'evidence/financials.json':{schemaVersion:1,currency:'CNY',scenarios:[base,{...structuredClone(base),id:'downside',monthlyUnits:20,acquisitionPerUnit:25,fulfillmentPerUnit:10}]},'evidence/validation.json':{schemaVersion:1,experiments:[{id:'e1',hypothesis:'有人愿意购买此测试服务',method:'准备访谈提纲，未真实联系',status:'planned',successCriterion:'本人确认的小额意愿测试标准',budgetCny:100,observations:null,sourceRefs:[],nextAction:'本人决定后再进行真实测试'}],decision:'proceed',reason:'仅交付带条件方案，不是完成需求验证'}};
}

test('official startup Host revises unknown costs, runs real review/browser tools and recalculates same-session archives',{skip:!runtime||!archive,timeout:300000},async t=>{
  const directory=await fs.mkdtemp(path.join(os.tmpdir(),'academy-startup-host-')),home=path.join(directory,'home'),workspaces=path.join(directory,'workspaces'),evidence=process.env.QICHENG_DSH_EVIDENCE_DIR;
  const requests=[],actions=[],reviews=[],done=new Set();let host,log='',hostURL,cookie,bridge,bridgeToken,runId,sessionId,stage='initial',calls=0,fixtureFailure;
  const workspace=()=>path.join(workspaces,'local',runId);
  const textOf=body=>JSON.stringify(body.messages.filter(m=>m.role==='tool').at(-1)?.content||'');
  const readReview=async()=>JSON.parse(await fs.readFile(path.join(workspace(),'evidence/startup-review.json'),'utf8'));
  const write=(version,options)=>{
    const docs=fixture(version,options),contribution=options?.broken?'未知':options?.cost===35?'22':'37';
    const files=Object.fromEntries(Object.entries(docs).map(([p,v])=>[p,JSON.stringify(v,null,2)]));
    files['project/index.html']='<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>明确合成创业方案</title><style>body{max-width:900px;margin:24px auto;padding:0 20px;font:16px/1.7 sans-serif;background:#f2f5ee;color:#173c35}article{padding:20px;background:white;border-radius:12px}h1{line-height:1.3}</style><h1>明确合成创业方案 '+version+'</h1><article><h2>条件方案，不是创业已验证</h2><p>全部业务事实为测试假设；尚未访谈、注册、开店或交易。</p><p id="contribution">每单贡献 '+contribution+' 元</p><button id="detail" onclick="this.textContent=\'已打开测试明细\'">查看明细</button></article></html>';
    for(const name of ['business-plan','registration-pack','mentor-review','project-notes','delivery'])files['outputs/'+name+'.md']='# 明确合成创业测试 '+version+'\n\n**带条件方案，未开展真实市场测试或注册。**\n\n每单贡献：'+contribution+'元；这不是税后净利润。\n\n下一步：本人决定是否实际验证假设，未做保持planned。\n';
    files['outputs/action-plan.csv']='action,owner,budgetCny,doneWhen,stopWhen\n准备合成访谈方案,本人,100,本人确认标准,预算不接受\n';files['evidence/checks.json']='[]';
    return {name:'bash',args:{command:quote(node)+' -e '+quote("const fs=require('node:fs');const path=require('node:path');const files="+JSON.stringify(files)+";for(const[p,c]of Object.entries(files)){fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,c)}"),description:'Explicit synthetic business fixture: write actual bounded planning files'}};
  };
  const page=http.createServer(async(req,res)=>{if(req.url!=='/index.html'){res.statusCode=404;res.end();return;}try{res.setHeader('Content-Type','text/html; charset=utf-8');res.end(await fs.readFile(path.join(workspace(),'project/index.html')));}catch{res.statusCode=404;res.end('not ready');}}),pageURL=await listen(page);
  const nav=()=>({name:'mcp__playwright-mcp__browser_navigate',args:{url:pageURL+'/index.html'}}),evaluate=()=>({name:'mcp__playwright-mcp__browser_evaluate',args:{function:"() => {document.querySelector('#detail').click();return {title:document.querySelector('h1').textContent,contribution:document.querySelector('#contribution').textContent,detail:document.querySelector('#detail').textContent,width:innerWidth,overflow:document.documentElement.scrollWidth>innerWidth}}"}});
  const sync=()=>({name:'academy_sync',args:{paths:course.expectedOutputs.filter(p=>!['outputs/founder-profile.md','outputs/direction-map.md','outputs/opportunity-research.md','evidence/startup-discovery.json'].includes(p))}});
  const model=http.createServer(async(req,res)=>{try{
    const chunks=[];for await(const chunk of req)chunks.push(chunk);const body=JSON.parse(Buffer.concat(chunks));assert.equal(req.headers.authorization,'Bearer EXPLICIT_STARTUP_FIXTURE_KEY');requests.push(body);assert.equal(body.model,'gpt-6-luna');
    const system=body.messages.filter(m=>['system','developer'].includes(m.role)).map(m=>JSON.stringify(m.content)).join('\n');assert.ok(system.includes(course.instructionHash));assert.ok(system.includes('company-launch-plan'));
    if(JSON.stringify(body.messages.at(-1)?.content).includes('You are now acting as a compaction engine'))throw Error('Unexpected compaction in bounded startup fixture');
    calls++;let action;
    if(stage==='initial'){
      if(calls===1)action=write('v1-broken',{broken:true});
      if(calls===2)action={name:'academy_review_startup_plan',args:{}};
      if(calls===3){const r=await readReview();assert.equal(r.status,'needs_revision');assert.equal(r.computedScenarios[0].contributionPerUnit,null);assert.ok(r.findings.some(x=>x.code==='inputs:base'));reviews.push({stage:'broken',report:r});action=write('v2-conditional');}
      if(calls===4)action={name:'academy_review_startup_plan',args:{}};
      if(calls===5){const r=await readReview();assert.equal(r.status,'needs_research');assert.equal(r.computedScenarios[0].contributionPerUnit,37);assert.equal(r.computedScenarios[0].monthlyOperatingSurplus,2700);reviews.push({stage:'conditional',report:r});action=nav();}
      if(calls===6)action=evaluate();
      if(calls===7){assert.match(textOf(body),/已打开测试明细/);assert.match(textOf(body),/37/);action={name:'mcp__playwright-mcp__browser_take_screenshot',args:{}};}
      if(calls===8){assert.ok(JSON.stringify(body.messages).includes('image_url'),'actual screenshot enters provider input');action=sync();}
    }else{
      if(calls===1)action=write('v3-cost-change',{cost:35});
      if(calls===2)action={name:'academy_review_startup_plan',args:{}};
      if(calls===3){const r=await readReview();assert.equal(r.status,'needs_research');assert.equal(r.computedScenarios[0].contributionPerUnit,22);assert.equal(r.computedScenarios[0].monthlyOperatingSurplus,1200);assert.equal(r.computedScenarios[0].breakEvenUnits,46);reviews.push({stage:'cost-change',report:r});action=nav();}
      if(calls===4)action=evaluate();
      if(calls===5){assert.match(textOf(body),/22/);action=sync();}
    }
    actions.push({stage,calls,tool:action?.name||'finish',lastTool:textOf(body).slice(0,800)});
    if(action)assert.ok(body.tools.some(x=>x.function.name===action.name),'official preset exposes '+action.name);else done.add(stage);
    res.setHeader('Content-Type','text/event-stream');res.end('data: '+JSON.stringify({choices:[{index:0,delta:action?{tool_calls:[{index:0,id:stage+'-'+calls,type:'function',function:{name:action.name,arguments:JSON.stringify(action.args)}}]}:{content:'[明确合成模型] 已运行实际复核与浏览器检查；商业假设、访谈和注册仍未验证。下一步由本人决定是否实际测试。'},finish_reason:action?'tool_calls':'stop'}]})+'\n\ndata: [DONE]\n\n');
  }catch(error){fixtureFailure=error;res.statusCode=500;res.end('Explicit startup fixture rejected request');}}),modelURL=await listen(model);
  async function stop(){if(host&&host.exitCode===null){host.kill('SIGINT');await Promise.race([new Promise(r=>host.once('exit',r)),new Promise(r=>setTimeout(r,4000))]);if(host.exitCode===null)host.kill('SIGKILL');}}
  t.after(async()=>{await stop();for(const server of [model,page]){server.closeAllConnections();await new Promise(r=>server.close(r));}if(evidence){await fs.mkdir(evidence,{recursive:true});await fs.writeFile(path.join(evidence,'host.log'),log);await fs.writeFile(path.join(evidence,'model-actions.json'),JSON.stringify(actions,null,2));await fs.writeFile(path.join(evidence,'review-observations.json'),JSON.stringify(reviews,null,2));}await fs.rm(directory,{recursive:true,force:true});});
  for(const name of ['store','cache','config'])await fs.mkdir(path.join(directory,name));const env={...process.env,DSH_HOME:home,DSH_TELEMETRY_MODE:'DISABLED',npm_config_store_dir:path.join(directory,'store'),npm_config_cache:path.join(directory,'cache'),XDG_CACHE_HOME:path.join(directory,'cache'),XDG_CONFIG_HOME:path.join(directory,'config'),npm_config_registry:'http://127.0.0.1:9',npm_config_offline:'true',npm_config_auto_install_peers:'false'};for(const name of ['NODE_OPTIONS','NODE_PATH','ELECTRON_RUN_AS_NODE'])delete env[name];
  const dsh=path.join(runtime,'node_modules/@deepseek-ai/dsh/lib/bin.js');await execute([dsh,'plugin','--profile','web','add',archive,'--offline','--ignore-scripts','--config.auto-install-peers=false','--registry=http://127.0.0.1:9'],{cwd:runtime,env});
  const installed=path.join(home,'profiles/web/node_modules/@qicheng/dsh-academy'),build=JSON.parse(await fs.readFile(path.join(installed,'offline-build.json')));for(const f of build.payloadFiles)assert.equal(sha(await fs.readFile(path.join(installed,f.path))),f.sha256,f.path);
  const installedCourse=(await import(path.join(installed,'vendor/harness-course.cjs'))).default.getCourse(course.id);assert.equal(installedCourse.instructionHash,course.instructionHash);
  const profileFile=path.join(home,'profiles/web/package.json'),profile=JSON.parse(await fs.readFile(profileFile));profile.dsh.profile.bundles.push('@qicheng/dsh-academy');await fs.writeFile(profileFile,JSON.stringify(profile));const overlay=path.join(directory,'overlay.yml');await fs.writeFile(overlay,'- id: qicheng-academy\n  config:\n    localPort: 0\n    allowedWebOrigins:\n      - https://learn.weavcloud.com\n    stateDirectory: '+path.join(directory,'identity')+'\n    workspaceRoot: '+workspaces+'\n    pollIntervalMs: 1000\n');
  host=spawn(node,['--expose-internals',dsh,'--profile','web','--patch',overlay,'--port','0','--no-open'],{cwd:runtime,env});host.stdout.on('data',b=>log+=b);host.stderr.on('data',b=>log+=b);const launch=await until(()=>{if(host.exitCode!==null)throw Error(log.slice(-2500));return log.match(/dsh web: (http:\/\/127\.0\.0\.1:\d+\/\?token=[^\s]+)/)?.[1];},'Host startup');hostURL=new URL(launch).origin;cookie=(await fetch(launch,{redirect:'manual'})).headers.get('set-cookie').split(';')[0];
  const plugin=async()=>{const r=await fetch(hostURL+'/api/qicheng-academy',{headers:{Cookie:cookie}});return r.json();};bridge=(await plugin()).baseURL;const boot=await(await fetch(bridge+'/academy/v1/bootstrap',{headers:{Origin:'https://learn.weavcloud.com'}})).json();bridgeToken=boot.bridgeToken;const device=boot.devices[0];
  const web=async(route,body)=>{const r=await fetch(bridge+'/academy/v1'+route,{method:body?'POST':'GET',headers:{Origin:'https://learn.weavcloud.com','X-Academy-Bridge':bridgeToken,...body?{'Content-Type':'application/json'}:{}},...body?{body:JSON.stringify(body)}:{}});const v=await r.json();assert.equal(r.status,200,JSON.stringify(v));return v;};
  runId=randomUUID();const envelope=await Crypto.encryptAuthorization({baseUrl:modelURL+'/v1',model:'gpt-6-luna',key:'EXPLICIT_STARTUP_FIXTURE_KEY',reasoningEffort:'high',contextWindow:262144,maxTokens:8192},device.publicKeyJwk,{protocol:'qicheng-harness/1',runId,courseId:course.id,courseVersion:course.version,deviceId:device.id,grantId:randomUUID(),expiresAt:new Date(Date.now()+3600000).toISOString(),fingerprint:device.fingerprint});
  await web('/runs',{requestId:randomUUID(),courseId:course.id,courseVersion:course.version,deviceId:device.id,goal:'明确合成工具管线测试：本地假设宠物照片整理服务，不真实联系、注册、付款、开店或交易。只操作本地页面'+pageURL+'。',materials:[],envelope});
  async function result(after=0){return until(async()=>{if(fixtureFailure)throw fixtureFailure;const p=await plugin();if(p.error)throw Error(p.error);const v=await web('/runs/'+runId);if(['blocked','failed'].includes(v.run.status))throw Error(v.run.message+' '+log.slice(-1000));return done.has(stage)&&v.result?.revision>after?v:null;},stage+' archived result');}
  const first=await result();sessionId=first.run.sessionId;const firstReport=first.result.artifacts.find(x=>x.path==='evidence/startup-review.json');assert.ok(firstReport);assert.equal(first.result.checks.every(x=>x.status==='not_run'),true);
  stage='cost-change';calls=0;const response=await fetch(hostURL+'/api/session/prompt',{method:'POST',headers:{Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify({type:'client-request',rpcId:randomUUID(),method:'session/prompt',payload:{args:{request:{requestId:randomUUID(),sessionId,mode:'queue',content:[{type:'text',text:'仍为明确合成测试：每单采购成本从20改35，实际重算并更新同一方案，不开展外部商业动作。'}]}}}})});assert.equal((await response.json()).result.ok,true);
  const second=await result(first.result.revision);assert.equal(second.run.sessionId,sessionId);const finalReport=second.result.artifacts.find(x=>x.path==='evidence/startup-review.json');assert.notEqual(firstReport.sha256,finalReport.sha256);const final=await readReview();for(const input of final.reviewedFiles)assert.equal(input.sha256,sha(await fs.readFile(path.join(workspace(),input.path))));
  for(const artifact of second.result.artifacts){const r=await fetch(bridge+artifact.url,{headers:{Origin:'https://learn.weavcloud.com','X-Academy-Bridge':bridgeToken}}),bytes=Buffer.from(await r.arrayBuffer());assert.equal(r.status,200);assert.equal(sha(bytes),artifact.sha256);if(evidence){await fs.mkdir(path.join(evidence,path.dirname(artifact.path)),{recursive:true});await fs.writeFile(path.join(evidence,artifact.path),bytes);}}
  const report={schemaVersion:1,actualOfficialHost:true,runtime:installedRuntimeVersion,syntheticModel:true,syntheticBusiness:true,realExternalBusinessActions:0,visibleIsolatedBrowser:true,coldInstalledPayloadHashes:build.payloadFiles.length,modelRequests:requests.length,reviewStatuses:reviews.map(x=>x.report.status),contributionBefore:37,contributionAfter:22,monthlySurplusAfter:1200,breakEvenUnitsAfter:46,archiveRevisions:[first.result.revision,second.result.revision],sameSession:true,reviewHashes:[firstReport.sha256,finalReport.sha256],allArchivedHashesVerified:true,limitations:'Actual Host, filesystem, calculator, browser, screenshot and archive plumbing only. Synthetic decisions do not verify real model teaching, market demand, pricing, legal eligibility or learner acceptance.'};if(evidence)await fs.writeFile(path.join(evidence,'startup-runtime-verification.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));
});
