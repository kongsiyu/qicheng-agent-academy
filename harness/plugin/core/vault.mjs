export class RunVault {
  #runs=new Map();#sessions=new Map();#now;
  constructor(now=Date.now){this.#now=now;}
  grant(runId,sessionId,config,metadata,course){
    if(metadata.runId!==runId||metadata.courseId!==course.id||metadata.courseVersion!==course.version||Date.parse(metadata.expiresAt)<=this.#now())throw Error('实战模型授权不匹配或已经过期。');
    const existing=this.#sessions.get(sessionId);if(existing&&existing!==runId)throw Error('会话已绑定其它实战。');
    this.#runs.set(runId,{sessionId,config:structuredClone(config),metadata:{...metadata},instruction:course.instruction,instructionHash:course.instructionHash,purposes:new Set(course.modelPurposes||['conversation','compaction'])});this.#sessions.set(sessionId,runId);
  }
  authorize(options){
    const runId=this.#sessions.get(options?.sessionId),entry=this.#runs.get(runId),purpose=options?.purpose===undefined?'conversation':options.purpose;
    if(!entry||entry.sessionId!==options.sessionId||Date.parse(entry.metadata.expiresAt)<=this.#now()||!entry.purposes.has(purpose)||options.provider!=='qicheng-academy'||options.model!==entry.config.model)throw Object.assign(Error('本会话没有有效的学院实战模型授权，请回到Web续做。'),{code:'ACADEMY_MODEL_BLOCKED'});
    if(purpose==='conversation'){
      const system=(options.messages||[]).filter(m=>m.role==='system').map(m=>typeof m.content==='string'?m.content:(m.content||[]).filter(b=>b.type==='text').map(b=>b.text).join('\n')).join('\n');
      if(!system.includes(entry.instruction)||!system.includes(entry.instructionHash))throw Object.assign(Error('本课带教指令尚未就绪，已阻止普通Agent请求。'),{code:'ACADEMY_TEACHING_REQUIRED'});
    }
    return {runId,config:structuredClone(entry.config),metadata:{...entry.metadata}};
  }
  has(runId){const v=this.#runs.get(runId);return !!v&&Date.parse(v.metadata.expiresAt)>this.#now();}
  sessionRun(sessionId){return this.#sessions.get(sessionId);}
  models(){return [...new Set([...this.#runs.values()].filter(v=>Date.parse(v.metadata.expiresAt)>this.#now()).map(v=>v.config.model))];}
  modelConfig(model){
    const values=[...this.#runs.values()].filter(v=>Date.parse(v.metadata.expiresAt)>this.#now()&&v.config.model===model).map(v=>v.config);if(!values.length)return undefined;
    // Model metadata is shared by the Host catalog. Advertise the smallest
    // live run budget; the request still resolves its exact run in authorize().
    const profiles=values.flatMap(v=>[v,...(v.executionModel?[v.executionModel]:[])]);
    const knownVision=id=>/^gpt-6(?:\.1|\.2)?-(?:luna|terra)$/.test(id);
    return {model,contextWindow:Math.min(...profiles.map(v=>v.contextWindow??262144)),maxTokens:Math.min(...profiles.map(v=>v.maxTokens??8192)),vision:values.every(v=>(v.vision??knownVision(v.model))||!!v.executionModel&&(v.executionModel.vision??knownVision(v.executionModel.model)))};
  }
  modelForRun(runId){const v=this.#runs.get(runId);return v&&Date.parse(v.metadata.expiresAt)>this.#now()?v.config.model:undefined;}
  knownSecrets(){return [...this.#runs.values()].map(v=>v.config.key).filter(Boolean);}
  revoke(runId){const v=this.#runs.get(runId);if(v)this.#sessions.delete(v.sessionId);this.#runs.delete(runId);}
  clear(){this.#runs.clear();this.#sessions.clear();}
}
