import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import {randomUUID} from 'node:crypto';

const source=await fs.readFile(new URL('../harness/plugin/client.js',import.meta.url),'utf8');
const settle=()=>new Promise(resolve=>setImmediate(resolve));
const validRun=(extra={})=>({id:'run-A',sessionId:'session-A',title:'Explicit course fixture',navigationId:'nav-A',ready:true,status:'needs_input',selectedModel:'gpt-6-luna',primaryModel:'gpt-6-luna',modelCanChange:true,models:[{model:'gpt-6-luna',reasoningEffort:'high'},{model:'gpt-6.1-terra',reasoningEffort:'high'},{model:'qwen-vision-pro',reasoningEffort:'medium'}],...extra});

async function clientFixture(initial,{post,confirm=()=>true}={}){
  let state=initial,plugin,activeHooks;const slots=new Map(),hooks=new Map(),calls=[],intervals=[],opened=[],confirmations=[],requestIds=[];
  const React={createElement:(tag,props,...children)=>({tag,props:props||{},children:children.flat()}),useSyncExternalStore:(_subscribe,getSnapshot)=>getSnapshot(),useState:initial=>{if(!activeHooks)throw Error('Missing fixture render scope');const key=activeHooks.key,index=activeHooks.index++;let values=hooks.get(key);if(!values){values=[];hooks.set(key,values);}if(!(index in values))values[index]=initial;return [values[index],next=>{values[index]=typeof next==='function'?next(values[index]):next;}];}};
  const fetch=async(url,options={})=>{calls.push({url,options,body:options.body?JSON.parse(options.body):null});if(options.method==='POST')return post?post(calls.at(-1),state):{ok:true,json:async()=>state};return {ok:true,json:async()=>state};};
  vm.runInNewContext(source,{window:{confirm:message=>{confirmations.push(message);return confirm(message);},__ModuleLoader__:{load:entry=>{plugin=entry.factory(name=>{assert.equal(name,'react');return React;});}}},crypto:{randomUUID:()=>{const value=randomUUID();requestIds.push(value);return value;}},document:{baseURI:'http://127.0.0.1:3000/'},URL,fetch,setInterval:callback=>{intervals.push(callback);return 1;},clearInterval:()=>{}});
  plugin.apply({uiWorkspace:{openSession:sessionId=>opened.push(sessionId)},locale:{register:()=>{}},slots:{inject:(_name,callback)=>callback(),register:(slot,component)=>{slots.set(slot.name,{slot,component});}},effect:()=>{}});await settle();
  function expand(node,key='root'){
    if(!node||typeof node!=='object')return node;if(typeof node.tag==='function'){const previous=activeHooks;activeHooks={key:key+':'+(node.props.key??node.tag.name),index:0};let value;try{value=node.tag(node.props);}finally{activeHooks=previous;}return expand(value,key+':face');}
    return {...node,children:(node.children||[]).map((child,index)=>expand(child,key+':'+index))};
  }
  const render=(name,props={})=>expand(React.createElement(slots.get(name).component,props),name);
  return {calls,opened,slots,render,confirmations,requestIds,async update(next){state=next;await intervals[0]();},get state(){return state;},set state(next){state=next;}};
}
function descendants(tree){const result=[];function visit(node){if(!node||typeof node!=='object')return;result.push(node);for(const child of node.children||[])visit(child);}visit(tree);return result;}
const updateStatus=(extra={})=>({state:'idle',installedVersion:'0.7.1',targetVersion:null,releaseId:null,busy:false,message:'点击检查学院插件更新。',restartAvailable:true,restartMessage:'',...extra});
const updateButton=(fixture,action)=>descendants(fixture.render('settings.section')).find(node=>node.props['data-academy-update-action']===action);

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

test('Native settings check for updates even when Web pairing and the local bridge are unavailable',async()=>{
  const initial={mode:'local',connected:false,paired:false,error:'本机8830端口被占用。',device:{},runs:[],update:updateStatus()};
  const f=await clientFixture(initial,{post:async call=>{assert.deepEqual(call.body,{action:'check-update'});assert.equal(call.url,'http://127.0.0.1:3000/api/qicheng-academy');assert.equal(call.options.credentials,'same-origin');f.state={...initial,update:updateStatus({state:'available',targetVersion:'0.7.2',releaseId:'a'.repeat(64),message:'发现新版，可以直接安装。'})};return {ok:true,json:async()=>f.state};}});
  const before=f.render('settings.section');assert.ok(JSON.stringify(before).includes(initial.error));assert.equal(updateButton(f,'check-update').props.disabled,false);assert.deepEqual(f.opened,[]);
  await updateButton(f,'check-update').props.onClick();assert.equal(f.calls.filter(call=>call.options.method==='POST').length,1);assert.equal(updateButton(f,'apply-update').props.disabled,false);assert.ok(JSON.stringify(f.render('settings.section')).includes('最新发布：0.7.2'));assert.equal(f.confirmations.length,0);assert.deepEqual(f.requestIds,[]);
});

