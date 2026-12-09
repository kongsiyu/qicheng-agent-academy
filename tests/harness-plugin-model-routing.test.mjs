import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {RunVault} from '../harness/plugin/core/vault.mjs';
import {describeModelConfig,selectModelRoute,remoteRequestOptions,routeDiagnostic} from '../harness/plugin/core/model-routing.mjs';

const profiles=[{model:'gpt-6-luna',contextWindow:524288,maxTokens:16384,reasoningEffort:'high'},{model:'gpt-6.1-terra',contextWindow:262144,maxTokens:8192,reasoningEffort:'low'},{model:'gpt-6.2-terra',contextWindow:1048576,maxTokens:12288,reasoningEffort:'medium'}];
const config={...profiles[0],models:profiles};
const user=text=>({role:'user',source:{kind:'user'},content:[{type:'text',text}]}),context=kind=>({role:'user',source:{kind},content:[{type:'text',text:'runtime snapshot'}]});
const group=(names,id='group')=>[{role:'assistant',source:{kind:'model',provider:'qicheng-academy',model:'gpt-6-luna'},content:names.map((name,index)=>({type:'tool-call',id:id+'-'+index,name,arguments:'{}'}))},...names.map((_name,index)=>({role:'tool',source:{kind:'tool',callId:id+'-'+index},toolCallId:id+'-'+index,content:[{type:'text',text:'actual tool result fixture'}]}))];

