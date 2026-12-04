const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs'),vm=require('node:vm');
const P=require('../workshop-project.js');
const source=fs.readFileSync(require('node:path').join(__dirname,'..','workshop-preview.js'),'utf8');
const project=()=>P.upsert(P.create(),{id:'home',kind:'file',title:'测试页面',path:'index.html',content:'<h1>隔离预览测试</h1>'});
function boot(){
 const frames=[],listeners=new Set(),timers=new Map();let timerId=0;
 const root={AcademyWorkshopProject:P,document:{createElement(){return {dataset:{},style:{},contentWindow:{},setAttribute(name,value){this[name]=value;},remove(){this.removed=true;}};},body:{appendChild(frame){frames.push(frame);}}},
  addEventListener(name,listener){if(name==='message')listeners.add(listener);},removeEventListener(name,listener){if(name==='message')listeners.delete(listener);},
  setTimeout(fn){timers.set(++timerId,fn);return timerId;},clearTimeout(id){timers.delete(id);}};
 root.globalThis=root;vm.createContext(root);vm.runInContext(source,root);
 const dispatch=(frame,changes={},sender=frame.contentWindow)=>{const width=Number(frame.style.cssText.match(/width:(\d+)px/)[1]);const data={kind:'qicheng-preview-sample',token:frame.dataset.workshopProbe,width,available:true,documentWidth:width,overflow:false,minTextPx:16,brokenImages:0,errors:[],...changes};for(const listener of [...listeners])listener({source:sender,data});};
 return {api:root.AcademyWorkshopPreview,frames,listeners,timers,dispatch};
}
test('preview samples accept only their own frame/token/width and leave project data unchanged',async()=>{
 const b=boot(),record=project(),before=JSON.stringify(record);let settled=false;
 const pending=b.api.measure(record).then(value=>{settled=true;return value;});assert.equal(b.frames.length,2);
 const [desktop,mobile]=b.frames;assert.equal(desktop.sandbox,'allow-scripts');assert.match(desktop.srcdoc,/Content-Security-Policy/);assert.match(desktop.srcdoc,/unhandledrejection/);
 b.dispatch(desktop,{},{});b.dispatch(desktop,{token:'another-frame'});b.dispatch(desktop,{width:375});b.dispatch(desktop,{documentWidth:-1});b.dispatch(desktop,{minTextPx:'16'});
 await Promise.resolve();assert.equal(settled,false);assert.equal(desktop.removed,undefined,'forged or malformed measurements cannot complete a sample');
 b.dispatch(desktop,{errors:['test script error',{},'x'.repeat(500)]});b.dispatch(mobile,{overflow:true,documentWidth:500});
 const result=await pending;assert.equal(result.entryId,'home');assert.equal(result.results[0].errors.length,2);assert.equal(result.results[0].errors[1].length,300);assert.equal(result.results[1].overflow,true);assert.equal(result.coverage.runtime,'sampled');assert.equal(result.coverage.visual,false);
 assert.equal(JSON.stringify(record),before);assert.ok(b.frames.every(frame=>frame.removed));assert.equal(b.listeners.size,0);assert.equal(b.timers.size,0);
});
test('aborting preview sampling removes all frames and cannot later supply stale evidence',async()=>{
 const b=boot(),controller=new AbortController(),pending=b.api.measure(project(),{signal:controller.signal});
 const rejected=assert.rejects(pending,{code:'cancelled'});controller.abort();await rejected;
 assert.ok(b.frames.every(frame=>frame.removed));assert.equal(b.listeners.size,0);assert.equal(b.timers.size,0);for(const frame of b.frames)b.dispatch(frame);
 const early=boot(),already=new AbortController();already.abort();await assert.rejects(early.api.measure(project(),{signal:already.signal}),{code:'cancelled'});assert.equal(early.frames.length,0);
});
test('a stalled preview is reported as unavailable rather than as a passing sample',async()=>{
 const b=boot(),pending=b.api.measure(project());for(const callback of [...b.timers.values()])callback();
 const result=await pending;assert.ok(result.results.every(item=>item.available===false&&item.error));assert.equal(result.coverage.runtime,false);assert.equal(result.coverage.visual,false);assert.ok(b.frames.every(frame=>frame.removed));assert.equal(b.listeners.size,0);
 const missing=boot();await assert.rejects(missing.api.measure(P.create()),/HTML/);assert.equal(missing.frames.length,0);
});