test('a Native install uses only the checked release and one UUID, prevents duplicate clicks and follows polled progress',async()=>{
  let finish;const gate=new Promise(resolve=>{finish=resolve;}),initial={mode:'local',connected:false,paired:false,device:{},runs:[],update:updateStatus({state:'available',targetVersion:'0.7.2',releaseId:'b'.repeat(64)})};
  const f=await clientFixture(initial,{post:async call=>{assert.equal(call.body.action,'apply-update');assert.equal(call.body.releaseId,'b'.repeat(64));assert.deepEqual(Object.keys(call.body).sort(),['action','releaseId','requestId']);assert.match(call.body.requestId,/^[a-f0-9-]{36}$/);await gate;f.state={...initial,update:updateStatus({state:'downloading',targetVersion:'0.7.2',message:'正在下载并核对安装包。'})};return {ok:true,json:async()=>f.state};}});
  const install=updateButton(f,'apply-update'),pending=install.props.onClick();install.props.onClick();assert.equal(updateButton(f,'apply-update').props.disabled,true);assert.equal(updateButton(f,'check-update').props.disabled,true);assert.equal(f.calls.filter(call=>call.options.method==='POST').length,1);
  finish();await pending;assert.equal(f.requestIds.length,1);assert.equal(updateButton(f,'apply-update'),undefined);assert.equal(updateButton(f,'check-update').props.disabled,true);
  await f.update({...f.state,update:updateStatus({state:'installing',targetVersion:'0.7.2',message:'正在安装。'})});assert.ok(JSON.stringify(f.render('settings.section')).includes('正在安装。'));
  await f.update({...f.state,update:updateStatus({state:'restart_required',targetVersion:'0.7.2',message:'已安装，请重启完成更新。'})});assert.equal(updateButton(f,'restart').props.disabled,false);assert.equal(f.calls.filter(call=>call.options.method==='POST').length,1,'polling progress never repeats installation or starts a restart');
});

test('Native restart asks once and a task that becomes busy after confirmation returns useful help without another prompt',async()=>{
  let finish;const gate=new Promise(resolve=>{finish=resolve;}),initial={mode:'local',connected:false,paired:false,device:{},runs:[],update:updateStatus({state:'restart_required',targetVersion:'0.7.2',message:'已安装，请重启。'})};
  const f=await clientFixture(initial,{post:async call=>{assert.deepEqual(Object.keys(call.body).sort(),['action','requestId']);assert.equal(call.body.action,'restart');assert.match(call.body.requestId,/^[a-f0-9-]{36}$/);await gate;f.state={...initial,update:updateStatus({state:'restart_required',targetVersion:'0.7.2',busy:true,message:'新的任务正在执行，请等本轮结束后重启。'})};return {ok:true,json:async()=>f.state};}});
  const restart=updateButton(f,'restart'),pending=restart.props.onClick();restart.props.onClick();assert.equal(f.confirmations.length,1);assert.equal(f.calls.filter(call=>call.options.method==='POST').length,1);assert.equal(updateButton(f,'restart').props.disabled,true);
  finish();await pending;assert.equal(f.requestIds.length,1);assert.ok(JSON.stringify(f.render('settings.section')).includes('新的任务正在执行'));assert.equal(updateButton(f,'restart').props.disabled,true);assert.equal(f.confirmations.length,1);
  await f.update({...initial,update:updateStatus({state:'restarting',targetVersion:'0.7.2',message:'正在重启 Harness。'})});assert.ok(JSON.stringify(updateButton(f,'restart')).includes('正在重启…'));assert.equal(updateButton(f,'restart').props.disabled,true);assert.equal(f.confirmations.length,1,'status polling never reopens confirmation');
});

test('cancelled or unavailable Native restart keeps the client open and explains the manual restart path',async()=>{
  const initial={mode:'local',connected:false,paired:false,device:{},runs:[],update:updateStatus({state:'restart_required',message:'更新已安装。'})},f=await clientFixture(initial,{confirm:()=>false});
  await updateButton(f,'restart').props.onClick();assert.equal(f.confirmations.length,1);assert.equal(f.calls.some(call=>call.options.method==='POST'),false);assert.deepEqual(f.requestIds,[]);
  await f.update({...initial,update:updateStatus({state:'restart_required',restartAvailable:false,restartMessage:'这个版本请从菜单退出 Harness 后重新打开。'})});assert.equal(updateButton(f,'restart').props.disabled,true);await updateButton(f,'restart').props.onClick();assert.equal(f.confirmations.length,1);assert.equal(f.calls.some(call=>call.options.method==='POST'),false);assert.ok(JSON.stringify(f.render('settings.section')).includes('这个版本请从菜单退出 Harness 后重新打开。'));
});

test('a rejected Native update action exposes the backend guidance and enables an explicit retry',async()=>{
  const initial={mode:'local',connected:false,paired:false,device:{},runs:[],update:updateStatus()},f=await clientFixture(initial,{post:async()=>({ok:false,json:async()=>({error:'暂时无法读取发布信息，请稍后再点检查更新。'})})});
  await updateButton(f,'check-update').props.onClick();const error=descendants(f.render('settings.section')).find(node=>node.props['data-academy-update-error']);assert.ok(error);assert.ok(JSON.stringify(error).includes('请稍后再点检查更新'));assert.equal(updateButton(f,'check-update').props.disabled,false);assert.equal(f.calls.filter(call=>call.options.method==='POST').length,1);assert.equal(f.confirmations.length,0);
});
