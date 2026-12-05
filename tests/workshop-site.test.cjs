const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const fs=require('node:fs'),vm=require('node:vm');
const P=require('../workshop-project.js'),A=require('../workshop-assets.js'),Site=require('../workshop-site.js');
const encode=value=>new TextEncoder().encode(value).buffer;
const decode=value=>new TextDecoder().decode(value);
const file=(id,path,content)=>({id,kind:'file',title:path,path,content});
const project=files=>P.applyArtifacts(P.create('personal-site'),files,{source:'learner'});
let counter=0;
function asset(name,content,{role='input',generatedPath,projectId='personal-site'}={}){
  const bytes=typeof content==='string'?encode(content):content;
  return {id:'asset-site-'+(++counter),name,bytes,size:bytes.byteLength,sha256:createHash('sha256').update(new Uint8Array(bytes)).digest('hex'),projectId,role,runId:role==='output'?'run-site':'',createdAt:'2026-12-05T00:00:00.000Z',mime:{png:'image/png',json:'application/json',txt:'text/plain',csv:'text/csv',md:'text/markdown'}[name.split('.').at(-1)],metadata:generatedPath?{generatedPath}:{}};
}
// Read the actual ZIP local records, rather than asserting only the in-memory
// entries that were passed to the existing archive writer.
function unzip(bytes){
  const data=new Uint8Array(bytes),view=new DataView(data.buffer,data.byteOffset,data.byteLength),files=new Map();let offset=0;
  while(offset+4<=data.length&&view.getUint32(offset,true)===0x04034b50){
    assert.equal(view.getUint16(offset+8,true),0,'the existing writer produces stored entries');
    const size=view.getUint32(offset+18,true),nameSize=view.getUint16(offset+26,true),extraSize=view.getUint16(offset+28,true),start=offset+30+nameSize+extraSize,name=decode(data.slice(offset+30,offset+30+nameSize));
    const content=data.slice(start,start+size);assert.equal(content.length,size);assert.equal(files.has(name),false);files.set(name,content);offset=start+size;
  }
  assert.equal(view.getUint32(offset,true),0x02014b50,'real ZIP central directory follows the file entries');
  assert.equal(view.getUint16(data.length-12,true),files.size);return files;
}

test('a real deployment ZIP follows multipage CSS/JS/data references and leaves private project records behind',()=>{
  let record=project([
    file('home','index.html','<!doctype html><link href="styles/site.css?v=2" rel="stylesheet"><a href="pages/about.html#story">关于我</a><script type="module" src="js/main.js"></script>'),
    file('about','pages/about.html','<h1 id="story">我的手作</h1><a href="../index.html">首页</a><img src="../images/mark.svg#paint" alt="手作标记">'),
    file('unlinked','pages/letter.html','<h1>PRIVATE_UNLINKED_HTML</h1>'),
    file('style','styles/site.css','@import "base.css"; .hero{background:url("../images/mark.svg#paint")}'),
    file('base','styles/base.css','@import "site.css"; body{margin:0}'),
    file('mark','images/mark.svg','<svg><path id="paint" d="M0 0"/></svg>'),
    file('main','js/main.js','import {render} from "./ui.js"; export {name} from "./constants.js"; fetch("./data/profile.json").then(render); import("./detail.js");'),
    file('ui','js/ui.js','export const render=value=>value;'),
    file('constant','js/constants.js','export const name="手作";'),
    file('detail','js/detail.js','export default "可按需载入";'),
    file('data','data/profile.json','{"name":"小林"}'),
    file('unused','draft.txt','未公开草稿 PRIVATE_TEXT'),
    file('config','model-config.json','{"apiKey":"PRIVATE_KEY"}'),
    file('old','history/old.js','PRIVATE_HISTORY'),
    file('log','debug.log','PRIVATE_LOG')
  ]);
  record=P.upsert(record,{id:'intent',kind:'note',title:'私人想法',path:'',content:'PRIVATE_NOTE'});
  record=P.upsert(record,{id:'plan',kind:'plan',title:'下次计划',path:'',content:'PRIVATE_PLAN'});
  record=P.checkpoint(record,'PRIVATE_SNAPSHOT');
  const assets=[asset('private-source.txt','PRIVATE_INPUT'),asset('execution-run.json','{"private":"PRIVATE_RECEIPT"}',{role:'output'})],before=JSON.stringify(record);
  const report=Site.inspect(record,assets);assert.equal(report.entryId,'home');assert.equal(report.issues.some(issue=>issue.code==='missing-local-reference'),false);
  const archive=A.zip(Site.deploymentFiles(record,assets)),contents=unzip(archive);
  assert.deepEqual([...contents.keys()],['index.html','data/profile.json','images/mark.svg','js/constants.js','js/detail.js','js/main.js','js/ui.js','pages/about.html','styles/base.css','styles/site.css']);
  for(const [name,bytes] of contents)assert.equal(decode(bytes),record.artifacts.find(item=>item.path===name).content,name);
  const raw=decode(archive);for(const marker of ['PRIVATE_TEXT','PRIVATE_KEY','PRIVATE_HISTORY','PRIVATE_LOG','PRIVATE_NOTE','PRIVATE_PLAN','PRIVATE_INPUT','PRIVATE_RECEIPT','PRIVATE_SNAPSHOT','PRIVATE_UNLINKED_HTML'])assert.equal(raw.includes(marker),false,marker);
  assert.equal(JSON.stringify(record),before,'inspection and deployment packaging do not mutate any project fact');
  assert.match(report.summary,/没有构建、运行、发布/);assert.equal('score' in report,false);assert.equal('confirmed' in report,false);
});

