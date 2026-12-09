import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {describeModelConfig,selectModelRoute,remoteRequestOptions,routeDiagnostic} from '../harness/plugin/core/model-routing.mjs';

const config={model:'gpt-6-luna',contextWindow:524288,maxTokens:16384,executionModel:{model:'gpt-6.1-terra',contextWindow:262144,maxTokens:8192,vision:true}};
const user=text=>({role:'user',source:{kind:'user'},content:[{type:'text',text}]}),context=kind=>({role:'user',source:{kind},content:[{type:'text',text:'runtime snapshot'}]});
const group=(names,id='group')=>[{role:'assistant',source:{kind:'model',provider:'qicheng-academy',model:'gpt-6-luna'},content:names.map((name,index)=>({type:'tool-call',id:id+'-'+index,name,arguments:'{}'}))},...names.map((_name,index)=>({role:'tool',source:{kind:'tool',callId:id+'-'+index},toolCallId:id+'-'+index,content:[{type:'text',text:'actual tool result fixture'}]}))];

test('logical model budgets use the smaller configured route, while each remote descriptor remains distinct',()=>{
  const value=describeModelConfig(config);assert.equal(value.contextWindow,262144);assert.equal(value.maxTokens,8192);assert.equal(value.mentor.contextWindow,524288);assert.equal(value.mentor.maxTokens,16384);assert.equal(value.execution.contextWindow,262144);assert.equal(value.execution.maxTokens,8192);assert.equal(value.vision,true);
  const defaults=describeModelConfig({model:'gpt-6-luna'});assert.equal(defaults.contextWindow,262144);assert.equal(defaults.maxTokens,8192);assert.equal(defaults.execution,null);
  assert.equal(defaults.mentor.reasoningEffort,'high');assert.equal(defaults.routingMode,'auto');assert.equal(value.execution.reasoningEffort,'high');
});
test('both route contexts must meet the explicit 256K minimum without inflating an invalid configured window',()=>{
  for(const bad of [{...config,contextWindow:32768},{...config,contextWindow:2097153},{...config,maxTokens:32769},{...config,maxTokens:100},{...config,vision:'yes'},{...config,executionModel:{model:'gpt-6.1-terra',contextWindow:65536}}])assert.throws(()=>describeModelConfig(bad));
});
test('image capability defaults name only known luna/terra routes and respects explicit false',()=>{
  for(const model of ['gpt-6-luna','gpt-6-terra','gpt-6.1-luna','gpt-6.1-terra','gpt-6.2-luna','gpt-6.2-terra'])assert.equal(describeModelConfig({model}).vision,true);
  assert.equal(describeModelConfig({model:'unverified-custom-model'}).vision,false);assert.equal(describeModelConfig({model:'gpt-6-luna',vision:false}).vision,false);assert.equal(describeModelConfig({model:'custom',vision:true}).vision,true);
});
test('a mixed text-only and image-capable pair is rejected before historical images can reach a text route',()=>{
 for(const profiles of [{model:'text-mentor',executionModel:{model:'gpt-6.1-terra'}},{model:'gpt-6-luna',executionModel:{model:'text-executor'}}])assert.throws(()=>describeModelConfig(profiles),/图片历史/);
 assert.equal(describeModelConfig({model:'text-mentor',executionModel:{model:'text-executor'}}).vision,false);
});
test('only a completed latest browser or visual tool group selects the execution route',()=>{
  for(const name of ['mcp__playwright-mcp__browser_navigate','mcp__playwright-mcp__browser_take_screenshot','read_image','academy_render_album','academy_annotate_room']){
    const route=selectModelRoute(config,{messages:[user('continue'),...group([name]),context('runtime-context')]});assert.equal(route.role,'execution',name);assert.equal(route.profile.model,'gpt-6.1-terra');
  }
  const pending=group(['read_image']).slice(0,1);assert.equal(selectModelRoute(config,{messages:[user('look'),...pending]}).role,'mentor');
});
test('runtime and compact-checkpoint role:user messages do not falsely become a new user turn',()=>{
  const route=selectModelRoute(config,{messages:[user('look'),...group(['read_image']),context('runtime-context'),context('compact-checkpoint'),{role:'developer',content:[]}]});assert.equal(route.role,'execution');
});
test('new user input and a subsequent nonvisual tool group return to mentor despite historical images',()=>{
  const history=[user('look'),...group(['read_image'],'first')];assert.equal(selectModelRoute(config,{messages:[...history,user('explain this briefly'),context('runtime-context')]}).reason,'new-user');
  for(const name of ['read','write','edit','bash','academy_export_album','academy_sync'])assert.equal(selectModelRoute(config,{messages:[...history,...group([name],'second')]}).role,'mentor',name);
  assert.equal(selectModelRoute(config,{messages:[...history,{role:'assistant',content:[{type:'text',text:'finished'}]}]}).role,'mentor');
});
test('mixed latest tools favor execution, compaction always favors mentor, single-model mode remains single',()=>{
  const messages=[user('look'),...group(['bash','mcp__playwright-mcp__browser_snapshot'])];assert.equal(selectModelRoute(config,{messages}).role,'execution');assert.equal(selectModelRoute(config,{messages,purpose:'compaction'}).profile.model,'gpt-6-luna');assert.equal(selectModelRoute({model:'custom-single'},{messages}).profile.model,'custom-single');
});
test('manual selection fixes conversation steps to the chosen authorized profile while compaction stays with mentor',()=>{
 const history=[user('look'),...group(['read_image'])],primary=selectModelRoute({...config,routingMode:'mentor'},{messages:history});assert.equal(primary.role,'mentor');assert.equal(primary.reason,'manual-mentor');assert.equal(primary.routingMode,'mentor');
 const operator=selectModelRoute({...config,routingMode:'execution'},{messages:[user('explain')]});assert.equal(operator.role,'execution');assert.equal(operator.profile.model,config.executionModel.model);assert.equal(operator.reason,'manual-execution');
 const compact=selectModelRoute({...config,routingMode:'execution'},{messages:history,purpose:'compaction'});assert.equal(compact.role,'mentor');assert.equal(compact.reason,'compaction');
 for(const invalid of [{...config,routingMode:'random'},{model:'only-one',routingMode:'execution'},{...config,reasoningEffort:'max'},{...config,executionModel:{...config.executionModel,reasoningEffort:'off'}}])assert.throws(()=>selectModelRoute(invalid));
});
test('each selected route applies its own thinking level and provider default removes unrelated Native effort',()=>{
 const settings={...config,reasoningEffort:'high',executionModel:{...config.executionModel,reasoningEffort:'low'}},input={messages:[user('look'),...group(['read_image'])],reasoningEffort:'max'};
 assert.equal(remoteRequestOptions(input,selectModelRoute(settings,input)).reasoningEffort,'low');assert.equal(input.reasoningEffort,'max');assert.equal(remoteRequestOptions({...input,purpose:'compaction'},selectModelRoute(settings,{...input,purpose:'compaction'})).reasoningEffort,'high');
 const defaultSettings={...settings,executionModel:{...settings.executionModel,reasoningEffort:'default'}},remote=remoteRequestOptions(input,selectModelRoute(defaultSettings,input));assert.equal(Object.hasOwn(remote,'reasoningEffort'),false);
});
test('remote options retain exact tool/message/session identities and route diagnostics exclude credentials and endpoint',()=>{
  const options={provider:'qicheng-academy',model:'gpt-6-luna',sessionId:'session-1',messages:[user('look'),...group(['read_image'])],tools:[{name:'read_image'}],maxTokens:12000},route=selectModelRoute(config,options),remote=remoteRequestOptions(options,route);assert.equal(remote.model,'gpt-6.1-terra');assert.equal(remote.maxTokens,8192);assert.equal(remote.messages,options.messages);assert.equal(remote.tools,options.tools);assert.equal(remote.sessionId,options.sessionId);assert.equal(options.model,'gpt-6-luna');assert.equal(options.maxTokens,12000);
  const diagnostic=routeDiagnostic({runId:'run-1',config:{...config,key:'PRIVATE_FIXTURE_ONLY',baseUrl:'https://private-model.invalid'}},options,route);assert.deepEqual(Object.keys(diagnostic).sort(),['contextWindow','imageInput','maxTokens','model','purpose','reason','reasoningEffort','role','routingMode','runId','sessionId'].sort());assert.equal(diagnostic.reasoningEffort,'high');assert.equal(diagnostic.routingMode,'auto');assert.equal(JSON.stringify(diagnostic).includes('PRIVATE_FIXTURE'),false);assert.equal(JSON.stringify(diagnostic).includes('private-model'),false);
});

