/* Built, loader-native DSH Client bundle. No secrets enter the browser face. */
window.__ModuleLoader__.load({id:'@qicheng/dsh-academy',factory:require=>{
  const React=require('react'),exports={};
  exports.name='qicheng-academy';exports.inject=['slots','locale','uiWorkspace'];
  exports.apply=function(ctx){
    const h=React.createElement,listeners=new Set(),seen=new Set();let state={mode:'local',connected:false,paired:false,error:'',device:{},runs:[]},closed=false,updateInFlight=false;
    const route=new URL('api/qicheng-academy',document.baseURI).href;
    const getSnapshot=()=>state,subscribe=listener=>{listeners.add(listener);return()=>listeners.delete(listener);};
    const publish=value=>{state=value;for(const listener of listeners)listener();};
    async function refresh(){
      try{const response=await fetch(route,{credentials:'same-origin',cache:'no-store'});if(!response.ok)throw Error('学院插件暂未就绪。');const next=await response.json();if(closed)return;publish(next);
        for(const run of next.runs||[])if(run.ready&&run.sessionId&&!seen.has(run.navigationId)){ctx.uiWorkspace.openSession(run.sessionId);seen.add(run.navigationId);}
      }catch{if(!closed)publish({...state,error:'暂时无法读取学院连接状态。可以稍后重试，已有文件保留。'});}
    }
    const effortLabel=value=>({default:'服务商默认',low:'低',medium:'中',high:'高'})[value]||'服务商默认';
    function runModelSummary(run){
      if(!run.ready||typeof run.selectedModel!=='string')return null;
      const selected=Array.isArray(run.models)?run.models.find(profile=>profile.model===run.selectedModel):null;
      const effort=run.selectedReasoningEffort??selected?.reasoningEffort;
      return h('p',{'data-academy-model-summary':run.sessionId},'本项实战：'+run.selectedModel+(effort?' · 思考'+effortLabel(effort):'')+'。在会话输入框的模型菜单中选择模型和思考级别。');
    }
    function AcademySettings(){
      const current=React.useSyncExternalStore(subscribe,getSnapshot),[code,setCode]=React.useState(''),[address,setAddress]=React.useState(current.baseURL||'http://127.0.0.1:8830'),[busy,setBusy]=React.useState(false),[message,setMessage]=React.useState(''),[updatePending,setUpdatePending]=React.useState(''),[updateMessage,setUpdateMessage]=React.useState('');
      async function pair(event){event.preventDefault();setBusy(true);setMessage('');try{const response=await fetch(route,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'pair',code,name:'我的学院客户端',baseURL:address})});const result=await response.json();if(!response.ok)throw Error(result.error||'未能提交配对。');setCode('');publish(result);setMessage('回Web核对下方设备指纹并确认配对，然后点“开始实战”。');}catch(error){setMessage(error.message);}finally{setBusy(false);}}
      const updating=current.update,updateWorking=value=>['checking','downloading','installing','restarting'].includes(value?.state),validRelease=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
      async function changeUpdate(action){
        const latest=getSnapshot().update;if(updateInFlight||!latest||updateWorking(latest))return;
        if(action==='apply-update'&&(latest.state!=='available'||latest.busy||!validRelease(latest.releaseId)))return;
        if(action==='restart'&&(latest.state!=='restart_required'||latest.busy||latest.restartAvailable!==true))return;
        updateInFlight=true;
        if(action==='restart'){
          if(typeof window.confirm!=='function'){updateInFlight=false;setUpdateMessage('当前客户端无法显示重启确认，请完全退出 Harness 后重新打开。');return;}
          if(!window.confirm('现在重启 DeepSeek Harness 以完成学院插件更新？请先保存其他工作。')){updateInFlight=false;return;}
        }
        setUpdatePending(action);setUpdateMessage('');
        try{
          const body={action};if(action==='apply-update'||action==='restart')body.requestId=crypto.randomUUID();if(action==='apply-update')body.releaseId=latest.releaseId;
          const response=await fetch(route,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}),result=await response.json();
          if(!response.ok)throw Error(typeof result.error==='string'?result.error:result.error?.message||'本次更新操作未完成，请稍后重试。');
          if(!closed)publish(result);
        }catch(error){if(!closed)setUpdateMessage(String(error?.message||'暂时无法完成更新操作，请稍后重试。').slice(0,500));}
        finally{updateInFlight=false;if(!closed)setUpdatePending('');}
      }
      const updateDisabled=!!updatePending||updateWorking(updating),restartState=['restart_required','restarting'].includes(updating?.state);
      const updateSection=h('section',{'data-academy-update':true,style:{margin:'24px 0',padding:'16px',border:'1px solid var(--border-color, #ccc)',borderRadius:'8px'}},
        h('h3',null,'学院插件更新'),h('p',null,'直接在客户端检查和安装，无需先连接网页或开始课程。'),
        updating?h('p',{'data-academy-update-version':true},'当前版本：'+(updating.installedVersion||current.pluginVersion||'正在读取')+(updating.targetVersion?'；最新发布：'+updating.targetVersion:'')):null,
        h('p',{role:'status','data-academy-update-status':true},updating?.message||'更新状态尚未就绪，可以稍后重试或使用离线安装包。'),
        updating?h('div',{style:{display:'flex',gap:'8px',flexWrap:'wrap'}},
          h('button',{type:'button','data-academy-update-action':'check-update',disabled:updateDisabled,onClick:()=>changeUpdate('check-update')},updatePending==='check-update'||updating.state==='checking'?'正在检查…':'检查更新'),
          updating.state==='available'?h('button',{type:'button','data-academy-update-action':'apply-update',disabled:updateDisabled||!!updating.busy||!validRelease(updating.releaseId),onClick:()=>changeUpdate('apply-update')},updatePending==='apply-update'?'正在准备更新…':'立即更新'):null,
          restartState?h('button',{type:'button','data-academy-update-action':'restart',disabled:updateDisabled||!!updating.busy||updating.restartAvailable!==true,onClick:()=>changeUpdate('restart')},updatePending==='restart'||updating.state==='restarting'?'正在重启…':'重启完成更新'):null):null,
        updating?.busy?h('p',null,'客户端仍有任务或归档在执行，请等结束后再安装或重启。'):null,
        restartState?h('p',{'data-academy-restart-help':true},updating.restartMessage||(updating.restartAvailable===true?'重启前会请你确认。':'当前客户端无法从这里重启，请完全退出 Harness 后重新打开，完成更新。')):null,
        updateMessage?h('p',{role:'alert','data-academy-update-error':true},updateMessage):null,
        h('p',null,h('a',{href:'https://learn.weavcloud.com/downloads/#update',target:'_blank',rel:'noopener noreferrer'},'离线安装与恢复'),'。手动安装时请完全退出 Harness，安装后重新打开。'));
      return h('section',{style:{maxWidth:'680px',padding:'24px'},'data-academy-settings':true},
        h('h2',null,'启程学院'),h('p',null,current.mode==='local'?'学院直接连接这台电脑。在Web点击连接并开始或续做，无需填写服务器地址、配对码或指纹。':'这是兼容旧试点的远程连接模式。'),h('p',null,'模型仅授权本次实战，不保存到Harness普通模型设置。模型价格未知，按服务商账单结算；Token用量不表示免费。'),
        h('p',{'data-academy-version':true},'学院插件版本：'+(current.pluginVersion||'正在读取')+'；适配 Harness：'+(current.harnessVersion||'正在读取')),
        updateSection,
        current.mode==='remote'?h('form',{onSubmit:pair},h('label',null,'学院服务地址',h('input',{value:address,onChange:e=>setAddress(e.target.value),type:'url',required:true,disabled:busy,style:{display:'block',width:'100%',margin:'8px 0 16px',padding:'10px'}})),
          h('label',null,'Web配对码',h('input',{value:code,onChange:e=>setCode(e.target.value),autoComplete:'off',maxLength:100,required:true,disabled:busy,style:{display:'block',width:'100%',margin:'8px 0 16px',padding:'10px'}})),h('button',{type:'submit',disabled:busy||!code.trim()},busy?'正在连接…':'连接这台客户端')):null,
        h('p',{role:'status'},message||current.error||''),current.mode==='remote'&&current.device?.fingerprint?h('details',null,h('summary',null,'核对设备指纹'),h('code',{style:{overflowWrap:'anywhere'}},current.device.fingerprint)):null,
        h('p',null,current.mode==='local'?(current.connected?'这台电脑的学院连接已启动；任务和作品保存在本机。':'这台电脑的学院连接尚未启动，请查看上方提示。'):(current.paired?'设备配对已提交；是否确认以学院Web为准。':'尚未配对。请在Web生成一次配对码。')),
        ...(current.runs||[]).map(run=>h('article',{key:run.id,style:{marginTop:'24px'}},h('h3',null,run.title),h('p',null,({preparing:'正在准备',running:'正在带教',needs_input:'等你继续',blocked:'请回Web续做',awaiting_review:'真实文件已归档，待验收',cancelled:'已停止'})[run.status]||run.status),runModelSummary(run),h('button',{type:'button',onClick:()=>ctx.uiWorkspace.openSession(run.sessionId)},'打开这项实战'))),
        h('p',null,'关闭Web不影响当前有效授权和本地归档。重新打开Web可查看已有成果；退出Harness或授权到期后回Web续做。'),h('p',null,current.welcomeNotice||'官方客户端首次无Key启动仍可能显示欢迎页；选择Add API Key，再点Set up later，无需填写第二份Key。'));
    }
    ctx.locale.register('qicheng-academy',{en:{title:'Qicheng Academy'},zh:{title:'启程学院'}});
    ctx.slots.inject('settings.section',()=>ctx.slots.register({name:'settings.section',id:'qicheng-academy',order:25,locale:'qicheng-academy',label:()=> '启程学院'},AcademySettings));
    refresh();const timer=setInterval(refresh,1500);ctx.effect(()=>()=>{closed=true;clearInterval(timer);listeners.clear();});
  };
  return exports;
}});