test('one to eight selectable profiles share conservative logical budgets while primary and selected metadata stay distinct',()=>{
 const value=describeModelConfig(config);assert.equal(value.contextWindow,262144);assert.equal(value.maxTokens,8192);assert.equal(value.primary.model,'gpt-6-luna');assert.equal(value.primary.contextWindow,524288);assert.equal(value.models[2].contextWindow,1048576);assert.equal(value.selectedModel,'gpt-6-luna');assert.equal(value.vision,true);assert.equal('routingMode' in value,false);
 const defaults=describeModelConfig({model:'gpt-6-luna'});assert.equal(defaults.models.length,1);assert.equal(defaults.primary.reasoningEffort,'high');assert.equal(defaults.primary.contextWindow,262144);assert.equal(defaults.primary.maxTokens,8192);
});
test('invalid budgets, duplicate models, unavailable primary or selection and ambiguous primary profile parameters reject',()=>{
 for(const bad of [{...config,contextWindow:32768},{...config,maxTokens:32769},{...config,vision:'yes'},{...config,models:[]},{...config,models:Array(9).fill(profiles[0])},{...config,models:[profiles[0],profiles[0]]},{...config,models:[profiles[1]]},{...config,selectedModel:'not-authorized'},{...config,models:[profiles[0],{...profiles[1],contextWindow:65536}]},{...config,reasoningEffort:'low'}])assert.throws(()=>describeModelConfig(bad));
});
test('image capability remains explicit and all models in a shared image history must support the same modality',()=>{
 for(const model of ['gpt-6-luna','gpt-6-terra','gpt-6.1-luna','gpt-6.1-terra','gpt-6.2-luna','gpt-6.2-terra'])assert.equal(describeModelConfig({model}).vision,true);
 assert.equal(describeModelConfig({model:'unknown-custom'}).vision,false);assert.equal(describeModelConfig({model:'gpt-6-luna',vision:false}).vision,false);assert.equal(describeModelConfig({model:'custom',vision:true}).vision,true);
 assert.throws(()=>describeModelConfig({model:'gpt-6-luna',models:[{model:'gpt-6-luna'},{model:'text-only'}]}),/图片历史/);assert.equal(describeModelConfig({model:'text-a',models:[{model:'text-a'},{model:'text-b'}]}).vision,false);
});
test('Native model selection wins over stored selection for browser, visual, file, user, runtime and compaction steps',()=>{
 for(const selectedModel of profiles.map(value=>value.model))for(const purpose of ['conversation','compaction'])for(const name of ['mcp__playwright-mcp__browser_navigate','mcp__playwright-mcp__browser_take_screenshot','read_image','academy_annotate_room','read','write','bash']){
  const route=selectModelRoute({...config,selectedModel:profiles[2].model},{model:selectedModel,purpose,messages:[user('continue'),...group([name]),context('runtime-context'),context('compact-checkpoint')]});assert.equal(route.profile.model,selectedModel,name+' '+purpose);assert.equal(route.selectedModel,selectedModel);assert.equal(route.role,selectedModel===config.model?'primary':'selected');assert.equal(route.reason,selectedModel===config.model?'primary-model':'selected-model');
 }
 const history=[user('look'),...group(['read_image']),user('explain')];assert.equal(selectModelRoute({...config,selectedModel:profiles[2].model},{messages:history}).profile.model,profiles[2].model);
});
test('legacy single and dual authorizations still decode into available profiles but old Auto or manual labels do not select a model',()=>{
 const legacy={model:'gpt-6-luna',executionModel:{model:'gpt-6.1-terra'}};for(const routingMode of ['auto','mentor','execution']){const value=describeModelConfig({...legacy,routingMode});assert.equal(value.models.length,2);for(const purpose of ['conversation','compaction'])assert.equal(selectModelRoute({...legacy,routingMode},{purpose,messages:[user('look'),...group(['read_image'])]}).profile.model,'gpt-6-luna');}
 assert.equal(selectModelRoute({model:'only-one'},{messages:group(['read_image'])}).profile.model,'only-one');
});
test('Native effort wins over model defaults for every purpose and explicit provider default omits the wire field',()=>{
 const settings={...config,selectedModel:profiles[1].model},input={model:profiles[2].model,messages:[user('look'),...group(['read_image'])]};
 for(const purpose of ['conversation','compaction']){
  assert.equal(remoteRequestOptions({...input,purpose},selectModelRoute(settings,{...input,purpose})).reasoningEffort,'medium');
  for(const reasoningEffort of ['low','medium','high']){const selected={...input,purpose,reasoningEffort};assert.equal(remoteRequestOptions(selected,selectModelRoute(settings,selected)).reasoningEffort,reasoningEffort);assert.equal(selected.reasoningEffort,reasoningEffort);}
  const selected={...input,purpose,reasoningEffort:'default'},remote=remoteRequestOptions(selected,selectModelRoute(settings,selected));assert.equal(Object.hasOwn(remote,'reasoningEffort'),false);assert.equal(selected.reasoningEffort,'default');
 }
 assert.throws(()=>selectModelRoute(settings,{...input,reasoningEffort:'max'}),/思考级别/);
});
test('remote requests retain Native model, messages, tools and session without mutating input or exposing secrets',()=>{
 const input={provider:'qicheng-academy',model:'gpt-6.2-terra',sessionId:'session-1',messages:[user('look'),...group(['read_image'])],tools:[{name:'read_image'}],maxTokens:20000},route=selectModelRoute({...config,selectedModel:profiles[0].model},input),remote=remoteRequestOptions(input,route);assert.equal(remote.model,'gpt-6.2-terra');assert.equal(remote.maxTokens,12288);assert.equal(remote.messages,input.messages);assert.equal(remote.tools,input.tools);assert.equal(remote.sessionId,input.sessionId);assert.equal(input.model,'gpt-6.2-terra');assert.equal(input.maxTokens,20000);
 const diagnostic=routeDiagnostic({runId:'run-1',config:{...config,key:'PRIVATE_FIXTURE_ONLY',baseUrl:'https://private-model.invalid'}},input,route);assert.equal(diagnostic.primaryModel,'gpt-6-luna');assert.equal(diagnostic.selectedModel,'gpt-6.2-terra');assert.equal(diagnostic.reasoningEffort,'medium');assert.equal('routingMode' in diagnostic,false);assert.equal(JSON.stringify(diagnostic).includes('PRIVATE_FIXTURE'),false);assert.equal(JSON.stringify(diagnostic).includes('private-model'),false);
});

