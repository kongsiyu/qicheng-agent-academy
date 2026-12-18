/* Exercise the production Academy adapter against installed official packages.
 * The endpoint and attachment store are explicit fixtures; no learner keys or
 * real teaching quality are involved. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import {pathToFileURL} from 'node:url';

const runtime=process.env.QICHENG_DSH_RUNTIME,root=path.resolve(import.meta.dirname,'..');
test('official rc.4 adapter preserves model dispatch and image history limits',{skip:!runtime},async t=>{
  const manifest=JSON.parse(await fs.readFile(path.join(root,'harness/plugin/package.json'),'utf8'));
  const store=path.join(runtime,'node_modules/.pnpm'),folders=await fs.readdir(store);
  async function installed(name,version,file){
    const prefix=name.replace('/','+')+'@'+version;
    const folder=folders.find(value=>value.startsWith(prefix+'_')||value===prefix);
    assert.ok(folder,'installed official package '+name+'@'+version);
    const directory=path.join(store,folder,'node_modules',name),actual=JSON.parse(await fs.readFile(path.join(directory,'package.json'),'utf8'));
    assert.equal(actual.version,version);
    return pathToFileURL(path.join(directory,file)).href;
  }
  const imports=new Map([
    ['@deepseek-ai/dsh-llm',await installed('@deepseek-ai/dsh-llm',manifest.engines.dsh,'lib/index.js')],
    ['@deepseek-ai/dsh-llm-pi-ai',await installed('@deepseek-ai/dsh-llm-pi-ai',manifest.engines.dsh,'lib/index.js')],
    ['@earendil-works/pi-ai/models',await installed('@earendil-works/pi-ai',manifest.dependencies['@earendil-works/pi-ai'],'dist/models.js')],
    ['@earendil-works/pi-ai/api/openai-completions',await installed('@earendil-works/pi-ai',manifest.dependencies['@earendil-works/pi-ai'],'dist/api/openai-completions.js')],
    ['./core/model-routing.mjs',pathToFileURL(path.join(root,'harness/plugin/core/model-routing.mjs')).href],
  ]);
  let source=await fs.readFile(path.join(root,'harness/plugin/official-adapter.mjs'),'utf8');
  for(const [name,url]of imports)source=source.replaceAll("from '"+name+"'","from '"+url+"'");
  const {AcademyAdapter,PROVIDER}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
  const requests=[],server=http.createServer(async(req,res)=>{
    const parts=[];for await(const part of req)parts.push(part);requests.push(JSON.parse(Buffer.concat(parts)));
    res.setHeader('Content-Type','text/event-stream');res.end('data: '+JSON.stringify({id:'explicit-rc4-adapter-fixture',choices:[{index:0,delta:{content:'Explicit synthetic adapter response.'},finish_reason:'stop'}],usage:{prompt_tokens:3,completion_tokens:4,total_tokens:7}})+'\n\ndata: [DONE]\n\n');
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));});
  const config={baseUrl:'http://127.0.0.1:'+server.address().port+'/v1',model:'synthetic-rc4',key:'EXPLICIT_SYNTHETIC_ADAPTER_KEY',reasoningEffort:'high',contextWindow:262144,maxTokens:8192,vision:true,models:[{model:'synthetic-rc4',reasoningEffort:'high',contextWindow:262144,maxTokens:8192,vision:true}]};
  const targets=[],image=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
  const attachments={readImageRequest:async(ref,target)=>{targets.push(target);return {variantId:'synthetic-variant-'+ref.attachmentId,attachment:ref,data:image,mediaType:'image/png',bytes:image.length,width:1,height:1,depth:'uchar',space:'srgb',hasAlpha:true};}};
  const adapter=new AcademyAdapter({models:()=>[config.model],modelConfig:()=>config,authorize:()=>({config,runId:'explicit-synthetic-run'})},{get:name=>name==='attachments'?attachments:undefined});
  const info=await adapter.resolveModel(PROVIDER,config.model);assert.equal(info.context.contextWindow,262144);assert.equal(info.defaultMaxTokens,8192);assert.deepEqual(info.inputModalities,['text','image']);
  const options={provider:PROVIDER,model:config.model,sessionId:'explicit-synthetic-session',reasoningEffort:'high',tools:[]},chunks=[];
  for await(const chunk of adapter.stream({...options,messages:[{role:'user',content:[{type:'text',text:'Explicit synthetic compatibility check.'}]}]}))chunks.push(chunk);
  assert.equal(requests.length,1);assert.equal(requests[0].reasoning_effort,'high');assert.ok(chunks.some(chunk=>chunk.type==='finish'&&chunk.reason.kind==='stop'));
  const messages=[{role:'user',content:Array.from({length:4},(_,index)=>({type:'image',attachment:{attachmentId:'synthetic-image-'+index,mediaType:'image/png',bytes:image.length,width:1,height:1,sha256:'a'.repeat(64)}}))}];
  await assert.rejects(async()=>{for await(const _chunk of adapter.stream({...options,messages})){}},error=>error.failure?.code==='IMAGE_OFFLOAD_REQUIRED'&&error.failure.offloadImages===1);
  assert.equal(requests.length,1,'overflow must fail before HTTP dispatch');assert.equal(targets.length,4);
  assert.ok(targets.every(target=>target.maxImageBytes===1048576&&target.imageTargetBytes===1048576),'resolved per-image hard limit and target must reach the official attachment store');
});
