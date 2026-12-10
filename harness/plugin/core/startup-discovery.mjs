/* Evidence inventory for a declared teaching decision. File structure and
 * references are observable; relevance, customer demand and founder fit still
 * need a mentor's substantive review. No count or score grants completion. */
export const STARTUP_DISCOVERY_PATH='evidence/startup-discovery.json';
export const STARTUP_PHASES=Object.freeze(['exploring','researching','trying_delivery','deciding','planning']);
const record=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
const text=x=>typeof x==='string'&&x.trim().length>0&&x.length<=8000;
const list=x=>Array.isArray(x)?x.slice(0,64):[];
const roles=['demand','alternatives','pricing','supply','acquisition','capability','economics'];
const models=new Set(['service','commerce','digital','software','content','local_service']);
const realURL=x=>{try{const u=new URL(x);return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password&&!/(?:^|\.)(?:example|invalid|test)$/.test(u.hostname)&&!/(?:^|\.)example\.(?:com|org|net)$/.test(u.hostname)&&!['localhost','[::1]'].includes(u.hostname)&&!/^127\./.test(u.hostname);}catch{return false;}};
const safeTrialPath=x=>typeof x==='string'&&x.length<=240&&/^(project|outputs)\//.test(x)&&!/[\\:%?#\u0000-\u001f\u007f]/.test(x)&&x.split('/').every(p=>p&&p!=='.'&&p!=='..'&&!p.startsWith('.'));

