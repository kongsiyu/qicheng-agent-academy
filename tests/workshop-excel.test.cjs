const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{createHash,webcrypto}=require('node:crypto');
const XLSX=require('../assets/vendor/xlsx.full.min.js');
const Excel=require('../workshop-excel.js');

function workbook(){
  const book=XLSX.utils.book_new(),orders=XLSX.utils.aoa_to_sheet([
    ['订单号','金额','备注'],['0001',0,'保留零与前导零'],['0002',null,'未知金额'],['0003',12.5,'两字节以上的中文']
  ]);
  orders.D2={t:'n',f:'SUM(B2:B4)',v:12.5};orders.D3={t:'n',f:'B2+99'};orders['!ref']='A1:D4';
  XLSX.utils.book_append_sheet(book,orders,'订单');
  XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([['原样文本'],['不推断首行为业务表头']]),'说明');
  return XLSX.write(book,{bookType:'xlsx',type:'buffer',compression:true});
}
function asset(bytes=workbook()){return {id:'asset-one',name:'真实字节.xlsx',bytes,mime:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',sha256:createHash('sha256').update(bytes).digest('hex')};}
function cell(result,address){return result.selectedSheet.sample.rows.flatMap(row=>row.cells).find(item=>item.address===address);}
function replaceParts(bytes,changes){
  const zip=XLSX.CFB.read(bytes,{type:'buffer'});
  for(const [name,value]of Object.entries(changes)){
    const existing=zip.FileIndex[zip.FullPaths.indexOf('Root Entry/'+name)];
    const source=existing?Buffer.from(existing.content).toString('utf8'):'';
    const content=Buffer.from(typeof value==='function'?value(source):value);
    if(existing){existing.content=content;existing.size=content.length;}else XLSX.CFB.utils.cfb_add(zip,name,content);
  }
  return XLSX.CFB.write(zip,{type:'buffer',fileType:'zip'});
}

test('reads real workbook bytes and preserves types, original caches, zero, blanks and source hash',async()=>{
  const source=asset(),original=Buffer.from(source.bytes),result=await Excel.inspect({asset:source});
  assert.deepEqual(result.sheetNames,['订单','说明']);assert.equal(result.allSheets.length,2);
  assert.equal(result.selectedSheet.range,'A1:D4');assert.equal(result.selectedSheet.rowCount,4);
  assert.match(result.selectedSheet.rowCountBasis,/header-and-blank/);assert.equal(result.selectedSheet.sample.headerInferred,false);
  assert.equal(cell(result,'A2').type,'string');assert.equal(cell(result,'A2').value,'0001');
  assert.equal(cell(result,'B2').value,0);assert.equal(cell(result,'B2').type,'number');
  assert.equal(cell(result,'B3').type,'blank');assert.equal(cell(result,'B3').value,null);
  assert.equal(cell(result,'D2').formula,'SUM(B2:B4)');assert.equal(cell(result,'D2').value,12.5);assert.equal(cell(result,'D2').formulaCache,'cached');
  assert.equal(cell(result,'D3').formula,'B2+99');assert.equal(cell(result,'D3').formulaCache,'missing');assert.equal(cell(result,'D3').type,'unknown');assert.equal(cell(result,'D3').value,null);
  assert.deepEqual(result.selectedSheet.formulaSummary,{scope:'returned-sample-only',count:2,cached:1,missing:1});
  assert.equal(result.formulaPolicy.execution,false);assert.equal(result.formulaPolicy.recalculated,false);assert.equal(result.asset.sha256,source.sha256);
  assert.deepEqual(Buffer.from(source.bytes),original,'inspection never mutates the original workbook');
  assert.equal((await Excel.inspect({asset:source,sheet:'说明'})).selectedSheet.name,'说明');
  assert.equal((await Excel.inspect({asset:source,sheet:1})).selectedSheet.name,'说明');
  await assert.rejects(()=>Excel.inspect({asset:source,sheet:'不存在'}),{code:'sheet'});
});

test('bounded sample does not expand the complete sheet or infer business headings',async()=>{
  const book=XLSX.utils.book_new(),sheet=XLSX.utils.aoa_to_sheet(Array.from({length:25},(_,r)=>Array.from({length:35},(_,c)=>r===0?'原行'+c:r*100+c)));
  sheet.A2={t:'s',v:'长'.repeat(800)};XLSX.utils.book_append_sheet(book,sheet,'宽表');
  const result=await Excel.inspect({asset:asset(XLSX.write(book,{bookType:'xlsx',type:'buffer'}))});
  assert.equal(result.selectedSheet.rowCount,25);assert.equal(result.selectedSheet.columnCount,35);
  assert.equal(result.selectedSheet.sample.rows.length,20);assert.equal(result.selectedSheet.sample.rows[0].cells.length,30);assert.equal(result.selectedSheet.sample.truncated,true);assert.equal(result.selectedSheet.sample.headerInferred,false);
  assert.equal(cell(result,'A2').value.length,500);assert.equal(cell(result,'A2').truncated,true);
  assert.equal((await Excel.inspect({asset:asset(workbook()),maxRows:2})).selectedSheet.sample.rows.length,2);
  await assert.rejects(()=>Excel.inspect({asset:asset(),maxRows:21}),{code:'input-limit'});
  const tall=XLSX.utils.book_new(),tallSheet=XLSX.utils.aoa_to_sheet([['字段']]);tallSheet.A20001={t:'n',v:5};tallSheet['!ref']='A1:A20001';XLSX.utils.book_append_sheet(tall,tallSheet,'超行数');
  const blocked=await Excel.inspect({asset:asset(XLSX.write(tall,{bookType:'xlsx',type:'buffer'}))});
  assert.equal(blocked.selectedSheet.rowCount,20001);assert.equal(blocked.selectedSheet.blocked,true);assert.deepEqual(blocked.selectedSheet.sample.rows,[]);assert.ok(blocked.errors.some(error=>error.code==='sheet-row-limit'));
});

test('structured table declarations come from actual worksheet relationships, not guessed headers',async()=>{
  const bytes=replaceParts(workbook(),{
    'xl/worksheets/sheet1.xml':source=>source.replace('</worksheet>','<tableParts count="1"><tablePart r:id="rIdTable1"/></tableParts></worksheet>'),
    'xl/worksheets/_rels/sheet1.xml.rels':'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdTable1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/table" Target="../tables/table1.xml"/></Relationships>',
    'xl/tables/table1.xml':'<table xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" id="1" name="Orders" displayName="Orders" ref="A1:C4" headerRowCount="1"><tableColumns count="3"><tableColumn id="1" name="订单号"/><tableColumn id="2" name="金额"/><tableColumn id="3" name="备注"/></tableColumns></table>'
  });
  const result=await Excel.inspect({asset:asset(bytes)}),[table]=result.selectedSheet.tables;
  assert.equal(table.name,'Orders');assert.equal(table.range,'A1:C4');assert.equal(table.headerRowCount,1);assert.equal(table.columnCount,3);assert.equal(table.columns[1].name,'金额');assert.equal(table.sourcePart,'xl/tables/table1.xml');assert.equal(result.allSheets[0].tableCount,1);assert.equal(result.allSheets[1].tableCount,0);
  assert.equal((await Excel.inspect({asset:asset(bytes),sheet:'说明'})).selectedSheet.tables.length,0);
});

test('invalid, oversized, mismatched and disguised input is rejected before being described as a workbook',async()=>{
  await assert.rejects(()=>Excel.inspect({asset:{id:'x',name:'text.xlsx',bytes:Buffer.from('id,value\n1,2')}}),{code:'format'});
  await assert.rejects(()=>Excel.inspect({asset:{id:'x',name:'sample.csv',bytes:workbook()}}),{code:'format'});
  await assert.rejects(()=>Excel.inspect({asset:{id:'x',name:'sample.xlsx',bytes:new Uint8Array(5*1024*1024+1)}}),{code:'input-limit'});
  await assert.rejects(()=>Excel.inspect({asset:{...asset(),sha256:'a'.repeat(64)}}),{code:'integrity'});
  const corrupt=Buffer.from(workbook());corrupt.fill(0,corrupt.length-22);await assert.rejects(()=>Excel.inspect({asset:asset(corrupt)}),{code:'format'});
  const expanded=Buffer.from(workbook()),directory=expanded.indexOf(Buffer.from([0x50,0x4b,0x01,0x02]));expanded.writeUInt32LE(70*1024*1024,directory+24);await assert.rejects(()=>Excel.inspect({asset:asset(expanded)}),{code:'input-limit'});
  await assert.rejects(()=>Excel.inspect({asset:{id:'x',name:'sample.xlsx',bytes:'a description'}}),{code:'input'});
  const controller=new AbortController();controller.abort();await assert.rejects(()=>Excel.inspect({asset:asset(),signal:controller.signal}),{code:'cancelled'});
});

test('browser worker path parses actual bytes and termination respects cancellation',async()=>{
  const filename=path.resolve(__dirname,'../workshop-excel.js'),source=fs.readFileSync(filename,'utf8'),vendor=fs.readFileSync(path.resolve(__dirname,'../assets/vendor/xlsx.full.min.js'),'utf8');
  let pending=false,workerInstance;
  class LocalWorker {
    constructor(url){assert.equal(url,'https://local.test/workshop-excel.js?v=one');workerInstance=this;this.terminated=false;}
    postMessage(input){
      this.input=input;if(pending)return;
      const worker={crypto:webcrypto,location:{href:'https://local.test/workshop-excel.js?v=one'},URL,TextDecoder,TextEncoder,Uint8Array,DataView,ArrayBuffer,Map,Set,setTimeout,clearTimeout};
      worker.postMessage=value=>queueMicrotask(()=>this.onmessage?.({data:value}));
      worker.importScripts=url=>{assert.equal(url,'https://local.test/assets/vendor/xlsx.full.min.js');vm.runInContext(vendor,context);};
      const context=vm.createContext(worker);vm.runInContext(source,context);worker.onmessage({data:input});
    }
    terminate(){this.terminated=true;}
  }
  const browser={crypto:webcrypto,Worker:LocalWorker,document:{currentScript:{src:'https://local.test/workshop-excel.js?v=one'}},URL,TextDecoder,TextEncoder,Uint8Array,DataView,ArrayBuffer,Map,Set,setTimeout,clearTimeout};
  vm.createContext(browser);vm.runInContext(source,browser);
  const api=browser.AcademyWorkshopExcel,result=await api.inspect({asset:asset()});assert.equal(result.execution.parser,'worker');assert.equal(result.sheetNames[0],'订单');assert.equal(workerInstance.terminated,true);
  pending=true;const abort=new AbortController(),promise=api.inspect({asset:asset(),signal:abort.signal});
  while(!workerInstance.input||workerInstance.terminated)await new Promise(resolve=>setTimeout(resolve,1));
  abort.abort();await assert.rejects(()=>promise,{code:'cancelled'});assert.equal(workerInstance.terminated,true);
});

test('vendored parser is pinned to the checked official distribution and license',()=>{
  assert.equal(XLSX.version,'0.20.3');
  const dir=path.resolve(__dirname,'../assets/vendor');
  assert.equal(createHash('sha256').update(fs.readFileSync(path.join(dir,'xlsx.full.min.js'))).digest('hex'),'cc015130aa8521e7f088f88898eba949ccdcbfb38df0bd129b44b7273c3a6f41');
  assert.match(fs.readFileSync(path.join(dir,'xlsx.LICENSE'),'utf8'),/Apache License/);
  assert.match(fs.readFileSync(path.join(dir,'xlsx.SOURCE.md'),'utf8'),/https:\/\/cdn\.sheetjs\.com/);
});
