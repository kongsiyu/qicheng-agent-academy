import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';

const source=await fs.readFile(new URL('../harness/plugin/client.js',import.meta.url),'utf8');
const settle=()=>new Promise(resolve=>setImmediate(resolve));
const validRun=(extra={})=>({id:'run-A',sessionId:'session-A',title:'Explicit course fixture',navigationId:'nav-A',ready:true,status:'needs_input',selectedModel:'gpt-6-luna',primaryModel:'gpt-6-luna',modelCanChange:true,models:[{model:'gpt-6-luna',reasoningEffort:'high'},{model:'gpt-6.1-terra',reasoningEffort:'high'},{model:'qwen-vision-pro',reasoningEffort:'medium'}],...extra});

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

test('the plugin leaves model and thinking selection to the existing Native menu without a second composer control',async()=>{
  const run=validRun(),f=await clientFixture({mode:'local',connected:true,runs:[run]});
  assert.deepEqual([...f.slots.keys()],['settings.section'],'no composer.dock, model-picker or reasoning-picker override is registered');assert.deepEqual(f.opened,['session-A']);
  const settings=f.render('settings.section'),nodes=descendants(settings),text=JSON.stringify(settings);assert.equal(nodes.some(node=>node.tag==='select'),false);assert.equal(nodes.some(node=>Object.hasOwn(node.props,'data-academy-model-controls')),false);assert.equal(nodes.some(node=>Object.hasOwn(node.props,'data-academy-reasoning')),false);
  assert.ok(text.includes('会话输入框的模型菜单中选择模型和思考级别'));assert.ok(text.includes('本项实战：gpt-6-luna · 思考高'));assert.equal(text.includes('Auto'),false);assert.equal(text.includes('操作／看图'),false);assert.equal(f.calls.some(call=>call.options.method==='POST'),false,'rendering and polling do not create an alternative selection request');
});

test('read-only settings follow the actual selected Native model and its independent reasoning profile',async()=>{
  const run=validRun(),f=await clientFixture({mode:'local',connected:true,runs:[run]});
  const summary=()=>descendants(f.render('settings.section')).find(node=>node.props['data-academy-model-summary']==='session-A');
  assert.ok(JSON.stringify(summary()).includes('gpt-6-luna · 思考高'));
  await f.update({...f.state,runs:[{...run,selectedModel:'qwen-vision-pro'}]});assert.ok(JSON.stringify(summary()).includes('qwen-vision-pro · 思考中'));assert.equal(JSON.stringify(summary()).includes('gpt-6-luna'),false,'the former main model is not shown as the current execution model');
  await f.update({...f.state,runs:[{...run,selectedModel:'gpt-6.1-terra',selectedReasoningEffort:'low'}]});assert.ok(JSON.stringify(summary()).includes('gpt-6.1-terra · 思考低'),'Native temporary effort takes precedence over the Web high default');
  await f.update({...f.state,runs:[{...run,selectedModel:'gpt-6.1-terra',selectedReasoningEffort:'default'}]});assert.ok(JSON.stringify(summary()).includes('gpt-6.1-terra · 思考服务商默认'));assert.equal(f.calls.some(call=>call.options.method==='POST'),false);assert.deepEqual(f.opened,['session-A'],'routine updates never open another session or discard its history');
});

test('unavailable or expired runs do not expose stale model summaries and settings preserve ordinary session navigation',async()=>{
  const run=validRun(),f=await clientFixture({mode:'local',connected:true,runs:[{...run,ready:false}]});
  let tree=f.render('settings.section');assert.equal(descendants(tree).some(node=>Object.hasOwn(node.props,'data-academy-model-summary')),false);assert.equal(JSON.stringify(tree).includes('gpt-6-luna'),false);assert.deepEqual(f.opened,[]);
  const open=descendants(tree).find(node=>node.tag==='button'&&node.children.includes('打开这项实战'));assert.ok(open);open.props.onClick();assert.deepEqual(f.opened,['session-A'],'opening a preserved session does not grant a model or send a message');
  await f.update({...f.state,runs:[]});tree=f.render('settings.section');assert.equal(JSON.stringify(tree).includes('gpt-6.1-terra'),false);assert.equal(f.calls.some(call=>call.options.method==='POST'),false);
});
