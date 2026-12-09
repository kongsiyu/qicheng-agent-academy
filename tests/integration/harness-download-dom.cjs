/* Real HTTP metadata/file requests and the production download page. The ZIP
 * below is an explicit harmless fixture, never an installed client/plugin. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),http=require('node:http'),path=require('node:path'),{createHash}=require('node:crypto');
const dependencies=process.env.QICHENG_TEST_DEPS_ROOT;if(!dependencies)throw Error('Set QICHENG_TEST_DEPS_ROOT to the optional jsdom bundle.');
const {JSDOM,VirtualConsole}=require(path.join(dependencies,'node_modules/jsdom'));
const Download=require('../../downloads/install.js'),Assets=require('../../workshop-assets.js'),repo=path.resolve(__dirname,'../..');
const zip=Buffer.from(Assets.zip([{name:'explicit-download-fixture.txt',bytes:new TextEncoder().encode('Synthetic download metadata test. No installation.').buffer}]));
const sha=createHash('sha256').update(zip).digest('hex');
const manifest={schemaVersion:1,pluginVersion:'0.4.0',harnessVersion:'0.2.2-rc.5',file:Download.filename,sha256:sha,size:zip.length,publishedAt:'2026-12-06T00:00:00.000Z',verifiedPlatforms:['darwin-arm64']};
const fixtures=[
 {name:'verified release',valid:true},
 {name:'manifest not published',manifestStatus:404},
 {name:'checksum file not published',sumsStatus:404},
 {name:'checksum mismatch',sums:'0'.repeat(64)+'  '+Download.filename+'\n'},
 {name:'duplicate checksum entry',sums:sha+'  '+Download.filename+'\n'+sha+'  '+Download.filename+'\n'},
 {name:'unmatched runtime version',metadata:{harnessVersion:'0.2.3-alpha.3'}},
 {name:'external file URL',metadata:{file:'https://untrusted.invalid/package.zip'}},
 {name:'unverified platform',metadata:{verifiedPlatforms:['win32-x64']}},
 {name:'archive absent',zipStatus:404},
 {name:'archive size mismatch',metadata:{size:zip.length+1}},
 {name:'HTML response masquerading as archive',zipType:'text/html'},
 {name:'malformed manifest',rawManifest:'<html>fallback application page</html>'}
];
async function run(fixture){
 const requests=[],errors=[],external=[],state={'qicheng.agent-academy.v1':'original-learning-bytes','qicheng.tutor.model.v1':'original-model-config-bytes'};
 const server=http.createServer((request,response)=>{
  requests.push({path:new URL(request.url,'http://local').pathname,method:request.method});const pathname=new URL(request.url,'http://local').pathname;
  if(pathname==='/downloads/manifest.json'){response.statusCode=fixture.manifestStatus||200;response.setHeader('Content-Type','application/json');response.end(fixture.rawManifest||JSON.stringify({...manifest,...fixture.metadata}));return;}
  if(pathname==='/downloads/SHA256SUMS'){response.statusCode=fixture.sumsStatus||200;response.setHeader('Content-Type','text/plain');response.end(fixture.sums||sha+'  '+Download.filename+'\n');return;}
  if(pathname==='/downloads/'+Download.filename){response.statusCode=fixture.zipStatus||200;response.setHeader('Content-Type',fixture.zipType||'application/zip');response.setHeader('Content-Length',zip.length);response.end(request.method==='HEAD'?undefined:zip);return;}
  const filename=path.join(repo,pathname==='/'?'index.html':pathname==='/downloads/'?'downloads/index.html':pathname.slice(1));
  try{const bytes=fs.readFileSync(filename);response.setHeader('Content-Type',filename.endsWith('.js')?'application/javascript':filename.endsWith('.css')?'text/css':filename.endsWith('.html')?'text/html':'application/octet-stream');response.end(bytes);}catch{response.statusCode=404;response.end('Not found');}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin='http://127.0.0.1:'+server.address().port,virtualConsole=new VirtualConsole();virtualConsole.on('jsdomError',error=>errors.push(error.message));let dom;
 try{
  dom=await JSDOM.fromURL(origin+'/downloads/',{resources:'usable',runScripts:'dangerously',pretendToBeVisual:true,virtualConsole,beforeParse(w){
   w.AbortController=AbortController;w.fetch=(url,init)=>{const target=new URL(String(url),w.location.href);assert.equal(target.origin,origin,'installation metadata is always fetched from this site');assert.equal(init.credentials,'omit');assert.equal(init.cache,'no-store');return fetch(target,init);};
   w.open=url=>{external.push(String(url));return null;};for(const [key,value]of Object.entries(state))w.localStorage.setItem(key,value);
  }});
  const w=dom.window,d=w.document;for(let i=0;i<400&&!d.querySelector('[data-harness-offline-download]')&&!d.querySelector('[data-harness-release-download] button:disabled');i++)await new Promise(resolve=>setTimeout(resolve,10));
  assert.equal(d.querySelector('[data-harness-official-download]').href,'https://www.deepseek.com/download/');assert.match(d.body.textContent,/0\.2\.2-rc\.5/);assert.match(d.body.textContent,/Apple Silicon/);assert.match(d.body.textContent,/正式客户端界面和课程全流程仍待实机验收/);assert.match(d.body.textContent,/Intel Mac尚未完成实机验证/);assert.match(d.body.textContent,/不用删除设备身份、学习记录或作品/);assert.match(d.body.textContent,/Install\.command/);assert.match(d.body.textContent,/Add API Key → Set up later/);assert.equal(d.querySelectorAll('a[href^="dsh:"]').length,0);assert.equal(external.length,0,'the download page never tries to launch a client automatically');
  const firstStep=d.querySelector('.harness-install-step'),visibleFirstStep=Array.from(firstStep.querySelectorAll(':scope > div:last-child > p'),node=>node.textContent).join(' ');assert.match(visibleFirstStep,/先打开Harness一次.*Add API Key → Set up later.*进入主界面.*彻底退出Harness/,'first-run initialization is a visible installation prerequisite, not hidden help');assert.doesNotMatch(visibleFirstStep,/已安装这一版本可直接进行下一步/);assert.match(d.querySelector('.harness-browser-prerequisite').textContent,/Chrome、Edge或Chromium.*无需另外下载Playwright/);
  const update=d.querySelector('#update');assert.ok(d.querySelector('nav a[href="#update"]'),'installed learners have a direct update entry');assert.match(update.textContent,/0\.2\.2-rc\.5.*无需重装官方客户端/s);assert.match(update.textContent,/彻底退出Harness.*退出托盘.*下载新版学院安装包，解压到新文件夹.*Install\.command.*Install\.cmd.*重新打开Harness.*连接本机客户端/s);assert.match(update.textContent,/备份原插件和安装配置/);assert.match(update.textContent,/仅凭连接失败无法确认是版本问题/);
  const link=d.querySelector('[data-harness-offline-download]');
  if(fixture.valid){assert.ok(link,fixture.name);assert.equal(link.href,origin+'/downloads/'+Download.filename);assert.equal(link.download,Download.filename);assert.equal(update.querySelector('[data-harness-offline-download]').href,link.href,'first install and update use the same verified package');assert.equal(d.querySelector('[data-harness-release-sha]').textContent,sha);assert.equal(d.querySelector('[data-harness-release-integrity]').hidden,false);assert.ok(requests.some(request=>request.method==='HEAD'&&request.path.endsWith('.zip')));assert.equal(requests.some(request=>request.method==='GET'&&request.path.endsWith('.zip')),false,'metadata checks never download the full installer in the background');}
  else{assert.equal(link,null,fixture.name);assert.equal(d.querySelector('a[href$=".zip"]'),null,'a failed metadata or file check must not expose a fake installer URL');assert.match(d.querySelector('[data-harness-download-status]').textContent,/当前未提供下载/);assert.equal(d.querySelector('[data-harness-release-integrity]').hidden,true);}
  for(const [key,value]of Object.entries(state))assert.equal(w.localStorage.getItem(key),value,'installation does not rewrite existing '+key);assert.deepEqual(errors,[]);
 }finally{dom?.window.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
}
(async()=>{for(const fixture of fixtures)await run(fixture);process.stdout.write('PASS: real download-page HTTP/DOM metadata gate, SHA list agreement, archive HEAD/type/size, official website and exact runtime/platform guidance, missing/mismatched releases hide installer links, no automatic archive/native launch, original learning/model bytes retained ('+fixtures.length+' cases).\n');})().catch(error=>{process.stderr.write(String(error.stack||error)+'\n');process.exitCode=1;});
