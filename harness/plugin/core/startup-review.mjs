/* Recalculate a planning model from bounded workspace files. This tool does not
 * verify external facts, commercial demand, registration eligibility or success. */
import fs from 'node:fs/promises';
import {checkedPath,sha256,collectArtifacts} from './safe-files.mjs';
import {inspectStartupDiscovery,STARTUP_DISCOVERY_PATH} from './startup-discovery.mjs';

export const STARTUP_INPUT_PATHS=Object.freeze(['outputs/venture-plan.json','evidence/sources.json','evidence/assumptions.json','evidence/financials.json','evidence/validation.json',STARTUP_DISCOVERY_PATH]);
export const STARTUP_REVIEW_PATH='evidence/startup-review.json';
const MAX_BYTES=512*1024,MAX_RECORDS=128,MAX_FINDINGS=80,CLOCK_SKEW_MS=5*60*1000;
const object=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
const text=x=>typeof x==='string'&&x.trim().length>0&&x.length<=4000;
const number=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=1e12;
const round=x=>Number.isFinite(x)?Math.round((x+Number.EPSILON)*100)/100:null;
const fields=['unitPrice','unitCost','fulfillmentPerUnit','channelFeeRate','returnsReservePerUnit','acquisitionPerUnit','laborPerUnit','taxReservePerUnit','fixedMonthly','startupCash','monthlyUnits','workingCapitalCny','cashReserveMonths'];
const perUnitFields=fields.slice(0,8),claimedFields=['contributionPerUnit','monthlyRevenue','monthlyOperatingSurplus','breakEvenUnits','startupAndBufferCash'];
const safeURL=x=>{try{if(typeof x!=='string'||x.length>4000)return false;const u=new URL(x);return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password&&!/(?:^|\.)(?:invalid|test|example)$/.test(u.hostname)&&!/(?:^|\.)example\.(?:com|org|net)$/.test(u.hostname)&&!['localhost','[::1]'].includes(u.hostname)&&!/^127\./.test(u.hostname);}catch{return false;}};
const markedNonEvidence=row=>['synthetic','simulation','isSynthetic','isDemo','placeholder','isPlaceholder'].some(key=>row?.[key]===true);

export function calculateStartupScenario(value){
  const valid=key=>number(value?.[key])&&(key!=='channelFeeRate'||value[key]<=1),missing=fields.filter(key=>!valid(key));
  // Each result uses only its own known inputs. A missing cash reserve must not
  // erase a known unit margin; an unknown unit cost must never become zero.
  const contribution=perUnitFields.every(valid)?value.unitPrice-value.unitCost-value.fulfillmentPerUnit-value.unitPrice*value.channelFeeRate-value.returnsReservePerUnit-value.acquisitionPerUnit-value.laborPerUnit-value.taxReservePerUnit:null;
  return {missing,contributionPerUnit:round(contribution),monthlyRevenue:valid('unitPrice')&&valid('monthlyUnits')?round(value.unitPrice*value.monthlyUnits):null,monthlyOperatingSurplus:contribution!==null&&valid('monthlyUnits')&&valid('fixedMonthly')?round(contribution*value.monthlyUnits-value.fixedMonthly):null,breakEvenUnits:contribution!==null&&contribution>0&&valid('fixedMonthly')?Math.ceil(value.fixedMonthly/contribution):null,startupAndBufferCash:['startupCash','workingCapitalCny','cashReserveMonths','fixedMonthly'].every(valid)?round(value.startupCash+value.workingCapitalCny+value.cashReserveMonths*value.fixedMonthly):null};
}

