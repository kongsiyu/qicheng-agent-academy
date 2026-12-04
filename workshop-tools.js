/* Product-owned executors. Only actual selected bytes and current project files are supplied. */
(function(root,factory){const cjs=typeof module==='object'&&module.exports,api=factory(root,cjs?require('./workshop-assets.js'):root.AcademyWorkshopAssets,cjs?require('./workshop-project.js'):root.AcademyWorkshopProject);if(cjs)module.exports=api;else root.AcademyWorkshopTools=api;})(typeof globalThis!=='undefined'?globalThis:this,function(root,Assets,Project){
  'use strict';
  const fail=message=>{throw new Error(message);},own=(v,k)=>Object.prototype.hasOwnProperty.call(v,k);
  function options(value,allowed,required=[]){if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!allowed.includes(k))||required.some(k=>!own(value,k)))fail('工具参数格式不正确');}
  const stopped=signal=>{if(signal?.aborted)throw Object.assign(Error('已停止工具操作。'),{code:'cancelled'});};
  const encode=value=>new TextEncoder().encode(value).buffer;
  function generatedPath(value,limit=240){if(typeof value!=='string'||!value||value.length>limit||value.startsWith('/')||/[\\:\u0000-\u001f\u007f]/.test(value)||value.split('/').some(part=>!part||part==='.'||part==='..'))fail('工具输出的原始相对路径无效');return value;}
  const outputRef=item=>({id:item.id,name:item.name,mime:item.mime,size:item.size,sha256:item.sha256,...(item.metadata?.generatedPath?{generatedPath:item.metadata.generatedPath,metadata:{generatedPath:item.metadata.generatedPath}}:{})});
  const inputName=item=>item.role==='output'&&typeof item.metadata?.generatedPath==='string'&&!/[\\/]/.test(item.metadata.generatedPath)?item.metadata.generatedPath:item.name;
  function create({store,onEvent=()=>{},projectAPI=Project,excel=root.AcademyWorkshopExcel,python=root.AcademyWorkshopPython,preview=root.AcademyWorkshopBrowser}={}){
    const available=()=>[...(excel?.inspect?['excel.inspect']:[]),...(python?.run?['python.run']:[]),...(preview?.run?['preview.run']:[])];
    async function execute({call,record,signal}){
      stopped(signal);let args;
      try{args=JSON.parse(call.arguments);}catch{fail('工具参数不是可读取的JSON');}
      const start=Date.now(),inputRefs=[],artifacts=[],outputs=[],pendingOutputs=[];
      try{
        let data,stdout='',stderr='',status='ok',error=null;
        if(call.name==='excel.inspect'){
          options(args,['assetId','sheet','maxRows'],['assetId']);if(typeof args.assetId!=='string')fail('请选择本项目中的工作簿');
          const asset=await store.read(record.projectId,args.assetId);stopped(signal);inputRefs.push({source:'asset',id:asset.id,name:asset.name,sha256:asset.sha256,size:asset.size});onEvent({text:'正在读取工作簿 '+asset.name+'…'});
          if(!excel?.inspect)fail('工作簿读取组件尚未载入');const inspected=await excel.inspect({asset,...(own(args,'sheet')?{sheet:args.sheet}:{}),...(own(args,'maxRows')?{maxRows:args.maxRows}:{}),signal});
          data={asset:inspected.asset,parser:inspected.parser,sheetNames:inspected.sheetNames,allSheets:inspected.allSheets,selectedSheet:{name:inspected.selectedSheet.name,range:inspected.selectedSheet.range,rowCount:inspected.selectedSheet.rowCount,columnCount:inspected.selectedSheet.columnCount,rowCountBasis:inspected.selectedSheet.rowCountBasis,rows:inspected.selectedSheet.sample.rows.map(row=>({rowNumber:row.rowNumber,values:row.cells.map(cell=>cell.value),types:row.cells.map(cell=>cell.type),addresses:row.cells.map(cell=>cell.address)})),formulas:inspected.selectedSheet.sample.rows.flatMap(row=>row.cells.filter(cell=>cell.formula!==null).map(cell=>({address:cell.address,formula:cell.formula,value:cell.value,cache:cell.formulaCache}))),tables:inspected.selectedSheet.tables,headerInferred:false,truncated:inspected.selectedSheet.sample.truncated,errors:inspected.selectedSheet.errors},formulaPolicy:inspected.formulaPolicy,execution:inspected.execution,errors:inspected.errors};
        }else if(call.name==='python.run'){
          options(args,['scriptArtifactId','inputIds','packages','outputPaths'],['scriptArtifactId','inputIds']);
          if(typeof args.scriptArtifactId!=='string'||!Array.isArray(args.inputIds)||args.inputIds.length>12||args.inputIds.some(id=>typeof id!=='string')||new Set(args.inputIds).size!==args.inputIds.length)fail('脚本或输入文件参数无效');
          const script=record.artifacts.find(item=>item.id===args.scriptArtifactId&&item.kind==='file'&&/\.py$/i.test(item.path));if(!script)fail('先在当前项目保存完整的.py脚本，再调用运行');
          if(args.packages!==undefined&&(!Array.isArray(args.packages)||args.packages.some(name=>!['pandas','openpyxl','matplotlib'].includes(name))))fail('当前Python支持pandas、openpyxl、matplotlib及标准库');
          const inputs=await Promise.all(args.inputIds.map(id=>store.read(record.projectId,id)));stopped(signal);
          // Text artifacts can be used as explicit inputs as well; real raw inputs
          // retain their filenames, and scripts remain available for rerunning.
          const fileInputs=inputs.map(item=>({id:item.id,name:inputName(item),bytes:item.bytes.slice(0)}));
          if(new Set(fileInputs.map(item=>item.name)).size!==fileInputs.length)fail('选择了同一路径的多个版本，请只选择本次要使用的一个版本');
          for(const input of fileInputs){const sha256=await Assets.hash(input.bytes),source=inputs.find(item=>item.id===input.id);if(sha256!==source.sha256)fail('输入文件内容校验不一致，请重新选择原文件');inputRefs.push({source:'asset',id:input.id,name:source.name,sha256,size:input.bytes.byteLength,runtimePath:'/input/'+input.name});}
          const usedNames=new Set(fileInputs.map(item=>item.name));
          for(const item of projectAPI.files(record).filter(item=>!/[\\/]/.test(item.path)&&item.id!==script.id)){if(usedNames.has(item.path)||fileInputs.length>=8)continue;const bytes=encode(item.content);fileInputs.push({id:item.id,name:item.path,bytes});inputRefs.push({source:'artifact',id:item.id,path:item.path,revision:item.revision,sha256:await Assets.hash(bytes),size:bytes.byteLength,runtimePath:'/input/'+item.path});usedNames.add(item.path);}
          const scriptBytes=encode(script.content),scriptHash=await Assets.hash(scriptBytes);stopped(signal);
          onEvent({text:'正在运行Python，核对实际文件与计算结果…'});
          if(!python?.run)fail('Python执行组件尚未载入');
          const result=await python.run({code:script.content,inputs:fileInputs,packages:args.packages||[],...(own(args,'outputPaths')?{outputPaths:args.outputPaths}:{})},{signal,onEvent:event=>onEvent({text:event.message||event.text||'Python正在运行…'}),timeoutMs:30000});
          stopped(signal);status=result.status==='ok'?'ok':'error';stdout=String(result.stdout||'').slice(0,16000);stderr=String(result.stderr||'').slice(0,12000);if(status!=='ok')error={code:result.status,message:stderr||'脚本没有成功完成，请根据实际错误修订后再运行。'};
          for(const file of status==='ok'?result.files||[]:[]){const path=generatedPath(file.name);pendingOutputs.push({name:path.split('/').pop(),bytes:file.bytes,role:'output',runId:result.runId,metadata:{generatedPath:path}});}
          data={runId:result.runId,runtimeVersion:result.runtimeVersion,script:{id:script.id,path:script.path,revision:script.revision,sha256:scriptHash,size:scriptBytes.byteLength},inputRefs,inputSummary:result.inputSummary,outputs:[],executionStatus:result.status};
        }else if(call.name==='preview.run'){
          options(args,['entryId','actions','width'],['entryId','actions']);if(!preview?.run)fail('当前项目页面操作组件尚未载入');
          onEvent({text:'正在打开本项目页面，按实际操作核查…'});data=await preview.run(record,{entryId:args.entryId,actions:args.actions,width:args.width||375,signal});if(data.status==='error')status='error';
        }else fail('当前工具不可用');
        stopped(signal);if(!store?.putBatch)fail('工具文件组件尚未支持完整运行保存，请刷新页面后重试');
        // Byte outputs and their receipt commit together, including quota failures.
        const saved=await store.putBatch(record.projectId,pendingOutputs,{receipt:files=>{
          stopped(signal);const refs=files.map(outputRef);if(call.name==='python.run')data.outputs=refs;
          const receipt={callId:call.id,name:call.name,status,inputRefs,fileVersions:projectAPI.files(record).map(file=>({id:file.id,revision:file.revision,path:file.path})),startedAt:new Date(start).toISOString(),durationMs:Date.now()-start,data,stdout,stderr,outputs:refs,error};
          return {name:'execution-'+call.id+'.json',bytes:encode(JSON.stringify(receipt,null,2)),role:'output',runId:'call-'+call.id};
        }});stopped(signal);
        for(const file of saved.files){outputs.push(Assets.manifest(file));if(/\.(?:csv|md|txt|json|py)$/i.test(file.name)&&file.size<=128*1024){let content;try{content=new TextDecoder('utf-8',{fatal:true}).decode(file.bytes);}catch{continue;}const id='tool-'+file.id.slice(6),original='results/'+file.metadata.generatedPath,conflict=record.artifacts.some(item=>item.kind==='file'&&item.path===original&&item.id!==id),path=conflict||original.length>240||/[?#%]/.test(original)?'results/'+file.id+'.'+file.name.split('.').pop():original;artifacts.push({id,kind:'file',title:file.name,path,content});}}
        if(saved.receipt)outputs.push(Assets.manifest(saved.receipt));
        return {status,data,stdout,stderr,outputs,artifacts,inputRefs,durationMs:Date.now()-start,error};
      }catch(error){stopped(signal);return {status:'error',data:null,stdout:'',stderr:'',outputs:[],artifacts:[],inputRefs,durationMs:Date.now()-start,error:{code:error.code||'tool',message:error.message||'工具未完成'}};}
    }
    return {available,execute};
  }
  function packageFiles(rawRecord,rawAssets){
    const record=Project.normalize(rawRecord),assets=Assets.normalizeAll(rawAssets),files=[],entries=[],warnings=[],names=new Set(['start-here.md','manifest.json']);
    if(assets.some(item=>item.projectId!==record.projectId))fail('文件包不能包含其他项目的文件');
    for(const asset of assets)if(Assets.hashSync(asset.bytes)!==asset.sha256)fail('文件内容校验不一致：'+asset.name);
    function add(path,bytes,source){
      generatedPath(path,300);let actual=path;
      if(names.has(actual.toLowerCase())){actual='history/path-conflicts/'+String(files.length+1).padStart(3,'0')+'/'+path;warnings.push('路径冲突：'+path+' 已保留为 '+actual);}
      if(actual.length>300)fail('文件包路径过长：'+actual);names.add(actual.toLowerCase());
      const copy=Object.prototype.toString.call(bytes)==='[object ArrayBuffer]'?bytes.slice(0):new Uint8Array(bytes.buffer,bytes.byteOffset,bytes.byteLength).slice().buffer;
      files.push({name:actual,bytes:copy});entries.push({...source,path:actual,size:copy.byteLength,sha256:Assets.hashSync(copy)});return actual;
    }
    const assetSource=asset=>({source:'asset',id:asset.id,sourcePath:asset.name,role:asset.role,version:{storedName:asset.name,createdAt:asset.createdAt,runId:asset.runId},...(asset.metadata.generatedPath?{generatedPath:asset.metadata.generatedPath}:{})});
    const receipts=[];
    for(const asset of assets.filter(item=>item.role==='output'&&/^execution-.*\.json$/i.test(item.name))){
      let value;try{value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(asset.bytes));}catch{}
      const path=add('evidence/'+asset.name,asset.bytes,assetSource(asset));
      if(value&&typeof value.callId==='string'&&['excel.inspect','python.run','preview.run'].includes(value.name)&&typeof value.startedAt==='string'&&Number.isFinite(Date.parse(value.startedAt))&&Array.isArray(value.outputs))receipts.push({asset,value,path});
      else warnings.push('无法解析执行回执：'+path+'，已原样保留。');
    }
    const successful=receipts.filter(item=>item.value.name==='python.run'&&item.value.status==='ok'&&item.value.data?.executionStatus==='ok').sort((a,b)=>Date.parse(b.value.startedAt)-Date.parse(a.value.startedAt)||b.asset.createdAt.localeCompare(a.asset.createdAt)||b.asset.id.localeCompare(a.asset.id));
    const latest=successful[0]||null,projected=new Set(),currentPaths=[];
    if(latest){
      const candidates=[],seen=new Set();let complete=true;
      for(const ref of latest.value.outputs){
        const asset=assets.find(item=>item.id===ref?.id&&item.role==='output'),path=ref?.generatedPath||ref?.metadata?.generatedPath;
        if(!asset||asset.sha256!==ref.sha256){warnings.push('最新成功运行的输出缺失或哈希不一致：'+String(ref?.id||'未知文件')+'；未投影当前 results/。');complete=false;continue;}
        if(!path){warnings.push('旧回执缺少 generatedPath：'+asset.name+'；保留存储原名，不猜测去掉 -v2，未投影当前 results/。');complete=false;continue;}
        try{generatedPath(path);}catch{warnings.push('最新成功运行包含无效原始路径；未投影当前 results/。');complete=false;continue;}
        if(asset.runId!==latest.value.data.runId||asset.metadata.generatedPath&&asset.metadata.generatedPath!==path||seen.has(path.toLowerCase())){warnings.push('最新成功运行的路径或运行归属不一致：'+asset.name+'；未投影当前 results/。');complete=false;continue;}
        seen.add(path.toLowerCase());candidates.push({asset,path});
      }
      if(complete)for(const {asset,path} of candidates){currentPaths.push(add('results/'+path,asset.bytes,assetSource(asset)));projected.add(asset.id);}
      const script=latest.value.data?.script,current=record.artifacts.find(item=>item.id===script?.id&&item.kind==='file');
      if(script?.sha256&&(!current||Assets.hashSync(encode(current.content))!==script.sha256))warnings.push('项目当前脚本与最新成功运行的脚本哈希不同；results/ 只对应回执中的那一次运行，请核对历史版本。');
    }else if(['excel-analysis','monthly-review'].includes(record.projectId))warnings.push('没有可核实的成功 Python 运行回执；本包没有标为当前运行的 results/。');
    const receiptIds=new Set(receipts.map(item=>item.asset.id));
    // Invalid receipt files were already retained in evidence as well.
    for(const asset of assets.filter(item=>item.role==='output'&&/^execution-.*\.json$/i.test(item.name)))receiptIds.add(asset.id);
    for(const [index,asset] of assets.entries()){
      if(asset.role==='input')add('input/'+asset.name,asset.bytes,assetSource(asset));
      else if(!projected.has(asset.id)&&!receiptIds.has(asset.id))add('history/outputs/'+String(index+1).padStart(3,'0')+'/'+asset.name,asset.bytes,assetSource(asset));
    }
    for(const [index,file] of Project.files(record).entries())add(file.id.startsWith('tool-')?'history/artifacts/'+String(index+1).padStart(3,'0')+'/'+file.path:file.path,encode(file.content),{source:'artifact',id:file.id,sourcePath:file.path,version:{revision:file.revision,projectRevision:record.revision},generated:file.id.startsWith('tool-')});
    for(const [index,snapshot] of record.history.entries())for(const [fileIndex,file] of snapshot.files.entries())add('history/versions/'+String(index+1).padStart(3,'0')+'/'+String(fileIndex+1).padStart(3,'0')+'/'+file.path,encode(file.content),{source:'artifact-history',id:file.id,sourcePath:file.path,version:{revision:file.revision,projectRevision:snapshot.revision,snapshotId:snapshot.id,at:snapshot.at},generated:file.id.startsWith('tool-')});
    const run=latest?{callId:latest.value.callId,runId:latest.value.data.runId,startedAt:latest.value.startedAt,receiptPath:latest.path,projected:currentPaths.length>0,script:latest.value.data.script||null,inputRefs:latest.value.inputRefs||[],outputPaths:currentPaths}:null;
    const reports=currentPaths.filter(path=>/\.md$/i.test(path)&&!/(?:^|\/)readme\.md$/i.test(path)),markdownPaths=reports.length?reports:currentPaths.filter(path=>/\.md$/i.test(path));
    const html=Project.files(record).filter(item=>/\.html?$/i.test(item.path)),entry=html.find(item=>item.path==='index.html')||html[0],entryPath=entry&&entries.find(item=>item.source==='artifact'&&item.id===entry.id)?.path;
    const readmePath=entries.find(item=>item.source==='artifact'&&/(?:^|\/)readme\.md$/i.test(item.path))?.path||currentPaths.find(path=>/(?:^|\/)readme\.md$/i.test(path));
    const guide=['# 从这里开始','','解压整个文件包后查看作品。打包及工具执行成功不代表用户已经验收。','',
      entryPath?'网页入口：['+entryPath+']('+entryPath+')。用浏览器打开此文件，并保留同包文件的目录关系。':'',
      markdownPaths.length?'当前报告：\n'+markdownPaths.map(path=>'- ['+path+']('+path+')').join('\n'):'',
      readmePath?'打开或复跑方法：['+readmePath+']('+readmePath+')。':'',
      !entryPath&&!markdownPaths.length?'请先查看根目录的作品文件；当前没有可由执行回执还原的报告。':'',
      '', '## 文件位置','','- 根目录：当前作者文件，保留项目中的相对路径。','- input/：输入原件。',
      currentPaths.length?'- results/：最近成功运行的结果，报告与图表保留原始名称，可按相对引用一起打开。':'',
      '- evidence/：执行回执，需要回查实际操作时查看。','- history/：过去结果、文件历史和路径冲突备份。','- manifest.json：文件来源、版本与哈希，供接手复核。',
      ...(latest?['','## 当前结果的来源','','最近成功运行：'+latest.value.data.runId+'；开始时间：'+latest.value.startedAt+'。','执行证据：['+latest.path+']('+latest.path+')。','重新运行时按脚本及README设置本地路径；原件在input/，报告和图表的相对路径应保留。']:[]),
      ...(warnings.length?['','## 需要留意','',...warnings.map(value=>'- '+value)]:[]),
      '','结论、口径、图表和交付是否符合用途，仍需结合实际观察验收。',''].join('\n');
    files.push({name:'START-HERE.md',bytes:encode(guide)});entries.push({source:'package-guide',id:'package-start-here',path:'START-HERE.md',size:files.at(-1).bytes.byteLength,sha256:Assets.hashSync(files.at(-1).bytes),version:{projectRevision:record.revision}});
    files.push({name:'manifest.json',bytes:encode(JSON.stringify({schemaVersion:1,projectId:record.projectId,projectRevision:record.revision,latestSuccessfulRun:run,warnings,files:entries},null,2))});
    return files;
  }
  return {create,packageFiles};
});
