const assert=require('node:assert/strict');
const {test}=require('node:test');
const P=require('../workshop-project.js');
const Review=require('../workshop-review.js');
const file=(id,path,content)=>({id,kind:'file',title:path,path,content});
const project=files=>P.applyArtifacts(P.create(),files,{source:'learner'});

test('source review identifies missing dependencies, duplicate ids and broken static anchors with local evidence',()=>{
  const record=project([file('home','index.html','<!doctype html>\n<link rel="stylesheet" href="missing.css">\n<div id="same">一</div>\n<div id="same">二</div>\n<a href="#nowhere">查看</a>\n<script src="missing.js"></script>')]);
  const report=Review.inspect(record);
  assert.equal(report.entryId,'home');assert.deepEqual(report.fileVersions,[{id:'home',revision:1}]);
  assert.deepEqual(report.coverage,{source:true,runtime:false,visual:false});assert.equal('passed' in report,false);assert.equal('score' in report,false);
  assert.ok(report.findings.some(item=>item.code==='missing-resource'&&item.line===2&&item.severity==='error'&&item.evidence.includes('missing.css')));
  assert.ok(report.findings.some(item=>item.code==='duplicate-id'&&item.line===4));assert.ok(report.findings.some(item=>item.code==='missing-anchor'&&item.line===5));
  for(const finding of report.findings){assert.equal(finding.path,'index.html');assert.ok(finding.message);assert.ok(finding.action);assert.ok(finding.evidence.length<=240);}
});

test('shared path rules resolve nested CSS imports, queries, SVG fragments and other HTML pages',()=>{
  const record=project([file('home','pages/home.html','<link rel="stylesheet" href="../styles/main.css?v=2"><a href="about.html#details">详情</a><a href="#legacy">旧锚点</a><a name="legacy"></a>'),file('about','pages/about.html','<section id="details">内容</section>'),file('css','styles/main.css','@import "./base.css";\n.hero{background:url("../images/hero.svg#paint")}'),file('base','styles/base.css','body{margin:0}'),file('svg','images/hero.svg','<svg id="paint"></svg>')]);
  const report=Review.inspect(record,{entryId:'home'});assert.equal(report.entryId,'home');assert.equal(report.findings.some(item=>item.code==='missing-resource'||item.code==='missing-page'||item.code==='missing-anchor'),false);
  assert.equal(Review.inspect(record,{entryId:'about'}).entryId,'about');
});

test('external dependencies and module snippets explain preview boundaries without claiming a request or runtime success',()=>{
  const record=project([file('home','index.html','<script src="https://cdn.somewhere.cn/lib.js"></script><link rel="stylesheet" href="https://cdn.somewhere.cn/theme.css"><a href="https://site.somewhere.cn">外部页面</a><iframe src="https://site.somewhere.cn"></iframe><meta http-equiv="refresh" content="0;url=https://site.somewhere.cn">'),file('module','app.mjs','import {render} from "./ui.mjs";\nrender();')]);
  const report=Review.inspect(record);
  assert.ok(report.findings.filter(item=>item.code==='external-resource').length===2);
  assert.ok(report.findings.some(item=>item.code==='isolated-navigation'&&item.severity==='info'));
  assert.ok(report.findings.some(item=>item.code==='module-preview-boundary'&&item.action.includes('没有执行')));
  assert.ok(report.findings.some(item=>item.code==='embedded-preview-boundary'));
  assert.ok(report.findings.some(item=>item.code==='preview-refresh-blocked'));
  assert.equal(report.coverage.runtime,false);assert.equal(report.coverage.visual,false);
});

test('image alt checks permit explicit decorative text and do not require images, contacts or any fixed page structure',()=>{
  const record=project([file('home','index.html','<h1>纯自展示</h1><img src="data:image/png;base64,eA=="><img alt="" src="data:image/png;base64,eA=="><img alt="本人手作" src="data:image/png;base64,eA==">')]);
  const report=Review.inspect(record);assert.equal(report.findings.filter(item=>item.code==='image-alt').length,1);
  const minimal=Review.inspect(project([file('only','index.html','<main><p>今天想留下的一句话。</p></main>')]));assert.deepEqual(minimal.findings,[]);
  const notes=P.upsert(P.create(),{id:'note',kind:'note',title:'想法',content:'目前只讨论方向。',path:''});assert.deepEqual(Review.inspect(notes).findings,[]);
});

test('code samples and comments do not create fake DOM references or duplicate id failures',()=>{
  const html='<!-- <img id="demo" src="missing-comment.png"> --><div id="demo"></div><a name="demo"></a><script>const sample="<img id=demo src=missing-string.png>";globalThis.__shouldNotExecute=true;</script><textarea><img src="missing-textarea.png"></textarea><style>/*url(missing-comment.svg)*/.sample::after{content:"url(missing-text.svg)"}</style>';
  const before=globalThis.__shouldNotExecute,record=project([file('home','index.html',html)]),snapshot=JSON.stringify(record),report=Review.inspect(record);
  assert.equal(report.findings.some(item=>item.code==='duplicate-id'||item.code==='missing-resource'),false);assert.equal(globalThis.__shouldNotExecute,before);assert.equal(JSON.stringify(record),snapshot);
});

test('script-generated anchor targets are unresolved source findings rather than invented click failures',()=>{
  const report=Review.inspect(project([file('home','index.html','<a href="#later">稍后</a><script>document.body.innerHTML+="<div id=later></div>";</script>')]));
  const issue=report.findings.find(item=>item.code==='missing-anchor');assert.equal(issue.severity,'warning');assert.match(issue.action,/动态生成/);assert.equal(report.coverage.runtime,false);
});

test('reports bind all file versions and do not become stale just because project notes changed',()=>{
  let record=project([file('home','index.html','<h1>一页</h1>'),file('css','style.css','h1{color:red}')]);const before=Review.inspect(record);
  record=P.upsert(record,{id:'intent',kind:'note',title:'意图',path:'',content:'补充说明，不改文件。'});assert.deepEqual(Review.inspect(record).fileVersions,before.fileVersions);
  record=P.upsert(record,file('css','style.css','h1{color:blue}'));assert.notDeepEqual(Review.inspect(record).fileVersions,before.fileVersions);
  assert.throws(()=>Review.inspect(record,{entryId:12}));
});
