/* Product-owned bounded tool loop. Executors, not model text, produce tool results. */
(function(root,factory){
  const project=typeof module==='object'&&module.exports?require('./workshop-project.js'):root.AcademyWorkshopProject;
  const coach=typeof module==='object'&&module.exports?require('./workshop-coach.js'):root.AcademyWorkshopCoach;
  const api=factory(project,coach);
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.AcademyWorkshopAgent=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(P,Coach){
  'use strict';
  const LIMITS=Object.freeze({modelTurns:8,toolCalls:12,totalMs:600000});
  const own=(value,key)=>Object.prototype.hasOwnProperty.call(value,key);
  const clone=value=>JSON.parse(JSON.stringify(value));
  const now=()=>new Date().toISOString();
  const object=value=>Boolean(value&&typeof value==='object'&&!Array.isArray(value));
  const messageOf=error=>typeof error?.message==='string'?error.message:String(error||'工具执行失败');
  const error=(code,message)=>Object.assign(new Error(message),{code});
  function canonical(value){if(Array.isArray(value))return value.map(canonical);if(object(value))return Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])]));return value;}
  function limit(value,maximum){return Number.isInteger(value)&&value>0?Math.min(value,maximum):maximum;}
  function bounded(value){
    let truncated=false,count=0;
    function visit(item,depth=0){
      if(++count>1600||depth>8){truncated=true;return '[已截断]';}
      if(typeof item==='string'){if(item.length>4000)truncated=true;return item.slice(0,4000);}
      if(item===null||typeof item==='boolean'||typeof item==='number'&&Number.isFinite(item))return item;
      if(Array.isArray(item)){if(item.length>40)truncated=true;return item.slice(0,40).map(child=>visit(child,depth+1));}
      if(!object(item))return null;
      const result={};const keys=Object.keys(item);if(keys.length>40)truncated=true;
      for(const key of keys.slice(0,40)){if(['__proto__','constructor','prototype','blob','base64','bytes','key','apiKey','token','artifacts'].includes(key))continue;const descriptor=Object.getOwnPropertyDescriptor(item,key);if(descriptor&&own(descriptor,'value'))result[key]=visit(descriptor.value,depth+1);}
      return result;
    }
    const data=visit(value);
    if(JSON.stringify(data).length>24000){truncated=true;for(const key of ['data','stdout','stderr','checks'])if(object(data)&&own(data,key))data[key]={truncated:true,excerpt:JSON.stringify(data[key]).slice(0,2000)};}
    return {value:data,truncated};
  }
  function fingerprint(call,record,assets){
    const args=JSON.parse(call.arguments);
    let sources;
    // Python also receives top-level project text files in /input. Track all
    // candidates conservatively so edits, renames and injection-order changes
    // cannot reuse a calculation made with older definitions or other inputs.
    if(call.name==='python.run')sources=P.files(record).filter(item=>item.id===args.scriptArtifactId||!/[\\/]/.test(item.path)).map(item=>({id:item.id,path:item.path,revision:item.revision,content:item.content}));
    else if(call.name==='preview.run')sources=P.files(record).map(item=>({id:item.id,revision:item.revision}));
    else sources=[];
    const ids=call.name==='excel.inspect'?[args.assetId]:call.name==='python.run'?(Array.isArray(args.inputIds)?args.inputIds:[]):[];
    const inputs=assets.filter(item=>ids.includes(item.id)).map(item=>({id:item.id,name:item.name||'',generatedPath:item.metadata?.generatedPath||'',sha256:item.sha256||'',size:item.size||0})).sort((a,b)=>a.id.localeCompare(b.id));
    return JSON.stringify(canonical({name:call.name,args,sources,inputs}));
  }
  function aggregateUndo(original,current){
    const before=new Map(original.artifacts.map(item=>[item.id,item])),changes=[];
    for(const item of current.artifacts){const old=before.get(item.id)||null;if(!old||['kind','title','content','path'].some(key=>old[key]!==item[key]))changes.push({id:item.id,before:old,afterRevision:item.revision});}
    while(changes.length&&new TextEncoder().encode(JSON.stringify(changes)).length>512*1024)changes.shift();
    return changes.length?{changes,at:now()}:original.chat.undo;
  }
  function preferAnalysisReport(record,response,message,results){
    if(!['excel-analysis','monthly-review'].includes(record.projectId))return record;
    const request=message.replace(/(?:不需要|不用|不要|无需)[^，。；\n]{0,12}(?:源码|源代码|脚本|代码)/g,'');
    const asksForSource=/(?:查看|看|打开|显示|展示|给我|只要)[^，。；\n]{0,10}(?:源码|源代码|脚本|代码|\.py\b)|(?:源码|源代码)[^，。；\n]{0,6}(?:给我|显示|展示)/i.test(request);
    if(asksForSource)return record;
    const focused=record.artifacts.find(item=>item.id===record.selectedArtifactId);
    if(response.focus&&focused&&!(focused.kind==='file'&&/\.(?:py|csv|json|txt)$/i.test(focused.path)))return record;
    if(focused&&!(focused.kind==='file'&&/\.(?:py|csv|json|txt)$/i.test(focused.path)))return record;
    for(const result of results.slice().reverse()){
      if(result.name!=='python.run'||result.status!=='ok'||!Array.isArray(result.artifactRefs))continue;
      const script=result.data?.script;
      if(script&&record.artifacts.some(item=>item.id===script.id&&item.revision!==script.revision))continue;
      const reports=result.artifactRefs.map(ref=>record.artifacts.find(item=>item.id===ref.id&&item.revision===ref.revision&&item.kind==='file'&&/\.md$/i.test(item.path)&&!/(?:^|\/)readme\.md$/i.test(item.path))).filter(Boolean);
      const report=reports.find(item=>/(?:^|\/)report\.md$/i.test(item.path))||reports.find(item=>/report|报告|复盘|分析/i.test(item.path+' '+item.title));
      if(report)return P.select(record,report.id);
    }
    return record;
  }
  async function run(config,input,options={}){
    if(!object(input))throw error('request','项目Agent请求无效。');
    const original=P.normalize(input.record),message=typeof input.message==='string'?input.message.trim():'';
    if(!message||message.length>1200)throw error('request','请填写1200字以内的项目需求。');
    let working=P.setChat(original,{outbox:message}),previousAssistant='';
    const turnId='turn-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,9);
    const results=(Array.isArray(input.toolResults)?input.toolResults:[]).slice(-6).filter(result=>object(result)&&['ok','error'].includes(result.status)&&Coach.TOOL_NAMES.includes(result.name)).map(result=>bounded(result).value),ids=new Map(),byCallId=new Map(),successful=new Map(),repeatedErrors=new Map();
    let assets=Array.isArray(input.assets)?clone(input.assets):[],round=0,toolCount=0,timedOut=false,closed=false;
    const controller=new AbortController(),limits={modelTurns:limit(options.limits?.modelTurns,LIMITS.modelTurns),toolCalls:limit(options.limits?.toolCalls,LIMITS.toolCalls),totalMs:limit(options.limits?.totalMs,LIMITS.totalMs)};
    const onAbort=()=>controller.abort();
    if(options.signal?.aborted)controller.abort();else options.signal?.addEventListener('abort',onAbort,{once:true});
    const timer=setTimeout(()=>{timedOut=true;controller.abort();},limits.totalMs);
    function check(){if(controller.signal.aborted)throw error(timedOut?'timeout':'cancelled',timedOut?'本轮Agent已到运行时限，已保存成功产物与原消息，可以继续。':'本轮操作已停止，原消息与已成功产物保留。');}
    async function waiting(promise){
      check();let stop;
      const cancelled=new Promise((_resolve,reject)=>{stop=()=>reject(error(timedOut?'timeout':'cancelled',timedOut?'本轮Agent已到运行时限。':'本轮操作已停止。'));controller.signal.addEventListener('abort',stop,{once:true});});
      try{const value=await Promise.race([Promise.resolve(promise),cancelled]);check();return value;}finally{controller.signal.removeEventListener('abort',stop);}
    }
    function event(type,text,extra={}){if(closed)return;try{options.onEvent?.({turnId,type,text,round,...extra});}catch{}}
    async function publish(phase){
      check();if(typeof options.onRecord==='function'){const accepted=await waiting(options.onRecord(P.normalize(working),{turnId,phase,round}));if(accepted===false)throw error('stale','项目已有更新，本轮未覆盖新的编辑；原消息与成功产物保留。');}
      check();
    }
    function remember(result){results.push(result);if(results.length>12)results.shift();}
    const outputsCurrent=result=>!Array.isArray(result?.artifactRefs)||result.artifactRefs.every(ref=>working.artifacts.some(item=>item.id===ref.id&&item.revision===ref.revision));
    try{
      await publish('draft');
      const available=typeof options.executeTool==='function'?(Array.isArray(options.availableTools)?Coach.TOOL_NAMES.filter(name=>options.availableTools.includes(name)):Coach.TOOL_NAMES.slice()):[];
      if(input.intent==='review'){
        event('model','正在深入评审当前作品…');
        const response=await waiting(Coach.reply(config,{record:working,message,review:input.review,intent:'review'},{signal:controller.signal,onDelta:partial=>{if(!closed&&!controller.signal.aborted)options.onDelta?.(partial);},fetch:options.fetch}));
        if(response.toolCalls?.length)throw error('response','独立评审不能执行工具操作。');
        working=Coach.apply(working,response,message);await publish('final');event('complete','评审报告已保存。');return working;
      }
      for(round=1;round<=limits.modelTurns;round++){
        event('model',round===1?'正在安排读取、处理与核对…':'正在根据实际结果修订并继续…');
        const response=await waiting(Coach.reply(config,{record:working,message,review:input.review,assets,toolResults:results.slice(-6),availableTools:available,intent:'coach',...(round>1?{continuation:{round,assistant:previousAssistant}}:{})},{signal:controller.signal,onDelta:partial=>{if(!closed&&!controller.signal.aborted)options.onDelta?.(partial);},fetch:options.fetch}));
        check();
        if(response.artifacts.length){working=P.applyArtifacts(working,response.artifacts,{source:'model',rememberUndo:false});if(response.focus&&working.artifacts.some(item=>item.id===response.focus))working=P.select(working,response.focus);await publish('draft');}
        const calls=response.toolCalls||[];
        const plan=JSON.stringify({text:response.text.slice(0,1200),toolCalls:calls.map(call=>{const args=JSON.parse(call.arguments);return {id:call.id,name:call.name,...Object.fromEntries(['scriptArtifactId','assetId','entryId'].filter(key=>typeof args[key]==='string').map(key=>[key,args[key].slice(0,100)]))};})});
        previousAssistant=plan.length>3000?plan.slice(0,2960)+' [操作计划已截断]':plan;
        if(!calls.length){
          const last=results.at(-1),unresolved=last&&(last.status==='error'||Array.isArray(last.checks)&&last.checks.some(check=>check?.passed===false));
          const notice=unresolved?'\n\n执行记录：最近一次工具操作或核对仍未成功，不能据此认定任务已完成；已保留实际结果与产物。':'';
          const finalResponse=notice?{...response,text:response.text.slice(0,3000-notice.length)+notice}:response;
          working=Coach.apply(working,finalResponse,message);working=preferAnalysisReport(working,finalResponse,message,results);working=P.setChat(working,{undo:aggregateUndo(original,working)});await publish('final');event('complete',unresolved?'本轮回复已保存，最近的工具步骤仍待处理。':'本轮处理已完成，产物与实际结果已保留。');return working;
        }
        for(const call of calls){
          check();if(++toolCount>limits.toolCalls)throw error('tool-limit','本轮已到工具调用上限，已保存成功产物；可以继续处理尚未完成的部分。');
          const identity=fingerprint(call,working,assets),previous=ids.get(call.id);ids.set(call.id,identity);
          let result;
          if(previous&&previous!==identity)result={status:'error',error:{code:'call-id-reused',message:'此调用编号已用于不同输入，请为修订后的操作使用新编号。'}};
          else if(previous&&byCallId.has(call.id))result=outputsCurrent(byCallId.get(call.id))?{...byCallId.get(call.id),cached:true}:{status:'error',error:{code:'call-id-reused',message:'此前输出已有变化，请为需要重新核对的操作使用新调用编号。'}};
          else if(successful.has(identity)&&outputsCurrent(successful.get(identity)))result={...successful.get(identity),cached:true};
          else if(!available.includes(call.name))result={status:'error',error:{code:'tool-unavailable',message:'本轮执行器没有提供此工具，请根据实际可用能力调整。'}};
          else{
            event('tool-start',({'excel.inspect':'正在读取工作表…','python.run':'正在计算与核对…','preview.run':'正在操作当前作品并核对结果…'})[call.name],{callId:call.id,name:call.name});
            const startedAt=now(),start=Date.now();
            try{
              const raw=await waiting(options.executeTool({call:clone(call),record:P.normalize(working),signal:controller.signal}));
              if(!object(raw)||!['ok','error'].includes(raw.status))throw error('tool-result','工具没有返回明确的成功或失败结果。');
              if(raw.callId!==undefined&&raw.callId!==call.id||raw.name!==undefined&&raw.name!==call.name||raw.turnId!==undefined&&raw.turnId!==turnId)throw error('tool-result','工具结果与当前调用不匹配。');
              const clipped=bounded(raw);result={...clipped.value,truncated:clipped.truncated||clipped.value.truncated,startedAt,durationMs:Date.now()-start};
              if(raw.status==='ok'&&raw.artifacts!==undefined){
                if(!Array.isArray(raw.artifacts)||raw.artifacts.some(item=>item?.kind!=='file'))throw error('tool-artifacts','工具只能登记实际生成的标准文件。');
                working=P.applyArtifacts(working,raw.artifacts,{source:'model',rememberUndo:false});result.artifactRefs=raw.artifacts.map(item=>{const saved=working.artifacts.find(artifact=>artifact.id===item.id);return {id:saved.id,path:saved.path,revision:saved.revision};});await publish('tool');
              }
              if(raw.status==='ok'&&Array.isArray(raw.outputs)){
                for(const output of raw.outputs){if(!object(output)||typeof output.id!=='string')continue;const asset={id:output.id,name:typeof output.name==='string'?output.name:'',mime:typeof output.mime==='string'?output.mime:'',size:Number.isSafeInteger(output.size)?output.size:0,sha256:typeof output.sha256==='string'?output.sha256:'',metadata:typeof output.metadata?.generatedPath==='string'?{generatedPath:output.metadata.generatedPath}:{},role:'output'};assets=assets.filter(item=>item.id!==asset.id).concat(asset);}
              }
            }catch(failure){check();if(failure?.code==='stale')throw failure;result={status:'error',startedAt,durationMs:Date.now()-start,error:{code:failure?.code||'execution',message:messageOf(failure).slice(0,2000)}};}
          }
          result={...result,turnId,callId:call.id,name:call.name};remember(result);byCallId.set(call.id,result);
          if(result.status==='ok')successful.set(identity,result);
          event('tool-result',result.status==='ok'?'这项操作已返回实际结果，正在继续核对。':'发现一处问题，正在把实际错误交回导师修订。',{callId:call.id,name:call.name,status:result.status,cached:!!result.cached});
          if(result.status==='error'){
            const key=identity+'\n'+String(result.error?.code||result.error?.message||'tool-error');const count=(repeatedErrors.get(key)||0)+1;repeatedErrors.set(key,count);
            if(count>=3)throw error('repeated-tool-error','同一输入连续出现相同工具错误三次，已停止重试。原消息、错误与成功产物保留。');
          }
        }
      }
      throw error('model-limit','本轮已到模型决策次数上限，已保存成功产物与实际结果；尚未完成的部分可以继续。');
    }catch(failure){
      const controlled=failure instanceof Error?failure:error('agent',messageOf(failure));
      if(!controlled.code)controlled.code='agent';
      // Keep partial artifacts and the original user turn; no final chat or
      // delivery record is invented on cancellation, limits or execution errors.
      working=P.setChat(working,{messages:original.chat.messages,outbox:message,undo:aggregateUndo(original,working)});
      controlled.record=working;controlled.turnId=turnId;controlled.toolResults=results.slice();
      event('paused',controlled.message,{code:controlled.code});throw controlled;
    }finally{closed=true;clearTimeout(timer);options.signal?.removeEventListener('abort',onAbort);controller.abort();}
  }
  return {run,LIMITS};
});