const textBlock=(changes={})=>({tag:'h1',text:'页面主标题',fontSize:48,lineHeight:57.6,fontWeight:'700',color:'rgb(20, 30, 40)',backgroundColor:'rgba(0, 0, 0, 0)',width:720,height:116,x:40,y:120,...changes});
const region=(changes={})=>({x:0,y:0,width:960,height:2400,backgroundColor:'rgb(248, 246, 241)',...changes});
const metrics=(changes={})=>({textBlocks:[textBlock()],body:region(),main:region({x:40,y:100,width:880,height:2000}),truncated:false,...changes});

test('bounded DOM metrics keep measured typography, whole-page geometry and transparent element backgrounds without claiming a screenshot',async()=>{
 const b=boot(),record=project(),before=JSON.stringify(record),pending=b.api.measure(record);
 b.dispatch(b.frames[0],{visualMetrics:metrics({textBlocks:[textBlock(),textBlock({tag:'p',text:'页面下方的实际正文',fontSize:18,lineHeight:30,fontWeight:'400',y:2200,height:120})]})});
 b.dispatch(b.frames[1],{visualMetrics:metrics({body:region({width:375,height:6200}),main:region({x:20,width:335,height:5900}),textBlocks:[textBlock({width:335,x:20,y:5800,fontSize:30,lineHeight:null,color:'rgba(20,30,40,.85)'})]})});
 const report=await pending,desktop=report.results[0].visualMetrics,mobile=report.results[1].visualMetrics;
 assert.equal(desktop.textBlocks.length,2);assert.equal(desktop.textBlocks[1].y,2200,'below-fold content is still observable layout');
 assert.equal(desktop.textBlocks[0].backgroundColor,'rgba(0, 0, 0, 0)','transparent computed background is not promoted to an opaque contrast baseline');
 assert.equal(mobile.textBlocks[0].lineHeight,null);assert.equal(mobile.textBlocks[0].color,'rgba(20, 30, 40, 0.85)');
 assert.equal(mobile.body.height,6200);assert.equal(mobile.main.width,335);assert.equal(report.coverage.visual,false);assert.equal(report.coverage.runtime,'sampled');
 assert.equal('contrast' in desktop.textBlocks[0],false);assert.equal('score' in desktop,false);assert.equal(JSON.stringify(record),before);
});

test('extra color and geometry payloads are allowlisted; invalid visual details are dropped without losing the core sample',async()=>{
 const b=boot(),pending=b.api.measure(project());
 const invalid=[textBlock({width:-1}),textBlock({x:Infinity}),textBlock({height:1000001}),textBlock({fontSize:'16'}),textBlock({fontWeight:'700; background:url(x)'}),textBlock({lineHeight:-1}),textBlock({color:'red; background:url(https://tracker.invalid)'}),textBlock({backgroundColor:'rgb(300, 1, 2)'}),textBlock({color:'rgba(1, 2, 3, 8)'}),textBlock({tag:'script'}),textBlock({text:'含\u0000控制字符'})];
 b.dispatch(b.frames[0],{visualMetrics:metrics({textBlocks:[textBlock({html:'<script>secret</script>',modelKey:'must-not-pass'}),...invalid],body:region({width:'960'}),main:region({backgroundColor:'url(secret)'}),unknown:'must-not-pass'})});
 b.dispatch(b.frames[1],{visualMetrics:{textBlocks:'not-an-array',body:null,main:null,truncated:'yes'}});
 const report=await pending,valid=report.results[0].visualMetrics;
 assert.equal(report.results[0].available,true);assert.equal(report.results[0].minTextPx,16);
 assert.equal(valid.textBlocks.length,1);assert.equal(valid.body,null);assert.equal(valid.main,null);assert.equal('unknown' in valid,false);
 assert.equal('html' in valid.textBlocks[0],false);assert.equal('modelKey' in valid.textBlocks[0],false);
 assert.equal(JSON.stringify(report).includes('must-not-pass'),false);assert.deepEqual(Array.from(Object.keys(report.results[1].visualMetrics)),['textBlocks','body','main','truncated']);
 assert.equal(report.results[1].visualMetrics.truncated,false);
});

