/* Personal-site source diagnostics and a minimal, reference-bound deployment package.
   This module does not fetch, build, deploy, execute, or confirm learner acceptance. */
(function(root,factory){
  const common=typeof module==='object'&&module.exports;
  const api=factory(common?require('./workshop-project.js'):root.AcademyWorkshopProject,common?require('./workshop-review.js'):root.AcademyWorkshopReview,()=>common?require('./workshop-assets.js'):root.AcademyWorkshopAssets);
  if(common)module.exports=api;else root.AcademyWorkshopSite=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(P,R,assetAPI){
  'use strict';
  const own=(value,key)=>Object.prototype.hasOwnProperty.call(value,key);
  const read=(value,key)=>{const descriptor=value&&Object.getOwnPropertyDescriptor(value,key);return descriptor&&!descriptor.get&&!descriptor.set?descriptor.value:undefined;};
  const encode=value=>new TextEncoder().encode(value).buffer;
  const htmlPath=path=>/\.html?$/i.test(path);
  const safePath=path=>typeof path==='string'&&path.length>0&&path.length<=300&&!/^[\/]|[\\:?#%\u0000-\u001f\u007f]/.test(path)&&!path.split('/').some(part=>!part||part==='.'||part==='..');
  const privatePath=path=>/(?:^|\/)(?:history|\.git)(?:\/|$)|(?:^|\/)(?:\.env(?:\.[^/]*)?|model[-_.]?config(?:\.[^/]*)?|execution-[^/]*\.json|[^/]*\.log)$/i.test(path);
  const entities=value=>String(value).replace(/&(?:#(x[0-9a-f]+|[0-9]+)|(amp|quot|apos|lt|gt));/gi,(all,numeric,named)=>{
    if(!numeric)return {amp:'&',quot:'"',apos:"'",lt:'<',gt:'>'}[named.toLowerCase()];
    const point=numeric[0].toLowerCase()==='x'?parseInt(numeric.slice(1),16):Number(numeric);return point>0&&point<=0x10ffff?String.fromCodePoint(point):all;
  });
  function attributes(tag){
    const values=Object.create(null),body=tag.replace(/^<\/?[a-z0-9:-]+/i,'').replace(/\/?\s*>$/,'');
    for(const match of body.matchAll(/([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g))values[match[1].toLowerCase()]=entities(match[2]??match[3]??match[4]??'');
    return values;
  }
  function tags(source){
    const tokens=[],pattern=/<!--[\s\S]*?(?:-->|$)|<\/?[a-z][\w:-]*(?:"[^"]*"|'[^']*'|[^'">])*>/gi;
    let match;
    while((match=pattern.exec(source))){
      const raw=match[0];if(raw.startsWith('<!--')||/^<\//.test(raw))continue;
      const name=raw.match(/^<([\w:-]+)/)[1].toLowerCase(),token={name,attrs:attributes(raw),inner:''};
      if(['script','style','textarea','title'].includes(name)){
        const closing=new RegExp('<\\/'+name+'\\s*>','gi');closing.lastIndex=pattern.lastIndex;const end=closing.exec(source);
        token.inner=source.slice(pattern.lastIndex,end?end.index:source.length);pattern.lastIndex=end?closing.lastIndex:source.length;
      }
      tokens.push(token);
    }
    return tokens;
  }
  function quoted(source,start){
    const quote=source[start];let value='',dynamic=false,index=start+1;
    for(;index<source.length;index++){
      const char=source[index];if(char===quote)return {value,dynamic,end:index+1};
      if(quote==='`'&&char==='$'&&source[index+1]==='{')dynamic=true;
      if(char!=='\\'){value+=char;continue;}
      const escaped=source[++index];if(escaped===undefined)break;
      if(escaped==='\n')continue;if(escaped==='\r'){if(source[index+1]==='\n')index++;continue;}
      if(escaped==='u'&&/^[0-9a-f]{4}$/i.test(source.slice(index+1,index+5))){value+=String.fromCharCode(parseInt(source.slice(index+1,index+5),16));index+=4;}
      else if(escaped==='x'&&/^[0-9a-f]{2}$/i.test(source.slice(index+1,index+3))){value+=String.fromCharCode(parseInt(source.slice(index+1,index+3),16));index+=2;}
      else value+=({n:'\n',r:'\r',t:'\t',b:'\b',f:'\f',v:'\v','0':'\0'})[escaped]??escaped;
    }
    return {value,dynamic:true,end:index};
  }
  function jsTokens(source){
    const result=[];let index=0;
    while(index<source.length){
      const char=source[index],next=source[index+1];
      if(/\s/.test(char)){index++;continue;}
      if(char==='/'&&next==='/'){index+=2;while(index<source.length&&!/[\r\n]/.test(source[index]))index++;continue;}
      if(char==='/'&&next==='*'){const end=source.indexOf('*/',index+2);index=end<0?source.length:end+2;continue;}
      if(char==='"'||char==="'"||char==='`'){const string=quoted(source,index);result.push({type:string.dynamic?'dynamic':'string',value:string.value});index=string.end;continue;}
      const previous=result.at(-1);
      if(char==='/'&&(!previous||previous.type==='punct'&&/[=(:,;!&|?{}\[]/.test(previous.value)||previous.type==='id'&&['return','throw','case'].includes(previous.value))){
        index++;let bracket=false;
        while(index<source.length){const value=source[index++];if(value==='\\'){index++;continue;}if(value==='[')bracket=true;if(value===']')bracket=false;if(value==='/'&&!bracket)break;if(/[\r\n]/.test(value))break;}
        while(/[a-z]/i.test(source[index]||'')&&index<source.length)index++;result.push({type:'regex',value:''});continue;
      }
      if(/[a-z_$]/i.test(char)){let end=index+1;while(end<source.length&&/[\w$]/.test(source[end]))end++;result.push({type:'id',value:source.slice(index,end)});index=end;continue;}
      result.push({type:'punct',value:char});index++;
    }
    return result;
  }
  function srcset(value){
    const urls=[];let index=0;
    while(index<value.length){
      while(/[\s,]/.test(value[index]||'')&&index<value.length)index++;
      const start=index;while(index<value.length&&!/\s/.test(value[index]))index++;
      const token=value.slice(start,index),url=token.replace(/,+$/,'');if(url)urls.push(url);
      if(token.endsWith(','))continue;
      let depth=0;while(index<value.length){const char=value[index++];if(char==='(')depth++;if(char===')')depth--;if(char===','&&depth<=0)break;}
    }
    return urls;
  }
  function analyze(rawRecord,rawAssets=[],requireBytes=false){
    const record=P.normalize(rawRecord);if(record.projectId!=='personal-site')throw new Error('网站发布包仅支持个人网站实战，不读取其它项目。');
    if(!Array.isArray(rawAssets)||rawAssets.length>600)throw new Error('网站资源清单无效。');
    const authored=P.files(record),candidates=new Map(),included=new Map(),queue=[],scheduled=new Set(),manifestPaths=new Set(),issues=[],seen=new Set(),blockers=new Set();
    function issue(code,severity,path,message,action,blocking=false){
      const key=[code,path,message].join('|');if(seen.has(key))return;seen.add(key);
      issues.push({code,severity,path,message,action});if(blocking)blockers.add(key);
    }
    function candidate(path,value){if(!candidates.has(path))candidates.set(path,[]);const values=candidates.get(path);if(!values.some(other=>other.kind===value.kind&&other.id===value.id))values.push({...value,path});}
    for(const file of authored)candidate(file.path,{kind:'artifact',id:file.id,file});
    for(const asset of rawAssets){
      // Unreferenced inputs, malformed metadata and other projects do not enter
      // the graph and cannot veto an otherwise usable website package.
      if(read(asset,'projectId')!=='personal-site'||!['input','output'].includes(read(asset,'role')))continue;
      const name=read(asset,'name'),role=read(asset,'role'),id=read(asset,'id');
      if(typeof name==='string'&&safePath(role+'/'+name)&&!/[\/]/.test(name))candidate(role+'/'+name,{kind:'asset',id,asset});
      const generated=role==='output'&&read(read(asset,'metadata'),'generatedPath');
      if(typeof generated==='string'&&safePath('output/'+generated))candidate('output/'+generated,{kind:'asset',id,asset});
    }
    function schedule(node,documentPath){
      const context=htmlPath(node.path)?node.path:documentPath||node.path,key=node.path+'\0'+context;
      if(scheduled.has(key))return;scheduled.add(key);queue.push({node,documentPath:context});
    }
    function include(path,from,documentPath=from){
      if(included.has(path)){schedule(included.get(path),documentPath);return;}
      if(!safePath(path)){issue('invalid-local-reference','error',from,'这处引用不是安全的包内相对路径：'+path,'使用当前网站文件的相对路径，去除绝对路径、编码控制符或越界目录。',true);return;}
      if(privatePath(path)){issue('private-resource','error',from,'网站引用了不会进入公开发布包的记录或配置：'+path,'移除公开页面中的引用；需要公开的内容请另存为不含私人记录的专用文件。',true);return;}
      const choices=candidates.get(path)||[];
      if(!choices.length){issue('missing-local-reference','error',from,'发布文件中找不到引用的 '+path+'。','补齐实际文件或修正引用路径（包括大小写），再重新准备发布包。',true);return;}
      if(choices.length!==1){issue('ambiguous-resource','error',from,'多份文件占用了同一发布路径：'+path,'明确要发布的那一份并使用唯一文件名；不会自动挑选或覆盖版本。',true);return;}
      const value=choices[0];let bytes,content,identity;
      if(value.kind==='artifact'){
        bytes=encode(value.file.content);content=value.file.content;identity={id:value.id,path,revision:value.file.revision,source:'artifact'};
      }else{
        if(privatePath(read(value.asset,'name')||'')){issue('private-resource','error',from,'网站引用的 '+path+' 实际来自私人记录、配置或执行回执。','为公开网站准备专用资源；不能通过更改资源别名把运行记录放进发布包。',true);return;}
        if(!requireBytes&&!own(value.asset,'bytes')){
          const id=read(value.asset,'id'),size=read(value.asset,'size'),sha256=read(value.asset,'sha256');
          if(typeof id==='string'&&/^asset-[a-z0-9-]{1,70}$/.test(id)&&Number.isSafeInteger(size)&&size>0&&size<=8*1024*1024&&typeof sha256==='string'&&/^[a-f0-9]{64}$/.test(sha256)){
            identity={id,path,source:'asset',sha256,bytesVerified:false};
            issue('asset-byte-boundary','info',path,'项目已保存此资源的身份；本轮只提供清单，尚未读取或复核实际字节。','下载发布包时由程序读取已保存文件并校验哈希；这不表示文件丢失，也无需仅因此重新选择。');
            const node={...identity};included.set(path,node);schedule(node,documentPath);return;
          }
        }
        const A=assetAPI();
        try{
          if(!A?.normalize||!A?.hashSync)throw new Error('资源读取组件尚未就绪');
          const asset=A.normalize(value.asset);if(A.hashSync(asset.bytes)!==asset.sha256)throw new Error('文件字节与保存的 SHA-256 不一致');
          bytes=asset.bytes.slice(0);identity={id:asset.id,path,source:'asset',sha256:asset.sha256,bytesVerified:true};
          if(/\.(?:html?|css|[cm]?js|svg|json|webmanifest)$/i.test(path))content=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
        }catch(failure){issue('unavailable-resource','error',from,'无法读取网站引用的 '+path+'：'+failure.message,'先从本项目读取已保存文件并核对字节与资源身份；确实缺失或损坏再重新选择。资源清单不能代替下载需要的实际文件。',true);return;}
      }
      const node={...identity,bytes,content};included.set(path,node);schedule(node,documentPath);
    }
    const root=authored.find(file=>file.path==='index.html');
    if(!root||!root.content.trim())issue('root-index-required','error','index.html','发布入口尚未准备好：需要根目录中有实际内容的小写 index.html。','保留项目目录，并生成或重命名真正的首页；Index.html、子目录首页或说明笔记不能代替该入口。',true);
    // Publishing a page is a disclosure decision. Unlinked HTML drafts remain
    // private unless the learner adds a real reference from the chosen site.
    if(root)include(root.path,root.path);
    function reference(node,raw,kind='resource',fromPath=node.path){
      const value=String(raw??'').trim();if(!value||value[0]==='#'||value[0]==='?')return;
      if(/^data:/i.test(value))return;
      if(/^blob:/i.test(value)){issue('ephemeral-resource','warning',node.path,'源码引用了仅当前浏览器会话可用的 blob 地址。','若公开网站需要它，请先保存实际文件并改成包内相对引用。');return;}
      if(/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(value)){
        if(/^(?:https?:|\/\/)/i.test(value))issue(kind==='navigation'?'external-link':'external-dependency',kind==='navigation'?'info':'warning',node.path,'源码引用了外部'+(kind==='navigation'?'页面':'资源')+'：'+value.slice(0,180),'这里不会抓取该地址；请在实际发布环境核对可用性、权限与所需网络。');
        else if(/^javascript:/i.test(value))issue('script-link','warning',node.path,'链接使用 javascript: 执行片段，普通跳转目标尚不明确。','按实际用途改用按钮或真实页面地址，并实际操作核验。');
        return;
      }
      let decoded;try{decoded=decodeURIComponent(value.split(/[?#]/)[0]);}catch{decoded='';}
      if(!decoded||/^[\/]|[\\:\u0000-\u001f\u007f]/.test(decoded)){
        issue('invalid-local-reference','error',node.path,'无法按包内相对地址解析引用：'+value.slice(0,180),'核对目录和百分号编码，使用相对当前文件的路径；发布到仓库子路径时不要依赖站点根目录。',true);return;
      }
      let path=P.resolveReference(fromPath,value);
      if(path!==null&&(decoded.endsWith('/')||decoded==='.'||decoded==='..'))path=(path?path+'/':'')+'index.html';
      if(path===null||!safePath(path)){issue('invalid-local-reference','error',node.path,'引用超出了当前网站文件包或包含无效路径：'+value.slice(0,180),'修正相对目录、编码或文件名，不能从发布包读取包外文件。',true);return;}
      if(/\.(?:php|aspx?|jsp)(?:[?#]|$)/i.test(value))issue('server-source','warning',node.path,'源码引用了常见服务端页面路径：'+value.slice(0,180),'先确认它是需要执行的服务端程序还是供下载的源码；纯静态文件包不会运行后端。');
      if(kind==='manifest'&&!manifestPaths.has(path)){manifestPaths.add(path);if(included.has(path))queue.push({node:included.get(path),documentPath:node.documentPath});}
      include(path,node.path,node.documentPath);
    }
    function css(node,source){
      const clean=source.replace(/\/\*[\s\S]*?(?:\*\/|$)/g,' '),pattern=/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|@import\s+(?:url\(\s*)?["']?([^\s"')]+)["']?\s*\)?[^;]*;|url\(\s*(["']?)(.*?)\2\s*\)|(?:-webkit-)?image-set\(/gi;
      for(const match of clean.matchAll(pattern)){
        if(/^['"]/.test(match[0]))continue;
        if(/image-set\($/i.test(match[0])){
          let index=match.index+match[0].length,depth=1;
          while(index<clean.length&&depth){const char=clean[index];if(char==='"'||char==="'"){const literal=quoted(clean,index);if(depth===1)reference(node,literal.value);index=literal.end;}else{if(char==='(')depth++;if(char===')')depth--;index++;}}
        }else if(/^@import/i.test(match[0]))reference(node,match[1]);else reference(node,match[3]);
      }
    }
    function javascript(node,source){
      const tokens=jsTokens(source);
      function moduleReference(token){
        const value=token.value;if(!/^(?:\.{1,2}\/|\/|[a-z][a-z0-9+.-]*:)/i.test(value))issue('module-resolution','warning',node.path,'源码使用了裸模块名 '+value.slice(0,100)+'。','核对实际 import map 或构建/运行环境；本模块没有安装依赖或执行打包。');else reference(node,value);
      }
      for(let index=0;index<tokens.length;index++){
        const token=tokens[index],next=tokens[index+1],previous=tokens[index-1];
        if(token.type==='id'&&previous?.value==='.'&&['src','href','poster','srcset'].includes(token.value)&&next?.value==='='){
          const target=tokens[index+2],end=tokens[index+3];
          if(target?.type==='string'&&(!end||[';',')',',','}',']'].includes(end.value))){for(const value of token.value==='srcset'?srcset(target.value):[target.value])reference(node,value,token.value==='href'?'navigation':'resource',node.documentPath||node.path);}
          else issue('dynamic-reference','warning',node.path,'脚本在运行时设置 '+token.value+'，静态源码无法确定完整资源地址。','实际触发这个功能并核对请求与显示结果；不要把静态文件清单当作动态功能已通过。');
        }
        if(token.type==='id'&&previous?.value==='.'&&token.value==='setAttribute'&&next?.value==='('&&tokens[index+2]?.type==='string'&&['src','href','poster','srcset'].includes(tokens[index+2].value)&&tokens[index+3]?.value===','){
          const target=tokens[index+4];if(target?.type==='string'&&tokens[index+5]?.value===')'){for(const value of tokens[index+2].value==='srcset'?srcset(target.value):[target.value])reference(node,value,'resource',node.documentPath||node.path);}
          else issue('dynamic-reference','warning',node.path,'脚本通过 setAttribute 在运行时生成资源地址。','实际触发功能后核对地址和加载结果；动态地址未由源码清单证明可用。');
        }
        if(token.type==='id'&&previous?.value==='.'&&['innerHTML','outerHTML'].includes(token.value)&&next?.value==='=')issue('dynamic-markup','info',node.path,'脚本会在运行时生成页面标记，静态文件引用未覆盖运行后的全部内容。','实际触发相应功能，检查生成内容、图片与链接；源码整理不代表这些交互已通过。');
        if(token.type!=='id'||previous?.value==='.'&&!['window','globalThis','self'].includes(tokens[index-2]?.value))continue;
        if(['import','export'].includes(token.value)){
          if(next?.value==='.')continue;
          if(token.value==='import'&&next?.type==='string')moduleReference(next);
          else if(token.value==='import'&&next?.value==='('){if(tokens[index+2]?.type==='string'&&tokens[index+3]?.value===')')moduleReference(tokens[index+2]);else issue('dynamic-reference','warning',node.path,'存在运行时决定地址的 import()，静态源码无法枚举全部依赖。','在真实环境执行相应功能并检查实际请求；如需随包发布，请给出明确的本地文件引用。');}
          else if(next?.value!=='('){for(let cursor=index+1;cursor<Math.min(tokens.length,index+60);cursor++){const candidate=tokens[cursor];if(candidate.value===';'||candidate.value==='import'||candidate.value==='export')break;if(candidate.type==='id'&&candidate.value==='from'&&tokens[cursor+1]?.type==='string'){moduleReference(tokens[cursor+1]);break;}}}
        }
        if(token.value==='fetch'&&next?.value==='('){
          const target=tokens[index+2];
          if(target?.type==='string'&&[',',')'].includes(tokens[index+3]?.value)){
            let writes=false,unknownOptions=tokens[index+3]?.value===','&&tokens[index+4]?.value!=='{';
            if(tokens[index+3]?.value===',')for(let cursor=index+4,depth=0;cursor<Math.min(tokens.length,index+100);cursor++){
              const option=tokens[cursor];if(option.value==='('||option.value==='{'||option.value==='[')depth++;if(option.value===')'&&depth===0)break;if(option.value===')'||option.value==='}'||option.value===']')depth--;
              if(depth===1&&option.value==='.'&&tokens[cursor+1]?.value==='.'&&tokens[cursor+2]?.value==='.')unknownOptions=true;
              if(depth===1&&['id','string'].includes(option.type)&&option.value==='method'&&tokens[cursor+1]?.value===':'){if(tokens[cursor+2]?.type!=='string')unknownOptions=true;else if(!/^(?:GET|HEAD)$/i.test(tokens[cursor+2].value))writes=true;}
            }
            if(!writes&&!unknownOptions&&/\.(?:json|txt|csv|xml|svg|html?|css|[cm]?js|webmanifest)(?:[?#]|$)/i.test(target.value))reference(node,target.value,'resource',node.documentPath||node.path);
            else issue('service-request','warning',node.path,'源码包含 fetch 请求：'+target.value.slice(0,180),'核对真实服务端或实际数据地址、请求方法与返回内容；静态文件包不提供后端服务。');
          }else issue('dynamic-reference','warning',node.path,'存在运行时决定地址的 fetch()，静态源码不能证明数据或服务已接通。','在真实环境触发此功能，核对实际地址、返回与错误处理。');
        }
        if(token.value==='URL'&&previous?.value==='new'&&next?.value==='('){
          const target=tokens[index+2],base=[];
          if(tokens[index+3]?.value===',')for(let cursor=index+4;cursor<Math.min(tokens.length,index+12)&&tokens[cursor].value!==')';cursor++)base.push(tokens[cursor]);
          const expression=base.map(item=>item.value).join('');
          if(target?.type==='string'&&/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(target.value))reference(node,target.value);
          else if(target?.type==='string'&&expression==='import.meta.url')reference(node,target.value);
          else if(target?.type==='string'&&['document.baseURI','document.URL','location.href','window.location.href','self.location.href','globalThis.location.href'].includes(expression))reference(node,target.value,'resource',node.documentPath||node.path);
          else if(base.length===1&&base[0].type==='string'&&/^https?:/i.test(base[0].value))issue('external-dependency','warning',node.path,'源码使用外部地址作为 new URL() 的基准：'+base[0].value.slice(0,160),'这里没有访问该外部地址；在实际环境核对生成地址、权限和资源响应。');
          else issue('dynamic-reference','warning',node.path,'new URL() 的地址或基准在运行时决定，静态引用图无法确认。','在实际环境核对生成的完整地址；已知资源可以使用明确的包内路径或 import.meta.url 基准。');
        }
        if(token.value==='alert'&&next?.value==='('&&tokens[index+2]?.type==='string'&&/提交|发送|成功|演示|占位|待接|稍后|demo|placeholder/i.test(tokens[index+2].value))issue('placeholder-feedback','warning',node.path,'源码以 alert 展示“'+tokens[index+2].value.slice(0,100)+'”；这不能证明发送、保存或外部操作发生。','如果本意是完成真实操作，请核对实际接收端和操作后的结果；如仅为演示，请明确它的范围。');
        if(token.value==='require'&&next?.value==='(')issue('runtime-dependency','warning',node.path,'源码存在 require() 调用，普通静态网页未必具有对应运行环境。','核对它是可下载的示例还是实际网页依赖，并在需要时执行真实构建/服务运行。');
      }
    }
    function markup(node){
      for(const token of tags(node.content)){
        const a=token.attrs;
        if(token.name==='base'&&a.href&&a.href!=='./')issue('base-reference','error',node.path,'页面使用 <base href> 改变相对地址的含义：'+a.href.slice(0,180),'先按实际发布位置处理或移除 base；当前发布包不会猜测另一套资源根路径。',true);
        if(own(a,'style'))css(node,a.style);
        for(const name of ['fill','stroke','filter','clip-path','mask','cursor'])if(own(a,name)&&/url\(/i.test(a[name]))css(node,a[name]);
        for(const [name,value] of Object.entries(a))if(name.startsWith('on'))javascript(node,value);
        if(token.name==='style')css(node,token.inner);
        if(token.name==='script'){
          if(own(a,'src')){reference(node,a.src);if(/\.(?:tsx?|jsx)(?:[?#]|$)/i.test(a.src))issue('build-source','warning',node.path,'页面直接引用了 TypeScript 或 JSX 源文件：'+a.src.slice(0,180),'核对真实编译/构建流程与产物入口；保存源文件不等于浏览器已经可以运行。');}
          if(!a.type||/^(?:module|(?:text|application)\/(?:java|ecma)script)$/i.test(a.type))javascript(node,token.inner);
        }
        if(own(a,'src')&&token.name!=='script')reference(node,a.src);
        for(const name of ['srcset','imagesrcset'])if(own(a,name))for(const url of srcset(a[name]))reference(node,url);
        if(own(a,'poster'))reference(node,a.poster);
        if(own(a,'href')&&token.name!=='base')reference(node,a.href,token.name==='a'?'navigation':token.name==='link'&&(a.rel||'').toLowerCase().split(/\s+/).includes('manifest')?'manifest':'resource');
        if(own(a,'xlink:href'))reference(node,a['xlink:href']);
        if(token.name==='object'&&a.data)reference(node,a.data);
        if(token.name==='form')issue('form-unverified','warning',node.path,'源码包含表单'+(a.action?'，提交目标为 '+a.action.slice(0,160):'，未声明普通提交地址')+'。','先区分本地交互与真实发送/保存；如需后端，实际提交并核对接收结果，不能凭成功提示验收。');
        if(token.name==='a'&&a.href==='#')issue('placeholder-link','warning',node.path,'有链接仅指向 #，其实际操作需要确认。','若由脚本处理，请实际点击观察；否则补上真实目标或使用按钮。');
      }
    }
    for(let index=0;index<queue.length;index++){
      const node={...queue[index].node,documentPath:queue[index].documentPath};if(typeof node.content!=='string')continue;
      if(/\.(?:html?|svg)$/i.test(node.path))markup(node);
      else if(/\.css$/i.test(node.path))css(node,node.content);
      else if(/\.[cm]?js$/i.test(node.path))javascript(node,node.content);
      else if(/\.webmanifest$/i.test(node.path)||manifestPaths.has(node.path)){
        try{const manifest=JSON.parse(node.content);for(const image of [...(Array.isArray(manifest.icons)?manifest.icons:[]),...(Array.isArray(manifest.screenshots)?manifest.screenshots:[])])if(typeof image?.src==='string')reference(node,image.src);}
        catch{issue('invalid-manifest','warning',node.path,'网站清单不是有效 JSON。','修正清单语法后，在实际发布环境检查安装和图标行为。');}
      }
    }
    // Reuse source findings while replacing reference checks with this graph,
    // which also knows about actual binary assets and excludes private records.
    const graphCodes=new Set(['missing-resource','missing-page','unresolved-reference','root-relative-reference','external-resource','isolated-navigation']);
    for(const finding of R.inspect(record).findings)if(included.has(finding.path)&&!graphCodes.has(finding.code))issue(finding.code,finding.severity,finding.path,finding.message,finding.action);
    const nodes=[...included.values()].sort((a,b)=>a.path==='index.html'?-1:b.path==='index.html'?1:a.path.localeCompare(b.path));
    const manifests=nodes.filter(node=>node.bytesVerified===false).length;
    const summary=blockers.size?'发布包尚有 '+blockers.size+' 处入口或本地资源问题；可继续修改和带教。':'已整理 '+nodes.length+' 个网站文件身份'+(manifests?'（其中 '+manifests+' 份资源本轮未读取字节）':'')+'；这里只检查源码与引用，没有构建、运行、发布或代你验收。';
    return {report:{entryId:root?.id||'',files:nodes.map(({bytes,content,...identity})=>identity),issues,summary},nodes,blockers};
  }
  function inspect(record,assets=[]){return analyze(record,assets).report;}
  function deploymentFiles(record,assets=[]){
    const result=analyze(record,assets,true);
    if(result.blockers.size){const first=result.report.issues.filter(issue=>result.blockers.has([issue.code,issue.path,issue.message].join('|'))).slice(0,3);const failure=new Error('网站发布包尚未准备好：'+first.map(issue=>issue.message+' '+issue.action).join('\n'));failure.code='site-package-not-ready';failure.issues=result.report.issues;throw failure;}
    return result.nodes.map(node=>({name:node.path,bytes:node.bytes.slice(0)}));
  }
  return {inspect,deploymentFiles};
});
