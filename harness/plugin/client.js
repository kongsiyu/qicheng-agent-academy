/* Built, loader-native DSH Client bundle. No secrets enter the browser face. */
window.__ModuleLoader__.load({id:'@qicheng/dsh-academy',factory:require=>{
  const React=require('react'),exports={};
  exports.name='qicheng-academy';exports.inject=['slots','locale','uiWorkspace'];
  exports.apply=function(ctx){
    const h=React.createElement,listeners=new Set(),seen=new Set();let state={mode:'local',connected:false,paired:false,error:'',device:{},runs:[]},closed=false;
    const route=new URL('api/qicheng-academy',document.baseURI).href;
    const getSnapshot=()=>state,subscribe=listener=>{listeners.add(listener);return()=>listeners.delete(listener);};
    const publish=value=>{state=value;for(const listener of listeners)listener();};
    async function refresh(){
      try{const response=await fetch(route,{credentials:'same-origin',cache:'no-store'});if(!response.ok)throw Error('学院插件暂未就绪。');const next=await response.json();if(closed)return;publish(next);
        for(const run of next.runs||[])if(run.ready&&run.sessionId&&!seen.has(run.navigationId)){ctx.uiWorkspace.openSession(run.sessionId);seen.add(run.navigationId);}
      }catch{if(!closed)publish({...state,error:'暂时无法读取学院连接状态。可以稍后重试，已有文件保留。'});}
    }
    const efforts=['default','low','medium','high'],effortLabel=value=>({default:'服务商默认',low:'低',medium:'中',high:'高'})[value]||'未指定';
    const profileLabel=(role,profile)=>({mentor:'带教',execution:'操作／看图'})[role]+' · '+profile.model;
    function RunModelControls({run,compact=false}){
      const [notice,setNotice]=React.useState({sessionId:null,busy:false,text:''});
      const profiles=run?.modelProfiles,mentor=profiles?.mentor,execution=profiles?.execution;
      if(!run?.ready||typeof run.sessionId!=='string'||typeof mentor?.model!=='string'||!mentor.model||!efforts.includes(mentor.reasoningEffort)||execution&&(typeof execution.model!=='string'||!execution.model||!efforts.includes(execution.reasoningEffort)))return null;
      const local=notice.sessionId===run.sessionId?notice:{busy:false,text:''},disabled=local.busy||run.modeCanChange!==true;
      async function change(body){
        if(disabled)return;const sessionId=run.sessionId;setNotice({sessionId,busy:true,text:''});
        try{const response=await fetch(route,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,sessionId})}),result=await response.json();if(!response.ok)throw Error(result.error||'本次模型设置未更新。');if(!closed)publish(result);setNotice({sessionId,busy:false,text:'已更新，仅影响本次实战的后续请求。'});}
        catch(error){setNotice({sessionId,busy:false,text:typeof error?.message==='string'?error.message.slice(0,500):'本次模型设置未更新，请稍后重试。'});}
      }
      const mode=['auto','mentor','execution'].includes(run.routingMode)?run.routingMode:'auto';
      const style={display:'flex',alignItems:'center',gap:'6px',flexWrap:'wrap',fontSize:compact?'12px':'14px'};
      const effortSelect=(role,profile)=>h('label',{style:{display:'flex',alignItems:'center',gap:'6px',marginTop:'6px'}},profileLabel(role,profile),h('select',{'aria-label':(role==='mentor'?'带教':'操作／看图')+'模型思考级别',value:profile.reasoningEffort,disabled,onChange:event=>{const effort=event.target.value;if(efforts.includes(effort))void change({action:'set-reasoning-effort',role,effort});}},...efforts.map(value=>h('option',{key:value,value},effortLabel(value)))));
      const last=run.lastModelRoute;
      return h('div',{'data-academy-model-controls':run.sessionId,style:{...style,padding:compact?'6px 0':'10px 0'}},
        h('label',{style},'本次实战',h('select',{'aria-label':'本次实战模型分工',style:{maxWidth:compact?'260px':'100%'},value:mode,disabled,onChange:event=>{const selected=event.target.value;if(['auto','mentor','execution'].includes(selected)&&(selected!=='execution'||execution))void change({action:'set-routing-mode',mode:selected});}},
          h('option',{value:'auto'},execution?'Auto · 自动分工':'Auto · '+mentor.model),h('option',{value:'mentor'},profileLabel('mentor',mentor)),execution?h('option',{value:'execution'},profileLabel('execution',execution)):null)),
        h('details',{'data-academy-reasoning':true},h('summary',null,'思考：带教'+effortLabel(mentor.reasoningEffort)+(execution?' · 操作'+effortLabel(execution.reasoningEffort):'')),effortSelect('mentor',mentor),execution?effortSelect('execution',execution):null,h('p',{style:{margin:'6px 0'}},'仅影响本次实战；全站默认在学院网页模型配置中调整，更新网页授权会重新应用全站设置。')),
        disabled&&!local.busy?h('small',null,'执行中或授权不可用时不能切换；停止本轮后再调整。'):null,
        last&&typeof last.model==='string'?h('small',{style:{maxWidth:compact?'280px':'100%',overflowWrap:'anywhere'}},'最近选择：'+last.model+(efforts.includes(last.reasoningEffort)?' · 思考'+effortLabel(last.reasoningEffort):'')):null,
        local.text?h('span',{role:'status',style:{flexBasis:'100%'}},local.text):null);
    }
    function SessionModelControls({sessionId}){
      const current=React.useSyncExternalStore(subscribe,getSnapshot),run=(current.runs||[]).find(item=>item.sessionId===sessionId);
      return h(RunModelControls,{key:sessionId,run,compact:true});
    }
    function AcademySettings(){
      const current=React.useSyncExternalStore(subscribe,getSnapshot),[code,setCode]=React.useState(''),[address,setAddress]=React.useState(current.baseURL||'http://127.0.0.1:8830'),[busy,setBusy]=React.useState(false),[message,setMessage]=React.useState('');
      async function pair(event){event.preventDefault();setBusy(true);setMessage('');try{const response=await fetch(route,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'pair',code,name:'我的学院客户端',baseURL:address})});const result=await response.json();if(!response.ok)throw Error(result.error||'未能提交配对。');setCode('');publish(result);setMessage('回Web核对下方设备指纹并确认配对，然后点“开始实战”。');}catch(error){setMessage(error.message);}finally{setBusy(false);}}
      return h('section',{style:{maxWidth:'680px',padding:'24px'},'data-academy-settings':true},
        h('h2',null,'启程学院'),h('p',null,current.mode==='local'?'学院直接连接这台电脑。在Web点击连接并开始或续做，无需填写服务器地址、配对码或指纹。':'这是兼容旧试点的远程连接模式。'),h('p',null,'模型仅授权本次实战，不保存到Harness普通模型设置。模型价格未知，按服务商账单结算；Token用量不表示免费。'),
        h('p',{'data-academy-version':true},'学院插件版本：'+(current.pluginVersion||'正在读取')+'；适配 Harness：'+(current.harnessVersion||'正在读取')),
        h('p',null,h('a',{href:'https://learn.weavcloud.com/downloads/#update',target:'_blank',rel:'noopener noreferrer'},'检查并下载插件更新'),'。更新前请完全退出 Harness，安装后重新打开；网页连接成功后可核对插件版本。'),
        current.mode==='remote'?h('form',{onSubmit:pair},h('label',null,'学院服务地址',h('input',{value:address,onChange:e=>setAddress(e.target.value),type:'url',required:true,disabled:busy,style:{display:'block',width:'100%',margin:'8px 0 16px',padding:'10px'}})),
          h('label',null,'Web配对码',h('input',{value:code,onChange:e=>setCode(e.target.value),autoComplete:'off',maxLength:100,required:true,disabled:busy,style:{display:'block',width:'100%',margin:'8px 0 16px',padding:'10px'}})),h('button',{type:'submit',disabled:busy||!code.trim()},busy?'正在连接…':'连接这台客户端')):null,
        h('p',{role:'status'},message||current.error||''),current.mode==='remote'&&current.device?.fingerprint?h('details',null,h('summary',null,'核对设备指纹'),h('code',{style:{overflowWrap:'anywhere'}},current.device.fingerprint)):null,
        h('p',null,current.mode==='local'?(current.connected?'这台电脑的学院连接已启动；任务和作品保存在本机。':'这台电脑的学院连接尚未启动，请查看上方提示。'):(current.paired?'设备配对已提交；是否确认以学院Web为准。':'尚未配对。请在Web生成一次配对码。')),
        ...(current.runs||[]).map(run=>h('article',{key:run.id,style:{marginTop:'24px'}},h('h3',null,run.title),h('p',null,({preparing:'正在准备',running:'正在带教',needs_input:'等你继续',blocked:'请回Web续做',awaiting_review:'真实文件已归档，待验收',cancelled:'已停止'})[run.status]||run.status),h(RunModelControls,{key:run.sessionId,run}),h('button',{type:'button',onClick:()=>ctx.uiWorkspace.openSession(run.sessionId)},'打开这项实战'))),
        h('p',null,'关闭Web不影响当前有效授权和本地归档。重新打开Web可查看已有成果；退出Harness或授权到期后回Web续做。'),h('p',null,current.welcomeNotice||'官方客户端首次无Key启动仍可能显示欢迎页；选择Add API Key，再点Set up later，无需填写第二份Key。'));
    }
    ctx.locale.register('qicheng-academy',{en:{title:'Qicheng Academy'},zh:{title:'启程学院'}});
    ctx.slots.inject('settings.section',()=>ctx.slots.register({name:'settings.section',id:'qicheng-academy',order:25,locale:'qicheng-academy',label:()=> '启程学院'},AcademySettings));
    ctx.slots.inject('conversation.composer.dock',()=>ctx.slots.register({name:'conversation.composer.dock',id:'qicheng-academy-models',order:10,label:()=> '学院实战模型'},SessionModelControls));
    refresh();const timer=setInterval(refresh,1500);ctx.effect(()=>()=>{closed=true;clearInterval(timer);listeners.clear();});
  };
  return exports;
}});
