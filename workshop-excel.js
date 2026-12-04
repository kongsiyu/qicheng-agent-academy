/* Read actual OOXML workbook bytes. Never executes formulas, macros, links or network requests. */
(function(root,factory){
  const node=typeof module==='object'&&module.exports;
  const worker=!node&&!root.document&&typeof root.importScripts==='function';
  if(worker&&!root.XLSX)root.importScripts(new URL('./assets/vendor/xlsx.full.min.js',root.location.href).href);
  const api=factory(root,node?require('./assets/vendor/xlsx.full.min.js'):root.XLSX,node?require('node:crypto').webcrypto:root.crypto,worker);
  if(node)module.exports=api;else root.AcademyWorkshopExcel=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(root,XLSX,crypto,workerContext){
  'use strict';
  const LIMITS=Object.freeze({bytes:5*1024*1024,sheetRows:20000,sampleRows:20,sampleColumns:30,sheets:100,zipEntries:2000,expandedBytes:64*1024*1024,cellText:500});
  const moduleURL=root.document?.currentScript?.src||'';
  const own=(value,key)=>Object.prototype.hasOwnProperty.call(value,key);
  const issue=(code,message)=>({code,message});
  function fail(code,message){throw Object.assign(new Error(message),{code});}
  function cancelled(){return Object.assign(new Error('已停止工作簿检查。'),{code:'cancelled',name:'AbortError'});}
  function checkSignal(signal){if(signal?.aborted)throw cancelled();}
  function cleanText(value,max,label,empty=false){if(typeof value!=='string'||value.length>max||/[\u0000-\u001f\u007f]/.test(value)||!empty&&!value.trim())fail('input',label+'无效');return value;}
  function binary(value){
    if(Object.prototype.toString.call(value)==='[object ArrayBuffer]')return new Uint8Array(value.slice(0));
    if(ArrayBuffer.isView(value)&&value.BYTES_PER_ELEMENT===1)return new Uint8Array(value.buffer,value.byteOffset,value.byteLength).slice();
    fail('input','工作簿需要实际ArrayBuffer或字节数组，不能只提供文件名或文字描述。');
  }
  function validate(input){
    if(!input||typeof input!=='object'||!input.asset||typeof input.asset!=='object')fail('input','请提供工作簿资产与实际字节。');
    const raw=input.asset,bytes=binary(raw.bytes);
    if(!bytes.length||bytes.length>LIMITS.bytes)fail('input-limit','工作簿大小需在1字节至5 MiB之间。');
    const id=cleanText(raw.id,160,'资产编号'),name=cleanText(raw.name,240,'文件名');
    if(!/\.xls[xm]$/i.test(name))fail('format','当前检查支持.xlsx和.xlsm工作簿；其他格式请在实际表格工具中转换后提供。');
    const mime=raw.mime===undefined?'':cleanText(raw.mime,160,'MIME',true);
    const sha256=raw.sha256===undefined?'':cleanText(raw.sha256,64,'SHA-256',true).toLowerCase();
    if(sha256&&!/^[a-f0-9]{64}$/.test(sha256))fail('input','SHA-256需为64位十六进制。');
    const maxRows=input.maxRows===undefined?20:input.maxRows;
    if(!Number.isInteger(maxRows)||maxRows<1||maxRows>LIMITS.sampleRows)fail('input-limit','预览行数需为1至20。');
    if(input.sheet!==undefined&&typeof input.sheet!=='string'&&(!Number.isInteger(input.sheet)||input.sheet<0))fail('input','工作表需用真实名称或从0开始的序号选择。');
    return {asset:{id,name,mime,sha256,bytes},sheet:input.sheet,maxRows};
  }
  function zipBounds(bytes){
    if(bytes.length<22||bytes[0]!==0x50||bytes[1]!==0x4b)fail('format','文件不是可读取的OOXML工作簿；加密或其他格式请先在表格工具中检查。');
    const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);let end=-1;
    for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--)if(view.getUint32(i,true)===0x06054b50&&i+22+view.getUint16(i+20,true)===bytes.length){end=i;break;}
    if(end<0)fail('format','工作簿ZIP目录不完整，不能只凭扩展名读取。');
    const count=view.getUint16(end+10,true),directoryBytes=view.getUint32(end+12,true),start=view.getUint32(end+16,true);
    if(view.getUint16(end+4,true)||view.getUint16(end+6,true)||view.getUint16(end+8,true)!==count||count===65535||count>LIMITS.zipEntries||start===0xffffffff||directoryBytes===0xffffffff||start+directoryBytes>end)fail('input-limit','当前检查不支持分卷、ZIP64或过多工作簿内部文件。');
    let offset=start,total=0;const names=new Set(),decoder=new TextDecoder('utf-8');
    for(let index=0;index<count;index++){
      if(offset+46>start+directoryBytes||view.getUint32(offset,true)!==0x02014b50)fail('format','工作簿内部目录损坏。');
      const flags=view.getUint16(offset+8,true),expanded=view.getUint32(offset+24,true),nameSize=view.getUint16(offset+28,true),extra=view.getUint16(offset+30,true),comment=view.getUint16(offset+32,true),next=offset+46+nameSize+extra+comment;
      if(next>start+directoryBytes||flags&1)fail('format','工作簿目录不完整或包含加密文件。');
      total+=expanded;if(expanded===0xffffffff||total>LIMITS.expandedBytes)fail('input-limit','工作簿解压内容超过64 MiB，需先缩小文件再检查。');
      const name=decoder.decode(bytes.subarray(offset+46,offset+46+nameSize));
      if(names.has(name)||name.startsWith('/')||name.split('/').includes('..'))fail('format','工作簿内部路径重复或无效。');
      names.add(name);offset=next;
    }
    if(!names.has('xl/workbook.xml')||!names.has('[Content_Types].xml'))fail('format','文件不含实际XLSX工作簿结构，不能当作Excel读取。');
    return {entryCount:count,expandedBytes:total};
  }
  function decodeXML(value){return String(value||'').replace(/&(?:#(x[0-9a-f]+|\d+)|(amp|lt|gt|quot|apos));/gi,(all,numeric,named)=>{if(numeric){const point=numeric[0].toLowerCase()==='x'?parseInt(numeric.slice(1),16):Number(numeric);return point>0&&point<=0x10ffff?String.fromCodePoint(point):all;}return {amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"}[named.toLowerCase()];});}
  function attrs(tag){const out=Object.create(null);for(const match of tag.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g))out[match[1]]=decodeXML(match[2]??match[3]);return out;}
  function relative(from,target){
    if(!target||/^[a-z][a-z0-9+.-]*:/i.test(target)||target.includes('\\'))return '';
    const parts=target.startsWith('/')?[]:from.split('/').slice(0,-1);
    for(const part of target.split('/')){if(!part||part==='.')continue;if(part==='..'){if(!parts.length)return '';parts.pop();}else parts.push(part);}return parts.join('/');
  }
  function xmlFile(book,path){const bytes=book.files?.[path]?.content;return bytes?new TextDecoder('utf-8').decode(bytes):'';}
  function relationships(book,from){const result=new Map(),path=from.replace(/([^/]+)$/,'_rels/$1.rels');for(const match of xmlFile(book,path).matchAll(/<(?:\w+:)?Relationship\b[^>]*\/?\s*>/g)){const a=attrs(match[0]);if(a.Id&&a.TargetMode!=='External')result.set(a.Id,{path:relative(from,a.Target),type:a.Type||''});}return result;}
  function worksheetParts(book){const rels=relationships(book,'xl/workbook.xml'),parts=new Map();for(const match of xmlFile(book,'xl/workbook.xml').matchAll(/<(?:\w+:)?sheet\b[^>]*\/?\s*>/g)){const a=attrs(match[0]),rel=rels.get(a['r:id']);if(a.name&&rel)parts.set(a.name,rel.path);}return parts;}
  function rangeOf(reference){
    if(!reference)return null;
    if(!/^[A-Z]+[1-9]\d*(?::[A-Z]+[1-9]\d*)?$/.test(reference))return null;
    try{const range=XLSX.utils.decode_range(reference);return range.s.r<=range.e.r&&range.s.c<=range.e.c&&range.e.r<1048576&&range.e.c<16384?range:null;}catch{return null;}
  }
  function tablesOf(book,sheetPart){
    const tables=[],errors=[],relations=relationships(book,sheetPart),xml=xmlFile(book,sheetPart);
    const links=[...xml.matchAll(/<(?:\w+:)?tablePart\b[^>]*\/?\s*>/g)];
    for(const match of links.slice(0,50)){
      const a=attrs(match[0]),rel=relations.get(a['r:id']),source=rel?xmlFile(book,rel.path):'';
      if(!source){errors.push(issue('table-source','工作表引用的结构化表定义缺失。'));continue;}
      const tableTag=source.match(/<(?:\w+:)?table\b[^>]*>/),t=tableTag?attrs(tableTag[0]):{},range=rangeOf(t.ref);
      if(!range){errors.push(issue('table-range','结构化表范围无效。'));continue;}
      const columns=[...source.matchAll(/<(?:\w+:)?tableColumn\b[^>]*>/g)].map(m=>{const c=attrs(m[0]);return {id:c.id||'',name:String(c.name||'').slice(0,200)};});
      tables.push({name:t.name||'',displayName:t.displayName||t.name||'',range:t.ref,headerRowCount:t.headerRowCount===undefined?1:Number(t.headerRowCount),totalsRowCount:Number(t.totalsRowCount||0),columnCount:columns.length,columns:columns.slice(0,30),columnsTruncated:columns.length>30,sourcePart:rel.path});
    }
    if(links.length>50)errors.push(issue('table-preview-limit','只返回前50个结构化表定义。'));
    return {tables,errors};
  }
  function clipped(value){return typeof value==='string'&&value.length>LIMITS.cellText?{value:value.slice(0,LIMITS.cellText),truncated:true}:{value,truncated:false};}
  function cellOf(sheet,row,column){
    const address=XLSX.utils.encode_cell({r:row,c:column}),cell=sheet[address];
    if(!cell)return {address,type:'blank',value:null,formula:null,formulaCache:null};
    const types={s:'string',str:'string',n:'number',b:'boolean',e:'error',d:'date',z:'blank'};
    const original=cell.v===undefined?null:cell.v,normalized=original instanceof Date?original.toISOString():typeof original==='number'&&!Number.isFinite(original)?String(original):original;
    const value=clipped(normalized),formatted=clipped(typeof cell.w==='string'?cell.w:''),formula=typeof cell.f==='string'?clipped(cell.f):null;
    const missingCache=Boolean(formula&&(cell.v===undefined||cell.v===null));
    const result={address,type:missingCache?'unknown':types[cell.t]||'unknown',excelType:cell.t||'',value:value.value,formula:formula?.value||null,formulaCache:formula?(missingCache?'missing':'cached'):null};
    if(formatted.value)result.formatted=formatted.value;
    if(cell.z)result.numberFormat=String(cell.z).slice(0,200);
    if(value.truncated||formatted.truncated||formula?.truncated)result.truncated=true;
    return result;
  }
  function inspectParsed(input){
    if(!XLSX?.read)fail('dependency','本地工作簿读取组件尚未加载。');
    const archive=zipBounds(input.asset.bytes);let book;
    try{book=XLSX.read(input.asset.bytes,{type:'array',cellFormula:true,cellDates:false,cellNF:true,cellHTML:false,cellStyles:false,bookFiles:true,bookVBA:false,sheetRows:LIMITS.sheetRows+1});}catch{fail('parse','无法解析工作簿；文件可能损坏、被加密或格式不受支持。');}
    if(!book.SheetNames.length||book.SheetNames.length>LIMITS.sheets)fail('input-limit','工作簿需包含1至100张工作表。');
    const parts=worksheetParts(book),allSheets=[],sheetTables=new Map();
    for(const name of book.SheetNames){
      const sheet=book.Sheets[name]||{},reference=sheet['!fullref']||sheet['!ref']||'',range=rangeOf(reference),errors=[];
      if(reference&&!range)errors.push(issue('range','工作表范围无效，不能确定行列数。'));
      const blocked=Boolean(range&&range.e.r>=LIMITS.sheetRows);
      if(blocked)errors.push(issue('sheet-row-limit','工作表地址超过20000行检查范围；仅返回范围信息，请缩小工作表后重试。'));
      const declared=tablesOf(book,parts.get(name)||'');sheetTables.set(name,declared);
      allSheets.push({name,range:reference,rowCount:range?range.e.r-range.s.r+1:0,columnCount:range?range.e.c-range.s.c+1:0,firstRow:range?range.s.r+1:null,lastRow:range?range.e.r+1:null,firstColumn:range?range.s.c+1:null,rowCountBasis:'worksheet-range-including-header-and-blank-rows',blocked,truncated:blocked,tableCount:declared.tables.length,errors});
    }
    const selectedName=input.sheet===undefined?book.SheetNames[0]:typeof input.sheet==='number'?book.SheetNames[input.sheet]:input.sheet;
    const meta=allSheets.find(item=>item.name===selectedName);if(!meta)fail('sheet','所选工作表不存在，请使用返回的真实名称。');
    const sheet=book.Sheets[selectedName]||{},range=rangeOf(meta.range),rows=[];
    if(range&&!meta.blocked){for(let row=range.s.r;row<=Math.min(range.e.r,range.s.r+input.maxRows-1);row++){const cells=[];for(let column=range.s.c;column<=Math.min(range.e.c,range.s.c+LIMITS.sampleColumns-1);column++)cells.push(cellOf(sheet,row,column));rows.push({rowNumber:row+1,cells});}}
    const selectedTables=sheetTables.get(selectedName),formulaCells=rows.flatMap(row=>row.cells).filter(cell=>cell.formula!==null);
    return {
      asset:{id:input.asset.id,name:input.asset.name,size:input.asset.bytes.byteLength,mime:input.asset.mime,sha256:input.asset.sha256},
      parser:{name:'SheetJS Community Edition',version:XLSX.version},sheetNames:book.SheetNames.slice(),allSheets,
      selectedSheet:{...meta,sample:{startRow:meta.firstRow,startColumn:meta.firstColumn,rowCount:rows.length,columnCount:rows[0]?.cells.length||0,rows,truncated:meta.blocked||meta.rowCount>rows.length||meta.columnCount>LIMITS.sampleColumns,headerInferred:false},tables:selectedTables.tables,errors:[...meta.errors,...selectedTables.errors],formulaSummary:{scope:'returned-sample-only',count:formulaCells.length,cached:formulaCells.filter(cell=>cell.formulaCache==='cached').length,missing:formulaCells.filter(cell=>cell.formulaCache==='missing').length}},
      formulaPolicy:{execution:false,recalculated:false,cacheOnly:true,message:'仅展示原文件公式文本及已有缓存；未运行或重新计算Excel公式，缓存可能过期。'},
      limits:{...LIMITS},archive,errors:allSheets.flatMap(item=>item.errors.map(error=>({...error,sheet:item.name}))).slice(0,100)
    };
  }
  function runWorker(input,signal){
    return new Promise((resolve,reject)=>{
      let worker,timer,done=false;
      function finish(error,result){if(done)return;done=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);worker?.terminate();if(error)reject(error);else resolve({...result,execution:{parser:'worker',cancelGranularity:'during-parse'}});}
      const abort=()=>finish(cancelled());
      try{worker=new root.Worker(moduleURL);worker.onmessage=event=>{const value=event.data;if(value?.ok)finish(null,value.result);else finish(Object.assign(new Error(value?.error?.message||'工作簿检查失败。'),{code:value?.error?.code||'parse'}));};worker.onerror=()=>finish(Object.assign(new Error('工作簿检查线程未能运行，请刷新组件后重试。'),{code:'worker'}));signal?.addEventListener('abort',abort,{once:true});checkSignal(signal);timer=setTimeout(()=>finish(Object.assign(new Error('工作簿检查超过20秒，已停止；请缩小文件。'),{code:'timeout'})),20000);worker.postMessage(input,[input.asset.bytes.buffer]);}catch(error){finish(error);}
    });
  }
  async function inspect(raw){
    checkSignal(raw?.signal);const input=validate(raw),signal=raw.signal;
    if(!crypto?.subtle)fail('dependency','当前环境缺少字节摘要能力，不能核验工作簿来源。');
    const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',input.asset.bytes)),actual=Array.from(digest,value=>value.toString(16).padStart(2,'0')).join('');
    checkSignal(signal);if(input.asset.sha256&&input.asset.sha256!==actual)fail('integrity','实际工作簿字节与提供的SHA-256不一致，未继续检查。');input.asset.sha256=actual;
    if(!workerContext&&moduleURL&&typeof root.Worker==='function')return runWorker(input,signal);
    const result=inspectParsed(input);checkSignal(signal);return {...result,execution:{parser:'sync',cancelGranularity:'before-and-after-parse'}};
  }
  if(workerContext)root.onmessage=event=>{try{const result=inspectParsed(validate(event.data));root.postMessage({ok:true,result});}catch(error){root.postMessage({ok:false,error:{code:error.code||'parse',message:error.message}});}};
  return {inspect,limits:LIMITS};
});
