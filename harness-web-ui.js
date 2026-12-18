/* This Web origin connects only after the learner explicitly chooses the local client. */
function createHarnessCourseUI(ctx,courseId){
  'use strict';
  const {main,esc,icon,toast,openDialog,getWebMaterials=()=>[],openModelSettings=()=>{}}=ctx;
  const Courses=window.AcademyHarnessCourses,Crypto=window.AcademyHarnessCrypto,Store=window.AcademyHarnessStore;
  const course=Courses?.getCourse(courseId),route='#/workshop/'+courseId,modelKey='qicheng.tutor.model.v1',album=courseId==='family-memory-album',rental=courseId==='rental-home-setup',website=courseId==='personal-site-delivery',resale=courseId==='xianyu-idle-listing',photoInput=album||rental||resale;
  const courseUI=course?.ui||{},planDelivery=Array.isArray(courseUI.deliverables),clientContext=rental||resale||planDelivery;
  const service=new URL(window.QICHENG_ACADEMY_SERVICE||'http://127.0.0.1:8830/');
  if(!(['localhost','[::1]'].includes(service.hostname)||/^127(?:\.\d{1,3}){3}$/.test(service.hostname))||!['http:','https:'].includes(service.protocol)||service.username||service.password||service.search||service.hash||service.pathname!=='/')throw Error('本机客户端地址必须是明确的本机服务。');
  const api=new URL('academy/v1/',service),updateAPI=new URL('academy/update/v1/',service),cache=Store?.createStore();
  let bootstrap=null,connected=false,connecting=false,bootstrapPromise=null,refreshPromise=null,pollTimer=null,disposed=false,generation=0;
  let pluginInfo=null,updateReason='',connectionFailed=false,release=null,releaseState='idle',releasePromise=null;
  let updater=null,updaterCredential=null,updaterPhase='idle',updaterError='',updateCheckPromise=null,updateApplyPromise=null,updateRestartPromise=null,updatePollTimer=null,updateStatusPending=false,updatePollFailures=0,restartPending=false;
  let runs=[],cached=[],run=null,result=null,saved=null,bridgeId='',selectedBridge='',goal='',carry=false,busy=false,error='',cacheNotice='',requestedRunId='',preparedStart=null;
  let roomImageState=null;
  const makeAlbumDraft=(draftGoal='')=>({photos:[],busy:false,progress:'',changed:false,goal:draftGoal,preparedStart:null});
  const copyAlbumDraft=draft=>({...draft,photos:draft.photos.map(photo=>({...photo})),busy:false,preparedStart:null});
  const albumDrafts=new Map(),albumBases=new Map();
  let albumDraftKey='new',albumDraft=makeAlbumDraft(),albumNewDraftExplicit=false,photoSequence=0,albumEditRevision=0;
  albumDrafts.set('new',albumDraft);
  function activateAlbumDraft(key,draftGoal=''){
    if(!photoInput)return;albumDraft.goal=goal;albumDraft.preparedStart=preparedStart;
    if(key!==albumDraftKey){albumDraft=albumDrafts.get(key)||makeAlbumDraft(draftGoal);albumDrafts.set(key,albumDraft);albumDraftKey=key;goal=albumDraft.goal;preparedStart=albumDraft.preparedStart;}
    albumNewDraftExplicit=key==='new';
  }
  function rememberSubmittedAlbum(nextRun){
    if(!photoInput)return;const clean=copyAlbumDraft(albumDraft);clean.goal=nextRun.goal;clean.changed=false;
    const previous=albumBases.get(albumDraftKey);albumDrafts.set(albumDraftKey,previous?copyAlbumDraft(previous):makeAlbumDraft());
    albumDraftKey=nextRun.id;albumDraft=clean;albumDrafts.set(nextRun.id,clean);albumBases.set(nextRun.id,copyAlbumDraft(clean));albumNewDraftExplicit=false;
  }
  const keepNewAlbumDraft=()=>photoInput&&albumDraftKey==='new'&&(albumNewDraftExplicit||goal.trim()||albumDraft.photos.length||albumDraft.busy);
  const active=()=>location.hash.split('/').slice(0,3).join('/')===route,device=()=>bootstrap?.devices?.[0];
  let modelChoicesChanged=false;
  function baseConfig(){try{const provider=window.AcademyTutorProvider;if(provider?.readStoredConfig)return provider.readStoredConfig(localStorage,sessionStorage);const stored=JSON.parse(localStorage.getItem(modelKey)||'null');return provider?.normalizeConfig(stored&&{...stored,key:stored.key||sessionStorage.getItem(modelKey)||''})||null;}catch{return null;}}
  function config(){return baseConfig();}
  function modelSignature(){const m=config();return JSON.stringify(m?{model:m.model,models:m.models}:null);}
  function appliedModels(runId){try{return JSON.parse(localStorage.getItem('qicheng.harness.model-grants.v1')||'{}')[runId];}catch{return undefined;}}
  function rememberAppliedModels(runId){try{let records=JSON.parse(localStorage.getItem('qicheng.harness.model-grants.v1')||'{}');if(!records||typeof records!=='object'||Array.isArray(records))records={};records[runId]=modelSignature();localStorage.setItem('qicheng.harness.model-grants.v1',JSON.stringify(Object.fromEntries(Object.entries(records).slice(-100))));}catch{}modelChoicesChanged=false;}
  function modelsMarkup(){const settings=config(),effort=value=>({high:'高',medium:'中',low:'低',default:'服务商默认'}[value]||'高');return `<section class="harness-model-options" data-harness-shared-models><strong>模型配置 · 全站共用</strong>${settings?`<p>网页主模型：${esc(settings.model)} · 思考${effort(settings.reasoningEffort)}</p><p>已配置${settings.models.length}个模型，客户端可在本次实战中选择。</p><p class="field-hint">网页课程使用主模型；客户端默认使用主模型，手动选择后保持所选模型。修改模型列表后，已有实战需更新本次授权。</p>`:'<p>课程、首页、网页实战与客户端共用同一套接口、密钥和模型设置。</p>'}<button type="button" class="button secondary small" data-harness-action="model">${settings?'模型设置':'配置模型'}</button></section>`;}
  function safeMessage(failure){const message=String(failure?.message||'这一步尚未完成。'),secret=config()?.key;return secret&&message.includes(secret)?'这一步尚未完成，敏感诊断已隐藏。':message.slice(0,500);}
  function localTime(value){const date=new Date(value);return Number.isFinite(date.getTime())?date.toLocaleString('zh-CN',{hour12:false}):'尚未同步';}
  const liveRun=()=>connected&&run&&selectedBridge===bridgeId;
  const expired=()=>run?.authorizationExpiresAt&&Date.parse(run.authorizationExpiresAt)<=Date.now()&&!['cancelled','cancel_requested'].includes(run.status);
  function runMessage(status){return ({queued:'等待本机客户端领取',preparing:'客户端正在准备本课环境',running:'正在客户端带教与执行',needs_input:'客户端在等你继续',blocked:'需要处理客户端中的提示',failed:'本次运行遇到问题，文件仍保留',cancel_requested:'已请求停止，等待客户端确认',cancelled:'本次运行已停止',awaiting_review:'成果已同步，待你核对'})[status]||'等待客户端回报实际状态';}
  function disconnect(){connected=false;bootstrap=null;clearTimeout(pollTimer);pollTimer=null;}
  function connectionFailure(){connectionFailed=true;return Error('未能连接本机学院服务（'+service.host+'），暂时无法读取插件版本，不能确定是否由旧版引起。请打开 DeepSeek Harness，在“设置 → 启程学院”确认“学院连接已启动”；若未启动，请查看该处错误。已安装旧版或没有学院设置时，可点“下载与更新插件”，完全退出Harness后安装并重开。浏览器若询问“本地网络访问”，请允许，再点连接。已同步成果和原学习记录仍保留。');}
  const stableVersion=value=>typeof value==='string'&&/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(value)?value:null;
  function pluginUpdateURL(){const target=new URL('/downloads/',location.href);target.searchParams.set('v','harness-rc4-20261218-1');target.searchParams.set('from',courseId);if(release)target.searchParams.set('release',release.pluginVersion);target.hash='update';return target.pathname+target.search+target.hash;}
  function compareVersions(left,right){const a=left.split('.').map(Number),b=right.split('.').map(Number);for(let i=0;i<3;i++)if(a[i]!==b[i])return Math.sign(a[i]-b[i]);return 0;}
  async function checkRelease(force=false){
    if(releasePromise)return releasePromise;if(!force&&releaseState!=='idle')return release;
    releaseState='checking';if(active())renderStatus();
    releasePromise=(async()=>{
      const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),5000);
      try{
        const response=await fetch(new URL('/downloads/manifest.json',location.href),{credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',redirect:'error',signal:controller.signal});
        if(!response.ok||Number(response.headers.get('content-length'))>16384)throw Error();const text=await response.text();if(text.length>16384)throw Error();const data=JSON.parse(text);
        if(data?.schemaVersion!==1||!stableVersion(data.pluginVersion)||typeof data.harnessVersion!=='string'||!/^\d+\.\d+\.\d+(?:-[a-z0-9.]+)?$/.test(data.harnessVersion)||data.file!=='qicheng-harness-academy-'+data.pluginVersion+'-dsh-'+data.harnessVersion+'-offline.zip'||!Number.isSafeInteger(data.size)||data.size<1||typeof data.sha256!=='string'||!/^[a-f0-9]{64}$/.test(data.sha256))throw Error();
        release={pluginVersion:data.pluginVersion,harnessVersion:data.harnessVersion};releaseState='ready';return release;
      }catch{release=null;releaseState='unavailable';return null;}finally{clearTimeout(timer);}
    })().finally(()=>{releasePromise=null;if(active())renderStatus();});return releasePromise;
  }
  const updatingStates=['checking','downloading','installing','restarting'],updaterStates=['idle',...updatingStates,'current','available','restart_required','completed','failed','busy'];
  const updateRunning=()=>updaterPhase==='ready'&&updatingStates.includes(updater?.state);
  function updaterFailure(message,status){const failure=Error(message);failure.status=status;return failure;}
  function updateSnapshot(data){
    if(!data||typeof data!=='object'||Array.isArray(data)||!updaterStates.includes(data.state)||!stableVersion(data.installedVersion)||data.harnessVersion!=='0.3.0-rc.4'||typeof data.busy!=='boolean'||data.targetVersion!=null&&!stableVersion(data.targetVersion)||data.releaseId!=null&&(typeof data.releaseId!=='string'||!/^[a-f0-9]{64}$/.test(data.releaseId))||data.message!=null&&(typeof data.message!=='string'||data.message.length>1000)||data.restartAvailable!=null&&typeof data.restartAvailable!=='boolean'||data.restartMessage!=null&&(typeof data.restartMessage!=='string'||data.restartMessage.length>1000))throw updaterFailure('本机更新接口返回了不兼容的信息，请使用下方手动下载安装。');
    if(data.state==='available'&&(!data.targetVersion||!data.releaseId||compareVersions(data.targetVersion,data.installedVersion)<=0)||data.state==='completed'&&data.targetVersion&&compareVersions(data.installedVersion,data.targetVersion)<0)throw updaterFailure('本机更新接口尚未确认正确的更新版本，请重新检查更新。');
    return {state:data.state,installedVersion:data.installedVersion,harnessVersion:data.harnessVersion,busy:data.busy,targetVersion:data.targetVersion||null,releaseId:data.releaseId||null,message:data.message||'',restartAvailable:data.restartAvailable===true,restartMessage:data.restartMessage||''};
  }
  function restartSnapshot(info,fromBootstrap=false){
    if(info.state==='restarting')restartPending=true;
    if(restartPending){if(!fromBootstrap&&['completed','failed','restart_required','busy'].includes(info.state))restartPending=false;else return {...info,state:'restarting'};}
    return info;
  }
  async function fetchUpdater(path,{method='GET',body,credential}={}){
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
    try{
      const response=await fetch(new URL(path,updateAPI),{method,headers:{Accept:'application/json',...(credential?{'X-Academy-Update':credential}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)}),credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',redirect:'error',signal:controller.signal});
      if(path==='bootstrap'&&[404,426].includes(response.status))throw updaterFailure('当前插件不支持直接更新，请手动安装适配当前Harness的最新版完整包。',404);
      if(Number(response.headers.get('content-length'))>16384)throw updaterFailure('本机更新接口返回的信息过大，请重新检查更新。');const text=await response.text();if(text.length>16384)throw updaterFailure('本机更新接口返回的信息过大，请重新检查更新。');let data;try{data=JSON.parse(text);}catch{throw updaterFailure('本机更新接口返回了不兼容的信息，请使用下方手动下载安装。');}
      if(!response.ok)throw updaterFailure(typeof data?.error?.message==='string'?data.error.message.slice(0,500):'本机更新尚未完成，请重新检查更新。',response.status);
      return data;
    }catch(failure){if(failure.status||failure.message?.startsWith('本机更新接口'))throw failure;throw updaterFailure('暂时无法读取本机更新服务。请打开Harness并允许浏览器的本地网络访问，或使用下方手动下载安装。');}finally{clearTimeout(timer);}
  }
  async function bootstrapUpdater(){
    const data=await fetchUpdater('bootstrap');
    if(data.protocol!=='qicheng-academy-update/1'||data.updaterVersion!==1||typeof data.updateToken!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(data.updateToken)||!Number.isFinite(Date.parse(data.tokenExpiresAt))||Date.parse(data.tokenExpiresAt)<=Date.now())throw updaterFailure('本机更新接口返回了不兼容的授权信息，请使用下方手动下载安装。');
    const info=restartSnapshot(updateSnapshot(data),true);updaterCredential={token:data.updateToken,expiresAt:Date.parse(data.tokenExpiresAt)};updater=info;return info;
  }
  async function updaterRequest(path,options={}){
    if(!updaterCredential||updaterCredential.expiresAt<=Date.now())await bootstrapUpdater();
    for(let attempt=0;attempt<2;attempt++){
      try{return restartSnapshot(updateSnapshot(await fetchUpdater(path,{...options,credential:updaterCredential.token})));}catch(failure){if(failure.status!==401||attempt)throw failure;updaterCredential=null;await bootstrapUpdater();}
    }
  }
  function stopUpdatePolling(){clearTimeout(updatePollTimer);updatePollTimer=null;}
  function scheduleUpdateStatus(){
    stopUpdatePolling();if(disposed||!active()||!updateRunning()||updateStatusPending)return;
    updatePollTimer=setTimeout(async()=>{
      updatePollTimer=null;
      if(disposed||!active()||!updateRunning())return;
      updateStatusPending=true;
      try{updater=await updaterRequest('status');updaterError='';updatePollFailures=0;if(updater.state==='completed'){pluginInfo={pluginVersion:updater.installedVersion};updateReason='';connectionFailed=false;}}catch(failure){updaterError=restartPending?'正在等待Harness重新打开，尚未确认更新完成。短暂断开时会继续检查，目标与照片草稿仍保留。':'尚未确认更新完成。'+safeMessage(failure);if(++updatePollFailures>=(restartPending?60:5)){updaterPhase='unavailable';if(restartPending)updaterError='尚未收到重启后的客户端确认。请检查Harness是否已重新打开，再点“检查更新”；当前网页的目标与照片仍保留。';}}
      updateStatusPending=false;
      scheduleUpdateStatus();if(active())renderStatus();
    },1000);
  }
  async function checkUpdater(){
    if(updateCheckPromise)return updateCheckPromise;if(updateApplyPromise||updateRestartPromise)return;if(updateRunning()){if(!updatePollTimer&&!updateStatusPending){scheduleUpdateStatus();if(active())renderStatus();}return;}
    stopUpdatePolling();updaterPhase='checking';updaterError='';if(active())renderStatus();
    updateCheckPromise=(async()=>{
      try{const info=await bootstrapUpdater();if(!info.busy&&!updatingStates.includes(info.state)&&info.state!=='restart_required')updater=await updaterRequest('check',{method:'POST',body:{}});updaterPhase='ready';updatePollFailures=0;}
      catch(failure){updaterCredential=null;updater=null;updaterPhase=failure.status===404?'unsupported':'unavailable';updaterError=safeMessage(failure);}
    })().finally(()=>{updateCheckPromise=null;scheduleUpdateStatus();if(active())renderStatus();});return updateCheckPromise;
  }
  async function checkPluginUpdate(){await Promise.all([checkRelease(true),checkUpdater()]);}
  async function applyPluginUpdate(){
    if(busy||connecting||updateApplyPromise||updateRestartPromise||updateCheckPromise||updaterPhase!=='ready'||updater?.state!=='available'||updater.busy||!updater.releaseId||!updater.targetVersion)return;
    const body={requestId:crypto.randomUUID(),releaseId:updater.releaseId};updaterError='';
    updateApplyPromise=(async()=>{
      try{updater=await updaterRequest('apply',{method:'POST',body});updaterPhase='ready';updatePollFailures=0;if(updatingStates.includes(updater.state)||['restart_required','completed'].includes(updater.state)){disconnect();error='';}}
      catch(failure){updaterError='更新尚未完成。'+safeMessage(failure);updaterPhase='unavailable';}
    })().finally(()=>{updateApplyPromise=null;scheduleUpdateStatus();if(active())renderStatus();});if(active())renderStatus();return updateApplyPromise;
  }
  async function restartPluginUpdate(){
    if(busy||connecting||updateApplyPromise||updateRestartPromise||updateCheckPromise||updaterPhase!=='ready'||updater?.state!=='restart_required'||!updater.restartAvailable||updater.busy)return;
    if(!window.confirm('重启DeepSeek Harness以完成更新？客户端会自动退出并重新打开，当前网页的目标、照片和草稿会保留。'))return;
    const body={requestId:crypto.randomUUID()};restartPending=true;updater={...updater,state:'restarting'};updaterError='';disconnect();error='';
    updateRestartPromise=(async()=>{
      try{updater=await updaterRequest('restart',{method:'POST',body});updaterPhase='ready';updatePollFailures=0;}
      catch(failure){updaterError='尚未确认重启完成。'+safeMessage(failure);if(failure.status){restartPending=false;updaterPhase='unavailable';}else updaterPhase='ready';}
    })().finally(()=>{updateRestartPromise=null;scheduleUpdateStatus();if(active())renderStatus();});if(active())renderStatus();return updateRestartPromise;
  }
  function directUpdateMarkup(){
    let title='',message='',action='';
    if(updaterPhase==='checking'){title='正在检查客户端更新';message='更新接口独立于课程连接，课程暂时连不上也会继续检查。';}
    else if(updaterPhase==='unsupported'){title='这版插件需要先手动更新一次';message=updaterError;}
    else if(updaterPhase==='unavailable'){title='尚未确认本机更新状态';message=updaterError;}
    else if(updater){
      const target=updater.targetVersion?' '+updater.targetVersion:'';
      if(updateApplyPromise||updater.state==='downloading'){title='正在下载安装包'+target;message='下载和校验在本机进行，请保持Harness打开；尚未完成更新。';}
      else if(updater.state==='checking'){title='正在核对可用更新';message='客户端正在核对官方发布的学院安装包。';}
      else if(updater.state==='installing'){title='正在安装学院插件'+target;message='请保持Harness打开，等待客户端回报结果；尚未完成更新。';}
      else if(updateRestartPromise||updater.state==='restarting'){title='正在重启Harness完成更新';message='已请求客户端自动退出并重新打开。网页会等待新版客户端回报，当前尚未确认更新完成；目标与照片草稿仍保留。';}
      else if(updater.busy||updater.state==='busy'){title='客户端忙碌，暂不能更新';message='请先完成或停止客户端正在执行的任务，再检查更新；当前不会安装或中断任务。';}
      else if(updater.state==='restart_required'){title='需要重启Harness后完成更新';message=updater.restartAvailable?'新版插件已安装。点击下方按钮，确认一次后自动退出并重新打开Harness；当前尚未确认新版已生效。':'新版插件已安装，官方Harness要求重启。请彻底退出并重新打开，再点击检查更新和连接；当前尚未确认新版已生效。';if(updater.restartMessage)message+=' '+updater.restartMessage;if(updater.restartAvailable)action='<button type="button" class="button primary small" data-harness-action="restart-update" '+(busy||connecting?'disabled':'')+'>重启完成更新</button>';}
      else if(updater.state==='completed'){title='学院插件已更新'+target;message='客户端已确认新版生效。可以重新连接，继续当前目标；选好的照片与草稿仍保留。';action='<button type="button" class="button secondary small" data-harness-action="connect">重新连接客户端</button>';}
      else if(updater.state==='available'){title='可直接更新学院插件'+target;message='当前安装 '+updater.installedVersion+'。更新只替换学院插件，保留学习记录、目标和作品。';if(updater.releaseId&&updater.targetVersion)action='<button type="button" class="button primary small" data-harness-action="apply-update" '+(busy||connecting?'disabled':'')+'>立即更新</button>';}
      else if(updater.state==='current'){title='本机学院插件已是最新版本';message='已安装 '+updater.installedVersion+'。可以连接客户端继续实战。';}
      else if(updater.state==='failed'){title='学院插件更新未完成';message=updater.message||'请重新检查更新后再试，也可以使用下方手动下载安装。';}
      else{title='本机更新功能已就绪';message='已安装 '+updater.installedVersion+'。检查更新后可在这里安装新版。';}
    }
    if(!title)return '';return `<section data-harness-direct-update data-harness-update-state="${esc(updaterPhase==='ready'?updater?.state||'idle':updaterPhase)}"><strong>${esc(title)}</strong><p>${esc(message)}</p>${updaterError&&updaterPhase==='ready'?`<p>${esc(updaterError)}</p>`:''}${action}</section>`;
  }
  function pluginUpdateMarkup(){
    const installed=pluginInfo?.pluginVersion||updater?.installedVersion;let title='学院插件更新',message='更新插件无需先连接客户端。可直接下载新版，安装后再回这里连接。';
    if(updateReason==='course'){title='需要更新学院插件';message=(installed?'已安装 '+installed+'，':'已连接的旧插件')+'尚未支持当前版本的这门实战。即使版本号相同，也需要更新课程内容。';}
    else if(updateReason==='models'){title='需要更新学院插件';message='这台客户端尚未支持多个模型与客户端手动选择。请安装学院插件0.6.0或更新版本，重启后重新连接；原实战与成果保留。';}
    else if(updateReason==='protocol'){title='插件连接协议不兼容';message='请下载匹配的学院插件，完全退出Harness后安装并重开，再回这里连接。';}
    else if(connectionFailed&&!connected){title='暂时无法读取插件版本';message='旧插件、客户端未启动或本地网络访问未获允许都可能导致连接失败。请先查看“设置 → 启程学院”；已安装旧版可从下方更新。';}
    else if(pluginInfo||updater){
      if(!installed){title='此插件未提供版本号';message=connected?'已核对本课兼容性，可以继续实战；建议更新插件，以后可直接核对版本。':'可下载最新版插件后重新连接。';}
      else if(release&&compareVersions(installed,release.pluginVersion)<0){title='学院插件有更新';message='已安装 '+installed+'，最新发布 '+release.pluginVersion+'。'+(connected?'本课兼容性已通过，可继续使用，也可稍后更新。':'更新后请重新连接。');}
      else if(release&&compareVersions(installed,release.pluginVersion)===0){title='学院插件 '+installed;message=connected?'版本号与最新发布一致，本课兼容性已通过。':'版本号与最新发布一致；重新连接可核对本课兼容性。';}
      else{title='学院插件 '+installed;message=release?'当前版本高于公开发布 '+release.pluginVersion+'，请保留当前安装。':'已读取本机版本。';}
    }
    const latest=releaseState==='checking'?'正在检查最新发布…':releaseState==='unavailable'?'暂时无法检查最新发布，可稍后重试；这不影响已兼容的本机连接。':release&&!installed?'最新发布 '+release.pluginVersion+' · 适配 Harness '+release.harnessVersion+'；检查更新可独立核对已安装版本。':'';
    const checking=releaseState==='checking'||updaterPhase==='checking',working=!!updateApplyPromise||!!updateRestartPromise||updateRunning()&&!!(updatePollTimer||updateStatusPending);
    return `<strong>${esc(title)}</strong><p>${esc(message)}</p>${latest?`<p class="field-hint">${esc(latest)}</p>`:''}${directUpdateMarkup()}<div class="harness-inline-actions"><button type="button" class="button ghost small" data-harness-action="check-update" ${checking||working?'disabled':''}>${checking?'正在检查…':'检查更新'}</button><a class="button secondary small" href="${esc(pluginUpdateURL())}" target="_blank" rel="noopener noreferrer" data-harness-update-link>手动下载安装（无需连接课程）</a></div>`;
  }
  async function fetchLocal(url,{timeoutMs=15000,...options}={}){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeoutMs);try{return await fetch(url,{...options,credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',signal:controller.signal});}catch{throw connectionFailure();}finally{clearTimeout(timer);}}
  async function readJSON(response){let data;try{data=await response.json();}catch{updateReason='protocol';throw Error('本机学院插件返回了不兼容的响应，请下载与更新学院插件后再连接。');}if(!response.ok){const failure=Error(typeof data?.error?.message==='string'?data.error.message:'本机客户端暂时无法完成此操作。');failure.status=response.status;throw failure;}return data;}
  async function bootstrapLocal(renew=false,timeoutMs=15000){
    if(bootstrapPromise)return bootstrapPromise;
    bootstrapPromise=(async()=>{
      const response=await fetchLocal(new URL('bootstrap',api),{headers:{Accept:'application/json'},timeoutMs});
      if([404,426].includes(response.status)){updateReason='protocol';throw Error('本机学院插件尚未提供兼容的连接接口，请下载与更新学院插件后重试。');}
      const data=await readJSON(response);
      if(data?.protocol!=='qicheng-harness/1'||data.mode!=='local'||typeof data.bridgeId!=='string'||!data.bridgeId||typeof data.bridgeToken!=='string'||data.bridgeToken.length<24||data.bridgeToken.length>256||!Number.isFinite(Date.parse(data.tokenExpiresAt))||Date.parse(data.tokenExpiresAt)<=Date.now()||!Array.isArray(data.devices)||data.devices.length!==1||data.devices[0]?.status!=='confirmed'){updateReason='protocol';throw Error('本机学院插件的连接协议不兼容，请下载与更新学院插件后重试。');}
      pluginInfo={pluginVersion:stableVersion(data.pluginVersion)};connectionFailed=false;
      if(!Array.isArray(data.courses)||!data.courses.some(item=>item?.id===course?.id&&item.version===course.version)){updateReason='course';throw Error('本机学院插件'+(pluginInfo.pluginVersion?' '+pluginInfo.pluginVersion:'')+'尚未支持当前版本的这门实战，请下载与更新学院插件，完全退出并重新打开Harness后重试。原实战和成果仍保留。');}
      if(data.modelConfigVersion!==3){updateReason='models';throw Error('本机学院插件尚未支持统一模型与思考配置，请更新到0.6.0或更新版本。尚未发送本次目标、照片或模型授权，原实战和成果仍保留。');}
      updateReason='';
      if(!Crypto||await Crypto.fingerprint(data.devices[0].publicKeyJwk)!==data.devices[0].fingerprint)throw Error('本机客户端身份未通过核对，请重新打开客户端。');
      if(renew&&(bridgeId!==data.bridgeId||bootstrap?.devices[0]?.fingerprint!==data.devices[0].fingerprint))throw Error('本机客户端身份已变化，请重新点击连接。原缓存成果仍保留。');
      bootstrap=data;bridgeId=data.bridgeId;connected=true;return data;
    })().catch(failure=>{disconnect();throw failure;}).finally(()=>{bootstrapPromise=null;});return bootstrapPromise;
  }
  async function requestResponse(path,options={}){
    if(!connected||!bootstrap)throw connectionFailure();const target=new URL(path,api);
    if(target.origin!==api.origin||!target.pathname.startsWith(api.pathname))throw Error('成果地址不属于本机客户端。');
    const encoded=options.body===undefined?undefined:JSON.stringify(options.body);
    for(let attempt=0;attempt<2;attempt++){
      let response;try{response=await fetchLocal(target,{method:options.method||'GET',headers:{Accept:options.binary?'application/octet-stream':'application/json','X-Academy-Bridge':bootstrap.bridgeToken,...(encoded===undefined?{}:{'Content-Type':'application/json'})},...(encoded===undefined?{}:{body:encoded})});}catch(failure){disconnect();throw failure;}
      if(response.status!==401)return response;try{await response.body?.cancel();}catch{}
      if(attempt===0){await bootstrapLocal(true);continue;}disconnect();throw Error('本机连接授权已失效，请重新点击“连接本机客户端”。原任务和已同步成果仍保留。');
    }
  }
  const request=async(path,options)=>readJSON(await requestResponse(path,options));
  async function cachedEntries(){try{return await cache?.list()||[];}catch{return [];}}
  async function loadSaved(entry,explicit=false){if(!entry||!cache||entry.run.courseId!==course.id)return false;const revision=albumEditRevision,renderGeneration=generation,found=await cache.read(entry.bridgeId,entry.run.id);if(renderGeneration!==generation||!active()||!found||found.run.courseId!==course.id||photoInput&&(revision!==albumEditRevision||!explicit&&keepNewAlbumDraft()))return false;saved=found;run=found.run;result=found.result;selectedBridge=found.bridgeId;requestedRunId=run.id;if(photoInput)activateAlbumDraft(run.id,run.goal||'');else if(!goal)goal=run.goal||'';return true;}
  const cacheMatches=()=>!!saved&&saved.bridgeId===selectedBridge&&saved.run.id===run?.id&&saved.result?.id===result?.id&&saved.result?.revision===result?.revision;
  function clearRoomImage(){if(roomImageState?.url)URL.revokeObjectURL(roomImageState.url);roomImageState=null;}
  const roomImageArtifact=()=>rental?result?.artifacts?.find(item=>item.path==='outputs/room-annotated.png'&&item.mime==='image/png'):null;
  const roomImageKey=artifact=>[selectedBridge,run?.id,result?.id,artifact?.id,artifact?.sha256].join(':');
  async function roomImageURL(artifact){
    if(!artifact)return null;const key=roomImageKey(artifact);if(roomImageState?.key===key)return roomImageState.promise;
    clearRoomImage();const state={key,url:'',error:'',promise:null},targetRun=run;roomImageState=state;
    state.promise=(async()=>{const bytes=await artifactBytes(artifact,targetRun),signature=new Uint8Array(bytes,0,Math.min(8,bytes.byteLength));if(signature.length!==8||[137,80,78,71,13,10,26,10].some((value,index)=>signature[index]!==value))throw Error('这份标记图暂不能预览，可重新同步或下载原文件核对。');if(roomImageState!==state||disposed||!active()||roomImageKey(roomImageArtifact())!==key)return null;state.url=URL.createObjectURL(new Blob([bytes],{type:'image/png'}));return state.url;})().catch(failure=>{if(roomImageState===state)state.error=safeMessage(failure);return null;});return state.promise;
  }
  async function mountRoomImage(){
    if(!rental)return;const artifact=roomImageArtifact(),host=main.querySelector('[data-harness-room-image]');if(!active()||!host||!artifact){clearRoomImage();return;}
    const key=roomImageKey(artifact),url=await roomImageURL(artifact);if(!active()||roomImageKey(roomImageArtifact())!==key)return;const current=main.querySelector('[data-harness-room-image]');if(!current)return;const image=current.querySelector('img'),notice=current.querySelector('[data-harness-room-image-status]');if(url){image.src=url;image.hidden=false;notice.hidden=true;}else notice.textContent=roomImageState?.error||'标记图尚未读取完整，可以重新同步后再看。';
  }
  async function viewRoomImage(id){const artifact=roomImageArtifact();if(!artifact||artifact.id!==id)return;const url=await roomImageURL(artifact);if(!url||!active())return;openDialog('实拍布置标记','<p class="field-hint">标号是布置建议，尺寸与能否改动仍按本人实测和房东确认核对。</p><img class="harness-room-image-expanded" alt="当前实拍布置标记图" src="'+esc(url)+'">','<button class="button secondary" data-action="close-dialog">关闭</button>');}
  function runIdentity(value){return JSON.stringify(Object.fromEntries(Object.keys(value||{}).filter(key=>key!=='updatedAt').sort().map(key=>[key,value[key]])));}
  async function artifactBytes(artifact,targetRun=run){
    if(targetRun?.id===saved?.run.id&&saved?.bridgeId===selectedBridge){const existing=saved.artifacts.find(item=>item.id===artifact.id&&item.sha256===artifact.sha256);if(existing)return existing.bytes.slice(0);}
    if(!liveRun()||targetRun.id!==run.id)throw Error('这份文件尚未完整同步到网页，请连接原本机客户端后重试。');
    const target=new URL(artifact.url||'runs/'+encodeURIComponent(targetRun.id)+'/artifacts/'+encodeURIComponent(artifact.id),api);
    if(target.origin!==api.origin||!target.pathname.startsWith(api.pathname+'runs/'+encodeURIComponent(targetRun.id)+'/artifacts/'))throw Error('成果文件地址不属于当前实战。');
    const response=await requestResponse(target.href,{binary:true});if(!response.ok){await readJSON(response);throw Error('成果文件暂时无法读取。');}
    if(Number(response.headers.get('content-length'))>Store.maxFileBytes){try{await response.body?.cancel();}catch{}throw Error('单份成果文件超过网页缓存范围，原文件仍在客户端。');}
    const reader=response.body.getReader(),chunks=[];let size=0,complete=false;
    try{for(;;){const item=await reader.read();if(item.done){complete=true;break;}size+=item.value.byteLength;if(size>Store.maxFileBytes||size>artifact.size)throw Error('成果文件超过声明范围，旧缓存已保留。');chunks.push(item.value);}}finally{if(!complete)await reader.cancel().catch(()=>{});reader.releaseLock();}
    if(size!==artifact.size)throw Error('成果文件未完整传输，原文件仍在客户端。');const copy=new Uint8Array(size);let offset=0;for(const chunk of chunks){copy.set(chunk,offset);offset+=chunk.byteLength;}const bytes=copy.buffer;
    const digest=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(byte=>byte.toString(16).padStart(2,'0')).join('');if(digest!==artifact.sha256)throw Error('成果文件哈希不一致，本次没有覆盖旧缓存。');return bytes;
  }
  async function synchronize(){
    if(!cache||!liveRun())return;const targetRun=run,targetResult=result,targetBridge=bridgeId;
    if(saved?.bridgeId===targetBridge&&saved.run.id===targetRun.id&&saved.result?.id===targetResult?.id&&saved.result?.revision===targetResult?.revision&&runIdentity(saved.run)===runIdentity(targetRun))return;
    try{const artifacts=targetResult?.artifacts||[];if(artifacts.length>Store.maxFiles||artifacts.some(item=>!Number.isSafeInteger(item.size)||item.size<0||item.size>Store.maxFileBytes)||artifacts.reduce((sum,item)=>sum+item.size,0)>Store.maxTotalBytes)throw Error('这次归档超出网页缓存的32份文件或24MiB范围。');
      const files=[];for(const artifact of artifacts)files.push({...artifact,bytes:await artifactBytes(artifact,targetRun)});
      if(!connected||bridgeId!==targetBridge||run?.id!==targetRun.id||result?.id!==targetResult?.id)return;
      saved=await cache.save({bridgeId:targetBridge,run:targetRun,result:targetResult,artifacts:files.map(({url,...file})=>file)});cached=await cachedEntries();cacheNotice='';
    }catch(failure){cacheNotice='客户端已保留第 '+(targetResult?.revision||0)+' 次归档，但网页未能完整缓存。'+safeMessage(failure)+' 旧缓存继续保留，可在客户端查看或稍后重新连接同步。';if(!connected&&saved){run=saved.run;result=saved.result;selectedBridge=saved.bridgeId;}}
  }
  async function refresh(full=false){
    if(!connected)return;if(refreshPromise)return refreshPromise;
    refreshPromise=(async()=>{const data=await request('runs');runs=(data.runs||[]).filter(item=>item.courseId===course.id).sort((a,b)=>String(b.updatedAt||b.createdAt||'').localeCompare(String(a.updatedAt||a.createdAt||'')));
      const keepDraft=keepNewAlbumDraft();let selected=keepDraft?null:runs.find(item=>item.id===(requestedRunId||run?.id));if(!selected&&requestedRunId&&selectedBridge===bridgeId)throw Error('当前本机客户端没有这项实战。原缓存保留，请选择原客户端的记录。');if(!keepDraft)selected ||=runs[0]||null;
      if(selected){const revision=albumEditRevision,owner=albumDraft,detail=await request('runs/'+encodeURIComponent(selected.id));if(photoInput&&(revision!==albumEditRevision||owner!==albumDraft))return;run=detail.run;result=detail.result||null;selectedBridge=bridgeId;if(photoInput)activateAlbumDraft(run.id,run.goal||'');else if(!goal)goal=run.goal||'';await synchronize();}
      error='';if(active()){if(full)draw();else renderStatus();}
    })().catch(failure=>{error=safeMessage(failure);if(!connected&&saved){run=saved.run;result=saved.result;selectedBridge=saved.bridgeId;}if(active())renderStatus();throw failure;}).finally(()=>{refreshPromise=null;});return refreshPromise;
  }
  function startPolling(){clearTimeout(pollTimer);if(disposed||!active()||!connected)return;pollTimer=setTimeout(async()=>{if(disposed||!active()||!connected)return;if(!busy)await refresh().catch(()=>{});startPolling();},2000);}
  async function connect(){if(connecting||updateApplyPromise||updateRestartPromise||updateRunning())return;connecting=true;error='';pluginInfo=null;updateReason='';connectionFailed=false;draw();void checkPluginUpdate();try{await bootstrapLocal();selectedBridge=bridgeId;if(run&&saved?.bridgeId!==bridgeId){run=null;result=null;requestedRunId='';cacheNotice='已连接另一台本机客户端。以前同步的成果仍保留在网页记录中。';}await refresh(true);toast('本机客户端已连接。模型仍使用网页已有配置。');}catch(failure){error=safeMessage(failure);toast(error);}finally{connecting=false;if(active())draw();startPolling();}}
  async function authorization(runId){const model=config();if(!model)throw Error('请先在网页连接模型，输入会保留。');if(!connected||!device())throw connectionFailure();const metadata={protocol:'qicheng-harness/1',runId,courseId:course.id,courseVersion:course.version,deviceId:device().id,grantId:crypto.randomUUID(),expiresAt:new Date(Date.now()+4*60*60*1000).toISOString(),fingerprint:device().fingerprint};return Crypto.encryptAuthorization({...model,protocol:'openai-completions'},device().publicKeyJwk,metadata);}
  function wakeClient(){const anchor=document.createElement('a');anchor.href='dsh://open';anchor.hidden=true;document.body.appendChild(anchor);anchor.click();anchor.remove();}
  const previousStartup=()=>courseId==='company-launch-plan'&&run?.courseId===courseId&&run.courseVersion!==course.version&&run.goal===goal;
  const priorStartupPaths=['outputs/project-notes.md','outputs/founder-profile.md','outputs/direction-map.md','outputs/opportunity-research.md','outputs/business-plan.md','outputs/venture-plan.json','evidence/sources.json','evidence/assumptions.json'];
  const previousStartupCanCarry=()=>previousStartup()&&result?.artifacts?.some(item=>item.size<=96*1024&&priorStartupPaths.includes(item.path));
  async function previousStartupMaterials(){
    if(!previousStartup()||!result)return [];
    const sourceRun=run,sourceResult=result,allowed=priorStartupPaths;
    const carried=[],index=[];let total=0;
    for(const path of allowed){
      const file=sourceResult.artifacts?.find(item=>item.path===path);if(!file)continue;
      if(file.size>96*1024||total+file.size>512*1024){index.push({path,status:'not_carried_size_limit'});continue;}
      const bytes=await artifactBytes(file,sourceRun);if(run?.id!==sourceRun.id||result?.revision!==sourceResult.revision)throw Error('旧研究记录在准备期间变化，请重试；原记录保留。');
      const content=new TextDecoder('utf-8',{fatal:true}).decode(bytes);total+=bytes.byteLength;carried.push({path:'prior-course/'+path,content});index.push({path,sha256:file.sha256,status:'copied_as_unverified_prior_material'});
    }
    if(!carried.length)return [];
    return [{path:'prior-course/readme.md',content:'# 旧版课程资料\n\n来自同一学员此前保存的创业研究。沿用已知目标和本人事实，原记录保留；旧方向、报价、假设与推荐均须按新版方法重新核查，不当作商业验证或强制继续的结论。\n\n'+JSON.stringify({courseId,fromVersion:sourceRun.courseVersion,files:index},null,2)},...carried];
  }
  async function start(){
    if(updateApplyPromise||updateRestartPromise||updateRunning())return;
    if(busy||albumDraft.busy)return;goal=main.querySelector('#harness-goal')?.value.trim()||goal;if(!goal)throw Error(courseUI.goalRequiredMessage||(album?'先用一句话说想记录哪段回忆、给谁看。':rental?'先说想在哪儿租、目前最在意什么；其他条件可以与导师逐步补齐。':resale?'先说想出售什么物品，使用情况可以与导师逐步核清。':'先用一句话说这次想展示什么、给谁看。'));
    const continuing=run&&run.courseVersion===course.version&&run.goal===goal&&!['cancelled','cancel_requested'].includes(run.status)&&!albumDraft.changed&&(!photoInput||albumDraftKey===run.id);
    if(album&&!continuing&&!albumDraft.photos.length)throw Error('先选几张愿意用于这本回忆册的照片，人物和日期可以接着与导师核对。');
    const model=config();if(!model)throw Error('请先在网页配置模型，不用在客户端再次填写。');let materials=photoInput?(continuing||!albumDraft.photos.length?[]:albumMaterials()):website&&carry?getWebMaterials(course.id).map(({path,content})=>({path,content})):[];
    if(model.key?.length>=8&&[goal,...materials.map(item=>item.content||'')].some(text=>String(text).includes(model.key)))throw Error('目标或带入资料中包含当前模型Key，请先移除后再开始。');
    if(!connected){wakeClient();pluginInfo=null;updateReason='';connectionFailed=false;void checkRelease(true);busy=true;draw();const previousBridge=selectedBridge||bridgeId;let failure;try{for(let attempt=0;attempt<5;attempt++){try{await bootstrapLocal(false,1500);if(previousBridge&&previousBridge!==bridgeId){run=null;result=null;requestedRunId='';preparedStart=null;}selectedBridge=bridgeId;failure=null;break;}catch(error){failure=error;if(updateReason)break;if(attempt<4)await new Promise(resolve=>setTimeout(resolve,300));}}if(failure)throw failure;}finally{busy=false;if(active())draw();}}
    if(continuing&&liveRun()&&run?.deviceId===device().id){if(modelChoicesChanged||appliedModels(run.id)!==modelSignature()||expired()||['awaiting_review','blocked','failed'].includes(run.status))await renew();else await refresh();return;}
    if(album&&continuing){if(!albumDraft.photos.length)throw Error('原回忆册不在当前客户端。请连接原客户端继续，或重新选择照片开始这本回忆册。');materials=albumMaterials();}
    busy=true;draw();try{if(!preparedStart){if(previousStartup())materials=await previousStartupMaterials();if(model.key?.length>=8&&materials.some(item=>item.content?.includes(model.key)))throw Error('旧资料中包含当前模型Key，请先移除后再开始；原记录保留。');const runId=crypto.randomUUID(),envelope=await authorization(runId);preparedStart={requestId:crypto.randomUUID(),courseId:course.id,courseVersion:course.version,deviceId:device().id,goal,materials,envelope};}
      const data=await request('runs',{method:'POST',body:preparedStart});run=data.run;rememberAppliedModels(run.id);rememberSubmittedAlbum(run);result=null;selectedBridge=bridgeId;requestedRunId=run.id;preparedStart=null;albumDraft.changed=false;error='';await refresh();toast('实战任务已准备，等待本机客户端实际启动。');
    }finally{busy=false;if(active())draw();startPolling();}
  }
  async function renew(){if(busy||!liveRun()||run.courseVersion!==course.version)return;busy=true;renderStatus();try{const targetId=run.id,envelope=await authorization(targetId);const data=await request('runs/'+encodeURIComponent(targetId)+'/authorize',{method:'POST',body:{envelope}});run=data.run;rememberAppliedModels(run.id);error='';await synchronize();toast('本次授权已更新。');}finally{busy=false;renderStatus();startPolling();}}
  function albumMaterials(){
    const entries=albumDraft.photos.map((photo,index)=>({...photo.asset,path:'photos/'+String(index+1).padStart(3,'0')+'.jpg'}));
    window.AcademyHarnessPhotos?.validate?.(entries);
    const index={schemaVersion:1,courseId:course.id,photos:entries.map((entry,position)=>({path:entry.path,order:position+1,mime:entry.mime,sha256:entry.sha256,width:entry.width,height:entry.height,original:{...entry.original},caption:albumDraft.photos[position].caption.trim(),factsStatus:albumDraft.photos[position].caption.trim()?'learner-provided-unverified':'needs-learner-confirmation'}))};
    return [...entries.map(({path,mime,base64,sha256})=>({path,mime,base64,sha256})),{path:'photo-index.json',content:JSON.stringify(index,null,2)}];
  }
  async function addPhotos(files){
    if(!photoInput||albumDraft.busy||busy||!files.length)return;const draft=albumDraft;
    if(draft.photos.length+files.length>(course.inputPolicy?.maxImageFiles||12))throw Error(album?'一本回忆册先选最多12张照片。可以删掉或替换，再继续添加。':resale?'这次先选最多12张实物照片。可以移除或替换，再继续添加。':'这次先选最多12张房间或房源照片。可以移除或替换，再继续添加。');
    const helper=window.AcademyHarnessPhotos;if(!helper?.prepare)throw Error('照片处理组件尚未准备好，请刷新页面后重试。');
    draft.busy=true;draft.progress='正在本机整理照片…';error='';draw();
    try{
      const prepared=await helper.prepare(files,{onProgress:progress=>{draft.progress=typeof progress==='string'?progress:progress&&typeof progress==='object'&&Number.isFinite(progress.completed)?'已整理 '+progress.completed+' / '+files.length+' 张':'正在本机整理照片…';if(active()&&albumDraft===draft){const label=main.querySelector('[data-harness-photo-progress]');if(label)label.textContent=draft.progress;}}});
      if(!Array.isArray(prepared)||prepared.length!==files.length)throw Error('照片未能完整处理，之前选好的照片仍保留。');
      const combined=[...draft.photos,...prepared.map(asset=>({id:'photo-'+(++photoSequence),asset,caption:''}))];
      helper.validate?.(combined.map((photo,index)=>({...photo.asset,path:'photos/'+String(index+1).padStart(3,'0')+'.jpg'})));
      if(combined.some(photo=>photo.asset.mime!=='image/jpeg'||typeof photo.asset.base64!=='string')||combined.reduce((sum,photo)=>sum+Math.floor(photo.asset.base64.length*3/4)-(photo.asset.base64.endsWith('==')?2:photo.asset.base64.endsWith('=')?1:0),0)>8*1024*1024)throw Error('处理后的照片合计须在8MiB内，之前选好的照片仍保留。');
      draft.photos=combined;draft.preparedStart=null;if(albumDraft===draft)preparedStart=null;draft.changed=true;draft.progress='照片已在本机准备好，原图保持不变。';
    }catch(failure){if(albumDraft===draft)error=safeMessage(failure);draft.progress='本次没有添加照片，之前的选择仍保留。';}
    finally{draft.busy=false;if(active()&&albumDraft===draft)draw();}
  }
  function photosMarkup(){return `<section class="harness-photo-picker"><div class="section-heading"><div><h3>${album?'选几张想留下的照片':resale?'选入这件物品的实拍':'房间或房源照片（选填）'}</h3><p>${rental?'有照片可以直接带入，没有也能先从找房开始。':resale?'整体、配件和瑕疵照都可带入；没有照片可以先聊，真实刊登前再补齐。':''}JPEG、PNG或WebP，最多12张。照片只在本机缩小整理，合计不超过8MiB，原图保持不变。</p></div></div><label class="button secondary harness-photo-select">${albumDraft.photos.length?'继续添加照片':'选择照片'}<input type="file" multiple accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" data-harness-photos ${albumDraft.busy||busy?'disabled':''}></label><p class="field-hint" data-harness-photo-progress role="status">${esc(albumDraft.progress||(album?'只选图不会上传。人物、日期与故事可以在客户端继续确认。':resale?'只选图不会上传。AI先做预览，具体图文售价确认后才刊登。':'只选图不会上传。房间、实测尺寸与可改动范围可以在客户端继续确认。'))}</p>${albumDraft.photos.length?`<ol class="harness-photo-list">${albumDraft.photos.map((photo,index)=>`<li data-harness-photo="${esc(photo.id)}"><img src="data:image/jpeg;base64,${photo.asset.base64}" alt="第${index+1}张所选照片"><div class="harness-photo-detail"><strong>${index+1}. ${esc(photo.asset.original?.name||'照片')}</strong><label for="harness-photo-caption-${photo.id}">${album?'补一句说明（选填）':resale?'使用情况或瑕疵（选填）':'这是哪里、实测尺寸（选填）'}</label><textarea id="harness-photo-caption-${photo.id}" ${busy?'disabled':''} rows="2" maxlength="1000" data-harness-photo-caption="${esc(photo.id)}" placeholder="${album?'例如：大概2006年，外婆家；具体人物和日期待核对。':resale?'例如：用了半年，底座有一道划痕，配原装电源。':'例如：卧室实拍，墙面净宽约2.8米；尺寸和房东允许的改动再一起核对。'}">${esc(photo.caption)}</textarea><div class="harness-photo-actions"><button type="button" class="button ghost small" data-harness-photo-action="up" data-photo-id="${esc(photo.id)}" aria-label="第${index+1}张照片上移" ${index===0||albumDraft.busy||busy?'disabled':''}>上移</button><button type="button" class="button ghost small" data-harness-photo-action="down" data-photo-id="${esc(photo.id)}" aria-label="第${index+1}张照片下移" ${index===albumDraft.photos.length-1||albumDraft.busy||busy?'disabled':''}>下移</button><button type="button" class="button ghost small" data-harness-photo-action="remove" data-photo-id="${esc(photo.id)}" ${albumDraft.busy||busy?'disabled':''}>移除</button></div></div></li>`).join('')}</ol>`:''}</section>`;}
  function statusMarkup(){if(!run)return '<div class="harness-status-empty"><strong>从这一版继续，不必重新解释。</strong><p>连接后，客户端会接到本课的目标、资料和带教要求。作品同步回来后，断开客户端也能在这里查看。</p></div>';
    const live=liveRun(),label=!live?'本机缓存 · 最近同步 '+localTime(saved?.syncedAt):expired()?'授权已过期，请更新本次授权':runMessage(run.status);
    return `<div class="harness-run-heading"><span class="badge neutral">${live?'本机客户端已连接':'本机缓存'}</span><h2 data-harness-run-status="${esc(live?run.status:'cached')}">${esc(label)}</h2><p>${esc(live?run.message||'只有客户端真实回报才显示执行状态。':'这是最近一次完整同步的记录，当前执行状态尚未确认。')}</p></div><dl class="harness-run-facts"><div><dt>课程</dt><dd>${esc(course.title)}</dd></div><div><dt>最近同步</dt><dd>${esc(localTime(saved?.syncedAt))}</dd></div></dl><div class="harness-inline-actions"><button type="button" class="button secondary" data-harness-action="open-client">打开客户端</button>${live&&run.courseVersion===course.version&&!['cancelled','cancel_requested'].includes(run.status)?`<button type="button" class="button secondary" data-harness-action="renew" ${busy?'disabled':''}>更新本次授权</button><button type="button" class="button ghost" data-harness-action="cancel" ${busy?'disabled':''}>停止本次运行</button>`:''}</div>${run.courseVersion!==course.version?'<p class="field-hint">这是旧版课程记录，仍可查看和下载；点击开始会按当前课程另建一次实战。</p>':''}<p class="field-hint">暂停或归档不代表已验收，课程掌握与本人交付确认仍由你判断。</p>`;
  }
  function historyEntries(){const entries=cached.filter(item=>item.run.courseId===course.id).map(item=>({...item,online:false}));if(connected)for(const current of runs){const index=entries.findIndex(item=>item.bridgeId===bridgeId&&item.run.id===current.id);if(index<0)entries.push({bridgeId,run:current,syncedAt:null,online:true});else entries[index]={...entries[index],run:current,online:true};}return entries.sort((a,b)=>String(b.run.updatedAt||b.syncedAt||b.run.createdAt||'').localeCompare(String(a.run.updatedAt||a.syncedAt||a.run.createdAt||'')));}
  function rentalStageMarkup(summary){
    if(typeof summary!=='string')return '';
    const end=summary.indexOf('\n\n');if(end<0||end>2600)return '';
    const lines=summary.slice(0,end).split('\n');
    if(lines.length===2&&lines[0].startsWith('资料概况：')&&lines[1].startsWith('导师进度：')){
      const inventory=lines[0].slice(5),single=(value,max)=>typeof value==='string'&&value.trim().length>0&&value.length<=max&&!/[\u0000-\u001f\u007f]/.test(value);
      if(!single(inventory,500))return '';
      let progress;try{progress=JSON.parse(lines[1].slice(5));}catch{return '';}
      if(!progress||typeof progress!=='object'||Array.isArray(progress))return '';
      const keys=Object.keys(progress),statuses=['missing','stale','unbound','invalid'];
      if(progress.status==='current'){
        const allowed=['status','stage','agreedScope','remaining','nextAction','learnerDecision','pauseReason'];
        if(keys.length!==allowed.length||keys.some(key=>!allowed.includes(key))||!single(progress.stage,100)||!single(progress.agreedScope,240)||!single(progress.nextAction,300)||!Array.isArray(progress.remaining)||progress.remaining.length>5||progress.remaining.some(item=>!single(item,160))||progress.learnerDecision!==null&&!single(progress.learnerDecision,240)||progress.pauseReason!==null&&!single(progress.pauseReason,240))return '';
        return `<section class="harness-rental-stage harness-mentor-progress" data-harness-rental-progress="current" aria-label="导师本轮进度说明"><strong>导师记录 · ${esc(progress.stage)}</strong><p><b>本轮目标：</b>${esc(progress.agreedScope)}</p>${progress.remaining.length?`<p><b>待核：</b>${esc(progress.remaining.join('；'))}</p>`:''}<p><b>下一步：</b>${esc(progress.nextAction)}</p>${progress.learnerDecision?`<p><b>需要你决定：</b>${esc(progress.learnerDecision)}</p>`:''}${progress.pauseReason?`<p><b>暂停原因：</b>${esc(progress.pauseReason)}</p>`:''}<small class="harness-rental-inventory">资料概况：${esc(inventory)}</small><small>这是本轮进度说明，阶段成果与整项实战完成分别确认。</small></section>`;
      }
      if(!statuses.includes(progress.status)||keys.length!==1)return '';
      return `<section class="harness-rental-stage harness-mentor-progress" data-harness-rental-progress="${progress.status}" aria-label="导师本轮进度说明"><small class="harness-rental-inventory">资料概况：${esc(inventory)}</small><p>${progress.status==='stale'?'已归档说明对应先前版本；当前安排以导师对话为准。':'这里显示本次已归档资料；当前阶段与下一步以导师对话为准。'}</p><small>这是本轮进度说明，阶段成果与整项实战完成分别确认。</small></section>`;
    }
    // Preserve the old archive's wording; current runs no longer infer a
    // teaching stage from the number of listings, views or existing files.
    if(end>1800)return '';
    if(lines.length!==3||!/^当前阶段：(初步样本|比较草稿|资料待完善|资料待检查)。[^\r\n]+$/.test(lines[0])||!/^还需完善：[^\r\n]+$/.test(lines[1])||!/^AI下一步：[^\r\n]+$/.test(lines[2]))return '';
    return `<section class="harness-rental-stage" data-harness-rental-stage aria-label="当前阶段与下一步"><strong>${esc(lines[0])}</strong><p>${esc(lines[1])}</p><p>${esc(lines[2])}</p><small>这是归档结构提示，仍需导师实际审图和分析，不表示已验收。</small></section>`;
  }
  function rentalDetailedSummary(summary){return typeof summary==='string'&&summary.startsWith('资料概况：')&&rentalStageMarkup(summary)?summary.slice(summary.indexOf('\n\n')+2):summary;}
  function startupProgress(){
    const summary=result?.summary||'',marker='创业研究进度：',at=summary.indexOf('\n\n');
    if(courseId!=='company-launch-plan'||!summary.startsWith(marker)||at<0||at>5000)return null;
    try{const value=JSON.parse(summary.slice(marker.length,at));if(!['exploring','researching','trying_delivery','deciding','planning','unassessed'].includes(value.phase))return null;return {phase:value.phase,status:value.status,calculationStatus:value.calculationStatus,evidenceStatus:value.decisionEvidence?.status,nextAction:typeof value.nextAction==='string'?value.nextAction.slice(0,1000):'',summary:summary.slice(at+2)};}catch{return null;}
  }
  function planResultMarkup(artifacts,html){
    const progress=startupProgress(),early=progress&&progress.phase!=='planning',actions={preview:'preview',read:'read',download:'download'},review=artifacts.find(item=>item.path===courseUI.reviewPath);
    const earlyPaths=['outputs/founder-profile.md','outputs/direction-map.md','outputs/opportunity-research.md','project/index.html'];
    const deliverables=early?courseUI.deliverables.filter(item=>earlyPaths.includes(item.path)).sort((a,b)=>earlyPaths.indexOf(a.path)-earlyPaths.indexOf(b.path)):courseUI.deliverables;
    const missing=early?[]:deliverables.filter(item=>!artifacts.some(file=>file.path===item.path));
    let primary=true;const links=deliverables.map(item=>{const artifact=artifacts.find(file=>file.path===item.path),action=actions[item.action];if(!artifact||!action)return '';const style=primary?'primary':'secondary';primary=false;return `<button type="button" class="button ${style}" data-harness-${action}="${esc(artifact.id)}">${esc(item.label)}</button>`;}).join('');
    const checks=(result.checks||[]).map(check=>`<li><strong>${esc(course.checkpoints.find(item=>item.id===check.id)?.title||check.id)}</strong><span class="badge neutral">${esc(({passed:'有通过记录',failed:'仍有问题',not_run:'待复核'})[check.status]||'待核对')}</span><p>${esc(check.detail||'')}</p><small>来源：${esc(({tool:'工具结果',learner:'本人报告',source:'资料判断'})[check.source]||'待确认')}</small></li>`).join('');
    const files=artifacts.map(item=>`<article><div><strong>${esc(item.path)}</strong><small>${Math.ceil((item.size||0)/1024)} KB · ${esc(item.sha256?.slice(0,12)||'')}</small></div><button type="button" class="button secondary small" data-harness-download="${esc(item.id)}">下载</button>${/\.html?$/i.test(item.path)?`<button type="button" class="button ghost small" data-harness-preview="${esc(item.id)}">预览方案</button>`:/\.(?:md|txt)$/i.test(item.path)?`<button type="button" class="button ghost small" data-harness-read="${esc(item.id)}">阅读</button>`:''}</article>`).join('');
    const phaseTitle=progress?({exploring:'认识条件与方向',researching:'比较候选的真实资料',trying_delivery:'尝试能否交付',deciding:'讨论方向取舍',planning:'整理执行方案',unassessed:'研究记录待恢复'})[progress.phase]:'';
    const calculation=progress?({not_requested_for_this_phase:'本阶段先研究方向',calculated_with_assumptions:'已按假设复算，仍需查证输入',incomplete:'部分输入未知，保留空缺',calculated:'已复算当前输入',not_run:'尚未测算'})[progress.calculationStatus]||'以客户端当前记录为准':'';
    const evidence=progress?.evidenceStatus==='materials_recorded'?'已关联研究材料，仍需导师核对内容与取舍':'研究依据仍有缺口，需要继续调查与比较';
    const progressMarkup=progress?`<section class="harness-rental-stage" data-harness-startup-progress aria-label="当前研究与下一步"><strong>${esc(phaseTitle)}</strong><p>${esc(evidence)}</p><p>${esc(calculation)}</p>${progress.nextAction?`<p><b>下一步：</b>${esc(progress.nextAction)}</p>`:''}<small>这是当前协作记录，算术正确、阶段产物和最终创业判断分别看。</small></section>`:'';
    const detail=progress?progress.summary:result.summary||'';
    return `<header class="harness-result-header"><div><span class="eyebrow">${cacheMatches()?'已完整缓存在此网页':'客户端已归档'}</span><h2>${esc(early?'方向研究':courseUI.resultTitle||'实战方案')} · 第 ${Number(result.revision)||1} 次记录 · ${early?'继续讨论':'待你核对'}</h2></div></header>${progressMarkup}<div class="harness-plan-delivery" data-harness-plan-delivery><strong>${esc(early?'看懂这些机会，再一起收窄方向':courseUI.resultLead||'查看方案，核对执行条件')}</strong><p>${esc(early?'画像、方向比较和调研会随对话补充；现在不用先定方向、做全财务或准备注册。':courseUI.resultHint||'已归档文件仍需核对依据与未完成项。')}</p><div class="harness-inline-actions">${links}${html?`<button type="button" class="button ghost" data-harness-export="${esc(html.id)}">${early?'下载当前研究网页':'下载完整方案网页'}</button>`:''}</div>${missing.length?`<p class="field-hint">尚未同步：${esc(missing.map(item=>item.label).join('、'))}。请在客户端继续完善后同步。</p>`:''}</div><details class="harness-rental-evidence"><summary>导师审查与未决事项</summary>${review?`<button type="button" class="button secondary small" data-harness-read="${esc(review.id)}">阅读导师审查</button>`:''}<div class="harness-result-summary answer-markdown">${window.AgentMarkdown?.render(detail)||esc(detail)}</div><ul class="harness-check-list">${checks}</ul><p class="field-hint">归档、工具检查和本人接收分别确认；缺少的验证仍须按方案执行。</p></details><details class="harness-rental-files"><summary>下载文件与记录 · ${artifacts.length} 个</summary><div class="harness-result-files">${files}</div></details>`;
  }
  function resultMarkup(){
    if(!result)return '<p class="field-hint">'+(album?'回忆册PDF、网页和核对笔记会在连接时同步。':rental?'租房对比、布置方案、购物清单与核对笔记会在连接时同步。':resale?'商品图文、价格依据与刊登回执会在连接时同步；是否刊登以闲鱼真实状态为准。':'作品与检查结果会在连接时同步。')+'关闭网页后客户端仍保留文件，下次连接可补同步。</p>';
    const artifacts=result.artifacts||[],pdf=album?artifacts.find(item=>item.path==='outputs/memory-album.pdf'):null,html=album||rental||resale||planDelivery?artifacts.find(item=>item.path==='project/index.html'):null,comparison=rental?artifacts.find(item=>item.path==='outputs/rental-comparison.md'):null;
    if(planDelivery)return planResultMarkup(artifacts,html);
    if(resale){
      const receipt=artifacts.find(item=>item.path==='outputs/publication-receipt.md'),draft=artifacts.find(item=>item.path==='outputs/listing-draft.md');
      return `<header class="harness-result-header"><div><span class="eyebrow">${cacheMatches()?'已完整缓存在此网页':'客户端已归档'}</span><h2>闲鱼刊登 · 第 ${Number(result.revision)||1} 次归档 · 待核对</h2></div></header><div class="harness-plan-delivery"><strong>先看商品图文，再核对真实刊登</strong><p>有草稿不代表已发布；实际商品链接、审核状态和核对结果见刊登回执。</p><div class="harness-inline-actions">${html?`<button class="button primary" data-harness-preview="${esc(html.id)}">查看商品图文预览</button><button class="button secondary" data-harness-export="${esc(html.id)}">下载完整图文网页</button>`:''}${receipt?`<button class="button secondary" data-harness-read="${esc(receipt.id)}">查看刊登回执</button>`:''}${draft?`<button class="button ghost" data-harness-read="${esc(draft.id)}">查看商品文案</button>`:''}</div></div><details class="harness-rental-evidence"><summary>价格依据与未完成项</summary><div class="answer-markdown">${window.AgentMarkdown?.render(result.summary||'')||esc(result.summary||'')}</div><ul>${(result.checks||[]).map(check=>`<li><strong>${esc(course.checkpoints.find(item=>item.id===check.id)?.title||check.id)}</strong><p>${esc(check.detail||'')}</p></li>`).join('')}</ul></details><details class="harness-rental-files"><summary>下载文件与记录 · ${artifacts.length} 个</summary><div class="harness-result-files">${artifacts.map(item=>`<article><div><strong>${esc(item.path)}</strong><small>${Math.ceil((item.size||0)/1024)} KB · ${esc(item.sha256?.slice(0,12)||'')}</small></div><button class="button secondary small" data-harness-download="${esc(item.id)}">下载</button></article>`).join('')}</div></details>`;
    }
    if(rental){
      const annotated=roomImageArtifact(),shopping=artifacts.find(item=>item.path==='outputs/furnishing-list.csv');
      const figure=annotated?`<figure class="harness-room-image" data-harness-room-image><img alt="当前实拍布置标记图" hidden><p class="field-hint" data-harness-room-image-status role="status">正在读取这次归档的标记图…</p><figcaption>在实拍上看布置位置；标号不代表已经购买或施工。</figcaption></figure>`:'';
      const primary=html||annotated||comparison?`<div class="harness-plan-delivery"><div><strong>先看房源，再看实拍上的布置</strong><p>对照照片、来源与待确认项继续比较；选房和实际入住仍由你确认。</p></div><div class="harness-inline-actions">${html?`<button type="button" class="button primary" data-harness-preview="${esc(html.id)}">查看房源图文对比</button>`:''}${annotated?`<button type="button" class="button secondary" data-harness-image="${esc(annotated.id)}">查看实拍布置标记</button>`:''}</div>${figure}<div class="harness-rental-resources">${comparison?`<button type="button" class="button ghost small" data-harness-read="${esc(comparison.id)}">阅读房源对比</button>`:''}${html?`<button type="button" class="button ghost small" data-harness-export="${esc(html.id)}">下载完整方案网页</button>`:''}${shopping?`<button type="button" class="button ghost small" data-harness-download="${esc(shopping.id)}">下载费用与购物清单</button>`:''}${html?'<span class="field-hint">完整网页合并本次图片，下方保留原始文件。</span>':''}</div></div>`:'';
      return `<header class="harness-result-header"><div><span class="eyebrow">${cacheMatches()?'已完整缓存在此网页':'客户端已归档'}</span><h2>租房与布置 · 第 ${Number(result.revision)||1} 次归档 · 待你核对</h2></div><span class="badge neutral">${artifacts.length} 个文件</span></header>${rentalStageMarkup(result.summary)}${primary}<details class="harness-rental-evidence"><summary>依据与未验证项</summary><div class="harness-result-summary answer-markdown">${window.AgentMarkdown?.render(rentalDetailedSummary(result.summary||''))||esc(rentalDetailedSummary(result.summary||''))}</div><ul class="harness-check-list">${(result.checks||[]).map(check=>`<li><strong>${esc(course.checkpoints.find(item=>item.id===check.id)?.title||check.id)}</strong><span class="badge neutral">${esc(({passed:'有通过记录',failed:'仍有问题',not_run:'尚未验证'})[check.status]||'待核对')}</span><p>${esc(check.detail||'')}</p><small>来源：${esc(({tool:'工具结果',learner:'本人报告',source:'源码判断'})[check.source]||'待确认')}</small></li>`).join('')}</ul><p class="field-hint">归档和缓存不会替代本人看房、尺寸核对或交付确认。</p></details><details class="harness-rental-files"><summary>下载文件与记录 · ${artifacts.length} 个</summary><div class="harness-result-files">${artifacts.map(item=>`<article><div><strong>${esc(item.path)}</strong><small>${Math.ceil((item.size||0)/1024)} KB · ${esc(item.sha256?.slice(0,12)||'')}</small></div><button type="button" class="button secondary small" data-harness-download="${esc(item.id)}">下载</button>${/\.html?$/i.test(item.path)?`<button type="button" class="button ghost small" data-harness-preview="${esc(item.id)}">预览方案</button>`:/\.(?:md|txt)$/i.test(item.path)?`<button type="button" class="button ghost small" data-harness-read="${esc(item.id)}">阅读</button>`:''}</article>`).join('')}</div></details>`;
    }
    const primary=pdf?`<div class="harness-album-delivery"><div><strong>把这版回忆留在手边</strong><p>PDF适合保存与分享，网页适合在手机上翻看。先核对人物、日期与实际效果，再按家人的意愿分享。</p></div><div class="harness-inline-actions"><button type="button" class="button primary" data-harness-download="${esc(pdf.id)}">下载回忆册PDF</button>${html?`<button type="button" class="button secondary" data-harness-preview="${esc(html.id)}">预览回忆册</button>`:''}</div></div>`:'';
    return `<header class="harness-result-header"><div><span class="eyebrow">${cacheMatches()?'已完整缓存在此网页':'客户端已归档'}</span><h2>${album?'回忆册 · ':rental?'租房与布置 · ':''}第 ${Number(result.revision)||1} 次归档 · 待你核对</h2></div><span class="badge neutral">${artifacts.length} 个文件</span></header>${primary}<div class="harness-result-summary answer-markdown">${window.AgentMarkdown?.render(result.summary||'')||esc(result.summary||'')}</div><div class="harness-result-files">${artifacts.map(item=>`<article><div><strong>${esc(item.path)}</strong><small>${Math.ceil((item.size||0)/1024)} KB · ${esc(item.sha256?.slice(0,12)||'')}</small></div><button type="button" class="button secondary small" data-harness-download="${esc(item.id)}">${album&&/\.pdf$/i.test(item.path)?'下载PDF':'下载'}</button>${/\.html?$/i.test(item.path)?`<button type="button" class="button ghost small" data-harness-preview="${esc(item.id)}">${album?'预览回忆册':rental?'预览方案':'预览网站'}</button>`:/\.(?:md|txt)$/i.test(item.path)?`<button type="button" class="button ghost small" data-harness-read="${esc(item.id)}">阅读</button>`:''}</article>`).join('')}</div><details class="harness-checks"><summary>查看检查与未验证项</summary><ul>${(result.checks||[]).map(check=>`<li><span class="badge neutral">${esc(({passed:'有通过记录',failed:'仍有问题',not_run:'尚未验证'})[check.status]||'待核对')}</span><strong>${esc(course.checkpoints.find(item=>item.id===check.id)?.title||check.id)}</strong><p>${esc(check.detail||'')}</p><small>来源：${esc(({tool:'工具结果',learner:'本人报告',source:'源码判断'})[check.source]||'待确认')}</small></li>`).join('')}</ul></details><p class="field-hint">缓存用于继续查看和下载，不会自动计入课程掌握或本人交付确认。</p>`;
  }
  function renderStatus(){if(!active())return;const status=main.querySelector('[data-harness-status]');if(status)status.innerHTML=statusMarkup();const results=main.querySelector('[data-harness-results]'),version=(selectedBridge||'')+':'+(run?.id||'')+':'+(result?.id||'none')+':'+cacheMatches();if(results&&results.dataset.resultVersion!==version){results.innerHTML=resultMarkup();results.dataset.resultVersion=version;}const update=main.querySelector('[data-harness-plugin-update]');if(update)update.innerHTML=pluginUpdateMarkup();for(const node of main.querySelectorAll('[data-harness-error]'))node.textContent=error;for(const node of main.querySelectorAll('[data-harness-cache-notice]'))node.textContent=cacheNotice;const connection=main.querySelector('[data-harness-connection]');if(connection)connection.textContent=connected?'已连接本机客户端':connecting?'正在连接本机客户端…':'尚未连接本机客户端';for(const button of main.querySelectorAll('[data-harness-action="connect"]'))button.disabled=connecting||busy||!!updateApplyPromise||!!updateRestartPromise||updateRunning();const start=main.querySelector('[data-harness-action="start"]');if(start)start.disabled=busy||albumDraft.busy||!config()||!!updateApplyPromise||!!updateRestartPromise||updateRunning();for(const field of main.querySelectorAll('#harness-goal,[data-harness-photo-caption]'))field.disabled=busy;mountRoomImage();}
  function draw(){if(!active())return;const model=config(),hasMaterials=website&&getWebMaterials(course.id).length>0,history=historyEntries();
    main.innerHTML=`<div class="harness-practice${clientContext?' harness-rental-practice':''}"><header class="harness-course-heading"><a class="button secondary" href="#/workshop">${icon('arrow')} 返回实战工坊</a><div>${clientContext?`<div class="harness-client-context"><span class="harness-client-badge">客户端实战</span><span>DeepSeek Harness</span><span class="harness-client-level">${esc(course.level)}</span></div>`:`<span class="eyebrow">DeepSeek Harness · 本机实战 · ${esc(course.level)}</span>`}<h1>${esc(course.title)}</h1><p>${esc(course.summary)}</p>${clientContext?'<p class="harness-client-role">网页准备目标、查看成果；带教对话和浏览器操作在 DeepSeek Harness 客户端完成。</p>':''}</div></header><div class="harness-course-milestones">${course.milestones.map((item,index)=>`<article><span>${index+1}</span><div><h3>${esc(item.title)}</h3><p>${esc(item.hint)}</p></div></article>`).join('')}</div><div class="harness-practice-grid"><section class="surface-card harness-start-panel"><h2>${esc(courseUI.startTitle||(rental?'准备这次租房实战':resale?'准备这件闲置物品':'接着你的目标，在本机做成作品'))}</h2>${photoInput&&albumDraftKey!=='new'?`<button type="button" class="button ghost small" data-harness-action="new-album" ${busy?'disabled':''}>${albumDrafts.get('new')?.photos.length||albumDrafts.get('new')?.goal?(album?'继续未提交回忆册':resale?'继续未提交的物品':'继续未提交的租房目标'):(album?'新建另一本回忆册':resale?'准备另一件物品':'准备另一处租房目标')}</button>`:''}<div class="harness-local-connection"><strong data-harness-connection>${connected?'已连接本机客户端':connecting?'正在连接本机客户端…':'尚未连接本机客户端'}</strong><p>先打开 DeepSeek Harness，再点击连接。浏览器若询问本地网络访问，请允许。</p><button type="button" class="button secondary" data-harness-action="connect" ${connecting||busy||updateApplyPromise||updateRestartPromise||updateRunning()?'disabled':''}>${connecting?'正在连接…':'连接本机客户端'}</button> <button type="button" class="button ghost" data-harness-action="open-client">打开客户端</button><div class="harness-plugin-update" data-harness-plugin-update role="status">${pluginUpdateMarkup()}</div><details class="harness-first-install"><summary>第一次使用？安装客户端与学院插件</summary><p>先安装匹配的官方 DeepSeek Harness 0.3.0-rc.4，再下载本站学院离线插件。当前推荐Mac Apple Silicon，新版验证范围见下载页。</p><a class="button secondary small" href="/downloads/" data-harness-install-link>查看下载与安装步骤</a><p>首次打开若停在欢迎页，选择 Add API Key → Set up later 进入主界面，不用再填Key。装好后回到这里开始。</p></details></div><label for="harness-goal">${esc(courseUI.goalLabel||(album?'想把哪段回忆做成册子、给谁看？':rental?'想在哪里租房，最在意哪些条件？':resale?'想出售什么物品，使用情况怎样？':'这次网站想做给谁看？'))}</label><textarea id="harness-goal" ${busy?'disabled':''} class="form-textarea" rows="4" maxlength="1200" placeholder="${esc(course.goalPlaceholder||(album?'例如：把周末与外婆做饭的照片整理给家人看，人物和日期一起慢慢核对。':rental?'例如：想找通勤方便的整租，预算和入住日期再一起核清，选定后低成本布置卧室。':'例如：给朋友看我的阅读与日常，只放我确认能公开的内容。'))}">${esc(goal)}</textarea>${photoInput?photosMarkup():''}${hasMaterials?`<label class="harness-material-choice"><input type="checkbox" data-harness-carry ${carry?'checked':''}>带入网页实战已有的网站文件与项目笔记</label>`:''}<div class="harness-model-state"><strong>${model?'使用网页已有模型：'+esc(model.model):'先在网页连接模型'}</strong><p>只为本次实战加密授权，不用在客户端再填写Key。模型费用以服务商账单为准。</p>${album?'<p class="field-hint">照片和PDF检查需要图片输入；当前模型须支持图片输入；能力以实际模型响应为准。</p>':rental?'<p class="field-hint">查看房间照片需要图片输入。需要登录或验证码时请在本课可见浏览器协助，完成后由AI继续。</p>':resale?'<p class="field-hint">实拍检查需要图片输入；当前已验证模型为 gpt-6-luna。扫码登录在本课弹出的浏览器窗口完成。</p>':planDelivery?'<p class="field-hint">需要登录或验证码时，在本课弹出的浏览器窗口协助，完成后由AI继续收集与核查。</p>':''}${modelsMarkup()}</div><p class="harness-start-authorization">${resale||planDelivery?esc(course.startAuthorization):`点击开始会把本次目标、你选择带入的资料，以及加密模型授权交给已连接的本机客户端。${album?'选中的照片与本课资料会按需发送到你配置的模型。请只选愿意用于本次整理的照片，分享范围可以继续与导师商量。':rental?'选中的照片会按需发送到你配置的模型。导师会逐步核清租房与布置条件。咨询发送前会说明具体对象和内容，由你明确允许；看房、签约和购买由你本人决定和完成。需要登录或验证码时，在本课弹出的同一浏览器窗口协助，回到对话后由AI接着查找；无需默认自己找链接再贴回。':'公开发布按你当次的选择推进。'}`}</p><button type="button" class="button primary harness-start" data-harness-action="start" ${busy||albumDraft.busy||!model||updateApplyPromise||updateRestartPromise||updateRunning()?'disabled':''}>${busy?'正在准备…':previousStartup()?(previousStartupCanCarry()?'用新版继续，带入已存文字记录':'用新版继续，保留旧记录'):liveRun()&&run.courseVersion===course.version&&run.goal===goal?'打开或继续当前实战':connected?'在已连接客户端开始':'在DeepSeek Harness开始'}</button><p class="harness-error" role="alert" data-harness-error>${esc(error)}</p><p class="field-hint">收到客户端真实确认才表示已启动。网页关闭或断开后，作品仍保留在客户端。</p></section><section class="surface-card harness-progress-panel"><div class="harness-panel-toolbar">${clientContext?'<h2>客户端进度与成果</h2>':''}<button type="button" class="button ghost small" data-harness-action="refresh" ${!connected?'disabled':''}>同步最新状态与成果</button></div><div data-harness-status>${statusMarkup()}</div><p class="harness-cache-notice" data-harness-cache-notice role="status">${esc(cacheNotice)}</p><div data-harness-results>${resultMarkup()}</div></section></div><details class="harness-history surface-card"><summary>本机实战记录 · ${history.length} 次</summary><div>${history.map(item=>`<button type="button" data-harness-run="${esc(item.run.id)}" data-harness-bridge="${esc(item.bridgeId)}"><strong>${esc(item.run.goal.slice(0,60)||course.title)}</strong><span>${item.syncedAt?'最近同步 '+esc(localTime(item.syncedAt)):'客户端记录 · 尚未缓存'}</span></button>`).join('')||'<p>尚无已同步记录。</p>'}</div></details></div>`;mountRoomImage();
  }
  function albumPreviewHTML(source){
    // Template contents stay inert while removing every resource/navigation
    // entry point. Only this cleaned document is passed to DOMParser.
    const holder=document.createElement('template');holder.innerHTML=source;
    for(const node of holder.content.querySelectorAll('script,base,meta,link,iframe,frame,frameset,object,embed,applet,portal,fencedframe,template'))node.remove();
    const urls=/^(?:src|href|xlink:href|srcset|imagesrcset|action|formaction|poster|data|codebase|archive|background|ping|profile|manifest|cite|longdesc|srcdoc|target|formtarget|download)$/i;
    for(const node of holder.content.querySelectorAll('*'))for(const attr of [...node.attributes]){
      if(/^on/i.test(attr.name)){node.removeAttribute(attr.name);continue;}
      if(!urls.test(attr.name))continue;
      const image=node.localName==='img'&&attr.name==='src'&&/^data:image\/(?:jpeg|png|webp|gif);base64,[a-z0-9+/=\s]+$/i.test(attr.value.trim());
      const fragment=/^(?:href|xlink:href)$/i.test(attr.name)&&/^#[^\s]*$/.test(attr.value);
      if(!image&&!fragment)node.removeAttribute(attr.name);
    }
    const parsed=new DOMParser().parseFromString('<!doctype html><html><head></head><body>'+holder.innerHTML+'</body></html>','text/html');
    for(const name of ['html','body']){
      const opening=source.match(new RegExp('<'+name+'\\b(?:[^\"\'<>]|\"[^\"]*\"|\'[^\']*\')*>','i'));if(!opening)continue;
      const rootHolder=document.createElement('template');rootHolder.innerHTML=opening[0].replace(new RegExp('^<'+name,'i'),'<div')+'</div>';
      const target=name==='html'?parsed.documentElement:parsed.body;
      for(const attr of [...(rootHolder.content.firstElementChild?.attributes||[])])if(/^(?:lang|dir|class|id|style|data-[\w-]+|aria-[\w-]+)$/.test(attr.name))target.setAttribute(attr.name,attr.value);
    }
    const policy="default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src data:; media-src 'none'; font-src 'none'; connect-src 'none'; frame-src 'none'; child-src 'none'; worker-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; navigate-to 'none'";
    const charset=parsed.createElement('meta');charset.setAttribute('charset','utf-8');
    const csp=parsed.createElement('meta');csp.setAttribute('http-equiv','Content-Security-Policy');csp.setAttribute('content',policy);
    const viewport=parsed.createElement('meta');viewport.setAttribute('name','viewport');viewport.setAttribute('content','width=device-width, initial-scale=1');parsed.head.prepend(charset,csp,viewport);
    return '<!doctype html>'+parsed.documentElement.outerHTML;
  }
  async function rentalHTMLWithImages(artifact){
    const targetRun=run,targetResult=result,targetBridge=selectedBridge,owner=albumDraft,revision=albumEditRevision,renderGeneration=generation;
    const current=()=>!disposed&&active()&&generation===renderGeneration&&albumEditRevision===revision&&albumDraft===owner&&run?.id===targetRun?.id&&result?.id===targetResult?.id&&selectedBridge===targetBridge;
    try{
      const bytes=await artifactBytes(artifact,targetRun);if(!current())return null;const maxBytes=8*1024*1024,source=new TextDecoder().decode(bytes),holder=document.createElement('template');if(bytes.byteLength>maxBytes)throw Error('完整方案网页合并图片后超过8MiB。原始文件仍可在下方下载，请让导师压缩图片后重新归档。');holder.innerHTML=source;
      const manifest=new Map((targetResult?.artifacts||[]).map(file=>[file.path,file])),embedded=new Map();let projected=bytes.byteLength,changed=false;
      for(const candidate of holder.content.querySelectorAll('img[srcset],img[imagesrcset],picture source[srcset],picture source[imagesrcset]'))for(const name of ['srcset','imagesrcset'])if(candidate.hasAttribute(name)){candidate.removeAttribute(name);changed=true;}
      for(const image of holder.content.querySelectorAll('img[src]')){
        const reference=image.getAttribute('src').trim();if(/^data:image\/(?:jpeg|png|webp|gif);base64,[a-z0-9+/=\s]+$/i.test(reference))continue;
        if(!reference||/^(?:[a-z][a-z0-9+.-]*:|\/)|[\\%?#\u0000-\u001f]/i.test(reference))throw Error('方案图片不是本次归档中的相对图片，无法合并。请让导师修正图片引用后重新归档。');
        const parts=artifact.path.split('/').slice(0,-1);for(const part of reference.split('/')){if(!part||part==='.')continue;if(part==='..'){if(!parts.length)throw Error('方案图片路径超出本次归档范围，未读取其它文件。');parts.pop();}else parts.push(part);}
        const path=parts.join('/'),file=manifest.get(path);if(!file||!['image/jpeg','image/png','image/webp','image/gif'].includes(file.mime))throw Error('方案引用的图片未完整归档，无法合并。请让导师补齐本次图片后重新归档。');
        projected+='data:'.length+file.mime.length+';base64,'.length+Math.ceil(file.size/3)*4-new TextEncoder().encode(reference).byteLength;if(projected>maxBytes)throw Error('完整方案网页合并图片后超过8MiB。原始文件仍可在下方下载，请让导师压缩图片后重新归档。');
        if(!embedded.has(path)){const data=new Uint8Array(await artifactBytes(file,targetRun));if(!current())return null;const chunks=[];for(let offset=0;offset<data.length;offset+=32768)chunks.push(String.fromCharCode(...data.subarray(offset,offset+32768)));embedded.set(path,'data:'+file.mime+';base64,'+btoa(chunks.join('')));}
        image.setAttribute('src',embedded.get(path));image.removeAttribute('srcset');changed=true;
      }
      if(!current())return null;let html=source;
      if(changed){
        const head=document.createElement('template'),body=document.createElement('template');for(const node of [...holder.content.childNodes])(/^(?:BASE|LINK|META|TITLE|STYLE)$/.test(node.nodeName)?head.content:body.content).appendChild(node);
        const opening=name=>source.match(new RegExp('<'+name+'\\b(?:[^\"\'<>]|\"[^\"]*\"|\'[^\']*\')*>','i'))?.[0]||'<'+name+'>';
        html='<!doctype html>'+opening('html')+opening('head')+'<meta charset="utf-8">'+head.innerHTML+'</head>'+opening('body')+body.innerHTML+'</body></html>';
      }
      if(new TextEncoder().encode(html).byteLength>maxBytes)throw Error('完整方案网页合并图片后超过8MiB。原始文件仍可在下方下载，请让导师压缩图片后重新归档。');return {html,current};
    }catch(failure){if(!current())return null;throw failure;}
  }
  async function preview(id){const artifact=result?.artifacts.find(item=>item.id===id);if(!artifact)return;
    if(album||rental||resale||planDelivery){let source;if((rental||resale||planDelivery)&&artifact.path==='project/index.html'){const complete=await rentalHTMLWithImages(artifact);if(!complete||!complete.current())return;source=complete.html;}else{const bytes=await artifactBytes(artifact);if(bytes.byteLength>8*1024*1024)throw Error((album?'这份回忆册':'这份方案')+'超过8MiB预览范围，可下载后打开。');source=new TextDecoder().decode(bytes);}const html=albumPreviewHTML(source);openDialog(courseUI.previewTitle||(album?'家庭回忆册预览':resale?'闲鱼刊登图文预览':'租房与布置方案预览'),'<p class="field-hint">这里用于阅读核对；完整网页可下载后打开。</p><iframe class="harness-result-preview" title="'+(courseUI.previewTitle||(album?'家庭回忆册预览':resale?'闲鱼刊登图文预览':'租房与布置方案预览'))+'" sandbox="" referrerpolicy="no-referrer"></iframe>','<button class="button secondary" data-action="close-dialog">关闭</button>');document.querySelector('.harness-result-preview').srcdoc=html;return;}
    const P=window.AcademyWorkshopProject;if(!P)return;let project=P.create('personal-site');for(const item of result.artifacts.filter(item=>/\.(?:html?|css|js|json|svg|txt)$/i.test(item.path)&&item.size<=128*1024)){const bytes=await artifactBytes(item);project=P.upsert(project,{id:item.id,kind:'file',title:item.path,path:item.path,content:new TextDecoder().decode(bytes)});}const html=P.previewHTML(project,id);if(!html)throw Error('这份网站超出网页预览范围，可下载后在客户端查看。');openDialog('本机网站成果预览','<p class="field-hint">这是归档文件的隔离预览，不能代替正式网址或实际网络验收。</p><iframe class="harness-result-preview" title="本机网站成果预览" sandbox="allow-scripts" referrerpolicy="no-referrer"></iframe>','<button class="button secondary" data-action="close-dialog">关闭</button>');document.querySelector('.harness-result-preview').srcdoc=html;}
  async function download(id){const artifact=result?.artifacts.find(item=>item.id===id);if(!artifact)return;const bytes=await artifactBytes(artifact),url=URL.createObjectURL(new Blob([bytes],{type:artifact.mime})),anchor=document.createElement('a');anchor.href=url;anchor.download=artifact.path.split('/').pop();anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  async function downloadRentalPage(id){const artifact=result?.artifacts.find(item=>item.id===id&&item.path==='project/index.html');if(!(rental||resale||planDelivery)||!artifact)return;const complete=await rentalHTMLWithImages(artifact);if(!complete||!complete.current())return;const url=URL.createObjectURL(new Blob([complete.html],{type:'text/html;charset=utf-8'})),anchor=document.createElement('a');anchor.href=url;anchor.download=planDelivery?'business-plan.html':'index-with-images.html';anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('已下载包含本次图片的方案副本，原始文件仍保留。');}
  async function read(id){const artifact=result?.artifacts.find(item=>item.id===id);if(!artifact)return;const text=new TextDecoder().decode(await artifactBytes(artifact));openDialog(artifact.path,'<div class="answer-markdown">'+(window.AgentMarkdown?.render(text)||esc(text))+'</div>','<button class="button secondary" data-action="close-dialog">关闭</button>');}
  const input=event=>{if(!active()||busy)return;if(event.target.id==='harness-goal'){if(photoInput)albumEditRevision++;goal=event.target.value;if(photoInput)albumDraft.goal=goal;preparedStart=null;}if(event.target.matches('[data-harness-photo-caption]')){albumEditRevision++;const photo=albumDraft.photos.find(item=>item.id===event.target.dataset.harnessPhotoCaption);if(photo){photo.caption=event.target.value;preparedStart=null;albumDraft.changed=true;}}},change=event=>{if(!active())return;if(event.target.matches('[data-harness-carry]')){carry=event.target.checked;preparedStart=null;}if(event.target.matches('[data-harness-photos]')){albumEditRevision++;const files=Array.from(event.target.files||[]);event.target.value='';addPhotos(files).catch(failure=>{error=safeMessage(failure);renderStatus();});}};
  const click=async event=>{const node=event.target.closest('[data-harness-action],[data-harness-run],[data-harness-preview],[data-harness-download],[data-harness-read],[data-harness-photo-action],[data-harness-image],[data-harness-export]');if(!node||node.disabled||!active())return;event.preventDefault();try{
    if(node.dataset.harnessPhotoAction){if(albumDraft.busy||busy)return;albumEditRevision++;const position=albumDraft.photos.findIndex(item=>item.id===node.dataset.photoId);if(position<0)return;const action=node.dataset.harnessPhotoAction;if(action==='remove')albumDraft.photos.splice(position,1);else{const destination=action==='up'?position-1:position+1;if(destination<0||destination>=albumDraft.photos.length)return;[albumDraft.photos[position],albumDraft.photos[destination]]=[albumDraft.photos[destination],albumDraft.photos[position]];}preparedStart=null;albumDraft.changed=true;draw();return;}
    if(node.dataset.harnessRun){if(busy)return;const selection=++albumEditRevision;const entry=cached.find(item=>item.run.id===node.dataset.harnessRun&&item.bridgeId===node.dataset.harnessBridge);const loaded=await loadSaved(entry,true);if(photoInput&&selection!==albumEditRevision)return;if(loaded){if(!photoInput)goal=run.goal||'';draw();if(liveRun())await refresh(true);}else if(connected&&node.dataset.harnessBridge===bridgeId){const current=runs.find(item=>item.id===node.dataset.harnessRun);if(current){run=current;result=null;requestedRunId=current.id;selectedBridge=bridgeId;if(photoInput)activateAlbumDraft(current.id,current.goal||'');else goal=current.goal||'';await refresh(true);}}return;}
    if(node.dataset.harnessExport){await downloadRentalPage(node.dataset.harnessExport);return;}if(node.dataset.harnessImage){await viewRoomImage(node.dataset.harnessImage);return;}if(node.dataset.harnessPreview){await preview(node.dataset.harnessPreview);return;}if(node.dataset.harnessDownload){await download(node.dataset.harnessDownload);return;}if(node.dataset.harnessRead){await read(node.dataset.harnessRead);return;}
    const action=node.dataset.harnessAction;if(action==='new-album'){if(busy)return;albumEditRevision++;activateAlbumDraft('new');run=null;result=null;requestedRunId='';error='';draw();return;}if(action==='connect'){await connect();return;}if(action==='check-update'){await checkPluginUpdate();return;}if(action==='apply-update'){await applyPluginUpdate();return;}if(action==='restart-update'){await restartPluginUpdate();return;}if(action==='model'){openModelSettings();return;}if(action==='open-client'){wakeClient();return;}if(action==='start'){await start();return;}if(action==='renew'){await renew();return;}if(action==='refresh'){await refresh(true);return;}if(action==='cancel'&&liveRun()){const data=await request('runs/'+encodeURIComponent(run.id)+'/cancel',{method:'POST',body:{}});run=data.run;await synchronize();renderStatus();}
  }catch(failure){error=safeMessage(failure);renderStatus();toast(error);}};
  main.addEventListener('input',input);main.addEventListener('change',change);main.addEventListener('click',click);
  const modelChanged=()=>{preparedStart=null;modelChoicesChanged=true;if(!config()&&liveRun()&&!['cancelled','cancel_requested'].includes(run.status))request('runs/'+run.id+'/cancel',{method:'POST',body:{}}).then(data=>{run=data.run;renderStatus();}).catch(failure=>{error=safeMessage(failure);renderStatus();});if(active())draw();};
  const hashChanged=()=>{if(!active()){clearTimeout(pollTimer);stopUpdatePolling();clearRoomImage();}};window.addEventListener('academy-model-config-changed',modelChanged);window.addEventListener('hashchange',hashChanged);
  function render(){if(!course)return;disposed=false;requestedRunId=location.hash.split('/')[3]||'';const current=++generation;draw();cachedEntries().then(async entries=>{if(current!==generation||!active())return;cached=entries.filter(item=>item.run.courseId===course.id);if((!liveRun()||requestedRunId&&run?.id!==requestedRunId)&&!keepNewAlbumDraft()){const entry=cached.find(item=>item.run.id===requestedRunId)||(!requestedRunId?cached[0]:null);if(entry)await loadSaved(entry);}if(current!==generation||!active())return;draw();if(connected){await refresh().catch(()=>{});startPolling();}}).catch(()=>{});}
  function directoryCard(){return `<section class="surface-card harness-directory-card"><div><span class="badge neutral">${clientContext?'客户端实战 · DeepSeek Harness':'本机客户端实战'}</span><h2>${esc(course.title)}</h2><p>${album?'选择家人照片，边聊边做成能在手机翻看的回忆册，保存PDF与网页。':clientContext?esc(course.summary)+' 带教对话和浏览器操作在 DeepSeek Harness 客户端完成。':'沿用网页模型，在本机继续带教和执行；成果同步后可在网页离线查看。'}</p></div><a class="button secondary" href="${route}">了解并准备实战 ${icon('arrow')}</a></section>`;}
  function settingsCard(){return `<section class="settings-section surface-card"><h2>DeepSeek Harness本机实战</h2><p>网页配置一次模型，按需连接本机客户端。学习记录和模型配置留在原站点。</p><p><a href="${esc(pluginUpdateURL())}" target="_blank" rel="noopener noreferrer" data-harness-update-link>已安装：下载更新（无需连接）</a> · <a href="/downloads/" data-harness-install-link>首次安装</a></p><p>客户端目录和本课网页成果缓存不包含在现有学习备份中；请另外下载所需文件。</p><a class="button secondary" href="${route}">连接与查看本机成果</a></section>`;}
  function attachResults(){const host=main.querySelector('.results-archive')||main,marker=document.createElement('section');marker.className='surface-card harness-archive-card';marker.dataset.harnessArchive='';host.appendChild(marker);cachedEntries().then(entries=>{if(!marker.isConnected||location.hash!=='#/artifacts')return;const items=entries.filter(item=>item.run.courseId===course.id&&item.result);if(!items.length){marker.remove();return;}marker.innerHTML='<h2>已同步的本机实战成果</h2>'+items.map(item=>`<a href="${route}/${esc(item.run.id)}"><strong>${esc(item.run.goal.slice(0,60)||course.title)}</strong><span>本机缓存 · ${esc(localTime(item.syncedAt))}</span></a>`).join('');}).catch(()=>marker.remove());}
  function dispose(){disposed=true;generation++;clearTimeout(pollTimer);stopUpdatePolling();updaterCredential=null;clearRoomImage();disconnect();}
  return {render,dispose,pause:()=>{clearTimeout(pollTimer);stopUpdatePolling();clearRoomImage();},directoryCard,settingsCard,attachResults,route};
}
window.createHarnessPracticeUI=function(ctx){
  const courses=window.AcademyHarnessCourses?.listCourses()||[],instances=new Map();
  function get(id){if(!courses.some(course=>course.id===id))return null;if(!instances.has(id))instances.set(id,createHarnessCourseUI(ctx,id));return instances.get(id);}
  const routes=courses.map(course=>'#/workshop/'+course.id),fallback='personal-site-delivery';
  function render(id){id ||=location.hash.split('/')[2]||fallback;for(const [other,ui]of instances)if(other!==id)ui.pause?.();get(id)?.render();}
  function attachResults(){const store=window.AcademyHarnessStore?.createStore(),host=ctx.main.querySelector('.results-archive')||ctx.main,marker=document.createElement('section');marker.className='surface-card harness-archive-card';marker.dataset.harnessArchive='';host.appendChild(marker);Promise.resolve(store?.list()||[]).then(entries=>{if(!marker.isConnected||location.hash!=='#/artifacts')return;const items=entries.filter(item=>item.result&&courses.some(course=>course.id===item.run.courseId));if(!items.length){marker.remove();return;}marker.innerHTML='<h2>已同步的本机实战成果</h2>'+items.map(item=>{const course=courses.find(course=>course.id===item.run.courseId);return `<a href="#/workshop/${ctx.esc(course.id)}/${ctx.esc(item.run.id)}"><strong>${ctx.esc(course.title)}</strong><span>${ctx.esc(item.run.goal.slice(0,60))} · 本机缓存</span></a>`;}).join('');}).catch(()=>marker.remove()).finally(()=>store?.close());}
  return {render,handles:id=>courses.some(course=>course.id===id),routes,route:'#/workshop/'+fallback,directoryCard:()=>courses.map(course=>get(course.id).directoryCard()).join(''),settingsCard:()=>get(fallback)?.settingsCard()||'',attachResults,dispose:()=>{for(const ui of instances.values())ui.dispose();}};
};
