/* Same-origin release metadata gates links; this page never probes or opens the native client. */
(function(root,factory){const api=factory(root);if(typeof module==='object'&&module.exports)module.exports=api;else{root.AcademyHarnessDownload=api;if(root.document?.querySelector('[data-harness-download-page]'))api.mount();}})(typeof globalThis!=='undefined'?globalThis:this,function(root){
  'use strict';
  // These defaults preserve the package-inspection API. Download links always
  // come from the validated release returned by read(), including later versions.
  const PLUGIN='0.10.0',HARNESS='0.2.2-rc.5',FILE='qicheng-harness-academy-'+PLUGIN+'-dsh-'+HARNESS+'-offline.zip',MAX_DOWNLOAD=100*1024*1024;
  let readSequence=0,mountPromise=null;
  const unavailable=()=>Error('暂时无法核对最新学院安装包。请重新核对，或刷新更新页后再试；更新无需先连接客户端。');
  const validVersion=value=>typeof value==='string'&&value.length<=64&&/^(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)(?:-[0-9A-Za-z]+(?:[.-][0-9A-Za-z]+)*)?$/.test(value);
  function validate(manifest,sums){
    if(!manifest||typeof manifest!=='object'||Array.isArray(manifest)||manifest.schemaVersion!==1||!validVersion(manifest.pluginVersion)||manifest.harnessVersion!==HARNESS||manifest.file!=='qicheng-harness-academy-'+manifest.pluginVersion+'-dsh-'+HARNESS+'-offline.zip'||typeof manifest.sha256!=='string'||!/^[a-f0-9]{64}$/.test(manifest.sha256)||!Number.isSafeInteger(manifest.size)||manifest.size<1||manifest.size>MAX_DOWNLOAD||typeof manifest.publishedAt!=='string'||!Number.isFinite(Date.parse(manifest.publishedAt))||new Date(manifest.publishedAt).toISOString()!==manifest.publishedAt||!Array.isArray(manifest.verifiedPlatforms)||!manifest.verifiedPlatforms.includes('darwin-arm64')||typeof sums!=='string'||sums.length>16384)throw unavailable();
    const checks=sums.split(/\r?\n/).map(line=>/^([a-f0-9]{64})[ \t]+\*?([^\s]+)[ \t]*$/.exec(line)).filter(Boolean).filter(match=>match[2]===manifest.file);
    if(checks.length!==1||checks[0][1]!==manifest.sha256)throw unavailable();
    return {file:manifest.file,pluginVersion:manifest.pluginVersion,harnessVersion:HARNESS,size:manifest.size,sha256:manifest.sha256,publishedAt:manifest.publishedAt,verifiedPlatforms:['darwin-arm64']};
  }
  async function read({baseURL=new URL('./',root.location.href),fetch:fetchImpl=root.fetch?.bind(root)}={}){
    const base=new URL(baseURL);if(!fetchImpl||base.protocol!=='https:'&&base.protocol!=='http:')throw unavailable();
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000),metadataCheck=Date.now().toString(36)+'-'+(++readSequence);
    const request=async(file,method='GET')=>{const target=new URL(file,base);if(method==='GET')target.searchParams.set('release-check',metadataCheck);const response=await fetchImpl(target,{method,credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',redirect:'error',signal:controller.signal});if(!response.ok||response.url&&new URL(response.url).origin!==base.origin)throw unavailable();return response;};
    try{
      const [metadata,checksum]=await Promise.all([request('manifest.json'),request('SHA256SUMS')]);
      if(Number(metadata.headers.get('content-length'))>16384||Number(checksum.headers.get('content-length'))>16384)throw unavailable();
      const [manifestText,sums]=await Promise.all([metadata.text(),checksum.text()]);if(manifestText.length>16384||sums.length>16384)throw unavailable();let manifest;try{manifest=JSON.parse(manifestText);}catch{throw unavailable();}
      const release=validate(manifest,sums),file=await request(release.file,'HEAD');if(Number(file.headers.get('content-length'))!==release.size||!/^(?:application\/(?:zip|octet-stream|x-zip-compressed))(?:\s*;|$)/i.test(file.headers.get('content-type')||''))throw unavailable();
      return {...release,url:new URL(release.file,base).href};
    }catch{throw unavailable();}finally{clearTimeout(timer);}
  }
  async function renderDownload(){
    const document=root.document,hosts=Array.from(document.querySelectorAll('[data-harness-release-download]')),statuses=Array.from(document.querySelectorAll('[data-harness-download-status]'));if(!hosts.length||!statuses.length)return;
    const requestedCourse=new URL(root.location.href).searchParams.get('from'),course=typeof requestedCourse==='string'&&/^[a-z0-9][a-z0-9-]{0,79}$/.test(requestedCourse)?requestedCourse:'personal-site-delivery';
    for(const link of document.querySelectorAll('[data-harness-course-return]'))link.href=new URL('../#/workshop/'+encodeURIComponent(course),root.location.href).href;
    const facts=document.querySelector('[data-harness-release-facts]'),integrity=document.querySelector('[data-harness-release-integrity]'),sha=document.querySelector('[data-harness-release-sha]');
    if(facts){facts.hidden=true;facts.replaceChildren();}if(integrity)integrity.hidden=true;if(sha)sha.textContent='';
    for(const host of hosts){const pending=document.createElement('span');pending.className='button secondary';pending.setAttribute('aria-disabled','true');pending.textContent='正在核对学院安装包…';host.replaceChildren(pending);}for(const status of statuses)status.textContent='正在读取最新发布信息，更新无需先连接客户端。';
    try{
      const release=await read();
      for(const host of hosts){const link=document.createElement('a');link.className='button primary';link.href=release.url;link.download=release.file;link.dataset.harnessOfflineDownload='';link.textContent='下载学院离线安装包';host.replaceChildren(link);}
      for(const status of statuses)status.textContent='学院插件 '+release.pluginVersion+' · 适配 Harness '+release.harnessVersion+' · '+(release.size/1024/1024).toFixed(1)+' MB';
      if(facts){facts.hidden=false;for(const [label,value]of [['已验证平台','Mac · Apple Silicon'],['发布日期',new Date(release.publishedAt).toLocaleDateString('zh-CN')]]){const row=document.createElement('div'),title=document.createElement('dt'),content=document.createElement('dd');title.textContent=label;content.textContent=value;row.append(title,content);facts.appendChild(row);}}
      if(sha)sha.textContent=release.sha256;if(integrity)integrity.hidden=false;
    }catch(error){
      for(const host of hosts){const retry=document.createElement('button'),refresh=document.createElement('a'),refreshURL=new URL(root.location.href);retry.className='button secondary';retry.type='button';retry.dataset.harnessReleaseRetry='';retry.textContent='重新核对安装包';retry.addEventListener('click',mount);refreshURL.searchParams.set('release-check',Date.now().toString(36));refresh.className='button ghost';refresh.href=refreshURL.href;refresh.dataset.harnessDownloadRefresh='';refresh.textContent='刷新更新页';host.replaceChildren(retry,document.createTextNode(' '),refresh);}
      for(const status of statuses)status.textContent=error.message;
    }
  }
  function mount(){if(!mountPromise)mountPromise=renderDownload().finally(()=>{mountPromise=null;});return mountPromise;}
  return {validate,read,mount,filename:FILE,pluginVersion:PLUGIN,harnessVersion:HARNESS};
});
