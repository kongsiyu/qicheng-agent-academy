import {describeModelConfig} from './model-routing.mjs';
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
    if(!entry||entry.sessionId!==options.sessionId||Date.parse(entry.metadata.expiresAt)<=this.#now()||!entry.purposes.has(purpose)||options.provider!=='qicheng-academy'||!describeModelConfig(entry.config).models.some(value=>value.model===options.model))throw Object.assign(Error('本会话没有有效的学院实战模型授权，请回到Web续做。'),{code:'ACADEMY_MODEL_BLOCKED'});
    if(purpose==='conversation'){
      const system=(options.messages||[]).filter(m=>m.role==='system').map(m=>typeof m.content==='string'?m.content:(m.content||[]).filter(b=>b.type==='text').map(b=>b.text).join('\n')).join('\n');
      if(!system.includes(entry.instruction)||!system.includes(entry.instructionHash))throw Object.assign(Error('本课带教指令尚未就绪，已阻止普通Agent请求。'),{code:'ACADEMY_TEACHING_REQUIRED'});
    }
    return {runId,config:{...structuredClone(entry.config),selectedModel:options.model},metadata:{...entry.metadata}};
  }
  has(runId){const v=this.#runs.get(runId);return !!v&&Date.parse(v.metadata.expiresAt)>this.#now();}
  sessionRun(sessionId){return this.#sessions.get(sessionId);}
  models(){return [...new Set([...this.#runs.values()].filter(value=>Date.parse(value.metadata.expiresAt)>this.#now()).flatMap(value=>describeModelConfig(value.config).models.map(profile=>profile.model)))];}
  modelConfig(model){
    const described=[...this.#runs.values()].filter(value=>Date.parse(value.metadata.expiresAt)>this.#now()).map(value=>describeModelConfig(value.config)).filter(value=>value.models.some(profile=>profile.model===model));if(!described.length)return undefined;
    // The Host advertises the smallest budget across every selectable profile
    // in matching live runs. Exact credentials and selection stay per-session.
    const profiles=described.flatMap(value=>value.models),efforts=new Set(described.map(value=>value.models.find(profile=>profile.model===model).reasoningEffort));
    return {model,reasoningEffort:efforts.size===1?[...efforts][0]:'high',contextWindow:Math.min(...profiles.map(value=>value.contextWindow)),maxTokens:Math.min(...profiles.map(value=>value.maxTokens)),vision:described.every(value=>value.vision)};
  }
  modelForRun(runId){const v=this.#runs.get(runId);return v&&Date.parse(v.metadata.expiresAt)>this.#now()?v.config.model:undefined;}
  knownSecrets(){return [...this.#runs.values()].map(v=>v.config.key).filter(Boolean);}
  revoke(runId){const v=this.#runs.get(runId);if(v)this.#sessions.delete(v.sessionId);this.#runs.delete(runId);}
  clear(){this.#runs.clear();this.#sessions.clear();}
}