test('vault catalogs all actual models and authorizes only those granted to the exact session',()=>{
 const vault=new RunVault(),course={id:'course-fixture',version:'v1',instruction:'EXPLICIT_TEACHING_FIXTURE',instructionHash:'fixture-hash',modelPurposes:['conversation','compaction']},metadata=id=>({runId:id,courseId:course.id,courseVersion:course.version,expiresAt:new Date(Date.now()+60000).toISOString()}),first={...structuredClone(config),key:'PRIVATE_FIXTURE_ONLY',baseUrl:'https://private.invalid/v1'};
 vault.grant('run-1','session-1',first,metadata('run-1'),course);first.models[2].contextWindow=2097152;
 for(const profile of profiles){const descriptor=vault.modelConfig(profile.model);assert.equal(descriptor.model,profile.model);assert.equal(descriptor.reasoningEffort,profile.reasoningEffort);assert.equal(descriptor.contextWindow,262144);assert.equal(descriptor.maxTokens,8192);assert.equal(descriptor.vision,true);assert.equal('models' in descriptor,false);assert.equal(JSON.stringify(descriptor).includes('PRIVATE_FIXTURE'),false);}assert.deepEqual(vault.models(),profiles.map(value=>value.model));
 const input={provider:'qicheng-academy',model:config.model,sessionId:'session-1',messages:[{role:'system',content:course.instruction+' '+course.instructionHash}]},permit=vault.authorize(input);assert.equal(permit.config.models[2].contextWindow,1048576,'grant snapshots detach nested model lists');permit.config.models[2].model='mutated-return';assert.equal(vault.authorize(input).config.models[2].model,'gpt-6.2-terra');
 for(const {model} of profiles)assert.equal(vault.authorize({...input,model}).config.selectedModel,model);assert.throws(()=>vault.authorize({...input,model:'not-configured'}));assert.throws(()=>vault.authorize({...input,sessionId:'session-other'}));assert.throws(()=>vault.authorize({...input,purpose:'session-title'}));assert.throws(()=>vault.authorize({...input,messages:[]}));
 const second={model:'gpt-6-terra',models:[{model:'gpt-6-terra',contextWindow:262144,maxTokens:4096}],key:'ANOTHER_PRIVATE_FIXTURE',baseUrl:'https://another.invalid/v1'};vault.grant('run-2','session-2',second,metadata('run-2'),course);assert.throws(()=>vault.authorize({...input,model:second.model}));assert.throws(()=>vault.authorize({...input,sessionId:'session-2'}));vault.revoke('run-1');assert.throws(()=>vault.authorize(input));assert.deepEqual(vault.models(),[second.model]);vault.clear();
});