test('only explicitly referenced binary assets are hashed and copied as exact original bytes',()=>{
  const image=asset('portrait.png',Uint8Array.of(137,80,78,71,0,255,12,42).buffer),chart=asset('chart-v2.png',Uint8Array.of(137,80,78,71,1,0,128).buffer,{role:'output',generatedPath:'figures/chart.png'});
  const record=project([file('home','index.html','<img alt="本人头像" src="input/portrait.png"><style>body{background:url(output/figures/chart.png)}</style>')]);
  const unrelated={projectId:'personal-site',role:'output',name:'unused.json',get metadata(){throw new Error('unreferenced metadata must not execute');}};
  const report=Site.inspect(record,[image,chart,unrelated]);assert.equal(report.issues.some(issue=>issue.code==='missing-resource'||issue.code==='unavailable-resource'),false);
  const files=Site.deploymentFiles(record,[image,chart,unrelated]),zip=unzip(A.zip(files));
  assert.deepEqual(zip.get('input/portrait.png'),new Uint8Array(image.bytes));assert.deepEqual(zip.get('output/figures/chart.png'),new Uint8Array(chart.bytes));
  assert.equal(zip.size,3);assert.equal(zip.has('output/chart-v2.png'),false,'generated paths are used only as explicitly referenced');
  new Uint8Array(files.find(item=>item.name==='input/portrait.png').bytes)[0]=0;assert.equal(new Uint8Array(image.bytes)[0],137,'caller changes cannot overwrite the saved asset');
  const corrupt={...image,bytes:Uint8Array.of(1,2,3,4,5,6,7,8).buffer};assert.throws(()=>Site.deploymentFiles(record,[corrupt,chart]),/SHA-256/);
  const manifest=A.manifest(image),manifestReport=Site.inspect(record,[manifest,A.manifest(chart)]);
  assert.equal(manifestReport.issues.some(issue=>['missing-local-reference','missing-resource','unavailable-resource'].includes(issue.code)),false,'saved identities without prompt bytes are not missing files');
  assert.ok(manifestReport.files.filter(item=>item.source==='asset').every(item=>item.bytesVerified===false));
  assert.ok(report.files.filter(item=>item.source==='asset').every(item=>item.bytesVerified===true));
  assert.match(manifestReport.summary,/未读取字节/);assert.ok(manifestReport.issues.some(issue=>issue.code==='asset-byte-boundary'&&issue.severity==='info'));
  assert.throws(()=>Site.deploymentFiles(record,[manifest,chart]),error=>error.code==='site-package-not-ready'&&error.issues.some(issue=>issue.code==='unavailable-resource'),'an asset manifest is not actual readable bytes');
});

test('missing lowercase root entry and local dependencies reject a deployment without blocking source inspection',()=>{
  for(const path of ['Index.html','pages/index.html']){
    const record=project([file('other',path,'<h1>仍可继续讨论的草稿</h1>')]);assert.ok(Site.inspect(record).issues.some(issue=>issue.code==='root-index-required'));assert.throws(()=>Site.deploymentFiles(record),/小写 index.html/);
  }
  assert.throws(()=>Site.deploymentFiles(project([file('home','index.html','   ')])),/index.html/);
  assert.throws(()=>Site.deploymentFiles(P.create()),/index.html/);
  const missing=project([file('home','index.html','<script src="missing.js"></script><a href="about.html">关于</a><link rel="stylesheet" href="styles.css">')]);
  const report=Site.inspect(missing);assert.equal(report.issues.filter(issue=>issue.code==='missing-local-reference').length,3);assert.match(report.summary,/尚有 3 处/);
  assert.throws(()=>Site.deploymentFiles(missing),error=>error.code==='site-package-not-ready'&&error.issues.some(issue=>issue.message.includes('missing.js')));
});