test('visual samples cap text blocks and text lengths, and still require the matching sender token and width',async()=>{
 const b=boot(),pending=b.api.measure(project());
 const many=metrics({textBlocks:Array.from({length:20},(_,index)=>textBlock({tag:'p',text:'段'+index+' '+('长'.repeat(250)),y:index*150}))});
 b.dispatch(b.frames[0],{visualMetrics:many},{});b.dispatch(b.frames[0],{token:'wrong',visualMetrics:many});
 assert.equal(b.frames[0].removed,undefined);
 b.dispatch(b.frames[0],{visualMetrics:many});b.dispatch(b.frames[1],{visualMetrics:null});
 const report=await pending,visual=report.results[0].visualMetrics;
 assert.equal(visual.textBlocks.length,12);assert.ok(visual.textBlocks.every(item=>item.text.length===180));assert.equal(visual.truncated,true);
 assert.equal('visualMetrics' in report.results[1],false,'legacy samples with no metrics remain compatible');
});

function executeProbe(frame,groups){
 const callbacks={},reported=[],body={nodeType:1,parentElement:null,scrollWidth:960,style:{backgroundColor:'rgb(248, 246, 241)'},getBoundingClientRect:()=>({x:0,y:0,width:960,height:5200})};
 const styleFor=el=>({display:'block',visibility:'visible',opacity:'1',fontSize:'16px',lineHeight:'24px',fontWeight:'400',color:'rgb(30, 35, 40)',backgroundColor:'rgba(0, 0, 0, 0)',...el.style});
 const elements=Object.values(groups).flat();for(const el of elements){el.parentElement ||= body;el.nodeType=1;el.childNodes=[{nodeType:3,textContent:el.textContent}];}
 const root={document:{body,documentElement:{scrollWidth:960},images:[],querySelectorAll:selector=>selector==='body *'?elements:groups[selector]||[],querySelector:selector=>selector==='main,[role="main"]'?body:null},innerWidth:960,getComputedStyle:styleFor,parent:{postMessage:value=>reported.push(value)},setTimeout:fn=>fn(),addEventListener:(name,fn)=>{callbacks[name]=fn;}};
 root.window=root;vm.createContext(root);
 const injected=[...frame.srcdoc.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(match=>match[1]).find(script=>script.includes('qicheng-preview-sample'));
 assert.ok(injected);vm.runInContext(injected,root);callbacks.load();return reported[0];
}

test('the actual injected probe samples major visible text across the page, priorities and truncation without reading storage or HTML source',async()=>{
 const element=(tag,text,y,style={})=>({tagName:tag.toUpperCase(),innerText:text,textContent:text,style,getBoundingClientRect:()=>({x:25,y,width:800,height:80})});
 const headings=[element('h1','  大标题\n  有两行 ',30,{fontSize:'54px',lineHeight:'normal',fontWeight:'700'}),element('h2','全页下方标题',4300)];
 const hidden=element('h3','不应采集的隐藏文本',100,{visibility:'hidden'}),transparent=element('h3','透明祖先隐藏文本',150);transparent.parentElement={nodeType:1,parentElement:null,style:{opacity:'0'}};
 const paragraphs=Array.from({length:11},(_,index)=>element('p','正文 '+index,300+index*200));
 const b=boot(),pending=b.api.measure(project()),payload=executeProbe(b.frames[0],{'h1,h2,h3':[...headings,hidden,transparent],p:paragraphs,'nav,button,[role="button"]':[element('button','操作按钮',4800)]});
 assert.equal(payload.visualMetrics.textBlocks[0].text,'大标题 有两行');assert.equal(payload.visualMetrics.textBlocks[0].lineHeight,null);
 assert.equal(payload.visualMetrics.textBlocks[1].y,4300);assert.equal(payload.visualMetrics.textBlocks.length,12);assert.equal(payload.visualMetrics.truncated,true);
 assert.equal(payload.visualMetrics.textBlocks.some(item=>item.text.includes('隐藏文本')),false);assert.equal(payload.visualMetrics.body.height,5200);
 b.dispatch(b.frames[0],payload);b.dispatch(b.frames[1]);const report=await pending;assert.equal(report.results[0].visualMetrics.textBlocks.length,12);assert.equal(report.coverage.visual,false);
});
