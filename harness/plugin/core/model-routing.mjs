/* One authorized Academy session keeps its configured model until the learner
 * selects another. Tools and compaction never make an automatic model choice. */
export const DEFAULT_CONTEXT_WINDOW=262144;
export const DEFAULT_MAX_TOKENS=8192;
export const MAX_CONFIGURED_MODELS=8;
const knownVisionModels=new Set(['gpt-6-luna','gpt-6-terra','gpt-6.1-luna','gpt-6.1-terra','gpt-6.2-luna','gpt-6.2-terra']);

function profile(value,label){
  if(!value||typeof value!=='object'||Array.isArray(value)||typeof value.model!=='string'||!value.model.trim()||value.model.trim().length>200||/[\u0000-\u001f\u007f]/.test(value.model))throw Error(label+'模型编号无效。');
  const model=value.model.trim(),contextWindow=value.contextWindow??DEFAULT_CONTEXT_WINDOW,maxTokens=value.maxTokens??DEFAULT_MAX_TOKENS,reasoningEffort=value.reasoningEffort??'high';
  if(!Number.isSafeInteger(contextWindow)||contextWindow<DEFAULT_CONTEXT_WINDOW||contextWindow>2097152)throw Error(label+'上下文须在262144至2097152之间。');
  if(!Number.isSafeInteger(maxTokens)||maxTokens<1024||maxTokens>32768||maxTokens>=contextWindow)throw Error(label+'输出上限须在1024至32768之间且小于上下文。');
  if(value.vision!==undefined&&typeof value.vision!=='boolean')throw Error(label+'图像能力设置须为布尔值。');
  if(!['default','low','medium','high'].includes(reasoningEffort))throw Error(label+'思考级别须为服务商默认、低、中或高。');
  return {model,contextWindow,maxTokens,reasoningEffort,vision:value.vision??knownVisionModels.has(model)};
}
export function describeModelConfig(config){
  const configuredPrimary=profile(config,'主'),raw=config.models===undefined?[config,...(config.executionModel?[config.executionModel]:[])]:config.models;
  if(!Array.isArray(raw)||raw.length<1||raw.length>MAX_CONFIGURED_MODELS)throw Error('请配置1至8个模型，并指定一个主模型。');
  const models=raw.map((value,index)=>profile(value,'第'+(index+1)+'个'));
  if(new Set(models.map(value=>value.model)).size!==models.length)throw Error('模型名称不能重复。');
  const primary=models.find(value=>value.model===configuredPrimary.model);if(!primary)throw Error('主模型必须在已配置模型列表中。');
  for(const field of ['contextWindow','maxTokens','reasoningEffort','vision'])if(config[field]!==undefined&&configuredPrimary[field]!==primary[field])throw Error('主模型参数与模型列表不一致。');
  if(models.some(value=>value.vision!==primary.vision))throw Error('同一会话的图片历史会在所选模型间保留，请使用均支持图片的模型，或将列表都配置为文字模型。');
  const selectedModel=config.selectedModel??primary.model;if(typeof selectedModel!=='string'||!models.some(value=>value.model===selectedModel))throw Error('所选模型不在本次实战已授权列表中。');
  return {primary,models,selectedModel,contextWindow:Math.min(...models.map(value=>value.contextWindow)),maxTokens:Math.min(...models.map(value=>value.maxTokens)),vision:primary.vision};
}
export function selectModelRoute(config,options={}){
  // Native ModelSelect owns model and thought selection. An omitted effort
  // falls back to that model's configured default; explicit `default` means
  // provider default and is preserved until the wire field is omitted.
  const described=describeModelConfig({...config,...(options.model===undefined?{}:{selectedModel:options.model})}),purpose=options.purpose??'conversation',configured=described.models.find(value=>value.model===described.selectedModel),reasoningEffort=options.reasoningEffort??configured.reasoningEffort;
  if(!['default','low','medium','high'].includes(reasoningEffort))throw Error('所选思考级别不受本次学院模型支持，请选择服务商默认、低、中或高。');
  const selected={...configured,reasoningEffort},isPrimary=selected.model===described.primary.model;
  return {role:isPrimary?'primary':'selected',reason:isPrimary?'primary-model':'selected-model',purpose,primaryModel:described.primary.model,selectedModel:selected.model,profile:selected,logicalContextWindow:described.contextWindow,logicalMaxTokens:described.maxTokens};
}
export function remoteRequestOptions(options,route){
  const maxTokens=options.maxTokens===undefined?route.profile.maxTokens:Math.min(options.maxTokens,route.profile.maxTokens),remote={...options,model:route.profile.model,maxTokens};
  delete remote.reasoningEffort;if(route.profile.reasoningEffort!=='default')remote.reasoningEffort=route.profile.reasoningEffort;
  return remote;
}
export function routeDiagnostic(permit,options,route){
  return {runId:permit.runId,sessionId:options.sessionId,model:route.profile.model,primaryModel:route.primaryModel,selectedModel:route.selectedModel,role:route.role,reason:route.reason,reasoningEffort:route.profile.reasoningEffort,contextWindow:route.profile.contextWindow,maxTokens:remoteRequestOptions(options,route).maxTokens,purpose:route.purpose,imageInput:route.profile.vision};
}