export function reviewStartupDocuments(documents,{now=Date.now(),trialFiles=[]}={}){
  const evidence=inspectStartupDiscovery({discovery:documents?.[STARTUP_DISCOVERY_PATH],sources:documents?.['evidence/sources.json'],plan:documents?.['outputs/venture-plan.json'],financials:documents?.['evidence/financials.json'],trialFiles,now});
  if(evidence.early){
    const rows=documents?.['evidence/financials.json']?.scenarios,computedScenarios=(Array.isArray(rows)?rows:[]).slice(0,8).filter(object).map(row=>({id:typeof row.id==='string'?row.id.slice(0,80):'unknown',...calculateStartupScenario(row)}));
    return {schemaVersion:1,phase:evidence.phase,status:evidence.hasErrors?'needs_revision':'research_in_progress',calculationStatus:computedScenarios.length?computedScenarios.some(row=>row.missing.length)?'incomplete':'calculated_with_assumptions':'not_requested_for_this_phase',decisionEvidence:evidence.decisionEvidence,computedScenarios,findings:evidence.findings,nextAction:evidence.nextAction,limitations:['当前是探索/研究的阶段记录；没有要求先选定方向、填写全财务或准备注册资料。已有试算可供比较，不能据此宣布方向可行。','来源数量、文件齐全和模型自评不能证明选择合理；导师须讲清对本人适合与不适合的原因并实际补证。',evidence.decisionEvidence.limits]};
  }
  const findings=[],computedScenarios=[],seenFindings=new Set();let hasErrors=false;
  const add=(severity,code,message)=>{
    if(severity==='error')hasErrors=true;if(seenFindings.has(code))return;seenFindings.add(code);
    if(findings.length<MAX_FINDINGS)findings.push({severity,code,message});
    else if(severity==='error'){const warning=findings.findLastIndex(x=>x.severity!=='error');if(warning!==-1)findings.splice(warning,1,{severity,code,message});}
  };
  const read=path=>{const value=documents?.[path];if(!object(value)||value.schemaVersion!==1){add('error','document:'+path,'缺少或无法识别 '+path+'；先补当前决定所需的内容，未知保留为空。');return null;}return value;};
  const plan=read(STARTUP_INPUT_PATHS[0]),sources=read(STARTUP_INPUT_PATHS[1]),assumptions=read(STARTUP_INPUT_PATHS[2]),finances=read(STARTUP_INPUT_PATHS[3]),validation=read(STARTUP_INPUT_PATHS[4]);
  function rows(doc,key){if(!doc)return [];if(!Array.isArray(doc[key])||doc[key].length>MAX_RECORDS){add('error','collection:'+key,key+' 的记录结构无效或超出复核范围。');return [];}return doc[key];}
  const sourceRows=rows(sources,'sources'),assumptionRows=rows(assumptions,'assumptions'),scenarios=rows(finances,'scenarios'),experiments=rows(validation,'experiments');
  function indexed(values,label){
    const map=new Map(),seen=new Set();
    for(const row of values){if(!object(row)||!text(row.id)||row.id.length>80){add('error','ids:'+label,label+' 存在无效或重复编号，不能可靠回查。');continue;}if(seen.has(row.id)){map.delete(row.id);add('error','ids:'+label,label+' 存在无效或重复编号，不能可靠回查。');continue;}seen.add(row.id);map.set(row.id,row);}
    return map;
  }
  const sourceMap=indexed(sourceRows,'sources'),assumptionMap=indexed(assumptionRows,'assumptions');
  function refs(value,key,map,context){
    const values=value?.[key];if(!Array.isArray(values)||values.length>MAX_RECORDS){add('error','refs:'+context+':'+key,context+' 的 '+key+' 缺失或指向无效的编号。');return [];}
    if(values.some(ref=>typeof ref!=='string'||!map.has(ref)))add('error','refs:'+context+':'+key,context+' 的 '+key+' 含不存在、重复不明或无有效依据的编号。');
    return [...new Set(values.filter(ref=>typeof ref==='string'&&map.has(ref)))];
  }
  let externalSources=0;const validSources=new Map();
  for(const [id,source]of sourceMap){
    const observed=typeof source.observedAt==='string'&&text(source.observedAt)?Date.parse(source.observedAt):NaN;
    if(!['official','marketplace','supplier','interview','learner','estimate'].includes(source.sourceType)||!text(source.claim)||!text(source.title)||markedNonEvidence(source)){add('error','source:'+id,'来源 '+id+' 缺少类型、支持的具体主张，或明确只是模拟/占位资料。');continue;}
    if(source.sourceType!=='estimate'&&!Number.isFinite(observed)||source.observedAt!=null&&!Number.isFinite(observed)){add('error','source:'+id,'来源 '+id+' 缺少有效观察日期；未执行的估计应保留estimate与空日期，不能编造已观察。');continue;}
    if(Number.isFinite(observed)&&observed>now+CLOCK_SKEW_MS){add('error','source-time:'+id,'来源 '+id+' 的观察时间在未来，尚不能作为已经取得的依据。');continue;}
    if(source.sourceType!=='estimate'&&!text(source.excerpt)){add('error','source-basis:'+id,'来源 '+id+' 缺少实际摘录或本人观察，来源类型本身不能支撑结论。');continue;}
    if(['official','marketplace','supplier'].includes(source.sourceType)){
      if(!safeURL(source.url)){add('error','source-basis:'+id,'来源 '+id+' 缺少可回查网址或实际摘录，网址本身不能支撑结论。');continue;}externalSources++;
    }
    validSources.set(id,source);
  }
  if(!externalSources)add('warning','no-external-sources','尚无可回查的外部资料；当前只能作为待核假设方案，不能写成已调查或已证实。');
  const validAssumptions=new Map();
  for(const [id,assumption]of assumptionMap){
    const evidence=refs(assumption,'sourceRefs',validSources,'assumption:'+id);
    if(!['unverified','supported','rejected'].includes(assumption.status)||!text(assumption.claim)||!text(assumption.impact)||!text(assumption.nextTest)){add('error','assumption:'+id,'假设 '+id+' 缺少状态、影响或下一项验证办法。');continue;}
    validAssumptions.set(id,assumption);
    if(assumption.status==='supported'&&!evidence.some(ref=>validSources.get(ref).sourceType!=='estimate')){add('error','unsupported:'+id,'假设 '+id+' 仅有估计或没有有效依据，不能标为已有支持。');validAssumptions.delete(id);}
    if(assumption.status==='unverified')add('warning','untested:'+id,'假设 '+id+' 尚待验证；把对决定的影响和最便宜的验证动作写进计划。');
  }
  if(finances&&finances.currency!=='CNY')add('error','currency','财务模型统一使用人民币，外币报价先说明汇率、日期与换算。');
  const scenarioMap=indexed(scenarios,'scenarios');
  if(!scenarioMap.has('base')||!scenarioMap.has('downside'))add('error','scenario-coverage','需要基准与不利情形两份可复算测算；不把预测当承诺。');
  for(const [id,scenario]of scenarioMap){
    const calculated=calculateStartupScenario(scenario);computedScenarios.push({id,...calculated});
    if(calculated.missing.length)add('error','inputs:'+id,'情形 '+id+' 存在未知或无效输入：'+calculated.missing.join('、')+'；不能把未知当零计算利润。');
    for(const key of fields){
      const basis=scenario.inputBasis?.[key],srefs=refs(basis,'sourceRefs',validSources,id+':'+key),arefs=refs(basis,'assumptionRefs',validAssumptions,id+':'+key);
      if(!srefs.length&&!arefs.length)add('error','basis:'+id+':'+key,'情形 '+id+' 的 '+key+' 没有有效来源或明确假设；零值同样需要依据。');
      if(arefs.some(ref=>validAssumptions.get(ref).status==='rejected'))add('error','rejected:'+id+':'+key,'情形 '+id+' 的 '+key+' 仍使用已被否定的假设，应改值后重算。');
    }
    if(calculated.contributionPerUnit!==null&&calculated.contributionPerUnit<=0)add('warning','contribution:'+id,'情形 '+id+' 每单贡献不为正，增加销量不能解决这项亏损；应调整价格、成本、获客或方向。');
    if(calculated.monthlyOperatingSurplus!==null&&calculated.monthlyOperatingSurplus<0)add('warning','loss:'+id,'情形 '+id+' 预计月经营结余为负；需写明可承受期限与停止条件。');
    if(number(plan?.goal?.budgetCny)&&calculated.startupAndBufferCash!==null&&calculated.startupAndBufferCash>plan.goal.budgetCny)add('warning','budget:'+id,'情形 '+id+' 启动与缓冲现金超过学员预算，应缩小验证规模或调整方案。');
    for(const key of claimedFields){
      if(!Object.hasOwn(scenario,key)||scenario[key]===null)continue;
      const claimed=scenario[key],expected=calculated[key];
      if(expected===null||typeof claimed!=='number'||!Number.isFinite(claimed)||Math.abs(claimed-expected)>0.011)add('error','claimed:'+id+':'+key,'情形 '+id+' 的自填 '+key+' 与实际复算不一致或当前无法算出，以本次计算为参照修订正文。');
    }
  }
  const base=scenarioMap.get('base'),down=scenarioMap.get('downside');
  if(base&&down){
    if(fields.every(key=>base[key]===down[key]))add('error','identical-downside','不利情形与基准完全相同，尚未测试价格、销量、成本或账期变化。');
    else{
      const worse=fields.some(key=>key!=='cashReserveMonths'&&number(base[key])&&number(down[key])&&(['unitPrice','monthlyUnits'].includes(key)?down[key]<base[key]:down[key]>base[key]));
      if(!worse)add('error','non-adverse-downside','不利情形没有更差的售价、销量、成本或实际占款；只改缓冲月数或全部改善，不构成压力测试。');
    }
  }
  if(!experiments.length)add('error','validation-missing','缺少可执行的小额验证；说明假设、方法、判断条件、预算与下一步。');
  for(const [id,experiment]of indexed(experiments,'experiments')){
    const evidence=refs(experiment,'sourceRefs',validSources,'experiment:'+id);
    if(!['planned','running','completed','blocked'].includes(experiment.status)||!text(experiment.hypothesis)||!text(experiment.method)||!text(experiment.successCriterion)||!number(experiment.budgetCny)||!text(experiment.nextAction))add('error','experiment:'+id,'验证 '+id+' 缺少可执行方法、判断条件、预算、状态或下一步。');
    if(experiment.status==='completed'&&(!text(experiment.observations)||!evidence.some(ref=>['official','interview','learner','marketplace','supplier'].includes(validSources.get(ref).sourceType))))add('error','experiment-evidence:'+id,'验证 '+id+' 标为已完成却没有对应的真实观察依据，不能把研究计划或估计当客户验证。');
    if(experiment.status!=='completed')add('warning','validation-pending:'+id,'验证 '+id+' 尚未完成；可以交付验证方案，不能声称需求已验证。');
  }
  if(validation&&(!['proceed','revise','stop'].includes(validation.decision)||!text(validation.reason)||plan&&validation.decision!==plan.decision))add('error','validation-decision','验证结论缺少理由，或与当前方案的继续/调整/搁置决定不一致。');
  if(plan){
    if(!text(plan.version)||!['ready','conditional','blocked'].includes(plan.status)||!['proceed','revise','stop'].includes(plan.decision)||!['commerce','service','digital'].includes(plan.businessType))add('error','plan-status','方案需有版本，区分可执行、带条件与阻断，另说明继续、调整或搁置的决定。');
    const direction=plan.selectedDirection;if(!object(direction)||['name','customer','problem','offer','revenueModel','channel','rationale'].some(key=>!text(direction[key])))add('error','direction','方向缺少具体客户、问题、交付、收入或获客依据，尚不能指导执行。');
    if(!number(plan.goal?.budgetCny)||!number(plan.goal?.hoursPerWeek)||plan.goal.hoursPerWeek>168||!text(plan.goal?.region))add('error','learner-constraints','预算、合理的每周时间或地区尚未明确，应保留阻断并先问必要条件。');
    if(!Array.isArray(plan.blockingUnknowns)||plan.blockingUnknowns.length>MAX_RECORDS||plan.blockingUnknowns.some(item=>!text(item)))add('error','blocking-unknowns','应明确保留影响开工的未决事项，未知不能因文件齐全而消失。');
    else if(plan.status==='ready'&&plan.blockingUnknowns.length)add('error','false-ready','仍有阻断事项，方案不能标为可以直接执行。');
    if(plan.status==='ready'&&experiments.some(item=>item?.status!=='completed'))add('error','ready-validation-pending','实际验证尚未完成，应将方案保持conditional或blocked；可以交付下一轮验证方案，不必为了完成课程真实外发或交易。');
    const reg=plan.registration,registrationSeverity=plan.decision==='stop'?'warning':'error';let official=[];
    if(registrationSeverity==='warning'&&!Array.isArray(reg?.officialSourceRefs))add('warning','registration','已决定停止，注册准备未展开；保留该范围，不为补齐材料编造条件。');
    else official=refs(reg,'officialSourceRefs',validSources,'registration');
    if(!text(reg?.jurisdiction)||!text(reg?.entityType)||!official.some(id=>validSources.get(id).sourceType==='official'))add(registrationSeverity,'registration',registrationSeverity==='warning'?'已决定停止，注册准备未展开；保留该范围，不为补齐材料编造条件。':'注册准备缺少所在地、主体选择或对应有效官方依据。');
    for(const key of ['names','domains']){
      // A website is a business choice, not a universal registration document.
      if(!Array.isArray(reg?.[key])||key==='names'&&!reg[key].length||reg[key].length>MAX_RECORDS){add(registrationSeverity,'registration:'+key,registrationSeverity==='warning'?'已决定停止，'+key+'候选未展开，无需为了完整模板继续准备。':'注册准备的 '+key+' 候选结构无效；无需网站可保留空域名数组。');continue;}
      for(const [i,row]of reg[key].entries()){
        if(!object(row)||!text(row[key==='names'?'name':'domain'])||!['candidate','checked','unavailable'].includes(row.status)){add('error','registration:'+key+':'+i,'名称或域名候选格式/状态无效。');continue;}
        if(row.status==='checked'&&!refs(row,'sourceRefs',validSources,'registration:'+key+':'+i).some(id=>validSources.get(id).sourceType!=='estimate'))add('error','registration-check:'+key+':'+i,'名称或域名被标为查过，却没有本次有效观察依据；估计不能充当查询结果。');
      }
    }
    if(plan.businessType==='commerce'&&(!Array.isArray(plan.supplyOptions)||!plan.supplyOptions.length||plan.supplyOptions.length>MAX_RECORDS||plan.supplyOptions.some(row=>!object(row)||!Object.keys(row).length)))add('error','supply-options','网店方案缺少实际供应路径；尚不能只凭商品售价推断可供货和利润。');
    if(!Array.isArray(plan.nextActions)||!plan.nextActions.length||plan.nextActions.length>MAX_RECORDS)add('error','actions','缺少可照做的行动安排。');
    else for(const [i,action]of plan.nextActions.entries()){
      const dependencies=action?.dependsOn,validDependencies=typeof dependencies==='string'&&dependencies.length<=4000||Array.isArray(dependencies)&&dependencies.length<=MAX_RECORDS&&dependencies.every(text);
      if(!object(action)||!text(action.action)||!text(action.owner)||!validDependencies||!number(action.budgetCny)||!text(action.doneWhen)||!text(action.stopWhen))add('error','action:'+i,'行动 '+(i+1)+' 缺少责任人、依赖、预算、完成或停止条件。');
    }
  }
  for(const finding of evidence.findings)add(finding.severity,finding.code,finding.message);
  const status=hasErrors?'needs_revision':evidence.decisionEvidence.status==='needs_research'?'needs_research':'materials_recorded';findings.sort((a,b)=>(a.severity==='error'?0:1)-(b.severity==='error'?0:1));
  const calculationStatus=computedScenarios.some(row=>row.missing.length)?'incomplete':computedScenarios.length?evidence.decisionEvidence.assumedFinancialInputs.length?'calculated_with_assumptions':'calculated':'not_run';
  return {schemaVersion:1,phase:evidence.phase,status,calculationStatus,decisionEvidence:evidence.decisionEvidence,computedScenarios,findings,nextAction:plan?.decision==='stop'?'已决定停止时，仅修正会影响停止判断的事实、引用和算术问题；未展开的注册准备保留范围，不为填满模板继续推进。':hasErrors?'导师先解释最影响当前决定的一处缺口，直接修正能处理的部分，再复核同一版本；需要本人决定时给选项和建议。':evidence.nextAction,limitations:['仅复核文件结构、引用关系与算术，不证明外部事实真实、样本代表性、需求成立、供应商可靠或注册可受理。','每单税费为规划预留，不是正式税额；月经营结余包含所填人工预留，不等于税后净利润。','启动与缓冲现金=startupCash+workingCapitalCny+cashReserveMonths×fixedMonthly；不包含未填占款或收付款时间差，仍需按周核现金收付。','算式正确与足够支持商业判断分别记录。calculated_with_assumptions不能当作方向可行，materials_recorded也不等于创业成功、课程完成或本人验收。',evidence.decisionEvidence.limits]};
}

