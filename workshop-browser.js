/* Operate only the learner's current project page in an opaque sandbox. */
(function(root,factory){const P=typeof module==='object'&&module.exports?require('./workshop-project.js'):root.AcademyWorkshopProject;const api=factory(root,P);if(typeof module==='object'&&module.exports)module.exports=api;else root.AcademyWorkshopBrowser=api;})(typeof globalThis!=='undefined'?globalThis:this,function(root,P){
  'use strict';
  function validate(input){
    if(!input||typeof input!=='object'||Array.isArray(input)||typeof input.entryId!=='string'||![375,960].includes(input.width||375)||!Array.isArray(input.actions)||input.actions.length>8)throw Error('页面检查参数无效');
    return input.actions.map(action=>{if(!action||!['click','fill','select','read','assert'].includes(action.type)||typeof action.selector!=='string'||!action.selector.trim()||action.selector.length>300||Object.keys(action).some(key=>!['type','selector','value','expected'].includes(key))||action.value!==undefined&&(typeof action.value!=='string'||action.value.length>5000)||action.expected!==undefined&&(typeof action.expected!=='string'||action.expected.length>500)||action.type==='assert'&&(typeof action.expected!=='string'||!action.expected.trim()))throw Error('页面操作格式或数量无效');return {type:action.type,selector:action.selector,...(action.value!==undefined?{value:action.value}:{}),...(action.expected!==undefined?{expected:action.expected}:{})};});
  }
  function payload(token,actions){return '<script>('+function(token,actions){
    const errors=[];window.addEventListener('error',e=>{if(e.message&&errors.length<5)errors.push(e.message.slice(0,300));});
    window.addEventListener('load',async()=>{const results=[];let status='ok';
      for(const action of actions){try{const node=document.querySelector(action.selector);if(!node)throw Error('未找到元素：'+action.selector);
        const isVisible=()=>!!node.getClientRects().length&&getComputedStyle(node).visibility!=='hidden'&&getComputedStyle(node).display!=='none';
        if(['click','fill','select'].includes(action.type)&&(!isVisible()||node.disabled))throw Error('元素不可见或不可操作：'+action.selector);
        if(action.type==='click')node.click();
        if(action.type==='fill'){if(!('value'in node))throw Error('这个元素不能填写');node.value=action.value||'';node.dispatchEvent(new Event('input',{bubbles:true}));node.dispatchEvent(new Event('change',{bubbles:true}));}
        if(action.type==='select'){if(node.tagName!=='SELECT')throw Error('这个元素不是选项框');if(![...node.options].some(option=>option.value===action.value))throw Error('选项不存在');node.value=action.value;node.dispatchEvent(new Event('change',{bubbles:true}));}
        await new Promise(resolve=>setTimeout(resolve,80));
        const visible=isVisible(),value=visible?String(/^(INPUT|TEXTAREA|SELECT)$/.test(node.tagName)?node.value:(node.innerText||node.textContent||'')).trim().slice(0,5000):'',check=action.type==='assert'?visible&&value.includes(action.expected||''):null;
        results.push({type:action.type,selector:action.selector,status:check===false?'error':'ok',actual:value,visible,...(check!==null?{expected:action.expected||'',passed:check}:{})});if(check===false)status='error';
      }catch(error){status='error';results.push({type:action.type,selector:action.selector,status:'error',error:String(error.message).slice(0,500)});break;}}
      parent.postMessage({type:'qicheng-browser-result',token,status:errors.length?'error':status,results,errors,documentWidth:document.documentElement.scrollWidth},'*');
    },{once:true});
  }.toString()+')('+JSON.stringify(token)+','+JSON.stringify(actions).replace(/</g,'\u003c')+');<\/script>';}
  async function run(record,input){
    const current=P.normalize(record),actions=validate(input),entry=current.artifacts.find(item=>item.id===input.entryId&&item.kind==='file'&&/\.html?$/i.test(item.path));if(!entry)throw Error('选择当前项目实际HTML文件后再检查');
    const started=Date.now(),token='browser-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
    return new Promise((resolve,reject)=>{if(input.signal?.aborted){reject(Object.assign(Error('已停止页面检查'),{code:'cancelled'}));return;}
      const frame=root.document.createElement('iframe');frame.setAttribute('sandbox','allow-scripts');frame.setAttribute('referrerpolicy','no-referrer');frame.setAttribute('aria-hidden','true');frame.dataset.workshopBrowser=token;frame.style.cssText='position:fixed;left:-12000px;top:0;width:'+(input.width||375)+'px;height:900px;border:0';let timer,done=false;
      function finish(value,error){if(done)return;done=true;root.clearTimeout(timer);root.removeEventListener('message',message);input.signal?.removeEventListener('abort',cancel);frame.remove();if(error)reject(error);else resolve(value);}
      function cancel(){finish(null,Object.assign(Error('已停止页面检查'),{code:'cancelled'}));}
      function message(event){const result=event.data;if(event.source!==frame.contentWindow||!result||result.type!=='qicheng-browser-result'||result.token!==token||!['ok','error'].includes(result.status)||!Array.isArray(result.results)||result.results.length>8)return;
        const projection=result.results.map(item=>({type:typeof item.type==='string'?item.type.slice(0,20):'',selector:typeof item.selector==='string'?item.selector.slice(0,300):'',status:item.status==='ok'?'ok':'error',actual:typeof item.actual==='string'?item.actual.slice(0,5000):'',error:typeof item.error==='string'?item.error.slice(0,500):'',...(typeof item.visible==='boolean'?{visible:item.visible}:{}),...(typeof item.passed==='boolean'?{passed:item.passed,expected:typeof item.expected==='string'?item.expected.slice(0,500):''}:{})}));
        const errors=Array.isArray(result.errors)?result.errors.filter(x=>typeof x==='string').slice(0,5).map(x=>x.slice(0,300)):[];
        finish({status:errors.length||projection.some(item=>item.status==='error')?'error':result.status,entryId:entry.id,fileVersions:P.files(current).map(item=>({id:item.id,revision:item.revision})),width:input.width||375,durationMs:Date.now()-started,actions:projection,errors,scope:'本项目隔离页面中的实际DOM操作；没有外部网站、登录或真实手机操作。'});
      }
      root.addEventListener('message',message);input.signal?.addEventListener('abort',cancel,{once:true});timer=root.setTimeout(()=>finish({status:'error',entryId:entry.id,error:'页面未在规定时间内完成操作',durationMs:Date.now()-started}),15000);
      frame.srcdoc=P.previewHTML(current,entry.id).replace(/<\/head\s*>/i,payload(token,actions)+'</head>');root.document.body.appendChild(frame);
    });
  }
  return {run};
});
