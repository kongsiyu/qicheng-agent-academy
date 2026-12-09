import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';

const source=await fs.readFile(new URL('../harness/plugin/client.js',import.meta.url),'utf8');
const settle=()=>new Promise(resolve=>setImmediate(resolve));
const validRun=(extra={})=>({id:'run-A',sessionId:'session-A',title:'Explicit course fixture',navigationId:'nav-A',ready:true,status:'needs_input',routingMode:'auto',modeCanChange:true,modelProfiles:{mentor:{model:'gpt-6-luna',reasoningEffort:'high'},execution:{model:'gpt-6.1-terra',reasoningEffort:'high'}},...extra});

async function clientFixture(initial,{post}={}){
  let state=initial,plugin,activeHooks;const slots=new Map(),hooks=new Map(),calls=[],intervals=[],opened=[];
  const React={createElement:(tag,props,...children)=>({tag,props:props||{},children:children.flat()}),useSyncExternalStore:(_subscribe,getSnapshot)=>getSnapshot(),useState:initial=>{if(!activeHooks)throw Error('Missing fixture render scope');const key=activeHooks.key,index=activeHooks.index++;let values=hooks.get(key);if(!values){values=[];hooks.set(key,values);}if(!(index in values))values[index]=initial;return [values[index],next=>{values[index]=typeof next==='function'?next(values[index]):next;}];}};
  const fetch=async(url,options={})=>{calls.push({url,options,body:options.body?JSON.parse(options.body):null});if(options.method==='POST')return post?post(calls.at(-1),state):{ok:true,json:async()=>state};return {ok:true,json:async()=>state};};
  vm.runInNewContext(source,{window:{__ModuleLoader__:{load:entry=>{plugin=entry.factory(name=>{assert.equal(name,'react');return React;});}}},document:{baseURI:'http://127.0.0.1:3000/'},URL,fetch,setInterval:callback=>{intervals.push(callback);return 1;},clearInterval:()=>{}});
  plugin.apply({uiWorkspace:{openSession:sessionId=>opened.push(sessionId)},locale:{register:()=>{}},slots:{inject:(_name,callback)=>callback(),register:(slot,component)=>{slots.set(slot.name,{slot,component});}},effect:()=>{}});await settle();
  function expand(node,key='root'){
    if(!node||typeof node!=='object')return node;if(typeof node.tag==='function'){const previous=activeHooks;activeHooks={key:key+':'+(node.props.key??node.tag.name),index:0};let value;try{value=node.tag(node.props);}finally{activeHooks=previous;}return expand(value,key+':face');}
    return {...node,children:(node.children||[]).map((child,index)=>expand(child,key+':'+index))};
  }
  const render=(name,props={})=>expand(React.createElement(slots.get(name).component,props),name);
  return {calls,opened,slots,render,async update(next){state=next;await intervals[0]();},get state(){return state;},set state(next){state=next;}};
}
function descendants(tree){const result=[];function visit(node){if(!node||typeof node!=='object')return;result.push(node);for(const child of node.children||[])visit(child);}visit(tree);return result;}
const control=(tree,label)=>descendants(tree).find(node=>node.tag==='select'&&node.props['aria-label']===label);

test('Harness settings retain version and update guidance when the local bridge cannot start',async()=>{
  const state={mode:'local',connected:false,pluginVersion:'0.3.0',harnessVersion:'0.2.2-rc.5',error:'本机8830端口已被其它程序占用。',device:{},runs:[]};
  let plugin,settings;
  const React={createElement:(tag,props,...children)=>({tag,props:props||{},children}),useSyncExternalStore:(_subscribe,getSnapshot)=>getSnapshot(),useState:value=>[value,()=>{}]};
  const context={window:{__ModuleLoader__:{load:entry=>{plugin=entry.factory(name=>{assert.equal(name,'react');return React;});}}},document:{baseURI:'http://127.0.0.1:3000/'},URL,fetch:async()=>({ok:true,json:async()=>state}),setInterval:()=>1,clearInterval:()=>{}};
  vm.runInNewContext(source,context);
    plugin.apply({uiWorkspace:{openSession:()=>assert.fail('an unavailable bridge cannot open a course')},locale:{register:()=>{}},slots:{inject:(_name,callback)=>callback(),register:(slot,component)=>{if(slot.name==='settings.section')settings=component;}},effect:()=>{}});
  await new Promise(resolve=>setImmediate(resolve));
  const tree=settings(),nodes=[];
  const visit=node=>{if(!node||typeof node!=='object')return;nodes.push(node);for(const child of node.children||[])visit(child);};visit(tree);
  const text=JSON.stringify(tree);assert.ok(text.includes(state.error));assert.ok(text.includes('学院连接尚未启动'));assert.ok(text.includes('学院插件版本：0.3.0；适配 Harness：0.2.2-rc.5'));assert.ok(text.includes('完全退出 Harness，安装后重新打开'));
  const update=nodes.find(node=>node.tag==='a');assert.equal(update.props.href,'https://learn.weavcloud.com/downloads/#update');assert.equal(update.props.target,'_blank');assert.equal(update.props.rel,'noopener noreferrer');
});

