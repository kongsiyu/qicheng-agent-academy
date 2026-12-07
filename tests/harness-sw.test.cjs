'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../sw.js'),'utf8');

function worker({offline=false,cached=new Map(),keys=['qicheng-static-old','unrelated-cache']}={}){
  const events={},calls={fetch:[],open:[],put:[],match:[],addAll:[],deleted:[],claimed:0,skipWaiting:0};
  const cache={async addAll(assets){calls.addAll.push([...assets]);},async put(request,response){calls.put.push({url:request.url,response:await response.text()});},async match(request){const key=typeof request==='string'?request:request.url;calls.match.push(key);const value=cached.get(key);return value===undefined?undefined:new Response(value);}};
  const context={URL,Response,fetch:async request=>{calls.fetch.push(request.url);if(offline)throw Error('explicit offline VM fixture');return new Response('network:'+request.url,{headers:{'Content-Type':'text/javascript'}});},caches:{async open(name){calls.open.push(name);return cache;},async keys(){return [...keys];},async delete(name){calls.deleted.push(name);return true;},match(){assert.fail('must not search across unrelated release caches');}},self:{location:{origin:'https://academy.test'},addEventListener(name,callback){events[name]=callback;},skipWaiting(){calls.skipWaiting++;},clients:{async claim(){calls.claimed++;}}}};
  vm.runInNewContext(source,context);
  function dispatch(url,{method='GET',mode='cors'}={}){let response,responded=false;events.fetch({request:{url,method,mode},respondWith(value){assert.equal(responded,false);responded=true;response=Promise.resolve(value);}});return {responded,response};}
  async function lifecycle(name){let work;events[name]({waitUntil(value){work=value;}});await work;}
  return {calls,dispatch,lifecycle};
}

test('every Harness API GET/POST and artifact request bypasses the worker, cache and navigation fallback',async()=>{
  const paths=['/academy/v1','/academy/v1/bootstrap','/academy/v1/devices','/academy/v1/pairings/pair-id','/academy/v1/runs','/academy/v1/runs/run-id','/academy/v1/device/tasks','/academy/v1/runs/run-id/artifacts/artifact-id','/learn/academy/v1/runs/run-id/artifacts/file-id'];
  for(const offline of [false,true]){
    const runtime=worker({offline,cached:new Map([['./index.html','must never replace an API response']])});
    for(const pathname of paths)for(const method of ['GET','POST'])for(const mode of ['cors','navigate']){
      const event=runtime.dispatch('https://academy.test'+pathname,{method,mode});if(event.response)await event.response.catch(()=>{});assert.equal(event.responded,false,method+' '+pathname+' '+mode);
    }
    assert.deepEqual(runtime.calls.fetch,[]);assert.deepEqual(runtime.calls.open,[]);assert.deepEqual(runtime.calls.put,[]);assert.deepEqual(runtime.calls.match,[]);
  }
});

test('foreign services and non-GET requests remain outside static interception',()=>{
  const runtime=worker();
  for(const [url,method] of [['https://provider.test/chat/completions','POST'],['https://provider.test/academy/v1/bootstrap','GET'],['https://cdn.test/app.js','GET'],['https://academy.test/downloads/manifest.json','GET'],['https://academy.test/downloads/SHA256SUMS','GET'],['https://academy.test/downloads/academy-offline.zip','GET'],['https://academy.test/app.js','POST']])assert.equal(runtime.dispatch(url,{method}).responded,false);
  assert.equal(runtime.calls.fetch.length,0);assert.equal(runtime.calls.put.length,0);
});

test('same-origin versioned static resources still use the network and only cache a successful static copy',async()=>{
  const runtime=worker(),url='https://academy.test/harness-web-ui.js?v=release-check',event=runtime.dispatch(url,{mode:'script'});assert.equal(event.responded,true);assert.equal(await (await event.response).text(),'network:'+url);
  await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(runtime.calls.fetch,[url]);assert.deepEqual(runtime.calls.put,[{url,response:'network:'+url}]);assert.equal(new Set(runtime.calls.open).size,1);
  assert.equal(runtime.dispatch('https://academy.test/academy/v10-file.js',{mode:'script'}).responded,true,'a similarly named ordinary file is not an API route');
});

test('offline static files use their own cached bytes, navigation can fall back, and missing scripts never get HTML',async()=>{
  const url='https://academy.test/harness-crypto.js?v=known',runtime=worker({offline:true,cached:new Map([[url,'cached crypto bytes'],['./index.html','current course shell']])});
  assert.equal(await (await runtime.dispatch(url,{mode:'script'}).response).text(),'cached crypto bytes');assert.equal(await (await runtime.dispatch('https://academy.test/route',{mode:'navigate'}).response).text(),'current course shell');
  assert.equal((await runtime.dispatch('https://academy.test/missing.js',{mode:'script'}).response).type,'error');assert.equal(runtime.calls.put.length,0);
  const before=runtime.calls.match.length;assert.equal(runtime.dispatch('https://academy.test/academy/v1/runs/id/artifacts/id',{mode:'navigate'}).responded,false);assert.equal(runtime.calls.match.length,before,'even a navigation-shaped download cannot receive the cached app shell');
});

test('installation includes Harness static modules and activation only removes obsolete app caches',async()=>{
  const runtime=worker();await runtime.lifecycle('install');assert.equal(runtime.calls.skipWaiting,1);const assets=runtime.calls.addAll.flat();
  for(const name of ['harness-course.js','harness-crypto.js','harness-store.js','harness-photos.js','harness-web-ui.js','harness.css'])assert.ok(assets.some(asset=>asset.startsWith('./'+name+'?')),name);
  assert.equal(assets.some(asset=>asset.includes('/academy/v1')),false);await runtime.lifecycle('activate');assert.deepEqual(runtime.calls.deleted,['qicheng-static-old']);assert.equal(runtime.calls.claimed,1);
});
