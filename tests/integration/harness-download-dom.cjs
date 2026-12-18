/* Real HTTP metadata/file requests and the production download page. The ZIP
 * below is an explicit harmless fixture, never an installed client/plugin. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),http=require('node:http'),path=require('node:path'),{createHash}=require('node:crypto');
const dependencies=process.env.QICHENG_TEST_DEPS_ROOT;if(!dependencies)throw Error('Set QICHENG_TEST_DEPS_ROOT to the optional jsdom bundle.');
const {JSDOM,VirtualConsole}=require(path.join(dependencies,'node_modules/jsdom'));
const Download=require('../../downloads/install.js'),Assets=require('../../workshop-assets.js'),repo=path.resolve(__dirname,'../..');
const zip=Buffer.from(Assets.zip([{name:'explicit-download-fixture.txt',bytes:new TextEncoder().encode('Synthetic download metadata test. No installation.').buffer}]));
const sha=createHash('sha256').update(zip).digest('hex');
const manifest={schemaVersion:1,pluginVersion:'0.10.1',harnessVersion:'0.3.0-rc.4',file:Download.filename,sha256:sha,size:zip.length,publishedAt:'2026-12-06T00:00:00.000Z',verifiedPlatforms:['darwin-arm64']};
const versionMetadata=pluginVersion=>({pluginVersion,file:'qicheng-harness-academy-'+pluginVersion+'-dsh-0.3.0-rc.4-offline.zip'});
const fixtures=[
 {name:'verified release',valid:true},
 {name:'one cached loader observes old and newer release metadata',valid:true,metadata:versionMetadata('0.5.0'),transition:true,query:'?v=plugin-update-20261210-1&from=rental-soft-furnishing&release=0.7.0#update',course:'rental-soft-furnishing'},
 {name:'next release uses the manifest version and filename',valid:true,metadata:versionMetadata('0.7.0')},
 {name:'multi-digit version uses the manifest version and filename',valid:true,metadata:versionMetadata('0.10.1')},
 {name:'external course return is ignored',valid:true,query:'?from=https%3A%2F%2Funtrusted.invalid%2F'},
 {name:'course traversal is ignored',valid:true,query:'?from=..%2F..%2Foutside'},
 {name:'overlong course slug is ignored',valid:true,query:'?from='+('a'.repeat(81))},
 {name:'manifest not published',manifestStatus:404},
 {name:'checksum file not published',sumsStatus:404},
 {name:'checksum mismatch',sums:'0'.repeat(64)+'  '+Download.filename+'\n'},
 {name:'duplicate checksum entry',sums:sha+'  '+Download.filename+'\n'+sha+'  '+Download.filename+'\n'},
 {name:'unmatched runtime version',metadata:{harnessVersion:'0.2.3-alpha.3'}},
 ...['0.2.2-rc.5','0.3.0-rc.3','0.3.0-rc.5','0.3.0'].map(harnessVersion=>({name:'unverified runtime '+harnessVersion,metadata:{harnessVersion}})),
 {name:'malformed plugin version',metadata:versionMetadata('0.7.0/../outside')},
 {name:'overlong plugin version',metadata:versionMetadata('0.7.0-'+('a'.repeat(65)))},
 {name:'file does not match its plugin version',metadata:{pluginVersion:'99.0.0'}},
 {name:'external file URL',metadata:{file:'https://untrusted.invalid/package.zip'}},
 {name:'unverified platform',metadata:{verifiedPlatforms:['win32-x64']}},
 {name:'archive absent',zipStatus:404},
 {name:'archive size mismatch',metadata:{size:zip.length+1}},
 {name:'archive size exceeds the release bound',metadata:{size:100*1024*1024+1}},
 {name:'HTML response masquerading as archive',zipType:'text/html'},
 {name:'malformed manifest',rawManifest:'<html>fallback application page</html>'}
];
async function run(fixture){
 const requests=[],errors=[],external=[],state={'qicheng.agent-academy.v1':'original-learning-bytes','qicheng.tutor.model.v1':'original-model-config-bytes'};
 let serving=fixture;
 const server=http.createServer((request,response)=>{
  const target=new URL(request.url,'http://local'),pathname=target.pathname,currentManifest={...manifest,...serving.metadata};requests.push({path:pathname,method:request.method,search:target.search});
  if(pathname==='/downloads/manifest.json'){response.statusCode=serving.manifestStatus||200;response.setHeader('Content-Type','application/json');response.end(serving.rawManifest||JSON.stringify(currentManifest));return;}
  if(pathname==='/downloads/SHA256SUMS'){response.statusCode=serving.sumsStatus||200;response.setHeader('Content-Type','text/plain');response.end(serving.sums||sha+'  '+currentManifest.file+'\n');return;}
  if(pathname==='/downloads/'+currentManifest.file){response.statusCode=serving.zipStatus||200;response.setHeader('Content-Type',serving.zipType||'application/zip');response.setHeader('Content-Length',zip.length);response.end(request.method==='HEAD'?undefined:zip);return;}
  const filename=path.join(repo,pathname==='/'?'index.html':pathname==='/downloads/'?'downloads/index.html':pathname.slice(1));
  try{const bytes=fs.readFileSync(filename);response.setHeader('Content-Type',filename.endsWith('.js')?'application/javascript':filename.endsWith('.css')?'text/css':filename.endsWith('.html')?'text/html':'application/octet-stream');response.end(bytes);}catch{response.statusCode=404;response.end('Not found');}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin='http://127.0.0.1:'+server.address().port,virtualConsole=new VirtualConsole();virtualConsole.on('jsdomError',error=>errors.push(error.message));let dom;
 try{
  dom=await JSDOM.fromURL(origin+'/downloads/'+(fixture.query||''),{resources:'usable',runScripts:'dangerously',pretendToBeVisual:true,virtualConsole,beforeParse(w){
   w.AbortController=AbortController;w.fetch=(url,init)=>{const target=new URL(String(url),w.location.href);assert.equal(target.origin,origin,'installation metadata is always fetched from this site');assert.equal(init.credentials,'omit');assert.equal(init.cache,'no-store');return fetch(target,init);};
   w.open=url=>{external.push(String(url));return null;};for(const [key,value]of Object.entries(state))w.localStorage.setItem(key,value);
  }});
  const w=dom.window,d=w.document;for(let i=0;i<400&&!d.querySelector('[data-harness-offline-download]')&&!d.querySelector('[data-harness-release-retry]');i++)await new Promise(resolve=>setTimeout(resolve,10));
  assert.equal(d.querySelector('[data-harness-official-download]').href,'https://www.deepseek.com/download/');assert.match(d.body.textContent,/0\.3\.0-rc\.4/);assert.match(d.body.textContent,/Apple Silicon/);assert.match(d.body.textContent,/正式客户端界面和课程全流程仍待实机验收/);assert.match(d.body.textContent,/Intel Mac尚未完成实机验证/);assert.match(d.body.textContent,/不用删除设备身份、学习记录或作品/);assert.match(d.body.textContent,/Install\.command/);assert.match(d.body.textContent,/Add API Key → Set up later/);assert.equal(d.querySelectorAll('a[href^="dsh:"]').length,0);assert.equal(external.length,0,'the download page never tries to launch a client automatically');
  const firstStep=d.querySelector('.harness-install-step'),visibleFirstStep=Array.from(firstStep.querySelectorAll(':scope > div:last-child > p'),node=>node.textContent).join(' ');assert.match(visibleFirstStep,/先打开Harness一次.*Add API Key → Set up later.*进入主界面.*彻底退出Harness/,'first-run initialization is a visible installation prerequisite, not hidden help');assert.doesNotMatch(visibleFirstStep,/已安装这一版本可直接进行下一步/);assert.match(d.querySelector('.harness-browser-prerequisite').textContent,/Chrome、Edge或Chromium.*无需另外下载Playwright/);
  const update=d.querySelector('#update');assert.ok(d.querySelector('nav a[href="#update"]'),'installed learners have a direct update entry');assert.match(update.textContent,/0\.7\.0起支持网页直接更新/);assert.match(update.textContent,/立即更新.*下载、校验并安装.*0\.5／0\.6.*手动安装一次0\.7\.0/s);assert.match(update.textContent,/0\.3\.0-rc\.4.*无需重装官方客户端/s);assert.match(update.textContent,/彻底退出Harness.*退出托盘.*下载新版学院安装包，解压到新文件夹.*Install\.command.*Install\.cmd.*重新打开Harness.*连接本机客户端/s);assert.match(update.textContent,/备份原插件和安装配置/);assert.match(update.textContent,/仅凭连接失败无法确认是版本问题/);
  assert.equal(d.querySelectorAll('[data-harness-course-return]').length,2);for(const link of d.querySelectorAll('[data-harness-course-return]'))assert.equal(link.href,origin+'/#/workshop/'+(fixture.course||'personal-site-delivery'),'course return only accepts a bounded local course slug');
  const link=d.querySelector('[data-harness-offline-download]');
  if(fixture.valid){const expected={...manifest,...fixture.metadata};assert.ok(link,fixture.name);assert.equal(link.href,origin+'/downloads/'+expected.file);assert.equal(link.download,expected.file);assert.equal(update.querySelector('[data-harness-offline-download]').href,link.href,'first install and update use the same verified package');assert.match(d.querySelector('[data-harness-download-status]').textContent,new RegExp('学院插件 '+expected.pluginVersion.replace(/\./g,'\\.')));assert.equal(d.querySelector('[data-harness-release-sha]').textContent,sha);assert.equal(d.querySelector('[data-harness-release-integrity]').hidden,false);assert.ok(requests.some(request=>request.method==='HEAD'&&request.path.endsWith('.zip')));assert.equal(requests.some(request=>request.method==='GET'&&request.path.endsWith('.zip')),false,'metadata checks never download the full installer in the background');const release=await w.AcademyHarnessDownload.read();assert.equal(release.file,expected.file);assert.equal(release.pluginVersion,expected.pluginVersion);}
  else{assert.equal(link,null,fixture.name);assert.equal(d.querySelector('a[href$=".zip"]'),null,'a failed metadata or file check must not expose a fake installer URL');assert.match(d.querySelector('[data-harness-download-status]').textContent,/重新核对.*刷新更新页.*更新无需先连接客户端/);assert.doesNotMatch(d.querySelector('[data-harness-download-status]').textContent,/回课程连接/);assert.equal(d.querySelector('[data-harness-release-integrity]').hidden,true);assert.equal(d.querySelector('[data-harness-release-retry]').disabled,false);assert.equal(new URL(d.querySelector('[data-harness-download-refresh]').href).origin,origin);}
  if(fixture.transition){
   const loader=w.AcademyHarnessDownload,scriptRequests=()=>requests.filter(item=>item.path==='/downloads/install.js').length,originalScripts=scriptRequests();
   for(const version of ['0.7.0','0.7.0','0.10.1']){serving={metadata:versionMetadata(version)};await loader.mount();const expected=versionMetadata(version);assert.equal(w.AcademyHarnessDownload,loader,'the same already-loaded JS accepts later plugin releases');for(const anchor of d.querySelectorAll('[data-harness-offline-download]'))assert.equal(anchor.href,origin+'/downloads/'+expected.file);assert.equal(d.querySelectorAll('[data-harness-release-facts] dt').length,2,'rechecking replaces facts instead of appending duplicates');assert.match(update.querySelector('[data-harness-download-status]').textContent,new RegExp('学院插件 '+version.replace(/\./g,'\\.')));}
   serving={metadata:versionMetadata('0.10.1'),sums:'0'.repeat(64)+'  '+versionMetadata('0.10.1').file+'\n'};await loader.mount();assert.equal(d.querySelector('[data-harness-offline-download]'),null,'a failed recheck removes stale download links');assert.equal(d.querySelector('[data-harness-release-facts]').hidden,true);assert.equal(d.querySelector('[data-harness-release-sha]').textContent,'');assert.equal(d.querySelector('[data-harness-release-integrity]').hidden,true);const retry=update.querySelector('[data-harness-release-retry]');assert.ok(retry);const refreshURL=new URL(update.querySelector('[data-harness-download-refresh]').href);assert.equal(refreshURL.searchParams.get('from'),fixture.course);assert.ok(refreshURL.searchParams.get('release-check'));assert.equal(refreshURL.hash,'#update');
   serving={metadata:versionMetadata('0.10.1')};retry.click();await loader.mount();assert.equal(update.querySelector('[data-harness-offline-download]').download,versionMetadata('0.10.1').file,'retry recovers on the same update page without a connected client');assert.equal(update.querySelector('[data-harness-release-retry]'),null);assert.equal(scriptRequests(),originalScripts,'release rechecks do not require a replacement loader');
   const checks=requests.filter(item=>item.path==='/downloads/manifest.json').map(item=>new URLSearchParams(item.search).get('release-check'));assert.ok(checks.every(Boolean));assert.equal(new Set(checks).size,checks.length,'each metadata retry bypasses previously cached release responses');
  }
  assert.equal(requests.some(item=>item.path.includes('/academy/v1')),false,'installation and recovery do not depend on a client bridge');
  for(const [key,value]of Object.entries(state))assert.equal(w.localStorage.getItem(key),value,'installation does not rewrite existing '+key);assert.deepEqual(errors,[]);
 }finally{dom?.window.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
}
(async()=>{for(const fixture of fixtures)await run(fixture);process.stdout.write('PASS: real update-page HTTP/DOM old/current/future release transitions on one loader, failure/retry recovery without a client, bounded same-origin course returns, strict metadata/SHA/HEAD/type/size gate, no automatic archive/native launch, original learning/model bytes retained ('+fixtures.length+' cases).\n');})().catch(error=>{process.stderr.write(String(error.stack||error)+'\n');process.exitCode=1;});
