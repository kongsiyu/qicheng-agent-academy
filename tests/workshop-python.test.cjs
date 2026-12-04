/* The lifecycle transport is controlled here; real Pyodide execution uses the native harness. */
const assert=require('node:assert/strict'),{test}=require('node:test');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'..','workshop-python.js'),'utf8');
const pins=vm.runInNewContext(source.match(/const CORE=Object\.freeze\((\[[\s\S]*?\])\);/)[1]);
const extra=vm.runInNewContext('('+source.match(/const EXTRA=Object\.freeze\((\{[\s\S]*?\})\);/)[1]+')');
const hexBytes=hex=>Uint8Array.from(hex.match(/../g),pair=>parseInt(pair,16)).buffer;
const flush=async()=>{for(let index=0;index<120;index++)await Promise.resolve();};
function boot({badHash=false,badSize=false,stall=false}={}){
 const frames=[],listeners=new Set(),timers=new Map(),calls=[],hashes=new WeakMap();let sequence=0;
 const lock={info:{python:'3.14.2',abi_version:'2026_0'},packages:{pandas:{name:'pandas',version:'fixture',file_name:'pandas-fixture.whl',sha256:'a'.repeat(64),depends:['numpy'],imports:['pandas'],install_dir:'site',package_type:'package'},numpy:{name:'numpy',version:'fixture',file_name:'numpy-fixture.whl',sha256:'b'.repeat(64),depends:[],imports:['numpy'],install_dir:'site',package_type:'package'},matplotlib:{name:'matplotlib',version:'fixture',file_name:'matplotlib-fixture.whl',sha256:'c'.repeat(64),depends:['numpy'],imports:['matplotlib'],install_dir:'site',package_type:'package'}}};
 const root={TextEncoder,TextDecoder,ArrayBuffer,Uint8Array,Blob,Response,URL,Date,AbortController,
  crypto:{subtle:{async digest(_algorithm,buffer){return hexBytes(badHash?'0'.repeat(64):hashes.get(buffer));}}},
  fetch:async(url,options)=>{
   calls.push({url,options});if(stall)return new Promise(()=>{});
   assert.equal(options.credentials,'omit');assert.equal(options.redirect,'error');assert.equal(options.referrerPolicy,'no-referrer');
   let name=new URL(url).pathname.split('/').pop(),pin=pins.find(item=>item.name===name),size=pin?.size||Object.values(extra).find(item=>item.file_name===name)?.size||64;
   let hash=pin?.hash||Object.values(extra).find(item=>item.file_name===name)?.sha256||({ 'pandas-fixture.whl':'a','numpy-fixture.whl':'b','matplotlib-fixture.whl':'c'}[name]||'d').repeat(64);
   const buffer=new ArrayBuffer(size+(badSize?1:0));if(name==='pyodide-lock.json'){const data=new TextEncoder().encode(JSON.stringify(lock));new Uint8Array(buffer).fill(32);new Uint8Array(buffer).set(data);}
   hashes.set(buffer,hash);return {ok:true,arrayBuffer:async()=>buffer};
  },
  document:{createElement(){return {dataset:{},style:{},contentWindow:{messages:[],postMessage(value){this.messages.push(value);}},setAttribute(name,value){this[name]=value;},remove(){this.removed=true;}};},body:{appendChild(frame){frames.push(frame);}}},
  addEventListener(name,fn){if(name==='message')listeners.add(fn);},removeEventListener(name,fn){if(name==='message')listeners.delete(fn);},
  setTimeout(fn,delay){timers.set(++sequence,{fn,delay});return sequence;},clearTimeout(id){timers.delete(id);}
 };
 root.globalThis=root;vm.createContext(root);vm.runInContext(source,root);
 function dispatch(frame,type,payload,sender=frame.contentWindow,override={}){for(const listener of [...listeners])listener({source:sender,data:{kind:'qicheng-python-runtime',runId:frame.dataset.pythonRun,type,payload,...override}});}
 return {api:root.AcademyWorkshopPython,root,frames,listeners,timers,calls,dispatch,fire(delay){const item=[...timers].find(([,entry])=>entry.delay===delay);assert.ok(item,'timer '+delay);timers.delete(item[0]);item[1].fn();}};
}
const request=()=>({code:'print(\"actual script supplied by caller\")',inputs:[{id:'selected',name:'orders.csv',bytes:new TextEncoder().encode('id,amount\n0001,0.10\n').buffer}],packages:[]});
function ready(runtime){const frame=runtime.frames[0];assert.ok(frame);runtime.dispatch(frame,'bridge-ready');runtime.dispatch(frame,'worker',{type:'ready'});return frame;}