// Replace external SDK imports with explicit protocol doubles while retaining
// the production adapter class and routing helpers. This verifies forwarding
// and authorization ordering without a provider request or installed Host.
async function adapterFixture({failure,onRouteThrows=false,settings={},compactionSelection}={}){
  class LlmAdapter{}
  class LlmError extends Error{constructor(message,code,options={}){super(message);this.code=code;this.failure={message,code,...options};}}
  const calls=[],authorizations=[],routes=[],resolved=[];let active=true;
  class PiAiAdapter{constructor(options){this.options=options;}async resolveModel(provider,model){const profile=this.options.profiles().get(provider),descriptor=profile.piProvider.models[0];resolved.push(descriptor);return {provider,id:model,inputModalities:descriptor.input,context:{contextWindow:descriptor.contextWindow},defaultMaxTokens:descriptor.maxTokens};}async *stream(options){calls.push({options,profile:this.options.profiles().get('qicheng-academy')});if(failure)throw typeof failure==='function'?failure(LlmError):failure;yield {type:'usage',usage:{inputTokens:1,outputTokens:1,cost:1,totalCost:1,price:1}};yield {type:'finish',reason:{kind:'stop'}};}}
  const deps={LlmAdapter,LlmError,IMAGE_OFFLOAD_REQUIRED_CODE:'IMAGE_OFFLOAD_REQUIRED',resolveRetryPolicy:()=>({}),resolveImageAttachmentAccess:()=>undefined,PiAiAdapter,createProvider:value=>value,completions:{},describeModelConfig,selectModelRoute,remoteRequestOptions,routeDiagnostic};
  const original=await fs.readFile(new URL('../harness/plugin/official-adapter.mjs',import.meta.url),'utf8'),source=original.replace(/^import .+;\n/gm,'').replace(/^export /gm,'');
  const Adapter=Function('deps','const {'+Object.keys(deps).join(',')+'}=deps;\n'+source+'\nreturn AcademyAdapter;')(deps);
  const configured={...config,...settings},described=describeModelConfig(configured),authorized={...configured,baseUrl:'https://private-model.invalid/v1',key:'PRIVATE_FIXTURE_ONLY'};
  const vault={models:()=>active?described.models.map(value=>value.model):[],modelConfig:id=>{const selected=described.models.find(value=>value.model===id);return selected?{...selected,contextWindow:described.contextWindow,maxTokens:described.maxTokens}:undefined;},authorize(options){authorizations.push(options);if(!active||!described.models.some(value=>value.model===options.model)||options.sessionId!=='session-1')throw Error('blocked');return {runId:'run-1',config:{...authorized,selectedModel:options.model},metadata:{},compactionSelection};}};
  const adapter=new Adapter(vault,{get:()=>undefined},{onRoute:event=>{routes.push(event);if(onRouteThrows)throw Error('explicit observer failure');}});
  return {adapter,calls,authorizations,routes,resolved,LlmError,revoke:()=>{active=false;}};
}
const options=messages=>({provider:'qicheng-academy',model:'gpt-6-luna',sessionId:'session-1',messages,maxTokens:8192,tools:[{name:'read_image'}]});
test('production adapter forwards actual Native selection and reauthorizes the unchanged request at every chunk',async()=>{
 const f=await adapterFixture({settings:{selectedModel:'gpt-6-luna'}}),input={...options([user('look'),...group(['read_image'])]),model:'gpt-6.2-terra'},chunks=[];for await(const chunk of f.adapter.stream(input))chunks.push(chunk);assert.equal(f.calls.length,1);assert.equal(f.calls[0].options.model,'gpt-6.2-terra');assert.equal(f.calls[0].profile.piProvider.models[0].contextWindow,1048576);assert.equal(f.calls[0].profile.configuredMaxTokens.get('gpt-6.2-terra'),12288);assert.ok(f.authorizations.length>=3);assert.ok(f.authorizations.every(value=>value===input&&value.model==='gpt-6.2-terra'));assert.equal(f.routes[0].role,'selected');assert.equal(JSON.stringify(f.routes).includes('PRIVATE_FIXTURE'),false);assert.equal('cost' in chunks[0].usage,false);
 await assert.rejects(async()=>{for await(const _chunk of f.adapter.stream({...input,model:'not-configured'})){}},error=>error.failure.code==='MISSING_CREDENTIAL');await assert.rejects(async()=>{for await(const _chunk of f.adapter.stream({...input,sessionId:'another-session'})){}},error=>error.failure.code==='MISSING_CREDENTIAL');assert.equal(f.calls.length,1);
 f.revoke();await assert.rejects(async()=>{for await(const _chunk of f.adapter.stream(input)){}},error=>error.failure.code==='MISSING_CREDENTIAL');assert.equal(f.calls.length,1);
});
test('production Native catalogue exposes real model names, four effort choices and conservative shared-history budgets',async()=>{
 const f=await adapterFixture(),input={...options(group(['read_image'])),model:'gpt-6.1-terra',reasoningEffort:'high',purpose:'compaction'};for await(const _chunk of f.adapter.stream(input)){}assert.equal(f.calls[0].options.model,'gpt-6.1-terra');assert.equal(f.calls[0].options.reasoningEffort,'high');assert.equal(f.calls[0].profile.piProvider.models[0].contextWindow,262144);
 assert.deepEqual((await f.adapter.listModels()).map(value=>({id:value.id,name:value.name})),profiles.map(value=>({id:value.model,name:value.model})));
 for(const profile of profiles){const descriptor=await f.adapter.resolveModel('qicheng-academy',profile.model);assert.equal(descriptor.name,profile.model);assert.equal(descriptor.context.contextWindow,262144);assert.equal(descriptor.defaultMaxTokens,8192);assert.deepEqual(descriptor.reasoning.efforts.map(value=>value.id),['default','low','medium','high']);assert.equal(descriptor.reasoning.defaultEffort,profile.reasoningEffort);}
 await assert.rejects(()=>f.adapter.resolveModel('qicheng-academy','not-configured'),error=>error.failure.code==='MISSING_CREDENTIAL');await assert.rejects(()=>f.adapter.resolveModel('other-provider',profiles[0].model),error=>error.failure.code==='MISSING_CREDENTIAL');
});
test('official compaction inherits the live authorized Native model and effort while rechecking its original scoped request',async()=>{
 for(const reasoningEffort of ['low','default']){
  const f=await adapterFixture({compactionSelection:{model:'gpt-6.1-terra',reasoningEffort}}),input={...options(group(['read_image'])),purpose:'compaction'};
  for await(const _chunk of f.adapter.stream(input)){}
  assert.equal(f.calls.length,1);assert.equal(f.calls[0].options.model,'gpt-6.1-terra');assert.equal(f.calls[0].options.reasoningEffort,reasoningEffort==='default'?undefined:reasoningEffort);assert.equal(f.calls[0].profile.piProvider.models[0].reasoning,reasoningEffort!=='default');assert.equal(input.model,'gpt-6-luna');assert.equal(Object.hasOwn(input,'reasoningEffort'),false);assert.ok(f.authorizations.length>=3);assert.ok(f.authorizations.every(value=>value===input&&value.model==='gpt-6-luna'&&value.purpose==='compaction'));
 }
 const f=await adapterFixture({compactionSelection:{model:'not-authorized',reasoningEffort:'max'}}),input={...options([user('continue')]),model:'gpt-6.2-terra',reasoningEffort:'low'};
 for await(const _chunk of f.adapter.stream(input)){}assert.equal(f.calls[0].options.model,'gpt-6.2-terra');assert.equal(f.calls[0].options.reasoningEffort,'low','conversation must never consume the compaction-only selection');
});
test('production delegate uses explicit Native effort and translates provider default before invoking PiAiAdapter',async()=>{
 const f=await adapterFixture(),input={...options([user('look'),...group(['read_image'])]),model:'gpt-6.2-terra',reasoningEffort:'low'};for await(const _chunk of f.adapter.stream(input)){}
 const selected=f.calls[0];assert.equal(selected.options.reasoningEffort,'low');assert.equal(selected.profile.piProvider.models[0].reasoning,true);assert.equal(selected.profile.piProvider.models[0].compat.supportsReasoningEffort,true);assert.equal(selected.profile.piProvider.models[0].compat.thinkingFormat,'openai');assert.deepEqual(selected.profile.piProvider.models[0].thinkingLevelMap,{off:null,minimal:null,low:'low',medium:'medium',high:'high',xhigh:null,max:null});
 await f.adapter.resolveModel('qicheng-academy','gpt-6-luna');assert.equal(f.resolved[0].reasoning,false);
 const providerDefault=await adapterFixture();for await(const _chunk of providerDefault.adapter.stream({...options(group(['read_image'])),model:'gpt-6.1-terra',reasoningEffort:'default'})){}assert.equal(Object.hasOwn(providerDefault.calls[0].options,'reasoningEffort'),false);assert.equal(providerDefault.calls[0].profile.piProvider.models[0].reasoning,false);
 const defaults=profiles.map(value=>value.model==='gpt-6.1-terra'?{...value,reasoningEffort:'default'}:value),webDefault=await adapterFixture({settings:{models:defaults}});for await(const _chunk of webDefault.adapter.stream({...options(group(['read_image'])),model:'gpt-6.1-terra'})){}assert.equal(Object.hasOwn(webDefault.calls[0].options,'reasoningEffort'),false);assert.equal(webDefault.calls[0].profile.piProvider.models[0].reasoning,false);
});
test('unsupported effort is visible and never silently retried or downgraded',async()=>{
 const f=await adapterFixture({failure:ErrorType=>new ErrorType('server does not accept reasoning_effort','UNSUPPORTED_REASONING_EFFORT')});await assert.rejects(async()=>{for await(const _chunk of f.adapter.stream(options([user('hello')]))){}},error=>error.failure.code==='UNSUPPORTED_REASONING_EFFORT'&&error.message.includes('服务商默认')&&error.message.includes('不会自动降档'));assert.equal(f.calls.length,1);assert.equal(f.calls[0].options.reasoningEffort,'high');
});
test('route observation cannot interrupt execution and structured Host image recovery metadata stays intact',async()=>{
  const observed=await adapterFixture({onRouteThrows:true});for await(const _chunk of observed.adapter.stream(options(group(['read_image'])))){}assert.equal(observed.calls.length,1);
  let recovery;const f=await adapterFixture({failure:ErrorType=>(recovery=new ErrorType('route budget exceeded','IMAGE_OFFLOAD_REQUIRED',{offloadImages:2}))});await assert.rejects(async()=>{for await(const _chunk of f.adapter.stream(options(group(['read_image'])))){}},error=>error===recovery&&error.failure.offloadImages===2);
});