test('encoded traversal, absolute paths, backslashes and ambiguous asset versions never select arbitrary files',()=>{
  for(const reference of ['../outside.png','%2Fsecret.txt','images%5Csecret.txt','%2e%2e/outside.txt','broken%QQ.txt','/styles.css','images/%00x.png','%252e%252e/x.txt']){
    const record=project([file('home','index.html','<img alt="" src="'+reference+'">')]);assert.throws(()=>Site.deploymentFiles(record),error=>error.issues.some(issue=>issue.code==='invalid-local-reference'),reference);
  }
  const record=project([file('home','index.html','<img alt="" src="output/photo.png">')]);
  const first=asset('photo.png',Uint8Array.of(1).buffer,{role:'output'}),second=asset('photo-v2.png',Uint8Array.of(2).buffer,{role:'output',generatedPath:'photo.png'});
  assert.throws(()=>Site.deploymentFiles(record,[first,second]),/同一发布路径/);
  assert.throws(()=>Site.deploymentFiles(record,[asset('photo-v2.png',Uint8Array.of(1).buffer,{role:'output'})]),/找不到引用的 output\/photo.png/,'version suffixes must not be guessed away');
  assert.throws(()=>Site.deploymentFiles(project([file('home','index.html','<script src="app.js"></script>'),file('app','App.js','')])),/app.js/,'path matching remains case sensitive');
});

test('references to private history, configuration or execution receipts refuse exposure even when explicitly linked',()=>{
  for(const path of ['model-config.json','history/old.txt','debug.log','output/execution-run.json']){
    const record=project([file('home','index.html','<a href="'+path+'">下载</a>'),...(path.startsWith('output/')?[]:[file('private',path,'private content')])]);
    assert.throws(()=>Site.deploymentFiles(record,[asset('execution-run.json','{}',{role:'output'})]),/不会进入公开发布包/,path);
  }
  const aliased=project([file('home','index.html','<script src="output/public.json"></script>')]);
  assert.throws(()=>Site.deploymentFiles(aliased,[asset('execution-run.json','{}',{role:'output',generatedPath:'public.json'})]),/执行回执/,'metadata aliases cannot make a private receipt public');
});

test('srcset, inline styles, icons, SVG references and import-meta URL assets join the reference graph',()=>{
  const record=project([
    file('home','index.html','<link rel="icon" href="images/a.svg"><link rel="manifest" href="site.webmanifest"><div style="background:url(images/b.svg)"></div><img alt="" srcset="images/a.svg 1x, images/b.svg 2x"><script type="module">const image=new URL("./images/c.svg",import.meta.url);</script>'),
    file('a','images/a.svg','<svg><image href="b.svg"/></svg>'),file('b','images/b.svg','<svg/>'),file('c','images/c.svg','<svg/>'),
    file('manifest','site.webmanifest','{"icons":[{"src":"images/c.svg"}]}')
  ]);
  const files=Site.deploymentFiles(record);assert.deepEqual(files.map(item=>item.name),['index.html','images/a.svg','images/b.svg','images/c.svg','site.webmanifest']);
});

test('HTML comments, inert code samples, JS strings and CSS content cannot introduce fake website dependencies',()=>{
  const record=project([file('home','index.html','<!--<img src="missing-comment.png">--><textarea><img src="missing-textarea.png"></textarea><style>/* url(missing-comment.svg) */ .sample::after{content:"url(missing-content.svg)"}</style><script>const sample="<img src=missing-string.png> import(\'./missing.js\')"; const re=/import(\"missing-regex.js\")/;</script>')]);
  assert.equal(Site.inspect(record).issues.some(issue=>issue.code==='missing-local-reference'),false);assert.deepEqual(Site.deploymentFiles(record).map(item=>item.name),['index.html']);
});

test('external services, build clues and success alerts remain honest source diagnostics without fabricated verification',()=>{
  const record=project([file('home','index.html','<script src="https://cdn.example.org/library.js"></script><a href="https://example.org">外部页面</a><form onsubmit="event.preventDefault();alert(\'提交成功\')"><button>发送</button></form><script type="module">import React from "react";fetch("https://api.example.org/contact");import(dynamicModule);</script>')]);
  const report=Site.inspect(record);for(const code of ['external-dependency','external-link','form-unverified','placeholder-feedback','module-resolution','service-request','dynamic-reference'])assert.ok(report.issues.some(issue=>issue.code===code),code);
  assert.equal(report.issues.some(issue=>issue.code==='missing-local-reference'),false);assert.equal(Site.deploymentFiles(record).length,1,'external dependencies are neither fetched nor silently rewritten');
  for(const issue of report.issues){assert.ok(issue.path&&issue.message&&issue.action);assert.equal('passed' in issue,false);}
  const post=project([file('home','index.html','<script>fetch("./contact.json", {method:"POST", body:"hello"})</script>')]);
  assert.equal(Site.deploymentFiles(post).length,1,'a known write request is diagnosed as a service, not invented as a missing static JSON file');
  assert.ok(Site.inspect(post).issues.some(issue=>issue.code==='service-request'));
  const unknown=project([file('home','index.html','<script>const opts={method:"POST"};fetch("./contact.json",opts)</script>')]);
  assert.equal(Site.deploymentFiles(unknown).length,1,'unknown request options cannot be presumed to be a static GET');
});

