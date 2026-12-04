/* Deterministic source review. Does not fetch resources, render pages or execute code. */
(function(root,factory){
  const project=typeof module==='object'&&module.exports?require('./workshop-project.js'):root.AcademyWorkshopProject;
  const api=factory(project);
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.AcademyWorkshopReview=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(P){
  'use strict';
  const own=(value,key)=>Object.prototype.hasOwnProperty.call(value,key);
  const remote=value=>/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(value);
  function entities(value){return String(value).replace(/&(?:#(x[0-9a-f]+|[0-9]+)|(amp|quot|apos|lt|gt));/gi,(all,numeric,named)=>{
    if(numeric){const point=numeric[0].toLowerCase()==='x'?parseInt(numeric.slice(1),16):Number(numeric);return point>0&&point<=0x10ffff?String.fromCodePoint(point):all;}
    return {amp:'&',quot:'"',apos:"'",lt:'<',gt:'>'}[named.toLowerCase()];
  });}
  function attributes(tag){
    const result=Object.create(null),body=tag.replace(/^<\/?[a-z0-9:-]+/i,'').replace(/\/?\s*>$/,'');
    for(const match of body.matchAll(/([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g))result[match[1].toLowerCase()]=entities(match[2]??match[3]??match[4]??'');
    return result;
  }
  function tags(source){
    const result=[],pattern=/<!--[\s\S]*?(?:-->|$)|<\/?[a-z][\w:-]*(?:"[^"]*"|'[^']*'|[^'">])*>/gi;
    let match;
    while((match=pattern.exec(source))){
      const raw=match[0];if(raw.startsWith('<!--')||/^<\//.test(raw))continue;
      const name=raw.match(/^<([\w:-]+)/)[1].toLowerCase(),token={name,attrs:attributes(raw),raw,index:match.index,inner:'',innerIndex:pattern.lastIndex};
      if(['script','style','textarea','title'].includes(name)){
        const closing=new RegExp('<\\/'+name+'\\s*>','gi');closing.lastIndex=pattern.lastIndex;const end=closing.exec(source);
        token.inner=source.slice(pattern.lastIndex,end?end.index:source.length);pattern.lastIndex=end?closing.lastIndex:source.length;
      }
      result.push(token);
    }
    return result;
  }
  function line(source,index){return source.slice(0,index).split(/\r\n|\r|\n/).length;}
  function excerpt(source,index){const start=source.lastIndexOf('\n',Math.max(0,index-1))+1;let end=source.indexOf('\n',index);if(end<0)end=source.length;return source.slice(start,Math.min(end,start+240)).trim();}
  function withoutComments(source){return source.replace(/\/\*[\s\S]*?\*\//g,match=>match.replace(/[^\r\n]/g,' '));}
  function inspect(record,options={}){
    const current=P.normalize(record);
    if(!options||typeof options!=='object'||Array.isArray(options)||Object.keys(options).some(key=>key!=='entryId')||own(options,'entryId')&&typeof options.entryId!=='string')throw new Error('代码检查入口无效');
    const files=current.artifacts.filter(item=>item.kind==='file'),byPath=new Map(files.map(file=>[file.path,file])),documents=new Map();
    for(const file of files.filter(item=>/\.html?$/i.test(item.path))){
      const parsed=tags(file.content),ids=new Map(),targets=new Set();
      for(const token of parsed){const target=token.attrs.id;if(target){if(!ids.has(target))ids.set(target,[]);ids.get(target).push(token);targets.add(target);}if(token.name==='a'&&token.attrs.name)targets.add(token.attrs.name);}
      documents.set(file.path,{file,tokens:parsed,ids,targets,dynamic:parsed.some(token=>token.name==='script')});
    }
    const entry=own(options,'entryId')?files.find(file=>file.id===options.entryId&&/\.html?$/i.test(file.path)):files.find(file=>file.path==='index.html')||files.find(file=>/\.html?$/i.test(file.path));
    const findings=[],seen=new Set();
    function add(code,severity,file,index,message,action,evidence){
      if(findings.length>=80)return;
      const key=[code,file?.path||'',index,message].join('|');if(seen.has(key))return;seen.add(key);
      findings.push({code,severity,path:file?.path||'',line:file?line(file.content,index):1,message,evidence:(evidence??(file?excerpt(file.content,index):'')).slice(0,240),action});
    }
    function reference(file,index,raw,{navigation=false,label='资源'}={}){
      const value=entities(raw||'').trim();
      if(navigation&&(!value||value==='#'||/^javascript:/i.test(value))){add('placeholder-link','warning',file,index,'这处链接没有可核对的普通跳转目标。','如果它是操作控件，可使用按钮；如果由脚本接管，请在页面里实际点击并记录结果。');return;}
      if(!value){add('empty-resource','warning',file,index,label+'地址为空。','补充实际资源路径，或移除本次不使用的资源引用。');return;}
      if(/^(?:data:|blob:)/i.test(value))return;
      if(remote(value)){
        add(navigation?'isolated-navigation':'external-resource',navigation?'info':'warning',file,index,navigation?'这个链接需要离开隔离预览才能验证真实目标。':'代码引用了隔离预览不会加载的外部'+label+'。',navigation?'下载后或到真实页面中亲自打开，核对实际目标；这里没有请求该地址。':'可把获准使用的依赖保存为本地文件，或在实际运行环境验证；不能凭当前预览声称外部依赖正常。');return;
      }
      if(value.startsWith('/')){add('root-relative-reference','warning',file,index,label+'使用了依赖部署根目录的路径。','核对部署位置；当前隔离预览只解析文件包内的相对引用。');return;}
      let targetPath=file.path,fragment='';
      const hash=value.indexOf('#');
      if(hash>=0){try{fragment=decodeURIComponent(value.slice(hash+1));}catch{add('invalid-fragment','warning',file,index,'锚点包含无法解码的地址。','核对链接中的百分号编码，并与目标元素编号对照。');return;}}
      if(!value.startsWith('#')){
        targetPath=P.resolveReference(file.path,value);
        if(!targetPath){add('unresolved-reference','warning',file,index,'无法在当前文件包内解析这处'+label+'引用。','检查相对目录、编码及文件名；不要把预览路径当作部署成功的依据。');return;}
        if(!byPath.has(targetPath)){add(navigation?'missing-page':'missing-resource','error',file,index,'文件包中找不到引用的 '+targetPath+'。','补齐这个文件，或把引用改为当前确实存在的路径；再重新预览。');return;}
      }
      if(navigation&&fragment){
        const document=documents.get(targetPath);
        if(document&&!document.targets.has(fragment))add('missing-anchor',document.dynamic?'warning':'error',file,index,'目标页面的静态 HTML 中未找到锚点 #'+fragment+'。',document.dynamic?'若目标由脚本动态生成，请实际点击验证；否则补齐对应 id 或修正链接。':'对照目标元素 id 与链接拼写，修正后实际点击验证。');
      }
    }
    function css(file,source,offset=0){
      const clean=withoutComments(source);
      const tokens=/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|@import\s+(?:url\(\s*)?["']?[^\s"')]+["']?\s*\)?[^;]*;|url\(\s*(["']?)(.*?)\1\s*\)/gi;
      for(const match of clean.matchAll(tokens)){
        if(/^['"]/.test(match[0]))continue;
        const imported=match[0].match(/^@import\s+(?:url\(\s*)?["']?([^\s"')]+)/i);
        if(imported)reference(file,offset+match.index,imported[1],{label:'样式表'});
        else {const url=match[0].match(/^url\(\s*(["']?)(.*?)\1\s*\)$/i);if(url)reference(file,offset+match.index,url[2],{label:'样式资源'});}
      }
    }
    function moduleImports(file,source,offset=0){
      const clean=withoutComments(source).replace(/^[\t ]*\/\/[^\r\n]*/gm,match=>' '.repeat(match.length));
      for(const match of clean.matchAll(/(?:^|[\r\n])[\t ]*(?:import\s*(?:[^;"'\r\n]*?\sfrom\s*)?|export\s+[^;"'\r\n]*?\sfrom\s*)["']([^"'\r\n]+)["']/g)){
        const index=offset+match.index+(/^[\r\n]/.test(match[0])?1:0);
        add('module-preview-boundary','warning',file,index,'代码中存在模块导入形式的片段；隔离预览没有进行模块打包。','确认它是否为实际导入语句，并使用对应构建/运行环境验证；静态检查没有执行这段代码。');
      }
    }
    if(!entry&&files.length)add('no-html-entry','info',null,0,'当前文件没有可选的 HTML 预览入口。','如果本次目标是网页，可添加 HTML；其它类型文件仍可阅读和下载。','');
    for(const document of documents.values()){
      const {file,tokens,ids}=document;
      for(const [target,matches] of ids)if(matches.length>1)for(const token of matches.slice(1))add('duplicate-id','error',file,token.index,'同一页面多处使用 id="'+target+'"。','给这些元素分配唯一 id，并同步核对引用它们的链接或脚本。');
      for(const token of tokens){
        const a=token.attrs;
        if(token.name==='script'){
          if(own(a,'src'))reference(file,token.index,a.src,{label:'脚本'});
          if(a.type==='module')moduleImports(file,token.inner,token.innerIndex);
        }
        if(token.name==='style')css(file,token.inner,token.innerIndex);
        if(token.name==='link'&&(a.rel||'').toLowerCase().split(/\s+/).includes('stylesheet'))reference(file,token.index,a.href,{label:'样式表'});
        if(token.name==='a'&&own(a,'href'))reference(file,token.index,a.href,{navigation:true,label:'页面'});
        if(['img','source','audio','video'].includes(token.name)&&own(a,'src'))reference(file,token.index,a.src,{label:token.name==='img'?'图片':'媒体'});
        if(token.name==='video'&&own(a,'poster'))reference(file,token.index,a.poster,{label:'封面图片'});
        if(token.name==='img'&&!own(a,'alt'))add('image-alt','warning',file,token.index,'这张图片没有 alt 属性。','有信息含义的图片应补上替代说明；纯装饰图可明确写 alt=""。');
        if(token.name==='meta'&&(a['http-equiv']||'').toLowerCase()==='refresh')add('preview-refresh-blocked','info',file,token.index,'隔离预览会移除自动刷新或跳转指令。','如确实需要跳转，请在实际部署页面测试，不把当前预览当作跳转已成功。');
        if(['iframe','object','embed'].includes(token.name))add('embedded-preview-boundary','warning',file,token.index,'隔离预览禁止嵌入文档或插件内容。','在实际环境核验嵌入内容，或按本次目标选择可在本地展示的替代方式。');
        if(token.name==='form')add('form-preview-boundary','info',file,token.index,'隔离预览会阻止浏览器向外提交表单。','可在本地观察交互；真实提交、后端保存与返回结果需要实际环境测试。');
      }
    }
    for(const file of files){if(/\.css$/i.test(file.path))css(file,file.content);if(/\.(?:m?js)$/i.test(file.path))moduleImports(file,file.content);}
    return {entryId:entry?.id||'',fileVersions:files.map(file=>({id:file.id,revision:file.revision})).sort((a,b)=>a.id.localeCompare(b.id)),findings,coverage:{source:true,runtime:false,visual:false}};
  }
  return {inspect};
});
