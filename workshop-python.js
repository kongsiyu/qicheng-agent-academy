/* Pinned browser Python runtime. User inputs enter only an opaque, disposable Worker. */
(function(root,factory){
  const api=factory(root);
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.AcademyWorkshopPython=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(root){
  'use strict';
  const VERSION='314.0.8',BASE='https://cdn.jsdelivr.net/pyodide/v'+VERSION+'/full/',VIRTUAL='https://python-runtime.invalid/';
  const LOAD_TIMEOUT=120000,EXEC_TIMEOUT=30000,MAX_EXEC_TIMEOUT=60000,MAX_FILE=8*1024*1024,MAX_TOTAL=24*1024*1024,MAX_LOG=64*1024;
  const PACKAGES=Object.freeze(['pandas','openpyxl','matplotlib']);
  const CORE=Object.freeze([
    {name:'pyodide.mjs',hash:'1bb8cc14f9405aaa7cd4e00c12edd0a8539de9cc026618d6ee5a9663f367dc70',size:17758},
    {name:'pyodide.asm.mjs',hash:'22514b8be6980e28a02c8b1d6387ce8dfe666fc4edf8d547cff5dce29ff4d972',size:1250259},
    {name:'pyodide.asm.wasm',hash:'e14d49ceca9b4a0e274ea918f3a898de2d3880b6e5573a6cfe1a2267ecc70329',size:9597892},
    {name:'python_stdlib.zip',hash:'2bd3394a145bfbbe5bbc9d9d6ab9136abbb986c6fef6c142b3a2962227aa5c28',size:2545550},
    {name:'pyodide-lock.json',hash:'5dc2fc119108bc148c7457dc86e7675b5c87e1cafd420b9c34c1eaef7b36c010',size:119077}
  ]);
  const EXTRA=Object.freeze({
    'et-xmlfile':{name:'et-xmlfile',version:'2.0.0',file_name:'et_xmlfile-2.0.0-py3-none-any.whl',sha256:'7a91720bc756843502c3b7504c77b8fe44217c85c537d85037f0f536151b2caa',depends:[],imports:['et_xmlfile'],install_dir:'site',package_type:'package',url:'https://files.pythonhosted.org/packages/c1/8b/5fe2cc11fee489817272089c4203e679c63b570a5aaeb18d852ae3cbba6a/et_xmlfile-2.0.0-py3-none-any.whl',size:18059},
    openpyxl:{name:'openpyxl',version:'3.1.5',file_name:'openpyxl-3.1.5-py2.py3-none-any.whl',sha256:'5282c12b107bffeef825f4617dc029afaf41d0ea60823bbb665ef3079dc79de2',depends:['et-xmlfile'],imports:['openpyxl'],install_dir:'site',package_type:'package',url:'https://files.pythonhosted.org/packages/c0/da/977ded879c29cbd04de313843e76868e6e13408a94ed6b987245dc7c8506/openpyxl-3.1.5-py2.py3-none-any.whl',size:250910}
  });
  const cache=new Map();
  const own=(value,key)=>Object.prototype.hasOwnProperty.call(value,key);
  const now=()=>Date.now();
  const error=(code,message)=>Object.assign(new Error(message),{code});
  function fields(value,allowed,required=allowed){if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(key=>!allowed.includes(key))||required.some(key=>!own(value,key)))throw error('request','Python运行参数无效。');}
  function relative(value,label){if(typeof value!=='string'||!value||value.length>200||/^[\\/]|[\\:%?#\u0000-\u001f\u007f]/.test(value)||value.split('/').some(part=>!part||part==='.'||part==='..'))throw error('request',label+'必须是安全的相对文件名。');return value.normalize('NFC');}
  function arrayBuffer(value){return Object.prototype.toString.call(value)==='[object ArrayBuffer]';}
  function dense(value,maximum){return Array.isArray(value)&&value.length<=maximum&&Array.from({length:value.length},(_,index)=>index).every(index=>own(value,index))&&Object.keys(value).every(key=>/^\d+$/.test(key));}
  function normalize(request,options){
    fields(options,['signal','onEvent','timeoutMs'],[]);
    if(options.onEvent!==undefined&&typeof options.onEvent!=='function'||options.signal!==undefined&&(!options.signal||typeof options.signal.aborted!=='boolean'||typeof options.signal.addEventListener!=='function'||typeof options.signal.removeEventListener!=='function'))throw error('request','Python运行选项无效。');
    fields(request,['code','inputs','packages','outputPaths'],['code']);
    request={...request,inputs:request.inputs===undefined?[]:request.inputs,packages:request.packages===undefined?[]:request.packages};
    if(typeof request.code!=='string'||!request.code.trim()||new TextEncoder().encode(request.code).length>128*1024)throw error('request','请提供不超过128 KiB的实际Python脚本。');
    if(!dense(request.inputs,8)||!dense(request.packages,8)||request.packages.some(name=>!PACKAGES.includes(name)))throw error('request','输入文件或Python包超出支持范围。');
    const ids=new Set(),names=new Set();let total=0;
    const inputs=request.inputs.map(input=>{fields(input,['id','name','bytes']);if(typeof input.id!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(input.id)||ids.has(input.id)||!arrayBuffer(input.bytes)||input.bytes.byteLength>MAX_FILE)throw error('request','输入文件编号或大小无效。');const name=relative(input.name,'输入文件');if(name.includes('/')||names.has(name))throw error('request','本次输入文件名不能重复或包含目录。');ids.add(input.id);names.add(name);total+=input.bytes.byteLength;return {id:input.id,name,bytes:input.bytes.slice(0)};});
    if(total>MAX_TOTAL)throw error('request','本次输入文件合计不能超过24 MiB。');
    const outputPaths=request.outputPaths===undefined?[]:request.outputPaths;if(!dense(outputPaths,8))throw error('request','最多选择8份输出文件。');const paths=outputPaths.map(path=>relative(path,'输出路径'));if(new Set(paths).size!==paths.length)throw error('request','输出路径重复。');
    const timeoutMs=options.timeoutMs===undefined?EXEC_TIMEOUT:options.timeoutMs;if(!Number.isInteger(timeoutMs)||timeoutMs<100||timeoutMs>MAX_EXEC_TIMEOUT)throw error('request','Python执行时限须为100至60000毫秒。');
    return {code:request.code,inputs,packages:[...new Set(request.packages)],outputPaths:paths,timeoutMs};
  }
  function abortPromise(signal){return new Promise((_,reject)=>{if(signal.aborted)reject(signal.reason);else signal.addEventListener('abort',()=>reject(signal.reason),{once:true});});}
  function phaseEvent(callback,value){try{callback?.(value);}catch{}}
  async function resource(item,signal,onEvent){
    const url=item.url||BASE+item.name,key=url+'#'+item.hash;if(cache.has(key))return {name:item.name,bytes:cache.get(key)};
    phaseEvent(onEvent,{type:'resource',name:item.name,message:'正在加载 '+item.name});
    const response=await root.fetch(url,{credentials:'omit',redirect:'error',cache:'force-cache',referrerPolicy:'no-referrer',signal});
    if(!response.ok)throw error('loading','Python运行组件加载失败：'+item.name);
    const bytes=await response.arrayBuffer();if(bytes.byteLength>32*1024*1024||item.size&&bytes.byteLength!==item.size)throw error('integrity','Python组件大小校验失败：'+item.name);
    const digest=await root.crypto.subtle.digest('SHA-256',bytes),hex=Array.from(new Uint8Array(digest),value=>value.toString(16).padStart(2,'0')).join('');
    if(hex!==item.hash)throw error('integrity','Python组件完整性校验失败：'+item.name);
    cache.set(key,bytes);return {name:item.name,bytes};
  }
  async function prefetch(packages,signal,onEvent){
    const assets=await Promise.all(CORE.map(item=>resource(item,signal,onEvent))),lock=JSON.parse(new TextDecoder().decode(assets.find(item=>item.name==='pyodide-lock.json').bytes));
    if(lock.info?.python!=='3.14.2'||lock.info?.abi_version!=='2026_0')throw error('integrity','固定Python组件版本不匹配。');
    for(const [name,value]of Object.entries(EXTRA)){const {url,size,...entry}=value;lock.packages[name]=entry;}
    const names=new Set();
    function add(name){if(names.has(name))return;const entry=lock.packages[name];if(!entry||!Array.isArray(entry.depends)||typeof entry.file_name!=='string'||!/^[a-zA-Z0-9_.+-]+\.whl$/.test(entry.file_name)||!/^[a-f0-9]{64}$/.test(entry.sha256))throw error('integrity','Python依赖清单无效。');names.add(name);for(const dependency of entry.depends)add(dependency);}
    for(const name of packages)add(name);
    const jobs=[...names].map(name=>{const entry=lock.packages[name];return {name:entry.file_name,hash:entry.sha256,url:EXTRA[name]?.url,size:EXTRA[name]?.size};});
    let cursor=0;const loaded=[];await Promise.all(Array.from({length:Math.min(4,jobs.length)},async()=>{while(cursor<jobs.length){const job=jobs[cursor++];loaded.push(await resource(job,signal,onEvent));}}));
    return {assets:[...assets,...loaded],lock};
  }
  function workerMain(){
    const BASE='https://python-runtime.invalid/';let pyodide,files=new Map(),logs={stdout:'',stderr:''},logBytes=0,logTimer=null,logDirty=false;
    const limit=65536,encoder=new TextEncoder();
    function post(type,value={}){self.postMessage({type,...value});}
    post('loading',{phase:'worker-start',message:'worker-start：隔离Worker已经启动。'});
    function append(type,text){if(logBytes>=limit)return;const value=String(text),data=encoder.encode(value),remaining=limit-logBytes,kept=data.slice(0,remaining);logs[type]+=new TextDecoder().decode(kept);logBytes+=kept.byteLength;logDirty=true;if(!logTimer)logTimer=setTimeout(flush,50);}
    function flush(){clearTimeout(logTimer);logTimer=null;if(logDirty){post('logs',{stdout:logs.stdout,stderr:logs.stderr,truncated:logBytes>=limit});logDirty=false;}}
    function localFetch(input){
      // Pyodide's browser loader calls fetch(new URL(...)), not just strings.
      const url=typeof input==='string'?input:typeof input?.url==='string'?input.url:typeof input?.href==='string'?input.href:'';
      if(!files.has(url)){const message='运行环境已断网，未预取的组件请求已被阻止：'+String(url||'无法识别的资源地址').slice(0,240);post('error',{message});return Promise.reject(Error(message));}
      post('loading',{phase:url.endsWith('.wasm')?'wasm':'fetch-map',message:(url.endsWith('.wasm')?'wasm':'fetch-map')+'：从已校验内存读取 '+url.slice(BASE.length)});
      const bytes=files.get(url);return Promise.resolve(new Response(bytes.slice(0),{headers:{'Content-Type':url.endsWith('.wasm')?'application/wasm':url.endsWith('.json')?'application/json':'application/octet-stream'}}));
    }
    function replaceExactly(source,search,replacement,count,label){const found=source.split(search).length-1;if(found!==count)throw Error('固定运行时适配失败：'+label+'，预期'+count+'处，实际'+found+'处。');return source.split(search).join(replacement);}
    function compileRuntime(){
      post('loading',{phase:'bootstrap',message:'bootstrap：正在适配固定版本的可信Python组件。'});
      let loader=new TextDecoder().decode(files.get(BASE+'pyodide.mjs'));
      let asm=new TextDecoder().decode(files.get(BASE+'pyodide.asm.mjs'));
      loader=replaceExactly(loader,'export{dt as loadPyodide,U as version};','return {loadPyodide:dt,version:U};',1,'loader export');
      asm=replaceExactly(asm,'import.meta.url',JSON.stringify(BASE+'pyodide.asm.mjs'),3,'asm import.meta.url');
      asm=replaceExactly(asm,'export default _createPyodideModule;','return _createPyodideModule;',1,'asm export');
      // Only hash-pinned runtime source reaches this adapter. User Python is
      // executed by Pyodide below and is never compiled as JavaScript here.
      const factory=Function(asm+'\n//# sourceURL=qicheng-fixed-pyodide-asm.js')();
      const api=Function(loader+'\n//# sourceURL=qicheng-fixed-pyodide-loader.js')();
      if(api.version!=='314.0.8'||typeof factory!=='function')throw Error('固定Python运行时导出不匹配。');
      return {loader:api,asm:factory};
    }
    function safePath(path){return typeof path==='string'&&path&&!/^[\\/]|[\\:%?#\u0000-\u001f\u007f]/.test(path)&&path.split('/').every(part=>part&&part!=='.'&&part!=='..');}
    function executionError(value){
      if(typeof value?.message==='string'&&value.message.trim()&&value.message!=='[object Object]')return value.message.slice(0,10000);
      if(Number.isSafeInteger(value?.errno))return 'Python虚拟文件系统操作失败（errno '+value.errno+'）。请核对脚本中的输入/输出路径、文件是否存在及访问方式。';
      if(typeof value==='string'&&value.trim())return value.slice(0,10000);
      if(typeof value?.stack==='string'&&value.stack.trim())return value.stack.slice(0,10000);
      return 'Python运行未完成，运行环境未提供可读的错误详情。请核对脚本与请求的输出文件。';
    }
    function outputFailure(action,path,cause){return Error('无法'+action+'输出“'+path+'”：'+executionError(cause)+' 请确认脚本已实际写入 /output/'+path+'。');}
    function outputStat(path,follow=false){try{return follow?pyodide.FS.stat('/output/'+path):pyodide.FS.lstat('/output/'+path);}catch(cause){throw outputFailure('找到或读取',path,cause);}}
    function mime(name){const ext=name.split('.').pop().toLowerCase();return {csv:'text/csv',md:'text/markdown',txt:'text/plain',json:'application/json',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',svg:'image/svg+xml',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}[ext]||'application/octet-stream';}
    function outputs(paths){
      const found=[];let total=0;
      function collect(path,depth){if(depth>8)throw Error('输出目录层级过深。');let names;try{names=pyodide.FS.readdir('/output'+(path?'/'+path:''));}catch(cause){throw outputFailure('读取目录',path||'.',cause);}for(const name of names){if(name==='.'||name==='..')continue;const relative=path?path+'/'+name:name,stat=outputStat(relative);if(pyodide.FS.isLink(stat.mode))throw Error('输出中不允许符号链接：'+relative);if(pyodide.FS.isDir(stat.mode))collect(relative,depth+1);else if(pyodide.FS.isFile(stat.mode))found.push(relative);if(found.length>8)throw Error('最多返回8份输出文件。');}}
      if(paths.length){for(const path of paths){if(!safePath(path))throw Error('输出路径无效。');let prefix='';for(const part of path.split('/')){prefix+=(prefix?'/':'')+part;let stat;try{stat=pyodide.FS.lstat('/output/'+prefix);}catch(cause){throw outputFailure('找到请求的文件',path,cause);}if(pyodide.FS.isLink(stat.mode))throw Error('输出路径不能经过符号链接：'+path);}const stat=outputStat(path);if(!pyodide.FS.isFile(stat.mode))throw Error('选择的输出不是普通文件：'+path);found.push(path);}}else collect('',0);
      return found.map(name=>{const stat=outputStat(name,true);total+=stat.size;if(stat.size>8388608||total>25165824)throw Error('输出文件超过单份8 MiB或合计24 MiB。');let view;try{view=pyodide.FS.readFile('/output/'+name);}catch(cause){throw outputFailure('读取文件',name,cause);}const bytes=view.buffer.slice(view.byteOffset,view.byteOffset+view.byteLength);return {name,mime:mime(name),bytes};});
    }
    self.onmessage=async event=>{
      const message=event.data;
      if(message.type==='init'){
        try{
          files=new Map(message.assets.map(item=>[BASE+item.name,item.bytes]));self.fetch=localFetch;
          const compiled=compileRuntime();
          post('loading',{phase:'loader',message:'loader：可信组件已编译，正在加载Python与标准库。'});
          const createModule=settings=>{
            settings.onAbort=value=>post('error',{message:'Python WebAssembly中止：'+String(value).slice(0,1000)});
            const instantiate=settings.instantiateWasm;
            settings.instantiateWasm=(imports,receive)=>{post('loading',{phase:'wasm',message:'wasm：开始实例化已预取WebAssembly。'});return instantiate(imports,(instance,module)=>{post('loading',{phase:'wasm-ready',message:'wasm-ready：WebAssembly实例已建立。'});receive(instance,module);});};
            return compiled.asm(settings);
          };
          pyodide=await compiled.loader.loadPyodide({indexURL:BASE,packageBaseUrl:BASE,lockFileContents:message.lock,createPyodideModule:createModule,stdLibURL:BASE+'python_stdlib.zip',jsglobals:Object.create(null),stdout:value=>append('stdout',value+'\n'),stderr:value=>append('stderr',value+'\n')});
          if(message.packages.length)await pyodide.loadPackage(message.packages,{messageCallback:value=>post('loading',{message:String(value).slice(0,300)}),errorCallback:value=>append('stderr',String(value)+'\n')});
          pyodide.FS.mkdirTree('/input');pyodide.FS.mkdirTree('/output');pyodide.FS.chdir('/input');
          pyodide.setStdout({write(value){append('stdout',new TextDecoder().decode(value));return value.length;}});
          pyodide.setStderr({write(value){append('stderr',new TextDecoder().decode(value));return value.length;}});
          post('loading',{phase:'ready',message:'ready：Python与本次依赖已就绪。'});post('ready');
        }catch(error){flush();post('error',{message:String(error?.stack||error).slice(0,10000)});}
      }
      if(message.type==='execute'){
        try{
          logs={stdout:'',stderr:''};logBytes=0;
          for(const input of message.inputs)pyodide.FS.writeFile('/input/'+input.name,new Uint8Array(input.bytes));
          // A fresh namespace prevents bootstrap objects and previous user names
          // from becoming implicit inputs. Every run has a fresh Worker as well.
          const globals=pyodide.globals.get('dict')();
          try{globals.set('__name__','__main__');globals.set('__file__','/input/__workshop__.py');await pyodide.runPythonAsync(message.code,{globals,filename:'/input/__workshop__.py'});}finally{globals.destroy();}
          const result=outputs(message.outputPaths);flush();self.postMessage({type:'result',stdout:logs.stdout,stderr:logs.stderr,files:result},result.map(file=>file.bytes));
        }catch(error){const detail=executionError(error);append('stderr',detail+'\n');flush();post('error',{message:detail,stdout:logs.stdout,stderr:logs.stderr});}
      }
    };
  }
  function frameHTML(runId){
    const workerSource='('+workerMain.toString()+')();';
    const bridge='('+function(id,source){
      let worker=null,workerURL=null;
      function send(type,values={}){parent.postMessage({kind:'qicheng-python-runtime',runId:id,type,...values},'*');}
      function describe(error){return [error?.name,error?.message,error?.filename,error?.lineno?'line '+error.lineno:'',error?.colno?'column '+error.colno:'',error?.error?.stack,error?.stack].filter(Boolean).join('\n').slice(0,10000)||'浏览器未提供Worker错误详情。';}
      function cleanup(){worker?.terminate();worker=null;if(workerURL){URL.revokeObjectURL(workerURL);workerURL=null;}}
      addEventListener('error',event=>send('worker',{payload:{type:'error',message:'隔离运行框架错误：\n'+describe(event)}}));
      addEventListener('unhandledrejection',event=>send('worker',{payload:{type:'error',message:'隔离运行框架异步错误：\n'+describe(event.reason)}}));
      addEventListener('message',event=>{
        if(event.source!==parent||event.data?.runId!==id)return;
        const message=event.data;
        try{
          if(message.type==='stop'){cleanup();send('terminated');return;}
          if(message.type==='init'){workerURL=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));worker=new Worker(workerURL);worker.onmessage=event=>send('worker',{payload:event.data});worker.onerror=event=>send('worker',{payload:{type:'error',message:'Python Worker初始化失败：\n'+describe(event)}});worker.onmessageerror=event=>send('worker',{payload:{type:'error',message:'Python Worker消息读取失败：\n'+describe(event)}});worker.postMessage(message);return;}
          if(message.type==='execute'&&worker)worker.postMessage(message,message.inputs.map(input=>input.bytes));
        }catch(error){send('worker',{payload:{type:'error',message:'创建或启动Python Worker失败：\n'+describe(error)}});cleanup();}
      });
      send('bridge-ready');
    }.toString()+')('+JSON.stringify(runId)+','+JSON.stringify(workerSource)+');';
    return '<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\' \'unsafe-eval\' blob:; worker-src blob:; connect-src \'none\'; img-src \'none\'; form-action \'none\'; base-uri \'none\'"><script>'+bridge.replace(/<\/script/gi,'<\\/script')+'<\/script>';
  }
  function publicError(value){return String(value?.message||value||'Python运行失败。').slice(0,10000);}
  async function run(request,options={}){
    const normalized=normalize(request,options);
    if(!root.document?.createElement||!root.crypto?.subtle||typeof root.fetch!=='function')throw error('environment','此浏览器缺少隔离Python运行所需功能，请使用HTTPS或localhost的现代浏览器。');
    const runId='python-'+now().toString(36)+'-'+Math.random().toString(36).slice(2,10),start=now(),inputSummary=normalized.inputs.map(input=>({id:input.id,name:input.name,size:input.bytes.byteLength})),loading=new AbortController();
    let phase='loading',frame=null,totalTimer=null,executionTimer=null,settled=false;
    const result={status:'error',runId,runtimeVersion:VERSION,stdout:'',stderr:'',files:[],durationMs:0,inputSummary};
    if(options.signal?.aborted){result.status='cancelled';result.durationMs=now()-start;return result;}
    const emit=value=>phaseEvent(options.onEvent,{runId,...value});
    function stop(){if(frame){try{frame.contentWindow.postMessage({runId,type:'stop'},'*');}catch{}const old=frame;root.setTimeout(()=>old.remove(),100);}}
    const cancellation=new Promise(resolve=>{
      const finish=status=>{if(settled)return;settled=true;loading.abort();stop();result.status=status;result.durationMs=now()-start;if(status==='timeout')result.stderr=phase==='loading'?'Python运行组件加载超时，请重试。':'Python执行达到时限，已停止Worker。';resolve(result);};
      const onAbort=()=>finish('cancelled');
      if(options.signal?.aborted)onAbort();else options.signal?.addEventListener('abort',onAbort,{once:true});
      result._cleanup=()=>options.signal?.removeEventListener('abort',onAbort);
      totalTimer=root.setTimeout(()=>finish('timeout'),LOAD_TIMEOUT);
      result._runTimer=()=>{root.clearTimeout(totalTimer);executionTimer=root.setTimeout(()=>finish('timeout'),normalized.timeoutMs);};
    });
    const execution=(async()=>{
      emit({type:'phase',phase:'loading',message:'正在准备本地Python运行组件。'});
      const runtime=await Promise.race([prefetch(normalized.packages,loading.signal,emit),abortPromise(loading.signal)]);
      if(settled)return result;
      return new Promise(resolve=>{
        frame=root.document.createElement('iframe');frame.setAttribute('sandbox','allow-scripts');frame.setAttribute('referrerpolicy','no-referrer');frame.setAttribute('aria-hidden','true');frame.title='隔离Python运行';frame.style.cssText='position:fixed;left:-12000px;top:0;width:1px;height:1px;opacity:0;pointer-events:none';frame.dataset.pythonRun=runId;
        function finish(status,payload={}){if(settled)return;settled=true;result.status=status;result.stdout=typeof payload.stdout==='string'?payload.stdout.slice(0,MAX_LOG):result.stdout;result.stderr=typeof payload.stderr==='string'?payload.stderr.slice(0,MAX_LOG):result.stderr;if(status==='error'&&payload.message&&!result.stderr.includes(payload.message))result.stderr=(result.stderr+'\n'+publicError(payload.message)).trim();if(status==='ok'){try{if(!Array.isArray(payload.files)||payload.files.length>8)throw Error('输出数量无效');let total=0;const names=new Set();result.files=payload.files.map(file=>{fields(file,['name','mime','bytes']);const name=relative(file.name,'输出文件');if(names.has(name)||!arrayBuffer(file.bytes)||file.bytes.byteLength>MAX_FILE||typeof file.mime!=='string'||file.mime.length>160)throw Error('输出数据无效');names.add(name);total+=file.bytes.byteLength;return {name,mime:file.mime,bytes:file.bytes};});if(total>MAX_TOTAL)throw Error('输出超过24 MiB');}catch(error){result.status='error';result.files=[];result.stderr=publicError(error);}}result.durationMs=now()-start;stop();resolve(result);}
        function onMessage(event){
          const value=event.data;if(event.source!==frame?.contentWindow||value?.kind!=='qicheng-python-runtime'||value.runId!==runId)return;
          if(value.type==='bridge-ready'){frame.contentWindow.postMessage({runId,type:'init',assets:runtime.assets.map(item=>({name:item.name,bytes:item.bytes.slice(0)})),lock:runtime.lock,packages:normalized.packages},'*');return;}
          if(value.type!=='worker'||!value.payload||typeof value.payload!=='object')return;
          const payload=value.payload;
          if(payload.type==='ready'){if(phase!=='loading'||settled)return;phase='running';result._runTimer();emit({type:'phase',phase,message:'正在执行本次Python脚本。'});frame.contentWindow.postMessage({runId,type:'execute',code:normalized.code,inputs:normalized.inputs,outputPaths:normalized.outputPaths},'*');return;}
          if(payload.type==='loading'){emit({type:'resource',phase:typeof payload.phase==='string'?payload.phase.slice(0,40):undefined,message:String(payload.message||'').slice(0,300)});return;}
          if(payload.type==='logs'){if(typeof payload.stdout==='string')result.stdout=payload.stdout.slice(0,MAX_LOG);if(typeof payload.stderr==='string')result.stderr=payload.stderr.slice(0,MAX_LOG);emit({type:'logs',stdout:result.stdout,stderr:result.stderr,truncated:payload.truncated===true});return;}
          if(payload.type==='result'&&phase==='running')finish('ok',payload);if(payload.type==='error')finish('error',payload);
        }
        root.addEventListener('message',onMessage);result._messageCleanup=()=>root.removeEventListener('message',onMessage);frame.srcdoc=frameHTML(runId);root.document.body.appendChild(frame);
      });
    })().catch(failure=>{if(settled)return result;settled=true;result.status=options.signal?.aborted?'cancelled':'error';result.stderr=publicError(failure);result.durationMs=now()-start;stop();return result;});
    try{return await Promise.race([execution,cancellation]);}
    finally{root.clearTimeout(totalTimer);root.clearTimeout(executionTimer);result._cleanup?.();result._messageCleanup?.();delete result._cleanup;delete result._messageCleanup;delete result._runTimer;}
  }
  return {VERSION,PACKAGES,run};
});
