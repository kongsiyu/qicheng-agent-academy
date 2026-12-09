/* Public DSH PiAiAdapter owns message conversion, tools, streaming and usage.
 * This thin adapter only admits the exact authorized Academy Session first. */
import {LlmAdapter,LlmError,IMAGE_OFFLOAD_REQUIRED_CODE,resolveRetryPolicy,resolveImageAttachmentAccess} from '@deepseek-ai/dsh-llm';
import {PiAiAdapter} from '@deepseek-ai/dsh-llm-pi-ai';
import {createProvider} from '@earendil-works/pi-ai/models';
import * as completions from '@earendil-works/pi-ai/api/openai-completions';
import {describeModelConfig,selectModelRoute,remoteRequestOptions,routeDiagnostic} from './core/model-routing.mjs';

export const PROVIDER='qicheng-academy';
const nativeEfforts=[{id:'default',name:'服务商默认',description:'不向接口发送思考级别参数。'},{id:'low',name:'低'},{id:'medium',name:'中'},{id:'high',name:'高'}];
const noCredentials={read:async()=>undefined,list:async()=>[],modify:async()=>{throw Error('学院会话不写入通用凭据。');},delete:async()=>{}};
const reasoningRejection='模型服务未接受本次请求或思考级别。已有文件保留；请在统一模型设置中测试所选级别，接口不支持时选择“服务商默认”，不会自动降档。';
function delegate(config,ctx){
  // pi-ai requires numeric catalog placeholders internally. DSH's public
  // adapter maps usage to token counts only; these values are never a quote.
  const effort=config.reasoningEffort??'high';
  const model={id:config.model,name:config.model,api:'openai-completions',provider:PROVIDER,baseUrl:config.baseUrl,reasoning:effort!=='default',thinkingLevelMap:{off:null,minimal:null,low:'low',medium:'medium',high:'high',xhigh:null,max:null},input:config.vision?['text','image']:['text'],contextWindow:config.contextWindow,maxTokens:config.maxTokens,cost:{input:0,output:0,cacheRead:0,cacheWrite:0},compat:{supportsStore:false,supportsDeveloperRole:false,maxTokensField:'max_tokens',supportsReasoningEffort:true,thinkingFormat:'openai'}};
  const piProvider=createProvider({id:PROVIDER,name:'启程学院 · 本次实战',baseUrl:config.baseUrl,models:[model],auth:{apiKey:{name:'Run memory',resolve:async({credential})=>credential?.key?{auth:{apiKey:credential.key}}:undefined}},api:completions});
  const profile={provider:PROVIDER,displayName:'启程学院 · 本次实战',api:'openai-completions',baseURL:config.baseUrl,piProvider,modelErrors:new Map(),configuredMaxTokens:new Map([[config.model,config.maxTokens]]),streamIdleTimeoutMs:180000,maxRequestImageBytes:8*1024*1024,maxRequestImages:3,imageOffloadCountQuantum:1,requestImageBudgetCount:1,requestImagePixelBudget:1024*1024,requestImageMaxBytes:1024*1024,maxImageBytes:1024*1024,retryPolicy:resolveRetryPolicy(undefined,'Academy route')};
  return new PiAiAdapter({profiles:()=>new Map([[PROVIDER,profile]]),resolveApiKey:async()=>config.key||'qicheng-no-key-local-endpoint',auth:{credentials:noCredentials,authContext:{env:async()=>undefined,fileExists:async()=>false}},resolveAttachments:()=>ctx?.get?.('attachments'),resolveImageAccess:(attachments,ref)=>resolveImageAttachmentAccess(attachments,hostPath=>ctx?.get?.('fs')?.processPathFromHostPath(hostPath),ref)});
}
export class AcademyAdapter extends LlmAdapter {
  #vault;#ctx;#onRoute;
  constructor(vault,ctx,{onRoute}={}){super();this.#vault=vault;this.#ctx=ctx;this.#onRoute=onRoute;}
  providerInfo(){return {id:PROVIDER,name:'启程学院 · 本次实战'};}
  async listModels(){return this.#vault.models().map(id=>{const descriptor=describeModelConfig(this.#vault.modelConfig(id));return {provider:PROVIDER,id,name:id,inputModalities:descriptor.vision?['text','image']:['text'],description:'学院实战已配置模型；请求仍须匹配当前实战授权。上下文与图像声明来自配置，实际长窗和视觉效果需单独验证。价格以服务商账单为准。'};});}
  async resolveModel(provider,model){if(provider!==PROVIDER||!this.#vault.models().includes(model))throw new LlmError('本次实战没有可用模型授权。','MISSING_CREDENTIAL');const descriptor=describeModelConfig(this.#vault.modelConfig(model)),resolved=await delegate({model,baseUrl:'https://descriptor.invalid/v1',key:'',contextWindow:descriptor.contextWindow,maxTokens:descriptor.maxTokens,vision:descriptor.vision,reasoningEffort:'default'},this.#ctx).resolveModel(provider,model);return {...resolved,name:model,reasoning:{defaultEffort:descriptor.primary.reasoningEffort,efforts:nativeEfforts.map(value=>({...value}))}};}
  async *stream(options){
    let permit;try{permit=this.#vault.authorize(options);}catch{throw new LlmError('此会话没有本次实战的模型授权，请回Web续做。','MISSING_CREDENTIAL');}
    // The official compactor deliberately sends only its last answered model,
    // without a reasoning effort. The coordinator supplies this session's
    // authorized live Native selection for that auxiliary call only.
    const selected=options.purpose==='compaction'?permit.compactionSelection:undefined,routingOptions=selected?{...options,model:selected.model,reasoningEffort:selected.reasoningEffort}:options;
    const route=selectModelRoute(permit.config,routingOptions),inner=delegate({...permit.config,...route.profile},this.#ctx),secret=permit.config.key;
    try{const observation=this.#onRoute?.(routeDiagnostic(permit,options,route));if(observation&&typeof observation.then==='function')Promise.resolve(observation).catch(()=>{});}catch{}
    const scrub=value=>{if(typeof value==='string')return secret?value.split(secret).join('[凭据已隐藏]'):value;if(Array.isArray(value))return value.map(scrub);if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,scrub(v)]));return value;};
    try{for await(const chunk of inner.stream(remoteRequestOptions(options,route))){this.#vault.authorize(options);const safe=scrub(chunk);if(safe.type==='usage'){delete safe.usage.cost;delete safe.usage.totalCost;delete safe.usage.price;}if(safe.type==='finish'&&safe.reason?.kind==='error'&&['INVALID_REQUEST','UNSUPPORTED_REASONING_EFFORT'].includes(safe.reason.failure?.code)&&route.profile.reasoningEffort!=='default')safe.reason.failure.message=reasoningRejection;else if(safe.type==='finish'&&safe.reason?.kind==='error'&&safe.reason.failure?.code==='INVALID_REQUEST'&&JSON.stringify(options.messages).includes('"image"'))safe.reason.failure.message='当前Web模型未能接受截图请求。已有源码和DOM检查仍保留；视觉尚未验证，请用支持图像的模型在Web重新授权。';yield safe;}}
    catch(error){
      // The Host recovers this structured failure by recording image/offload
      // and retrying. Rebuilding it with only its code loses offloadImages and
      // turns an ordinary history-budget recovery into a failed teaching turn.
      if(error instanceof LlmError&&(error.failure?.code==='MISSING_CREDENTIAL'||error.failure?.code===IMAGE_OFFLOAD_REQUIRED_CODE))throw error;if(error instanceof LlmError)throw new LlmError(['INVALID_REQUEST','UNSUPPORTED_REASONING_EFFORT'].includes(error.failure.code)&&route.profile.reasoningEffort!=='default'?reasoningRejection:error.failure.code==='UNSUPPORTED_CONTENT'?'截图未能送入当前模型，视觉仍未验证；已有源码与DOM检查保留。请检查Web模型的图像能力。':'模型请求未完成（'+error.failure.code+'）。已有文件保留，请在Web检查模型服务或本次授权。',error.failure.code);throw new LlmError('模型请求未完成。已有文件保留，请检查Web授权或模型服务状态。','AUTH');}
  }
}
