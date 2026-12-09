const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const C=require('../workshop-project.js'),content=require('../workshop-content.js');
const source=fs.readFileSync(path.join(__dirname,'..','workshop-coach.js'),'utf8');
const reply={text:'先把你想表达的内容做出来。',artifacts:[],focus:'',courses:[]};
function boot(load){
 const scripts=[],calls=[];
 const sandbox={AcademyWorkshopProject:C,AcademyWorkshopContent:content,AcademyTutorCatalog:require('../tutor-catalog.js'),URL,setTimeout,clearTimeout,
  AcademyTutorProvider:{normalizeConfig:value=>value,testConnection:async()=>({model:'fixture'}),reply:async()=>{throw Error('old course API must not be used');}},
  document:{baseURI:'https://academy.test/learn/index.html',createElement:()=>({dataset:{},remove(){}}),head:{appendChild(script){scripts.push(script);queueMicrotask(()=>load(sandbox,script,calls));}}}};
 sandbox.globalThis=sandbox;vm.createContext(sandbox);vm.runInContext(source,sandbox);
 return {coach:sandbox.AcademyWorkshopCoach,scripts,calls,sandbox};
}
test('an old executed provider is repaired once and the configured request resumes without clearing state',async()=>{
 const runtime=boot((sandbox,script,calls)=>{sandbox.AcademyTutorProvider={requestJSON:async(config,input)=>{calls.push({config,input});return reply;}};script.onload();});
 const record=C.setChat(C.create(),{outbox:'我要做自己的阅读网站'}),before=JSON.stringify(record);
 const config={baseUrl:'https://model.test/v1',model:'configured-fixture',key:'fixture-key'};
 const results=await Promise.all([runtime.coach.reply(config,{record,message:record.chat.outbox}),runtime.coach.reply(config,{record,message:record.chat.outbox})]);
 assert.equal(runtime.scripts.length,1,'concurrent sends share the component reload');
 assert.equal(runtime.calls.length,2);assert.equal(results[0].text,reply.text);
 assert.equal(runtime.calls[0].config,config);assert.equal(JSON.stringify(record),before);
 const url=new URL(runtime.scripts[0].src);assert.equal(url.origin,'https://academy.test');assert.equal(url.pathname,'/learn/tutor-provider.js');assert.ok(url.searchParams.get('v'));
 assert.equal(runtime.scripts[0].src.includes('fixture-key'),false);
});
test('a component load failure reports the component problem and permits another update attempt',async()=>{
 const runtime=boot((_sandbox,script)=>script.onerror());
 const record=C.setChat(C.create(),{outbox:'这条消息还需要重试'});
 for(let attempt=0;attempt<2;attempt++)await assert.rejects(()=>runtime.coach.reply({}, {record,message:record.chat.outbox}),error=>{
  assert.equal(error.code,'dependency');assert.match(error.message,/对话组件/);assert.doesNotMatch(error.message,/配置|密钥/);return true;
 });
 assert.equal(runtime.scripts.length,2);assert.equal(record.chat.outbox,'这条消息还需要重试');
});
test('loading a stale component cannot pass readiness and a ready provider needs no reload',async()=>{
 const stale=boot((_sandbox,script)=>script.onload());await assert.rejects(()=>stale.coach.ensureProvider(),error=>error.code==='dependency');
 const ready=boot(()=>assert.fail('no component reload needed'));ready.sandbox.AcademyTutorProvider={requestJSON:async()=>reply};
 assert.equal((await ready.coach.reply({}, {record:C.create(),message:'你好'})).text,reply.text);assert.equal(ready.scripts.length,0);
});
test('HTML, recovery and offline cache request the same versioned workshop dependencies',()=>{
 const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8'),sw=fs.readFileSync(path.join(__dirname,'..','sw.js'),'utf8');
 const scripts=[...html.matchAll(/<script defer src="([^"]+)"/g)].map(match=>match[1]);
 const assets=[...sw.matchAll(/'(\.\/[^']*)'/g)].map(match=>match[1]);
 const provider=scripts.find(src=>src.startsWith('./tutor-provider.js'));
 assert.equal(require('../workshop-coach.js').providerSource,provider);
 const version=new URL(provider,'https://academy.test/').searchParams.get('v');assert.ok(version);
 for(const file of ['tutor-provider.js','tutor.js','workshop-content.js','workshop-catalog.js','workshop-core.js','workshop-project.js','workshop-review.js','workshop-preview.js','workshop-coach.js','workshop-ui.js','app.js']){
  const url=scripts.find(src=>src.startsWith('./'+file+'?'));
  assert.ok(url,file);assert.equal(new URL(url,'https://academy.test/').searchParams.get('v'),version);assert.ok(assets.includes(url));
 }
 for(const url of assets)assert.ok(fs.existsSync(path.join(__dirname,'..',url.split('?')[0])));
});
test('offline fallback stays in the current release cache instead of mixing older component copies',async()=>{
 const events={},seen=[];
 const sandbox={URL,Response,fetch:async()=>{throw Error('offline');},
  caches:{open:async name=>{seen.push(name);return {match:async request=>request==='./index.html'?new Response('current release'):undefined};},match:()=>assert.fail('must not read across old caches')},
  self:{location:{origin:'https://academy.test'},addEventListener:(name,handler)=>{events[name]=handler;},skipWaiting(){}}};
 vm.createContext(sandbox);vm.runInContext(fs.readFileSync(path.join(__dirname,'..','sw.js'),'utf8'),sandbox);
 let response;events.fetch({request:{url:'https://academy.test/tutor-provider.js?v=missing',method:'GET',mode:'script'},respondWith:value=>{response=value;}});
 assert.equal((await response).type,'error');
 events.fetch({request:{url:'https://academy.test/',method:'GET',mode:'navigate'},respondWith:value=>{response=value;}});
 assert.equal(await (await response).text(),'current release');assert.ok(seen.every(name=>name==='qicheng-static-v61'));
});
