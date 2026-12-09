/* Same-origin release metadata gates links; this page never probes or opens the native client. */
(function(root,factory){const api=factory(root);if(typeof module==='object'&&module.exports)module.exports=api;else{root.AcademyHarnessDownload=api;if(root.document?.querySelector('[data-harness-download-page]'))api.mount();}})(typeof globalThis!=='undefined'?globalThis:this,function(root){
  'use strict';
  const PLUGIN='0.5.0',HARNESS='0.2.2-rc.5',FILE='qicheng-harness-academy-'+PLUGIN+'-dsh-'+HARNESS+'-offline.zip';
  const unavailable=()=>Error('暂时无法确认学院安装包，当前未提供下载。请稍后重试；已安装的同学可以直接回课程连接客户端。');
  function validate(manifest,sums){
    if(!manifest||typeof manifest!=='object'||Array.isArray(manifest)||manifest.schemaVersion!==1||manifest.pluginVersion!==PLUGIN||manifest.harnessVersion!==HARNESS||manifest.file!==FILE||typeof manifest.sha256!=='string'||!/^[a-f0-9]{64}$/.test(manifest.sha256)||!Number.isSafeInteger(manifest.size)||manifest.size<1||manifest.size>1024*1024*1024||typeof manifest.publishedAt!=='string'||!Number.isFinite(Date.parse(manifest.publishedAt))||new Date(manifest.publishedAt).toISOString()!==manifest.publishedAt||!Array.isArray(manifest.verifiedPlatforms)||!manifest.verifiedPlatforms.includes('darwin-arm64')||typeof sums!=='string'||sums.length>16384)throw unavailable();
    const checks=sums.split(/\r?\n/).map(line=>/^([a-f0-9]{64})[ \t]+\*?([^\s]+)[ \t]*$/.exec(line)).filter(Boolean).filter(match=>match[2]===FILE);
    if(checks.length!==1||checks[0][1]!==manifest.sha256)throw unavailable();
    return {file:FILE,pluginVersion:PLUGIN,harnessVersion:HARNESS,size:manifest.size,sha256:manifest.sha256,publishedAt:manifest.publishedAt,verifiedPlatforms:['darwin-arm64']};
  }
  async function read({baseURL=new URL('./',root.location.href),fetch:fetchImpl=root.fetch?.bind(root)}={}){
    const base=new URL(baseURL);if(!fetchImpl||base.protocol!=='https:'&&base.protocol!=='http:')throw unavailable();
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
    const request=async(file,method='GET')=>{const target=new URL(file,base),response=await fetchImpl(target,{method,credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',redirect:'error',signal:controller.signal});if(!response.ok||response.url&&new URL(response.url).origin!==base.origin)throw unavailable();return response;};
    try{
      const [metadata,checksum]=await Promise.all([request('manifest.json'),request('SHA256SUMS')]);
      if(Number(metadata.headers.get('content-length'))>16384||Number(checksum.headers.get('content-length'))>16384)throw unavailable();
      const [manifestText,sums]=await Promise.all([metadata.text(),checksum.text()]);if(manifestText.length>16384||sums.length>16384)throw unavailable();let manifest;try{manifest=JSON.parse(manifestText);}catch{throw unavailable();}
      const release=validate(manifest,sums),file=await request(release.file,'HEAD');if(Number(file.headers.get('content-length'))!==release.size||!/^(?:application\/(?:zip|octet-stream|x-zip-compressed))(?:\s*;|$)/i.test(file.headers.get('content-type')||''))throw unavailable();
      return {...release,url:new URL(release.file,base).href};
    }catch{throw unavailable();}finally{clearTimeout(timer);}
  }
  async function mount(){
    const document=root.document,hosts=Array.from(document.querySelectorAll('[data-harness-release-download]')),statuses=Array.from(document.querySelectorAll('[data-harness-download-status]'));if(!hosts.length||!statuses.length)return;
    try{const release=await read();for(const host of hosts){host.replaceChildren();const link=document.createElement('a');link.className='button primary';link.href=release.url;link.download=release.file;link.dataset.harnessOfflineDownload='';link.textContent='下载学院离线安装包';host.appendChild(link);}for(const status of statuses)status.textContent='学院插件 '+release.pluginVersion+' · 适配 Harness '+release.harnessVersion+' · '+(release.size/1024/1024).toFixed(1)+' MB';const facts=document.querySelector('[data-harness-release-facts]');facts.hidden=false;for(const [label,value]of [['已验证平台','Mac · Apple Silicon'],['发布日期',new Date(release.publishedAt).toLocaleDateString('zh-CN')]]){const row=document.createElement('div'),title=document.createElement('dt'),content=document.createElement('dd');title.textContent=label;content.textContent=value;row.append(title,content);facts.appendChild(row);}document.querySelector('[data-harness-release-sha]').textContent=release.sha256;document.querySelector('[data-harness-release-integrity]').hidden=false;
    }catch(error){for(const host of hosts){host.replaceChildren();const button=document.createElement('button');button.className='button secondary';button.type='button';button.disabled=true;button.textContent='安装包暂不可用';host.appendChild(button);}for(const status of statuses)status.textContent=error.message;}
  }
  return {validate,read,mount,filename:FILE,pluginVersion:PLUGIN,harnessVersion:HARNESS};
});