test('only fixed hash-verified runtime resources are fetched; selected bytes go solely to the isolated executor',async()=>{
 const b=boot(),input=request(),before=Buffer.from(input.inputs[0].bytes),events=[];
 const pending=b.api.run(input,{onEvent:event=>events.push(event)});await flush();assert.equal(b.calls.length,5);assert.equal(b.frames.length,1);
 for(const call of b.calls){assert.match(call.url,/^https:\/\/cdn\.jsdelivr\.net\/pyodide\/v314\.0\.8\/full\//);assert.equal(call.options.body,undefined);}
 const frame=ready(b);assert.equal(frame.sandbox,'allow-scripts');assert.match(frame.srcdoc,/connect-src 'none'/);assert.match(frame.srcdoc,/worker=new Worker\(workerURL\)/);assert.match(frame.srcdoc,/Function\(asm/);assert.doesNotMatch(frame.srcdoc,/await import\(loaderURL\)/);assert.match(frame.srcdoc,/jsglobals:Object\.create\(null\)/);assert.match(frame.srcdoc,/self\.fetch=localFetch/);
 const init=frame.contentWindow.messages.find(item=>item.type==='init'),execute=frame.contentWindow.messages.find(item=>item.type==='execute');
 assert.equal(init.packages.length,0);assert.equal('inputs' in init,false);assert.equal(execute.inputs[0].name,'orders.csv');assert.deepEqual(Buffer.from(execute.inputs[0].bytes),before);
 const output=new TextEncoder().encode('id,amount\n0001,0.10\n').buffer;b.dispatch(frame,'worker',{type:'result',stdout:'first=0001',stderr:'',files:[{name:'result.csv',mime:'text/csv',bytes:output}]});
 const result=await pending;assert.equal(result.status,'ok');assert.equal(result.runtimeVersion,'314.0.8');assert.deepEqual(Buffer.from(result.files[0].bytes),before);assert.equal(result.inputSummary[0].size,before.length);
 assert.equal(JSON.stringify(events).includes('0001'),false,'input data is not exposed in component-loading events');assert.deepEqual(Buffer.from(input.inputs[0].bytes),before);assert.equal(b.listeners.size,0);assert.equal(Object.keys(result).some(key=>key.startsWith('_')),false);
 assert.ok(frame.contentWindow.messages.some(item=>item.type==='stop'));b.fire(100);assert.equal(frame.removed,true);
});

test('allowed package dependency closures are deduplicated and source URLs never come from input names',async()=>{
 const b=boot(),pending=b.api.run({...request(),packages:['pandas','matplotlib','openpyxl','pandas']});await flush();const frame=ready(b),init=frame.contentWindow.messages.find(item=>item.type==='init');
 const names=init.assets.map(item=>item.name);assert.equal(names.filter(name=>name==='numpy-fixture.whl').length,1);assert.ok(names.includes('openpyxl-3.1.5-py2.py3-none-any.whl'));assert.ok(names.includes('et_xmlfile-2.0.0-py3-none-any.whl'));assert.equal(init.packages.length,3);
 assert.ok(b.calls.every(call=>/^https:\/\/(?:cdn\.jsdelivr\.net|files\.pythonhosted\.org)\//.test(call.url)));
 b.dispatch(frame,'worker',{type:'result',stdout:'',stderr:'',files:[]});assert.equal((await pending).status,'ok');
 const callCount=b.calls.length,next=b.api.run({...request(),packages:['pandas']});await flush();assert.equal(b.calls.length,callCount,'verified bytes are reused from memory');const second=b.frames[1];b.dispatch(second,'bridge-ready');b.dispatch(second,'worker',{type:'ready'});b.dispatch(second,'worker',{type:'result',stdout:'',stderr:'',files:[]});await next;
});

test('malformed paths, input budgets and arbitrary packages fail before any network or frame creation',async()=>{
 const b=boot();
 for(const patch of [{packages:['requests']},{packages:new Array(1)},{inputs:new Array(1)},{inputs:[{id:'a',name:'../secret.csv',bytes:new ArrayBuffer(1)}]},{inputs:[{id:'a',name:'same.csv',bytes:new ArrayBuffer(1)},{id:'b',name:'same.csv',bytes:new ArrayBuffer(1)}]},{inputs:[{id:'a',name:'large.csv',bytes:new ArrayBuffer(8*1024*1024+1)}]},{outputPaths:new Array(1)},{outputPaths:['../result.csv']},{outputPaths:['a.csv','a.csv']},{code:''}])await assert.rejects(b.api.run({...request(),...patch}),{code:'request'});
 for(const timeoutMs of [0,99,60001,2.5])await assert.rejects(b.api.run(request(),{timeoutMs}),{code:'request'});
 assert.equal(b.calls.length,0);assert.equal(b.frames.length,0);
});

test('size or SHA mismatches stop initialization and expose no user file to a Worker',async()=>{
 for(const changes of [{badHash:true},{badSize:true}]){const b=boot(changes),result=await b.api.run(request());assert.equal(result.status,'error');assert.match(result.stderr,/校验失败/);assert.equal(b.frames.length,0);assert.equal(b.listeners.size,0);}
});

test('load timeout, execution timeout and manual cancellation clean up without accepting late results',async()=>{
 const early=boot(),already=new AbortController();already.abort();assert.equal((await early.api.run(request(),{signal:already.signal})).status,'cancelled');assert.equal(early.calls.length,0);assert.equal(early.frames.length,0);
 const slow=boot({stall:true}),load=slow.api.run(request());await flush();slow.fire(120000);assert.equal((await load).status,'timeout');assert.equal(slow.frames.length,0);
 const timed=boot(),pending=timed.api.run(request(),{timeoutMs:1000});await flush();const frame=ready(timed);assert.equal([...timed.timers.values()].some(timer=>timer.delay===120000),false);timed.fire(1000);assert.equal((await pending).status,'timeout');assert.equal(timed.listeners.size,0);assert.ok(frame.contentWindow.messages.some(item=>item.type==='stop'));
 const cancelled=boot(),controller=new AbortController(),running=cancelled.api.run(request(),{signal:controller.signal});await flush();const current=ready(cancelled);controller.abort();const stopped=await running;assert.equal(stopped.status,'cancelled');cancelled.dispatch(current,'worker',{type:'result',stdout:'late',stderr:'',files:[]});assert.equal(stopped.stdout,'');assert.equal(cancelled.listeners.size,0);
});

test('frame identity and run tokens are checked; duplicate ready and malformed files never become successful output',async()=>{
 const b=boot(),pending=b.api.run(request());await flush();const frame=b.frames[0];b.dispatch(frame,'bridge-ready',undefined,{});assert.equal(frame.contentWindow.messages.length,0);b.dispatch(frame,'bridge-ready',undefined,frame.contentWindow,{runId:'forged'});assert.equal(frame.contentWindow.messages.length,0);
 ready(b);b.dispatch(frame,'worker',{type:'ready'});assert.equal(frame.contentWindow.messages.filter(item=>item.type==='execute').length,1);
 b.dispatch(frame,'worker',{type:'result',stdout:'',stderr:'',files:[{name:'../escape.csv',mime:'text/csv',bytes:new ArrayBuffer(1)}]});const result=await pending;assert.equal(result.status,'error');assert.equal(result.files.length,0);
 const next=b.api.run(request());await flush();const second=b.frames[1];b.dispatch(second,'bridge-ready');b.dispatch(second,'worker',{type:'ready'});b.dispatch(second,'worker',{type:'error',message:'Traceback: ValueError: synthetic error',stdout:'before failure',stderr:'ValueError: synthetic error'});const failed=await next;assert.equal(failed.status,'error');assert.match(failed.stderr,/ValueError/);assert.equal(failed.files.length,0);
});

test('the fixed-source adapter runs trusted miniature ESM exports without module loading and refuses unexpected export shapes',async()=>{
 const start=source.indexOf('  function workerMain(){'),end=source.indexOf('  function frameHTML(',start),workerSource=source.slice(start,end)+';workerMain();';
 const loader="async function dt(config){globalThis.observedConfig=config;return {FS:{mkdirTree(){},chdir(){}},setStdout(){},setStderr(){}}}var U='314.0.8';export{dt as loadPyodide,U as version};";
 const asm='async function _createPyodideModule(){return [import.meta.url,import.meta.url,import.meta.url]}export default _createPyodideModule;';
 const encode=value=>new TextEncoder().encode(value).buffer;
 for(const valid of [true,false]){
  const messages=[],worker={TextEncoder,TextDecoder,Response,Blob,URL,Map,setTimeout,clearTimeout,postMessage:value=>messages.push(value)};worker.self=worker;worker.globalThis=worker;vm.createContext(worker);vm.runInContext(workerSource,worker);
  await worker.onmessage({data:{type:'init',assets:[{name:'pyodide.mjs',bytes:encode(valid?loader:loader.replace('export{','export {'))},{name:'pyodide.asm.mjs',bytes:encode(asm)}],lock:{},packages:[]}});
  assert.equal(messages[0].phase,'worker-start');assert.ok(messages.some(message=>message.phase==='bootstrap'));
  if(valid){assert.ok(messages.some(message=>message.type==='ready'));assert.equal(typeof worker.observedConfig.createPyodideModule,'function');assert.equal(Object.keys(worker.observedConfig.jsglobals).length,0);const mapped=await worker.fetch(new URL('https://python-runtime.invalid/pyodide.mjs'));assert.equal(await mapped.text(),loader,'Pyodide URL-object fetches must resolve from the verified memory map');await assert.rejects(worker.fetch('https://outside.invalid/selected-data'),/断网/);assert.ok(messages.some(message=>message.type==='error'&&message.message.includes('未预取')),'blocked resource failures must be reported, not hidden inside the loader');}
  else{const failure=messages.find(message=>message.type==='error');assert.match(failure.message,/固定运行时适配失败/);assert.equal(worker.observedConfig,undefined);}
 }
});

async function workerExecution({failure,missing=false}={}){
 const start=source.indexOf('  function workerMain(){'),end=source.indexOf('  function frameHTML(',start),workerSource=source.slice(start,end)+';workerMain();';
 const messages=[],written=new Map(),namespace=new Map(),calls=[];let destroyed=false;
 const stat=path=>{if(path==='/output')return {mode:2,size:0};if(written.has(path))return {mode:1,size:written.get(path).length};throw {errno:44};};
 const runtime={FS:{mkdirTree(){},chdir(){},writeFile(path,data){written.set(path,data);},lstat:stat,stat,readFile:path=>written.get(path),readdir:path=>['.','..',...Array.from(written.keys()).filter(name=>name.startsWith(path+'/')).map(name=>name.slice(path.length+1))],isLink:mode=>mode===3,isFile:mode=>mode===1,isDir:mode=>mode===2},globals:{get(name){assert.equal(name,'dict');return ()=>({set:(key,value)=>namespace.set(key,value),get:key=>namespace.get(key),destroy(){destroyed=true;}});}},setStdout(){},setStderr(){},async runPythonAsync(code,options){calls.push({code,options});if(failure)throw failure;if(!missing&&namespace.get('__name__')==='__main__')written.set('/output/main.md',new TextEncoder().encode('main entry ran'));}};
 const worker={TextEncoder,TextDecoder,Response,Blob,URL,Map,setTimeout,clearTimeout,fakeRuntime:runtime,postMessage:value=>messages.push(value)};worker.self=worker;worker.globalThis=worker;vm.createContext(worker);vm.runInContext(workerSource,worker);
 const loader="async function dt(){return globalThis.fakeRuntime}var U='314.0.8';export{dt as loadPyodide,U as version};",asm='async function _createPyodideModule(){return [import.meta.url,import.meta.url,import.meta.url]}export default _createPyodideModule;';
 await worker.onmessage({data:{type:'init',assets:[{name:'pyodide.mjs',bytes:new TextEncoder().encode(loader).buffer},{name:'pyodide.asm.mjs',bytes:new TextEncoder().encode(asm).buffer}],lock:{},packages:[]}});
 const code="def main():\n    print(__file__)\nif __name__ == '__main__':\n    main()";
 await worker.onmessage({data:{type:'execute',code,inputs:[],outputPaths:missing?['reports/missing.csv']:['main.md']}});
 return {messages,namespace,calls,destroyed};
}

test('the Worker supplies __main__ and a real script filename to every fresh execution namespace',async()=>{
 const result=await workerExecution();assert.equal(result.namespace.get('__name__'),'__main__');assert.equal(result.namespace.get('__file__'),'/input/__workshop__.py');
 assert.equal(result.calls[0].options.filename,'/input/__workshop__.py');assert.match(result.calls[0].code,/if __name__ == '__main__'/);assert.equal(result.destroyed,true);
 const output=result.messages.find(message=>message.type==='result');assert.ok(output);assert.equal(output.files[0].name,'main.md');assert.equal(new TextDecoder().decode(output.files[0].bytes),'main entry ran');
});

test('a missing requested output reports its actual relative path instead of an Emscripten object string',async()=>{
 const result=await workerExecution({missing:true}),failure=result.messages.find(message=>message.type==='error');assert.ok(failure);assert.match(failure.message,/reports\/missing\.csv/);assert.match(failure.message,/errno 44/);assert.match(failure.stderr,/\/output\/reports\/missing\.csv/);assert.doesNotMatch(failure.stderr,/\[object Object\]/);assert.equal(result.messages.some(message=>message.type==='result'),false);assert.equal(result.destroyed,true);
});

test('non-Error filesystem failures still give a bounded useful diagnostic and destroy the namespace',async()=>{
 const result=await workerExecution({failure:{errno:5}}),failure=result.messages.find(message=>message.type==='error');assert.match(failure.message,/虚拟文件系统.*errno 5/);assert.doesNotMatch(failure.message,/\[object Object\]/);assert.ok(failure.message.length<10000);assert.equal(result.destroyed,true);assert.equal(result.messages.some(message=>message.type==='result'),false);
});
