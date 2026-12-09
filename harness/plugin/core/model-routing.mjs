/* SDK-independent routing of one authorized Academy request. Logical session
 * model identity stays with the mentor; only the remote request model changes. */
export const DEFAULT_CONTEXT_WINDOW=262144;
export const DEFAULT_MAX_TOKENS=8192;
const knownVisionModels=new Set(['gpt-6-luna','gpt-6-terra','gpt-6.1-luna','gpt-6.1-terra','gpt-6.2-luna','gpt-6.2-terra']);
const visualTools=new Set(['read_image','academy_render_album','academy_annotate_room']);
const browserTool=name=>typeof name==='string'&&name.startsWith('mcp__playwright-mcp__browser_');

function profile(value,label){
  if(!value||typeof value!=='object'||Array.isArray(value)||typeof value.model!=='string'||!value.model.trim())throw Error(label+'模型编号无效。');
  const contextWindow=value.contextWindow??DEFAULT_CONTEXT_WINDOW,maxTokens=value.maxTokens??DEFAULT_MAX_TOKENS,reasoningEffort=value.reasoningEffort??'high';
  if(!Number.isSafeInteger(contextWindow)||contextWindow<DEFAULT_CONTEXT_WINDOW||contextWindow>2097152)throw Error(label+'上下文须在262144至2097152之间。');
  if(!Number.isSafeInteger(maxTokens)||maxTokens<1024||maxTokens>32768||maxTokens>=contextWindow)throw Error(label+'输出上限须在1024至32768之间且小于上下文。');
  if(value.vision!==undefined&&typeof value.vision!=='boolean')throw Error(label+'图像能力设置须为布尔值。');
  if(!['default','low','medium','high'].includes(reasoningEffort))throw Error(label+'思考级别须为服务商默认、低、中或高。');
  return {model:value.model,contextWindow,maxTokens,reasoningEffort,vision:value.vision??knownVisionModels.has(value.model)};
}
export function describeModelConfig(config){
  const mentor=profile(config,'导师'),execution=config.executionModel===undefined?null:profile(config.executionModel,'执行');
  const routingMode=config.routingMode??'auto';if(!['auto','mentor','execution'].includes(routingMode)||routingMode==='execution'&&!execution)throw Error('请选择Auto、主模型或已配置的操作模型。');
  if(execution&&mentor.vision!==execution.vision)throw Error('双模型的图片历史会在两端流转，请使用均支持图片的两个模型，或将两端都配置为文字模型。');
  return {mentor,execution,routingMode,contextWindow:Math.min(mentor.contextWindow,execution?.contextWindow??mentor.contextWindow),maxTokens:Math.min(mentor.maxTokens,execution?.maxTokens??mentor.maxTokens),vision:mentor.vision||!!execution?.vision};
}
function actualUser(message){return message?.role==='user'&&(message.source?.kind==='user'||message.source?.kind===undefined);}
export function selectModelRoute(config,options={}){
  const described=describeModelConfig(config),purpose=options.purpose??'conversation';
  const result=(role,reason)=>({role,reason,purpose,routingMode:described.routingMode,profile:role==='execution'?described.execution:described.mentor,logicalContextWindow:described.contextWindow,logicalMaxTokens:described.maxTokens});
  if(purpose==='compaction')return result('mentor','compaction');
  if(described.routingMode==='mentor')return result('mentor','manual-mentor');
  if(described.routingMode==='execution')return result('execution','manual-execution');
  if(!described.execution)return result('mentor','single-model');
  // The most recent actual user starts a mentor step. Runtime context and
  // compact checkpoints use role:user too, but do not represent a new turn.
  const messages=Array.isArray(options.messages)?options.messages:[];
  for(let index=messages.length-1;index>=0;index--){
    const message=messages[index];if(actualUser(message))return result('mentor','new-user');
    if(message?.role!=='assistant')continue;
    const calls=(Array.isArray(message.content)?message.content:[]).filter(block=>block.type==='tool-call');
    if(!calls.length)return result('mentor','assistant-response');
    // Only route after this exact group produced a result. An unexecuted call
    // or a different historical image cannot keep a later request on terra.
    const answered=new Set(messages.slice(index+1).filter(item=>item?.role==='tool').map(item=>item.toolCallId??item.source?.callId));
    const completed=calls.filter(call=>answered.has(call.id));
    if(completed.some(call=>browserTool(call.name)))return result('execution','browser-tool-result');
    if(completed.some(call=>visualTools.has(call.name)))return result('execution','visual-tool-result');
    return result('mentor',completed.length?'nonvisual-tool-result':'no-tool-result');
  }
  return result('mentor','no-active-tool-group');
}
export function remoteRequestOptions(options,route){
  const maxTokens=options.maxTokens===undefined?route.profile.maxTokens:Math.min(options.maxTokens,route.profile.maxTokens);
  const remote={...options,model:route.profile.model,maxTokens};
  // Host controls belong to the logical model. The selected authorized route
  // owns its independent effort, including omission for provider defaults.
  delete remote.reasoningEffort;if(route.profile.reasoningEffort!=='default')remote.reasoningEffort=route.profile.reasoningEffort;
  return remote;
}
export function routeDiagnostic(permit,options,route){
  return {runId:permit.runId,sessionId:options.sessionId,model:route.profile.model,role:route.role,reason:route.reason,routingMode:route.routingMode,reasoningEffort:route.profile.reasoningEffort,contextWindow:route.profile.contextWindow,maxTokens:remoteRequestOptions(options,route).maxTokens,purpose:route.purpose,imageInput:route.profile.vision};
}