export function inspectStartupDiscovery({discovery,sources,plan,financials,trialFiles=[],now=Date.now()}={}){
  const findings=[];let hasErrors=false;const add=(severity,code,message)=>{if(severity==='error')hasErrors=true;if(!findings.some(x=>x.code===code)&&findings.length<100)findings.push({severity,code,message});};
  const present=discovery!==undefined,valid=record(discovery)&&discovery.schemaVersion===1&&STARTUP_PHASES.includes(discovery.phase);
  if(present&&!valid)add('error','discovery-format','方向研究记录的版本或当前协作阶段无效；保留现有对话，修正记录，不重问全部资料。');
  const phase=valid?discovery.phase:present?'unassessed':'planning',early=present&&phase!=='planning';
  const sourceMap=new Map(),seenSources=new Set(),duplicateSources=new Set(),sourceRows=Array.isArray(sources?.sources)?sources.sources:[];
  if(sourceRows.length>128)add('error','discovery-source-limit','研究来源超过128项复核范围，不能静默截断后声称资料充分；请合并无关或重复的记录。');
  for(const source of sourceRows.slice(0,128)){
    if(!record(source)||!text(source.id))continue;
    if(seenSources.has(source.id)){sourceMap.delete(source.id);duplicateSources.add(source.id);continue;}seenSources.add(source.id);
    const observed=typeof source.observedAt==='string'?Date.parse(source.observedAt):NaN;
    if(!['official','marketplace','supplier','interview','learner'].includes(source.sourceType)||!text(source.claim)||!text(source.excerpt)||!Number.isFinite(observed)||observed>now+300000||['synthetic','simulation','isSynthetic','isDemo','placeholder'].some(key=>source[key]===true))continue;
    if(['official','marketplace','supplier'].includes(source.sourceType)&&!realURL(source.url))continue;
    sourceMap.set(source.id,source);
  }
  const profile=valid?list(discovery.profile):[],candidates=valid?list(discovery.candidates):[],candidateMap=new Map(),duplicateCandidates=new Set();
  if(valid){
    if(!text(discovery.currentDecision))add('warning','decision-purpose','先说明当前要帮助本人理解或决定什么，研究围绕这个判断展开。');
    if(!Array.isArray(discovery.profile)||!Array.isArray(discovery.candidates)||discovery.candidates.length>64||discovery.profile.length>64)add('error','discovery-records','画像或方向记录的结构无效/超出范围；不要把整份JSON交给新手填写。');
    if(!profile.some(row=>record(row)&&row.source==='learner'&&text(row.value)))add('warning','profile-unconfirmed','画像尚缺本人明确提供的具体条件；用生活化例子逐步了解经验、可接近的人群、时间现金和硬限制，不能只凭预算推断适合度。');
    for(const candidate of candidates){
      if(!record(candidate)||!text(candidate.id)){add('error','candidate-id','方向存在无法回查的编号，先修记录再比较。');continue;}
      if(candidateMap.has(candidate.id)||duplicateCandidates.has(candidate.id)){candidateMap.delete(candidate.id);duplicateCandidates.add(candidate.id);add('error','candidate-duplicate','重复的方向编号不能用于对比、短名单或选择。');continue;}candidateMap.set(candidate.id,candidate);
    }
    if(candidates.length&&!new Set(candidates.map(row=>row?.model).filter(text)).size)add('warning','business-models-unexplained','候选尚未解释经营方式；帮助本人看懂接单服务、商品、可复用产品等路径的真实差别，不能只是相近服务换名称。');
    if(!candidates.length)add('warning','opportunity-map-empty','当前还没有可比较的具体机会；先认识资源并展开机会地图，不催本人选行业。');
  }else add('warning','discovery-missing','当前没有方向研究工作台；旧方案仍可读取，需补足本人条件、可比候选及选题依据，不能因财务文件存在就视为研究完成。');
  const shortlist=valid?list(discovery.shortlistIds):[],selected=valid&&text(discovery.decision?.candidateId)?discovery.decision.candidateId:null;
  const focused=new Set([...shortlist,...(selected?[selected]:[])]);
  if(valid&&shortlist.some(id=>!candidateMap.has(id)))add('error','shortlist-reference','短名单指向不存在或重复不明的方向，先恢复真实比较对象。');
  if(selected&&!candidateMap.has(selected))add('error','selected-reference','选定记录未关联到当前方向档案，不能丢掉选择的依据。');
  if(valid&&['deciding','planning'].includes(phase)&&selected&&!text(discovery.decision?.learnerChoice))add('warning','learner-choice-unrecorded','当前方向缺少本人选择或暂定选择的原话记录；先解释比较与推荐依据，不能替本人定案。');
  if(valid&&['deciding','planning'].includes(phase)&&!selected)add('warning','direction-not-yet-selected','本人尚未形成方向选择；继续比较或记录暂定研究对象，不把未定方向包装成开业计划。');
  const trialMap=new Map(trialFiles.map(file=>[file.path,file])),coverage=[];
  let focusedGaps=0,anyClaimMaterials=false;
  for(const [id,candidate]of candidateMap){
    const deep=focused.has(id)||['researching','trying_delivery','deciding','planning'].includes(phase)&&!focused.size;
    if(!models.has(candidate.model)){add('warning','candidate-model:'+id,'方向 '+id+' 的经营方式尚未明确归类；涉及实物采购/代发时需按commerce核供货，不能漏掉MOQ、运费与退换。');if(deep)focusedGaps++;}
    const explanation=['name','customer','problem','offerExample'],missing=explanation.filter(key=>!text(candidate[key]));
    if(missing.length)add('warning','candidate-explanation:'+id,'方向 '+id+' 还没有讲清具体客户、场景和一单交付；用能想象的订单例子解释，再让本人比较。');
    if(deep&&(!list(candidate.founderFit).length||!list(candidate.strengths).length||!list(candidate.weaknesses).length))add('warning','candidate-tradeoffs:'+id,'方向 '+id+' 缺少与本人资源对应的适配依据或优缺点，尚不能只凭一个推荐结论选择。');
    if(deep&&!list(candidate.capabilitySplit).length)add('warning','candidate-capability-split:'+id,'方向 '+id+' 没有具体AI/本人分工；按当前Harness真实能力解释要补什么，不能笼统承诺AI全包。');
    if(deep&&(!text(candidate.acquisition?.audience)||!text(candidate.acquisition?.entry)||!text(candidate.acquisition?.action)))add('warning','candidate-acquisition:'+id,'方向 '+id+' 的获客路径尚缺具体人群、可见入口和第一项动作；一个平台名不能说明第一单怎么来。');
    const states=Object.fromEntries(roles.map(role=>[role,{status:'missing',sourceRefs:[]}]));
    for(const claim of list(candidate.claims)){
      if(!record(claim)||!roles.includes(claim.role)||!text(claim.statement))continue;
      const refs=list(claim.sourceRefs),usable=refs.filter(ref=>sourceMap.has(ref));
      if(refs.some(ref=>!sourceMap.has(ref)))add('warning','claim-source:'+id+':'+claim.role,'方向 '+id+' 的 '+claim.role+' 引用缺失、无有效观察或只是估计，不能称为已取得证据。');
      const observed=claim.kind==='observation'&&usable.length>0,inferred=claim.kind==='inference'&&usable.length>0;
      const status=observed?'referenced_material':inferred?'inference':'hypothesis',rank={missing:0,hypothesis:1,inference:2,referenced_material:3};
      if((rank[status]||0)>rank[states[claim.role].status])states[claim.role].status=status;
      states[claim.role].sourceRefs=[...new Set([...states[claim.role].sourceRefs,...usable])];if(observed)anyClaimMaterials=true;
    }
    const trial=candidate.deliveryTrial,actual=trialMap.get(trial?.path),trialBound=trial?.status==='executed'&&safeTrialPath(trial.path)&&/^[a-f0-9]{64}$/.test(trial.sha256||'')&&actual?.sha256===trial.sha256&&text(trial.observation);
    if(trial?.status==='executed'&&!trialBound)add('warning','trial-unbound:'+id,'方向 '+id+' 声称试做，但没有匹配当前真实样例字节与具体观察；回查实际产物，不能以模型承诺代替。');
    const needed=['demand','alternatives','pricing','acquisition',...(candidate.model==='commerce'?['supply']:[])],gaps=needed.filter(role=>states[role].status!=='referenced_material');
    if(deep){
      focusedGaps+=gaps.length;
      if(gaps.length)add('warning','research-coverage:'+id,'方向 '+id+' 尚缺可回查资料的决策维度：'+gaps.join('、')+'。导师应实际补查会改变当前取舍的材料，不能把案头研究全部留成学员后续任务。');
      if(!trialBound){focusedGaps++;add('warning','delivery-not-tried:'+id,'方向 '+id+' 尚未看到与当前文件绑定的最小交付试做。先实际尝试并记录失败/人工边界；若不适用说明理由，不能据此承诺本人能交付。');}
    }
    coverage.push({candidateId:id,focused:deep,explanationMissing:missing,roles:states,deliveryTrial:trialBound?'sample_bytes_matched':trial?.status==='executed'?'unbound':'not_observed',missingDecisionMaterials:gaps});
  }
  const assumedFinancialInputs=[],sourcedFinancialInputs=[];
  const financialKeys=['unitPrice','unitCost','fulfillmentPerUnit','channelFeeRate','returnsReservePerUnit','acquisitionPerUnit','laborPerUnit','taxReservePerUnit','fixedMonthly','startupCash','monthlyUnits','workingCapitalCny','cashReserveMonths'];
  for(const scenario of list(financials?.scenarios))for(const key of financialKeys){
    if(!record(scenario)||scenario[key]==null)continue;const basis=scenario.inputBasis?.[key],refs=list(basis?.sourceRefs).filter(ref=>sourceMap.has(ref));
    const input={scenarioId:typeof scenario.id==='string'?scenario.id:'unknown',input:key};
    if(refs.length)sourcedFinancialInputs.push(input);
    if(!refs.length||list(basis?.assumptionRefs).length)assumedFinancialInputs.push(input);
  }
  if(assumedFinancialInputs.length&&!sourcedFinancialInputs.length)add('warning','all-financial-inputs-assumed','本次所有财务输入仍只有假设，复算仅能说明这些假设下的结果。先找同口径收费/采购/平台成本与实际工时依据，不能通过涨假设售价把方向写成可行。');
  if(plan&&phase==='planning'&&!valid)add('warning','plan-before-research','完整商业计划没有对应方向调查记录；保留为假设草案，先补付费替代、报价、客户入口与实际交付依据。');
  const status=!valid||!anyClaimMaterials||focusedGaps?'needs_research':'materials_recorded';
  const nextAction=phase==='exploring'?'沿用已知资源，用具体订单例子展开不同经营路径，讲清适合/不适合和AI/本人分工；本人仍不懂时继续解释与扩选，不急着定方向。':phase==='researching'?'围绕短名单真正打开当前付费替代、同规格报价、客户入口和履约条件，写清证据怎样改变选择；不要先填一套全假设利润表。':phase==='trying_delivery'?'在本次Harness真实工具范围内试做最小交付，记录实际产物、用时、问题与返工；让本人判断自己能承担的沟通和审核。':phase==='deciding'?'用同口径证据比较短名单并给有理由的推荐，解释失去什么、还不知道什么；由本人暂定、换方向或继续补查。':'把研究依据、成本口径和实际试做接入方案；重要数值仍是假设时保持研究缺口，不能用算术正确代替可执行判断。';
  return {phase,early,hasErrors,validDiscovery:valid,decisionEvidence:{status,coverage,assumedFinancialInputs,sourcedFinancialInputs,limits:'仅观察记录、引用与样例字节。没有核验来源原文是否支持主张、竞争研究充分性、客户支付意愿或本人能力，materials_recorded也不是商业通过。'},findings,nextAction:phase==='unassessed'?'当前研究记录无法识别；先按已有对话恢复真实阶段和材料，不重新盘问全部资料，也不要求补完整商业计划。':nextAction};
}