test('authorized session composer controls default to Auto and send only the owned session routing choice',async()=>{
  const run=validRun(),base={mode:'local',connected:true,runs:[run]};
  const f=await clientFixture(base,{post:async call=>{assert.equal(call.options.credentials,'same-origin');assert.deepEqual(call.body,{action:'set-routing-mode',mode:'execution',sessionId:'session-A'});f.state={...base,runs:[{...run,routingMode:'execution'}]};return {ok:true,json:async()=>f.state};}});
  assert.equal(f.slots.get('conversation.composer.dock').slot.id,'qicheng-academy-models');assert.deepEqual(f.opened,['session-A']);
  const face=()=>f.render('conversation.composer.dock',{sessionId:'session-A'}),initial=face(),select=control(initial,'本次实战模型分工');assert.equal(select.props.value,'auto');assert.equal(select.props.disabled,false);assert.deepEqual(select.children.filter(Boolean).map(option=>option.props.value),['auto','mentor','execution']);
  assert.ok(JSON.stringify(initial).includes('gpt-6-luna'));assert.ok(JSON.stringify(initial).includes('gpt-6.1-terra'));assert.ok(JSON.stringify(initial).includes('思考：带教高 · 操作高'));
  select.props.onChange({target:{value:'execution'}});await settle();assert.equal(control(face(),'本次实战模型分工').props.value,'execution');assert.ok(JSON.stringify(face()).includes('仅影响本次实战的后续请求'));
  assert.equal(f.calls.filter(call=>call.options.method==='POST').length,1);assert.equal(JSON.stringify(f.calls.at(-1).body).includes('key'),false);
  const ordinary=f.render('conversation.composer.dock',{sessionId:'ordinary-session'});assert.equal(ordinary,null,'ordinary and unowned sessions get no Academy control or model names');
});

test('both reasoning selectors show the effective profile and update only the selected role on the current run',async()=>{
  const run=validRun(),base={mode:'local',connected:true,runs:[run]},posts=[];
  const f=await clientFixture(base,{post:async call=>{posts.push(call.body);const profile={...run.modelProfiles.execution,reasoningEffort:call.body.effort};f.state={...base,runs:[{...run,modelProfiles:{...run.modelProfiles,execution:profile}}]};return {ok:true,json:async()=>f.state};}});
  const face=()=>f.render('conversation.composer.dock',{sessionId:'session-A'}),execution=control(face(),'操作／看图模型思考级别');assert.equal(control(face(),'带教模型思考级别').props.value,'high');assert.equal(execution.props.value,'high');assert.deepEqual(execution.children.map(option=>option.props.value),['default','low','medium','high']);
  execution.props.onChange({target:{value:'medium'}});await settle();assert.deepEqual(posts,[{action:'set-reasoning-effort',role:'execution',effort:'medium',sessionId:'session-A'}]);assert.equal(control(face(),'操作／看图模型思考级别').props.value,'medium');assert.equal(control(face(),'带教模型思考级别').props.value,'high');
  assert.ok(JSON.stringify(face()).includes('更新网页授权会重新应用全站设置'));
});

test('running, expired, single-model and foreign sessions cannot gain a second model through the client controls',async()=>{
  const run=validRun(),f=await clientFixture({mode:'local',connected:true,runs:[run]});
  await f.update({...f.state,runs:[{...run,modeCanChange:false,status:'running'}]});const busy=f.render('conversation.composer.dock',{sessionId:'session-A'});for(const node of descendants(busy).filter(node=>node.tag==='select'))assert.equal(node.props.disabled,true);control(busy,'本次实战模型分工').props.onChange({target:{value:'execution'}});await settle();assert.equal(f.calls.filter(call=>call.options.method==='POST').length,0);
  await f.update({...f.state,runs:[{...run,modelProfiles:undefined,ready:false}]});assert.equal(f.render('conversation.composer.dock',{sessionId:'session-A'}),null,'expired authorization does not expose its previous models');
  await f.update({...f.state,runs:[{...run,modelProfiles:{mentor:run.modelProfiles.mentor,execution:null}}]});const single=f.render('conversation.composer.dock',{sessionId:'session-A'}),select=control(single,'本次实战模型分工');assert.deepEqual(select.children.filter(Boolean).map(option=>option.props.value),['auto','mentor']);assert.equal(control(single,'操作／看图模型思考级别'),undefined);select.props.onChange({target:{value:'execution'}});await settle();assert.equal(f.calls.filter(call=>call.options.method==='POST').length,0,'synthetic events cannot invent an execution profile');
  assert.equal(f.render('conversation.composer.dock',{sessionId:'foreign-session'}),null);
});

test('a pending change disables all controls and a rejected host change keeps the original selection',async()=>{
  const run=validRun(),base={mode:'local',connected:true,runs:[run]};let release;const gate=new Promise(resolve=>{release=resolve;});
  const f=await clientFixture(base,{post:async()=>{await gate;return {ok:false,json:async()=>({error:'本轮仍在执行，请停止后再切换。'})};}});
  const face=()=>f.render('conversation.composer.dock',{sessionId:'session-A'});control(face(),'本次实战模型分工').props.onChange({target:{value:'mentor'}});for(const node of descendants(face()).filter(node=>node.tag==='select'))assert.equal(node.props.disabled,true);release();await settle();assert.equal(control(face(),'本次实战模型分工').props.value,'auto');assert.ok(JSON.stringify(face()).includes('本轮仍在执行，请停止后再切换。'));assert.equal(control(face(),'本次实战模型分工').props.disabled,false);
  const settings=f.render('settings.section');assert.ok(control(settings,'本次实战模型分工'),'the same bounded control is also available on the existing Academy settings run card');
});