async function readInput(root,path){
  const target=await checkedPath(root,path,{parents:true}),handle=await fs.open(target,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);
  try{
    const before=await handle.stat();if(!before.isFile()||before.size>MAX_BYTES)throw Error('创业复核输入超过512KiB或不是普通文件。');
    const buffer=Buffer.alloc(before.size+1);let size=0;
    while(size<buffer.length){const part=await handle.read(buffer,size,buffer.length-size,size);if(!part.bytesRead)break;size+=part.bytesRead;}
    const after=await handle.stat();if(size!==before.size||after.size!==before.size||after.mtimeMs!==before.mtimeMs||after.ctimeMs!==before.ctimeMs)throw Error('创业复核输入发生变化。');
    return buffer.subarray(0,size);
  }finally{await handle.close();}
}
export async function reviewStartupWorkspace(root,{signal,secrets=[],assertAuthorized=()=>{}}={}){
  const documents={},reviewedFiles=[],missingFiles=[];
  for(const path of STARTUP_INPUT_PATHS){
    signal?.throwIfAborted();assertAuthorized();let bytes;
    try{bytes=await readInput(root,path);}catch(error){if(error.code==='ENOENT'){missingFiles.push(path);continue;}throw error;}
    if(secrets.some(secret=>typeof secret==='string'&&secret&&bytes.includes(Buffer.from(secret))))throw Error('创业复核输入包含模型凭据，已阻止读取和归档。');
    reviewedFiles.push({path,sha256:sha256(bytes)});
    try{documents[path]=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch{documents[path]=null;}
  }
  const trialFiles=[],trialPaths=new Set();
  for(const candidate of (Array.isArray(documents[STARTUP_DISCOVERY_PATH]?.candidates)?documents[STARTUP_DISCOVERY_PATH].candidates:[]).slice(0,64)){
    const trial=candidate?.deliveryTrial;if(trial?.status!=='executed'||typeof trial.path!=='string'||trialPaths.has(trial.path)||trialPaths.size>=8)continue;trialPaths.add(trial.path);
    try{
      signal?.throwIfAborted();assertAuthorized();
      const [file]=await collectArtifacts(root,[trial.path],{allowedRoots:['project','outputs'],maxFiles:1,maxFileBytes:8*1024*1024,maxTotalBytes:8*1024*1024,blockedSegments:['.git','node_modules','.env','credentials','browser-state','auth-state'],textExtensions:['.html','.css','.js','.json','.md','.txt','.csv','.svg'],imageExtensions:['.png','.jpg','.jpeg','.webp']},secrets);
      trialFiles.push({path:file.path,sha256:file.sha256});
    }catch(error){signal?.throwIfAborted();assertAuthorized();/* Missing/unreadable trial remains an explicit evidence gap. */}
  }
  const report={...reviewStartupDocuments(documents,{trialFiles}),reviewedFiles,trialFiles};
  for(const file of reviewedFiles){signal?.throwIfAborted();assertAuthorized();if(sha256(await readInput(root,file.path))!==file.sha256)throw Error('资料在复核期间变化，请对同一版本重新检查。');}
  for(const file of missingFiles){signal?.throwIfAborted();assertAuthorized();try{await readInput(root,file);}catch(error){if(error.code==='ENOENT')continue;throw error;}throw Error('资料在复核期间变化，请对同一版本重新检查。');}
  for(const file of trialFiles){
    signal?.throwIfAborted();assertAuthorized();const target=await checkedPath(root,file.path),handle=await fs.open(target,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);
    try{const stat=await handle.stat();if(!stat.isFile()||stat.size>8*1024*1024||sha256(await handle.readFile())!==file.sha256)throw Error('交付样例在复核期间变化，请对当前版本重新检查。');}finally{await handle.close();}
  }
  const target=await checkedPath(root,STARTUP_REVIEW_PATH,{parents:true});signal?.throwIfAborted();assertAuthorized();
  const handle=await fs.open(target,fs.constants.O_WRONLY|fs.constants.O_CREAT|fs.constants.O_TRUNC|fs.constants.O_NOFOLLOW,0o600);try{await handle.writeFile(JSON.stringify(report,null,2)+'\n');}finally{await handle.close();}
  return report;
}
