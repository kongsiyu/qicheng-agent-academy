/* Observe initial layout and script errors inside the same isolated preview.
 * These samples do not click controls or certify visual/design quality. */
(function(root,factory){
  const P=typeof module==='object'&&module.exports?require('./workshop-project.js'):root.AcademyWorkshopProject;
  const api=factory(root,P);
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.AcademyWorkshopPreview=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(root,P){
  'use strict';
  const cancelled=()=>Object.assign(new Error('已停止预览检查。'),{code:'cancelled'});
  const object=value=>Boolean(value&&typeof value==='object'&&!Array.isArray(value));
  const bounded=(value,min,max)=>typeof value==='number'&&Number.isFinite(value)&&value>=min&&value<=max;
  function color(value){
    if(typeof value!=='string'||value.length>100)return null;
    const match=value.match(/^(rgb|rgba)\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)(?:\s*,\s*(\d*(?:\.\d+)?))?\s*\)$/i);
    if(!match||match[1].toLowerCase()==='rgb'&&match[5]!==undefined||match[1].toLowerCase()==='rgba'&&match[5]===undefined)return null;
    const channels=match.slice(2,5).map(Number),alpha=match[5]===undefined?null:Number(match[5]);
    if(channels.some(channel=>!bounded(channel,0,255))||alpha!==null&&!bounded(alpha,0,1)||match[5]==='')return null;
    return alpha===null?'rgb('+channels.join(', ')+')':'rgba('+channels.join(', ')+', '+alpha+')';
  }
  function geometry(raw){
    if(!object(raw)||!bounded(raw.x,-1000000,1000000)||!bounded(raw.y,-1000000,1000000)||!bounded(raw.width,0,1000000)||!bounded(raw.height,0,1000000))return null;
    return {x:raw.x,y:raw.y,width:raw.width,height:raw.height};
  }
  function visualMetrics(raw){
    if(!object(raw))return null;
    const textBlocks=[];let truncated=raw.truncated===true;
    if(Array.isArray(raw.textBlocks)){
      if(raw.textBlocks.length>12)truncated=true;
      for(const block of raw.textBlocks.slice(0,12)){
        const rect=geometry(block),foreground=color(block?.color),background=color(block?.backgroundColor);
        if(!rect||!['h1','h2','h3','p','nav','button','a','div','span'].includes(block.tag)||typeof block.text!=='string'||!block.text.trim()||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(block.text)||!bounded(block.fontSize,0.1,1000)||(block.lineHeight!==null&&!bounded(block.lineHeight,0,5000))||typeof block.fontWeight!=='string'||!(/^(?:normal|bold|bolder|lighter)$/.test(block.fontWeight)||/^\d{1,4}$/.test(block.fontWeight)&&bounded(Number(block.fontWeight),1,1000))||!foreground||!background)continue;
        if(block.text.length>180)truncated=true;
        textBlocks.push({tag:block.tag,text:block.text.trim().slice(0,180),fontSize:block.fontSize,lineHeight:block.lineHeight,fontWeight:block.fontWeight,color:foreground,backgroundColor:background,...rect});
      }
    }
    function region(value){const rect=geometry(value),background=color(value?.backgroundColor);return rect&&background?{...rect,backgroundColor:background}:null;}
    return {textBlocks,body:region(raw.body),main:region(raw.main),truncated};
  }
  function instrument(html,token,width){
    const script=`<script>(function(){
      var errors=[],sent=false;
      function issue(value){if(errors.length<5)errors.push(String(value||'脚本运行异常').slice(0,300));}
      window.addEventListener('error',function(e){if(e.message)issue(e.message);});
      window.addEventListener('unhandledrejection',function(e){issue(e.reason&&e.reason.message||e.reason);});
      function visible(el,rect,style){
        if(!(rect.width>0&&rect.height>0)||style.display==='none'||style.visibility==='hidden'||style.visibility==='collapse')return false;
        for(var node=el;node&&node.nodeType===1;node=node.parentElement){var parentStyle=getComputedStyle(node);if(parentStyle.display==='none'||parentStyle.visibility==='hidden'||parentStyle.visibility==='collapse'||parseFloat(parentStyle.opacity)===0)return false;}
        return true;
      }
      function rectOf(el){if(!el)return null;var rect=el.getBoundingClientRect();return {x:rect.x,y:rect.y,width:rect.width,height:rect.height,backgroundColor:getComputedStyle(el).backgroundColor};}
      function visuals(){
        var blocks=[],seen=[],truncated=false;
        ['h1,h2,h3','p','nav,button,[role="button"]'].forEach(function(selector){
          var candidates=document.querySelectorAll(selector);if(candidates.length>600)truncated=true;
          Array.prototype.slice.call(candidates,0,600).forEach(function(el){
            if(seen.indexOf(el)!==-1)return;seen.push(el);
            var rect=el.getBoundingClientRect(),style=getComputedStyle(el),text=String(typeof el.innerText==='string'?el.innerText:el.textContent||'').replace(/\\s+/g,' ').trim();
            if(!text||!visible(el,rect,style))return;
            if(blocks.length>=12){truncated=true;return;}
            if(text.length>180)truncated=true;
            var height=parseFloat(style.lineHeight);
            blocks.push({tag:el.tagName.toLowerCase(),text:text.slice(0,180),fontSize:parseFloat(style.fontSize),lineHeight:isFinite(height)?height:null,fontWeight:style.fontWeight,color:style.color,backgroundColor:style.backgroundColor,width:rect.width,height:rect.height,x:rect.x,y:rect.y});
          });
        });
        return {textBlocks:blocks,body:rectOf(document.body),main:rectOf(document.querySelector('main,[role="main"]')),truncated:truncated};
      }
      function report(){if(sent)return;sent=true;var min=null;
        Array.prototype.slice.call(document.querySelectorAll('body *'),0,600).forEach(function(el){
          if(!Array.prototype.some.call(el.childNodes,function(n){return n.nodeType===3&&n.textContent.trim();}))return;
          var rect=el.getBoundingClientRect(),style=getComputedStyle(el),size=parseFloat(style.fontSize);
          if(rect.width&&rect.height&&style.display!=='none'&&style.visibility!=='hidden'&&size>0)min=min===null?size:Math.min(min,size);
        });
        var images=Array.prototype.filter.call(document.images,function(img){return img.getAttribute('src')&&(!img.complete||!img.naturalWidth);}).length;
        var documentWidth=Math.max(document.documentElement.scrollWidth,document.body?document.body.scrollWidth:0);
        parent.postMessage({kind:'qicheng-preview-sample',token:${JSON.stringify(token)},width:${width},available:true,documentWidth:documentWidth,overflow:documentWidth>innerWidth+1,minTextPx:min,brokenImages:images,errors:errors,visualMetrics:visuals()},'*');
      }
      window.addEventListener('load',function(){setTimeout(report,150);},{once:true});
    })();<\/script>`;
    return html.replace(/<\/head\s*>/i,script+'</head>');
  }
  function sample(html,width,signal){
    return new Promise((resolve,reject)=>{
      if(signal?.aborted){reject(cancelled());return;}
      const token='sample-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2),frame=root.document.createElement('iframe');
      let timer,done=false;
      frame.setAttribute('sandbox','allow-scripts');frame.setAttribute('referrerpolicy','no-referrer');frame.setAttribute('aria-hidden','true');frame.tabIndex=-1;
      frame.title='项目隔离预览检查';frame.dataset.workshopProbe=token;
      frame.style.cssText='position:fixed;left:-12000px;top:0;width:'+width+'px;height:900px;opacity:0;pointer-events:none;border:0';
      function finish(value,error){if(done)return;done=true;root.clearTimeout(timer);root.removeEventListener('message',onMessage);signal?.removeEventListener('abort',onAbort);frame.remove();if(error)reject(error);else resolve(value);}
      function onAbort(){finish(null,cancelled());}
      function onMessage(event){
        const value=event.data;
        if(event.source!==frame.contentWindow||!value||value.kind!=='qicheng-preview-sample'||value.token!==token||value.width!==width||value.available!==true)return;
        if(!Number.isFinite(value.documentWidth)||value.documentWidth<0||value.documentWidth>1000000||typeof value.overflow!=='boolean'||(value.minTextPx!==null&&(!Number.isFinite(value.minTextPx)||value.minTextPx<0||value.minTextPx>1000))||!Number.isSafeInteger(value.brokenImages)||value.brokenImages<0||value.brokenImages>100000||!Array.isArray(value.errors))return;
        const result={width,available:true,documentWidth:value.documentWidth,overflow:value.overflow,minTextPx:value.minTextPx,brokenImages:value.brokenImages,errors:value.errors.filter(item=>typeof item==='string').slice(0,5).map(item=>item.slice(0,300))};
        const metrics=visualMetrics(value.visualMetrics);if(metrics)result.visualMetrics=metrics;
        finish(result);
      }
      root.addEventListener('message',onMessage);signal?.addEventListener('abort',onAbort,{once:true});
      timer=root.setTimeout(()=>finish({width,available:false,error:'这个尺寸的预览未能完成采样，仍需本人打开核查。'}),6000);
      frame.srcdoc=instrument(html,token,width);
      try{root.document.body.appendChild(frame);}catch{finish({width,available:false,error:'无法创建隔离预览，请直接打开页面核查。'});}
    });
  }
  async function measure(record,options={}){
    if(!root.document?.createElement)throw new Error('当前环境不能运行浏览器预览检查。');
    const current=P.normalize(record),entry=current.artifacts.find(item=>item.kind==='file'&&/\.html?$/i.test(item.path)&&(options.entryId?item.id===options.entryId:item.path==='index.html'))||(!options.entryId&&current.artifacts.find(item=>item.kind==='file'&&/\.html?$/i.test(item.path)));
    if(!entry)throw new Error('先选择一份实际 HTML 文件，再运行预览检查。');
    const html=P.previewHTML(current,entry.id),results=await Promise.all([960,375].map(width=>sample(html,width,options.signal)));
    return {entryId:entry.id,fileVersions:P.files(current).map(item=>({id:item.id,revision:item.revision})),at:new Date().toISOString(),results,coverage:{runtime:results.some(item=>item.available)?'sampled':false,visual:false}};
  }
  return {measure};
});