// Replace external SDK imports with explicit protocol doubles while retaining
// the production adapter class and routing helpers. This verifies forwarding
// and authorization ordering without a provider request or installed Host.
async function adapterFixture({failure,onRouteThrows=false,settings={}}={}){
  class LlmAdapter{}
  class LlmError extends Error{constructor(message,code,options={}){super(message);this.code=code;this.failure={message,code,...options};}}
  const calls=[],authorizations=[],routes=[],resolved=[];let active=true;
  class PiAiAdapter{constructor(options){this.options=options;}async resolveModel(provider,model){const profile=this.options.profiles().get(provider),descriptor=profile.piProvider.models[0];resolved.push(descriptor);return {provider,id:model,inputModalities:descriptor.input,context:{contextWindow:descriptor.contextWindow},defaultMaxTokens:descriptor.maxTokens};}async *stream(options){calls.push({options,profile:this.options.profiles().get('qicheng-academy')});if(failure)throw typeof failure==='function'?failure(LlmError):failure;yield {type:'usage',usage:{inputTokens:1,outputTokens:1,cost:1,totalCost:1,price:1}};yield {type:'finish',reason:{kind:'stop'}};}}
  const deps={LlmAdapter,LlmError,IMAGE_OFFLOAD_REQUIRED_CODE:'IMAGE_OFFLOAD_REQUIRED',resolveRetryPolicy:()=>({}),resolveImageAttachmentAccess:()=>undefined,PiAiAdapter,createProvider:value=>value,completions:{},describeModelConfig,selectModelRoute,remoteRequestOptions,routeDiagnostic};
  const original=await fs.readFile(new URL('../harness/plugin/official-adapter.mjs',import.meta.url),'utf8'),source=original.replace(/^import .+;\n/gm,'').replace(/^export /gm,'');
  const Adapter=Function('deps','const {'+Object.keys(deps).join(',')+'}=deps;\n'+source+'\nreturn AcademyAdapter;')(deps);
  const configured={...config,...settings},authorized={...configured,baseUrl:'https://private-model.invalid/v1',key:'PRIVATE_FIXTURE_ONLY'};
  const vault={models:()=>['gpt-6-luna'],modelConfig:id=>id==='gpt-6-luna'?configured:undefined,authorize(options){authorizations.push(options);if(!active||options.model!=='gpt-6-luna'||options.sessionId!=='session-1')throw Error('blocked');return {runId:'run-1',config:authorized,metadata:{}};}};
  const adapter=new Adapter(vault,{get:()=>undefined},{onRoute:event=>{routes.push(event);if(onRouteThrows)throw Error('explicit observer failure');}});
  return {adapter,calls,authorizations,routes,resolved,LlmError,revoke:()=>{active=false;}};
}
const options=messages=>({provider:'qicheng-academy',model:'gpt-6-luna',sessionId:'session-1',messages,maxTokens:8192,tools:[{name:'read_image'}]});
test('production adapter authorizes only logical mentor identity before forwarding an execution step and every chunk',async()=>{
  const f=await adapterFixture(),input=options([user('look'),...group(['read_image'])]),chunks=[];for await(const chunk of f.adapter.stream(input))chunks.push(chunk);assert.equal(f.calls.length,1);assert.equal(f.calls[0].options.model,'gpt-6.1-terra');assert.equal(f.calls[0].profile.piProvider.models[0].contextWindow,262144);assert.equal(f.calls[0].profile.configuredMaxTokens.get('gpt-6.1-terra'),8192);assert.ok(f.authorizations.length>=3);assert.ok(f.authorizations.every(item=>item===input&&item.model==='gpt-6-luna'));assert.equal(f.routes[0].role,'execution');assert.equal(JSON.stringify(f.routes).includes('PRIVATE_FIXTURE'),false);assert.equal('cost' in chunks[0].usage,false);
  await assert.rejects(async()=>{for await(const _chunk of f.adapter.stream({...input,model:'gpt-6.1-terra'})){}},error=>error.failure.code==='MISSING_CREDENTIAL');assert.equal(f.calls.length,1,'execution id cannot borrow the shared route authorization');
});
test('production adapter fixes compaction to mentor and advertises logical minimum budgets',async()=>{
  const f=await adapterFixture(),input={...options(group(['read_image'])),purpose:'compaction'};for await(const _chunk of f.adapter.stream(input)){}assert.equal(f.calls[0].options.model,'gpt-6-luna');assert.equal(f.calls[0].profile.piProvider.models[0].contextWindow,524288);const descriptor=await f.adapter.resolveModel('qicheng-academy','gpt-6-luna');assert.equal(descriptor.context.contextWindow,262144);assert.equal(descriptor.defaultMaxTokens,8192);assert.deepEqual((await f.adapter.listModels()).map(m=>m.id),['gpt-6-luna']);
});
test('production delegate declares OpenAI effort support only for the actual selected route, while logical Native picker stays provider default',async()=>{
 const f=await adapterFixture({settings:{reasoningEffort:'high',executionModel:{...config.executionModel,reasoningEffort:'medium'}}}),input={...options([user('look'),...group(['read_image'])]),reasoningEffort:'low'};for await(const _chunk of f.adapter.stream(input)){}
 const selected=f.calls[0];assert.equal(selected.options.reasoningEffort,'medium');assert.equal(selected.profile.piProvider.models[0].reasoning,true);assert.equal(selected.profile.piProvider.models[0].compat.supportsReasoningEffort,true);assert.equal(selected.profile.piProvider.models[0].compat.thinkingFormat,'openai');assert.deepEqual(selected.profile.piProvider.models[0].thinkingLevelMap,{off:null,minimal:null,low:'low',medium:'medium',high:'high',xhigh:null,max:null});
 await f.adapter.resolveModel('qicheng-academy','gpt-6-luna');assert.equal(f.resolved[0].reasoning,false,'the logical model cannot offer a Native effort override disconnected from per-route settings');
 const providerDefault=await adapterFixture({settings:{reasoningEffort:'default',routingMode:'mentor'}});for await(const _chunk of providerDefault.adapter.stream({...options(group(['read_image'])),reasoningEffort:'high'})){}assert.equal(Object.hasOwn(providerDefault.calls[0].options,'reasoningEffort'),false);assert.equal(providerDefault.calls[0].profile.piProvider.models[0].reasoning,false);
});
test('unsupported effort is visible and never silently retried or downgraded',async()=>{
 const f=await adapterFixture({failure:ErrorType=>new ErrorType('server does not accept reasoning_effort','UNSUPPORTED_REASONING_EFFORT')});await assert.rejects(async()=>{for await(const _chunk of f.adapter.stream(options([user('hello')]))){}},error=>error.failure.code==='UNSUPPORTED_REASONING_EFFORT'&&error.message.includes('服务商默认')&&error.message.includes('不会自动降档'));assert.equal(f.calls.length,1);assert.equal(f.calls[0].options.reasoningEffort,'high');
});
test('route observation cannot interrupt execution and structured Host image recovery metadata stays intact',async()=>{
  const observed=await adapterFixture({onRouteThrows:true});for await(const _chunk of observed.adapter.stream(options(group(['read_image'])))){}assert.equal(observed.calls.length,1);
  let recovery;const f=await adapterFixture({failure:ErrorType=>(recovery=new ErrorType('route budget exceeded','IMAGE_OFFLOAD_REQUIRED',{offloadImages:2}))});await assert.rejects(async()=>{for await(const _chunk of f.adapter.stream(options(group(['read_image'])))){}},error=>error===recovery&&error.failure.offloadImages===2);
});
