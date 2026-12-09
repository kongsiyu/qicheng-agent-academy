import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';

const source=await fs.readFile(new URL('../harness/plugin/client.js',import.meta.url),'utf8');

test('Harness settings retain version and update guidance when the local bridge cannot start',async()=>{
  const state={mode:'local',connected:false,pluginVersion:'0.3.0',harnessVersion:'0.2.2-rc.5',error:'本机8830端口已被其它程序占用。',device:{},runs:[]};
  let plugin,settings;
  const React={createElement:(tag,props,...children)=>({tag,props:props||{},children}),useSyncExternalStore:(_subscribe,getSnapshot)=>getSnapshot(),useState:value=>[value,()=>{}]};
  const context={window:{__ModuleLoader__:{load:entry=>{plugin=entry.factory(name=>{assert.equal(name,'react');return React;});}}},document:{baseURI:'http://127.0.0.1:3000/'},URL,fetch:async()=>({ok:true,json:async()=>state}),setInterval:()=>1,clearInterval:()=>{}};
  vm.runInNewContext(source,context);
  plugin.apply({uiWorkspace:{openSession:()=>assert.fail('an unavailable bridge cannot open a course')},locale:{register:()=>{}},slots:{inject:(_name,callback)=>callback(),register:(_slot,component)=>{settings=component;}},effect:()=>{}});
  await new Promise(resolve=>setImmediate(resolve));
  const tree=settings(),nodes=[];
  const visit=node=>{if(!node||typeof node!=='object')return;nodes.push(node);for(const child of node.children||[])visit(child);};visit(tree);
  const text=JSON.stringify(tree);assert.ok(text.includes(state.error));assert.ok(text.includes('学院连接尚未启动'));assert.ok(text.includes('学院插件版本：0.3.0；适配 Harness：0.2.2-rc.5'));assert.ok(text.includes('完全退出 Harness，安装后重新打开'));
  const update=nodes.find(node=>node.tag==='a');assert.equal(update.props.href,'https://learn.weavcloud.com/downloads/#update');assert.equal(update.props.target,'_blank');assert.equal(update.props.rel,'noopener noreferrer');
});