test('shared scripts keep each real document context for fetch and generated URLs while imports remain module relative',()=>{
  const record=project([
    file('home','index.html','<a href="pages/about.html">关于</a><script type="module" src="js/app.js"></script>'),
    file('about','pages/about.html','<script type="module" src="../js/app.js"></script>'),
    file('app','js/app.js','import {value} from "./module.js";window.fetch("./data.json",{headers:{"Content-Type":"application/json"}});const img=new Image();img.src="./image.svg";img.setAttribute("poster","./image.svg");const documentImage=new URL("./image.svg",document.baseURI);const icon=new URL("./module.svg",import.meta.url);'),
    file('module','js/module.js','export const value=1;'),file('icon','js/module.svg','<svg/>'),
    file('data','data.json','{"page":"home"}'),file('data-about','pages/data.json','{"page":"about"}'),
    file('image','image.svg','<svg/>'),file('image-about','pages/image.svg','<svg/>')
  ]);
  const paths=Site.deploymentFiles(record).map(item=>item.name);
  for(const path of ['data.json','pages/data.json','image.svg','pages/image.svg','js/module.svg','js/module.js'])assert.ok(paths.includes(path),path);
  assert.equal(Site.inspect(record).issues.some(issue=>issue.code==='missing-local-reference'),false);
});

test('a JSON-named web manifest and CSS image-set images retain their actual local dependencies',()=>{
  const record=project([
    file('home','index.html','<link rel="manifest" href="manifest.json"><style>body{background:image-set("images/a.svg" 1x, "images/b.svg" 2x)}</style>'),
    file('manifest','manifest.json','{"icons":[{"src":"images/icon.svg"}]}'),
    file('a','images/a.svg','<svg/>'),file('b','images/b.svg','<svg/>'),file('icon','images/icon.svg','<svg/>')
  ]);
  assert.deepEqual(Site.deploymentFiles(record).map(item=>item.name),['index.html','images/a.svg','images/b.svg','images/icon.svg','manifest.json']);
});

test('directory links resolve existing index pages, while base URLs are not silently rewritten',()=>{
  const record=project([file('home','index.html','<a href="./about/">关于</a>'),file('about','about/index.html','<a href="../">首页</a>')]);assert.equal(Site.deploymentFiles(record).length,2);
  assert.throws(()=>Site.deploymentFiles(project([file('home','index.html','<base href="https://example.org/"><p>示例</p>')])),/base/i);
});

test('personal-site packaging cannot cross projects, even if a foreign asset has a matching name',()=>{
  const foreign=P.upsert(P.create('research-report'),file('home','index.html','<h1>报告</h1>'));
  assert.throws(()=>Site.inspect(foreign),/仅支持个人网站/);assert.throws(()=>Site.deploymentFiles(foreign),/仅支持个人网站/);
  const record=project([file('home','index.html','<img alt="" src="input/photo.png">')]);assert.throws(()=>Site.deploymentFiles(record,[asset('photo.png',Uint8Array.of(1).buffer,{projectId:'research-report'})]),/找不到引用/);
});

test('the browser UMD export performs the same pure inspection and uses no network or storage APIs',()=>{
  const context={AcademyWorkshopProject:P,AcademyWorkshopReview:require('../workshop-review.js'),AcademyWorkshopAssets:A,TextEncoder,TextDecoder};
  context.fetch=()=>{throw new Error('must not fetch');};context.localStorage={getItem(){throw new Error('must not read configuration');},setItem(){throw new Error('must not write configuration');}};
  vm.runInNewContext(fs.readFileSync(require.resolve('../workshop-site.js'),'utf8'),context);
  const record=project([file('home','index.html','<h1>只做本人愿意公开的表达</h1>')]);assert.equal(context.AcademyWorkshopSite.inspect(record).entryId,'home');assert.equal(context.AcademyWorkshopSite.deploymentFiles(record)[0].name,'index.html');
});
