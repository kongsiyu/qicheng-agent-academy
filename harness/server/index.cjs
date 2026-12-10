'use strict';

const http=require('node:http');
const crypto=require('node:crypto');
const fs=require('node:fs');
const fsp=require('node:fs/promises');
const path=require('node:path');
const V=require('./validation.cjs');
const {createStore,inside}=require('./store.cjs');
const PREFIX='/academy/v1',UPDATE_PREFIX='/academy/update/v1',UPDATE_PROTOCOL='qicheng-academy-update/1',LEGACY_COOKIE='academy_learner',COOKIE_MAX_AGE=365*24*60*60;
const token=()=>crypto.randomBytes(32).toString('base64url');
const id=()=>crypto.randomUUID();
const clone=value=>structuredClone(value);
const omit=(value,...keys)=>Object.fromEntries(Object.entries(value).filter(([key])=>!keys.includes(key)));
const stamp=now=>new Date(now).toISOString();
const constantEqual=(a,b)=>{if(typeof a!=='string'||typeof b!=='string')return false;const left=Buffer.from(a),right=Buffer.from(b);return left.length===right.length&&crypto.timingSafeEqual(left,right);};

function createServer(options={}){
  if(options.secureCookies!==undefined&&typeof options.secureCookies!=='boolean')throw new Error('secureCookies 必须是明确布尔选项。');
  const localMode=options.localBridge!==undefined,bridgeTokenMs=options.bridgeTokenMs??15*60000;
  const updateService=options.updateService;
  if(updateService!==undefined&&(!updateService||['bootstrap','status','check','apply'].some(method=>typeof updateService[method]!=='function')||updateService.blocksCourseRequests!==undefined&&typeof updateService.blocksCourseRequests!=='function'))throw new Error('本机更新服务必须提供完整的更新接口。');
  const versions={};for(const key of ['pluginVersion','harnessVersion'])if(options[key]!==undefined){if(typeof options[key]!=='string'||options[key].length>100||!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(options[key]))throw new Error('插件或Harness版本元数据无效。');versions[key]=options[key];}
  if(options.modelConfigVersion!==undefined){if(options.modelConfigVersion!==3)throw new Error('模型配置能力版本无效。');versions.modelConfigVersion=3;}
  let localDevice;
  if(localMode){
    V.fields(options.localBridge,['deviceId','deviceToken','publicKeyJwk','fingerprint','name']);
    const input=options.localBridge;V.identifier(input.deviceId);V.text(input.name,120,1);
    if(typeof input.deviceToken!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(input.deviceToken))throw new Error('本机设备凭据必须是32字节随机令牌。');
    if(!Number.isSafeInteger(bridgeTokenMs)||bridgeTokenMs<100||bridgeTokenMs>60*60000)throw new Error('本机网页令牌有效期无效。');
    localDevice={id:input.deviceId,name:input.name,publicKeyJwk:V.publicKey(input.publicKeyJwk,input.fingerprint),fingerprint:input.fingerprint,tokenHash:V.hash(input.deviceToken)};
  }
  const repoRoot=path.resolve(__dirname,'../..'),staticRoot=options.staticRoot?fs.realpathSync(options.staticRoot):null;
  const requestedData=path.resolve(options.dataDir||'');if(inside(repoRoot,requestedData))throw new Error('数据目录必须在课程仓库之外。');
  const store=createStore(options.dataDir,staticRoot||repoRoot),now=options.now||Date.now;
  if(inside(fs.realpathSync(repoRoot),store.directory))throw new Error('数据目录不能通过符号链接进入课程仓库。');
  if(localMode&&store.state.mode!==undefined&&store.state.mode!=='local'||!localMode&&store.state.mode==='local')throw new Error('本机与远程试点必须使用不同数据目录，原记录保持不变。');
  if(localMode&&store.state.mode!=='local'&&['learners','pairings','devices','runs','requests'].some(key=>Object.keys(store.state[key]).length))throw new Error('本机直连不能覆盖已有远程学习空间，请选择新的数据目录。');
  const savedBridge=localMode&&store.state.localBridge;
  if(localMode&&store.state.mode==='local'&&(!savedBridge||typeof savedBridge.bridgeId!=='string'||typeof savedBridge.ownerId!=='string'||savedBridge.deviceId!==localDevice.id||savedBridge.fingerprint!==localDevice.fingerprint))throw new Error('本机桥身份与已有数据不一致，不能替换设备或学习空间。');
  if(savedBridge){const saved=store.state.devices[localDevice.id];if(!saved||saved.ownerId!==savedBridge.ownerId||saved.status!=='confirmed'||saved.tokenHash!==localDevice.tokenHash||V.digest(saved.publicKeyJwk)!==V.digest(localDevice.publicKeyJwk)||!store.state.learners[savedBridge.ownerId])throw new Error('本机设备凭据与持久身份不一致，原数据保持不变。');}
  const bridgeIdentity=localMode?(savedBridge||{bridgeId:id(),ownerId:'local-'+id(),deviceId:localDevice.id,fingerprint:localDevice.fingerprint}):null;
  if(store.state.cookieName!==undefined&&!/^academy_learner_[a-f0-9]{16}$/.test(store.state.cookieName))throw new Error('匿名学习空间标识损坏，原状态已保留。');
  const cookieName=store.state.cookieName||'academy_learner_'+crypto.randomBytes(8).toString('hex');
  const leaseMs=options.leaseMs??60000,pairingMs=options.pairingMs??5*60000;
  if(!Number.isSafeInteger(leaseMs)||leaseMs<100||leaseMs>5*60000||!Number.isSafeInteger(pairingMs)||pairingMs<100||pairingMs>15*60000)throw new Error('租约或配对有效期无效。');
  const courseIds=options.courseIds||(typeof options.listCourses==='function'?options.listCourses().map(value=>value.id):options.getCourse?['personal-site-delivery']:require('../../harness-course.js').listCourses().map(value=>value.id));
  const getCourse=options.getCourse||(courseId=>require('../../harness-course.js').getCourse(courseId));
  const configured=(options.origins||[]).map(origin=>{let url;try{url=new URL(origin);}catch{throw new Error('前端来源必须是完整精确 Origin。');}if(!['http:','https:'].includes(url.protocol)||url.origin!==origin)throw new Error('前端来源不能使用路径、通配符或凭据。');return origin;});
  if(localMode&&!configured.length)throw new Error('本机直连必须明确配置允许连接的网页来源。');
  const ready=localMode&&!savedBridge?store.serial(async()=>{const next=clone(store.state);next.mode='local';next.localBridge=bridgeIdentity;next.learners[bridgeIdentity.ownerId]={id:bridgeIdentity.ownerId,csrfToken:token(),createdAt:stamp(now())};next.devices[localDevice.id]={...localDevice,ownerId:bridgeIdentity.ownerId,status:'confirmed',createdAt:stamp(now()),lastSeenAt:stamp(now())};await store.save(next);}):Promise.resolve();
  // Expose initialization through coordinator.ready and await it in every HTTP
  // request; a failed disk write never becomes a successful local bootstrap.
  ready.catch(()=>{});
  const pairAttempts=new Map(),bridgeTokens=new Map(),updateTokens=new Map();let server;
  function allowedOrigins(){const values=[...configured],address=server.address();if(!localMode&&address&&typeof address==='object'){const host=address.address.includes(':')?'['+address.address+']':address.address;values.push('http://'+host+':'+address.port);}return values;}
  function localHost(req){if(!localMode)return;const address=server.address();if(!address||typeof address==='string'||address.address!=='127.0.0.1')V.fail(503,'local_bind_required','本机桥必须只监听127.0.0.1。');if(req.headers.host!=='127.0.0.1:'+address.port||req.rawHeaders.filter((value,index)=>index%2===0&&value.toLowerCase()==='host').length!==1)V.fail(421,'host_denied','请求的Host不属于此本机桥。');}
  function origin(req,res,required=false){
    const incoming=req.headers.origin;
    if(incoming===undefined){if(required)V.fail(403,'origin_required','浏览器写入必须携带已配置的前端来源。');return;}
    const approved=allowedOrigins().find(value=>value===incoming);if(!approved)V.fail(403,'origin_denied','此网页来源未获协调器授权。');
    res.setHeader('Access-Control-Allow-Origin',approved);if(!localMode)res.setHeader('Access-Control-Allow-Credentials','true');res.setHeader('Vary','Origin');
  }
  function course(courseId){
    let value;try{value=getCourse(courseId);}catch{V.fail(503,'course_unavailable','服务器课程定义尚未就绪。');}
    if(!value||!courseIds.includes(courseId)||value.id!==courseId)V.fail(400,'unknown_course','服务器未提供此课程。');
    return clone(value);
  }
  function learner(req,includeCredential=false){
    const cookies=String(req.headers.cookie||'').split(';').map(value=>value.trim());
    // The original unnamespaced pilot cookie remains a recovery credential only
    // when its hash really belongs to this data directory. Never rewrite it.
    for(const name of [cookieName,LEGACY_COOKIE]){
      const entry=cookies.find(value=>value.startsWith(name+'=')),credential=entry?.slice(name.length+1);if(!credential||!/^[A-Za-z0-9_-]{43}$/.test(credential))continue;
      const digest=V.hash(credential),value=Object.values(store.state.learners).find(item=>constantEqual(item.sessionHash,digest));if(value)return includeCredential?{learner:value,credential}:value;
    }
    V.fail(401,'learner_required','学习会话已失效，请重新打开课程页面。');
  }
  function browser(req,res,mutation=false){
    origin(req,res,localMode||mutation);
    if(localMode){
      const credential=req.headers['x-academy-bridge'];if(typeof credential!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(credential))V.fail(401,'bridge_token_required','请先连接本机客户端以取得短期网页授权。');
      const permit=bridgeTokens.get(V.hash(credential));if(!permit||permit.origin!==req.headers.origin)V.fail(401,'bridge_token_invalid','本机网页授权无效，请重新连接客户端。');if(permit.expiresAt<=now()){bridgeTokens.delete(V.hash(credential));V.fail(401,'bridge_token_expired','本机网页授权已过期，请重新连接客户端。');}return store.state.learners[bridgeIdentity.ownerId];
    }
    const value=learner(req);if(mutation&&!constantEqual(value.csrfToken,req.headers['x-academy-csrf']))V.fail(403,'csrf_denied','学习会话校验未通过，请刷新课程页面。');return value;
  }
  async function handleUpdate(req,res,route,body){
    if(!localMode||!updateService)V.fail(404,'update_unavailable','此插件尚未提供网页更新功能，请下载并安装新版学院插件。');
    origin(req,res,true);
    if(route==='/bootstrap'&&req.method==='GET'){
      for(const [key,permit]of updateTokens)if(permit.expiresAt<=now())updateTokens.delete(key);while(updateTokens.size>=512)updateTokens.delete(updateTokens.keys().next().value);
      const info=await updateService.bootstrap(),credential=token(),expiresAt=now()+bridgeTokenMs;updateTokens.set(V.hash(credential),{origin:req.headers.origin,expiresAt});
      return {...info,protocol:UPDATE_PROTOCOL,updaterVersion:1,updateToken:credential,tokenExpiresAt:stamp(expiresAt)};
    }
    const credential=req.headers['x-academy-update'];if(typeof credential!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(credential))V.fail(401,'update_token_required','请先检查本机更新功能以取得短期更新授权。');
    const permit=updateTokens.get(V.hash(credential));if(!permit||permit.origin!==req.headers.origin)V.fail(401,'update_token_invalid','本机更新授权无效，请重新检查更新。');if(permit.expiresAt<=now()){updateTokens.delete(V.hash(credential));V.fail(401,'update_token_expired','本机更新授权已过期，请重新检查更新。');}
    if(route==='/status'&&req.method==='GET')return updateService.status();
    if(route==='/check'&&req.method==='POST'){V.fields(body,[]);return updateService.check();}
    if(route==='/apply'&&req.method==='POST'){
      V.fields(body,['requestId','releaseId']);const requestId=V.uuid(body.requestId);if(typeof body.releaseId!=='string'||!/^[a-f0-9]{64}$/.test(body.releaseId))V.fail(400,'invalid_update_release','更新版本标识无效，请重新检查更新。');
      return updateService.apply({requestId,releaseId:body.releaseId});
    }
    if(route==='/restart'&&req.method==='POST'){
      V.fields(body,['requestId']);const requestId=V.uuid(body.requestId);if(typeof updateService.restart!=='function')V.fail(404,'restart_unavailable','这版客户端不支持自动重启，请手动退出并重新打开Harness。');return updateService.restart({requestId});
    }
    if(['/bootstrap','/status','/check','/apply','/restart'].includes(route))V.fail(405,'method_not_allowed','此更新接口不支持该请求方法。');
    V.fail(404,'update_not_found','此更新接口不存在。');
  }
  function device(req){
    const match=/^Bearer ([A-Za-z0-9_-]{43})$/.exec(String(req.headers.authorization||''));if(!match)V.fail(401,'device_required','需要已配对设备的访问凭据。');
    const digest=V.hash(match[1]),value=Object.values(store.state.devices).find(item=>constantEqual(item.tokenHash,digest));if(!value)V.fail(401,'device_required','设备凭据无效。');
    if(value.status!=='confirmed')V.fail(403,'device_pending','设备公钥尚未由学员确认。');return value;
  }
  function ownerRun(runId,owner){const run=store.state.runs[runId];if(!run||run.ownerId!==owner.id)V.fail(404,'run_not_found','没有找到属于当前学员的运行。');return run;}
  function deviceRun(runId,value){const run=store.state.runs[runId];if(!run||run.deviceId!==value.id||run.ownerId!==value.ownerId)V.fail(404,'run_not_found','没有找到分配给此设备的运行。');return run;}
  function validAuthorization(run){return Date.parse(run.envelope.metadata.expiresAt)>now();}
  function lease(run,value,leaseToken){if(!run.lease||run.lease.deviceId!==value.id||!constantEqual(run.lease.token,leaseToken)||run.lease.expiresAt<=now())V.fail(409,'lease_expired','运行租约已失效，请重新领取并沿用原会话。');}
  function publicRun(run){return {id:run.id,courseId:run.courseId,courseVersion:run.courseVersion,deviceId:run.deviceId,goal:run.goal,status:run.status,createdAt:run.createdAt,updatedAt:run.updatedAt,cancelRequested:run.cancelRequested,authorizationExpiresAt:run.envelope.metadata.expiresAt,...(run.workspaceRef?{workspaceRef:run.workspaceRef}:{}),...(run.sessionId?{sessionId:run.sessionId}:{}),...(run.message?{message:run.message}:{}),resultRevision:run.results.length};}
  function publicResult(run,result=run.results.at(-1)){if(!result)return null;return {...omit(result,'artifacts'),artifacts:result.artifacts.map(item=>({...omit(item,'storage'),url:PREFIX+'/runs/'+run.id+'/artifacts/'+item.id}))};}
  function definitionFor(run){const value=run.courseSnapshot||course(run.courseId);if(value.id!==run.courseId||value.version!==run.courseVersion)V.fail(409,'course_version_mismatch','该运行所绑定的课程定义不可用，不能替换为其它版本继续执行。');return clone(value);}
  function privateTask(run){return {run:publicRun(run),course:definitionFor(run),envelope:clone(run.envelope),materials:clone(run.materials)};}
  function deviceProjection(value){return {id:value.id,name:value.name,status:value.status,publicKeyJwk:clone(value.publicKeyJwk),fingerprint:value.fingerprint,lastSeenAt:value.lastSeenAt};}
  async function saveRun(run,deviceSeen=false){const next=clone(store.state);next.runs[run.id]=run;if(deviceSeen)next.devices[run.deviceId].lastSeenAt=stamp(now());await store.save(next);}
  async function bootstrap(req,res){
    if(localMode){
      origin(req,res,true);for(const [key,permit] of bridgeTokens)if(permit.expiresAt<=now())bridgeTokens.delete(key);while(bridgeTokens.size>=512)bridgeTokens.delete(bridgeTokens.keys().next().value);
      const credential=token(),expiresAt=now()+bridgeTokenMs;bridgeTokens.set(V.hash(credential),{origin:req.headers.origin,expiresAt});const value=store.state.learners[bridgeIdentity.ownerId];
      return {protocol:V.PROTOCOL,mode:'local',...versions,bridgeId:bridgeIdentity.bridgeId,bridgeToken:credential,tokenExpiresAt:stamp(expiresAt),learnerId:value.id,csrfToken:value.csrfToken,courses:courseIds.map(courseId=>{const c=course(courseId);return {id:c.id,version:c.version,title:c.title};}),limits:{...V.LIMITS,leaseMs,pairingMs},devices:[deviceProjection(store.state.devices[localDevice.id])]};
    }
    origin(req,res);let value,credential;try{const current=learner(req,true);value=current.learner;credential=current.credential;}catch(error){if(error.code!=='learner_required')throw error;}
    if(!value){
      if(Object.keys(store.state.learners).length>=1000)V.fail(503,'capacity','本地试点的学习会话容量已满。');
      credential=token();value={id:id(),sessionHash:V.hash(credential),csrfToken:token(),createdAt:stamp(now())};const next=clone(store.state);next.cookieName=cookieName;next.learners[value.id]=value;await store.save(next);
    }else if(store.state.cookieName!==cookieName){const next=clone(store.state);next.cookieName=cookieName;await store.save(next);}
    // Refresh an existing learner's one-year cookie as well as issuing it on
    // first visit. Raw credentials still never enter the state file.
    res.setHeader('Set-Cookie',cookieName+'='+credential+'; Max-Age='+COOKIE_MAX_AGE+'; HttpOnly; SameSite=Strict; Path=/'+(options.secureCookies===true||req.socket.encrypted?'; Secure':''));
    return {protocol:V.PROTOCOL,learnerId:value.id,csrfToken:value.csrfToken,courses:courseIds.map(courseId=>{const c=course(courseId);return {id:c.id,version:c.version,title:c.title};}),limits:{...V.LIMITS,leaseMs,pairingMs}};
  }
  async function handle(req,res,route,body){
    const method=req.method;
    if(route==='/bootstrap'&&method==='GET')return bootstrap(req,res);
    if(localMode&&(route==='/pairings'||route==='/devices/pair'||route.startsWith('/pairings/')))V.fail(404,'pairing_disabled','本机直连使用此客户端自己的设备身份，无需配对码。');
    if(route==='/pairings'&&method==='POST'){
      const owner=browser(req,res,true);V.fields(body,[]);const active=Object.values(store.state.pairings).filter(item=>item.ownerId===owner.id&&item.expiresAt>now());if(active.length>=20)V.fail(429,'pairing_limit','尚有多份配对等待确认，请先处理已有配对。');
      const code=Array.from(crypto.randomBytes(8),value=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[value%32]).join(''),pairing={id:id(),ownerId:owner.id,codeHash:V.hash(code),expiresAt:now()+pairingMs,status:'waiting',pendingDeviceId:null};const next=clone(store.state);next.pairings[pairing.id]=pairing;await store.save(next);return {pairingId:pairing.id,code,expiresAt:stamp(pairing.expiresAt)};
    }
    if(route==='/devices/pair'&&method==='POST'){
      V.fields(body,['code','name','publicKeyJwk','fingerprint']);V.text(body.code,40,1);V.text(body.name,120,1);
      const address=req.socket.remoteAddress||'local',previous=pairAttempts.get(address),attempt=previous&&previous.until>now()?previous:{count:0,until:now()+60000};attempt.count++;pairAttempts.set(address,attempt);if(attempt.count>30)V.fail(429,'pairing_rate','配对尝试过于频繁，请稍后再试。');
      const pairing=Object.values(store.state.pairings).find(item=>item.codeHash===V.hash(body.code)&&item.expiresAt>now()&&item.status==='waiting');if(!pairing)V.fail(400,'pairing_unavailable','配对码已使用、过期或无效。');
      const publicKeyJwk=V.publicKey(body.publicKeyJwk,body.fingerprint);if(Object.values(store.state.devices).filter(item=>item.ownerId===pairing.ownerId).length>=20)V.fail(429,'device_limit','此学员的试点设备数量已满。');
      const credential=token(),value={id:id(),ownerId:pairing.ownerId,name:body.name,status:'pending',publicKeyJwk,fingerprint:body.fingerprint,tokenHash:V.hash(credential),createdAt:stamp(now()),lastSeenAt:stamp(now())};const next=clone(store.state);next.devices[value.id]=value;next.pairings[pairing.id]={...pairing,status:'pending',pendingDeviceId:value.id};await store.save(next);return {deviceId:value.id,deviceToken:credential,status:'pending'};
    }
    let match=route.match(/^\/pairings\/([^/]+)(\/confirm)?$/);
    if(match){
      const owner=browser(req,res,method==='POST'),pairing=store.state.pairings[match[1]];if(!pairing||pairing.ownerId!==owner.id)V.fail(404,'pairing_not_found','没有找到属于当前学员的配对。');
      if(!match[2]&&method==='GET'){const value=pairing.pendingDeviceId&&store.state.devices[pairing.pendingDeviceId];return {pairingId:pairing.id,status:pairing.status==='confirmed'?'confirmed':pairing.expiresAt<=now()?'expired':pairing.status,...(value?{pendingDevice:omit(deviceProjection(value),'status','lastSeenAt')}: {})};}
      if(match[2]&&method==='POST'){
        V.fields(body,['deviceId','fingerprint']);if(pairing.expiresAt<=now()||!['pending','confirmed'].includes(pairing.status)||pairing.pendingDeviceId!==body.deviceId)V.fail(409,'pairing_unavailable','配对尚未准备好或已过期。');
        const value=store.state.devices[body.deviceId];if(!value||!constantEqual(value.fingerprint,body.fingerprint))V.fail(400,'fingerprint_mismatch','确认的指纹与待配对设备不一致。');
        const next=clone(store.state);next.pairings[pairing.id].status='confirmed';next.devices[value.id].status='confirmed';await store.save(next);return {device:deviceProjection(next.devices[value.id])};
      }
    }
    if(route==='/devices'&&method==='GET'){const owner=browser(req,res);return {devices:Object.values(store.state.devices).filter(value=>value.ownerId===owner.id).map(deviceProjection)};}
    if(route==='/runs'&&method==='POST'){
      const owner=browser(req,res,true);if(localMode&&updateService?.blocksCourseRequests?.()===true)V.fail(409,'update_in_progress','学院插件正在更新，请更新完成后再开始或续做。');V.fields(body,['requestId','courseId','courseVersion','deviceId','goal','materials','envelope']);V.identifier(body.requestId);V.identifier(body.courseId);V.identifier(body.courseVersion);V.identifier(body.deviceId);V.text(body.goal,4000,1);
      const key=owner.id+':'+body.requestId,digest=V.digest(body),previous=store.state.requests[key];
      if(previous){if(previous.digest!==digest)V.fail(409,'idempotency_conflict','相同请求编号不能用于不同的运行内容。');return {run:publicRun(ownerRun(previous.runId,owner))};}
      const c=course(body.courseId);if(c.version!==body.courseVersion)V.fail(409,'course_version_mismatch','课程版本已更新，请重新载入课程再开始。');const value=store.state.devices[body.deviceId];if(!value||value.ownerId!==owner.id||value.status!=='confirmed')V.fail(403,'device_unavailable','请先确认属于当前学员的设备公钥。');
      const encrypted=V.envelope(body.envelope,{courseId:c.id,courseVersion:c.version,deviceId:value.id,fingerprint:value.fingerprint},now()),materials=V.materials(body.materials,c.inputPolicy);
      const runId=encrypted.metadata.runId;if(store.state.runs[runId])V.fail(409,'run_exists','运行编号已使用，请保留原运行或生成新的随机编号。');if(Object.values(store.state.runs).filter(run=>run.ownerId===owner.id).length>=100)V.fail(429,'run_limit','此学员的试点运行数量已满。');
      const run={id:runId,ownerId:owner.id,requestId:body.requestId,courseId:c.id,courseVersion:c.version,courseSnapshot:c,deviceId:value.id,goal:body.goal,materials,envelope:encrypted,authorizationGeneration:1,grants:{[encrypted.metadata.grantId]:V.digest(encrypted)},status:'queued',cancelRequested:false,createdAt:stamp(now()),updatedAt:stamp(now()),workspaceRef:null,sessionId:null,message:'',lease:null,events:{},submissions:{},results:[]};const next=clone(store.state);next.runs[run.id]=run;next.requests[key]={runId:run.id,digest};await store.save(next);return {run:publicRun(run)};
    }
    if(route==='/runs'&&method==='GET'){const owner=browser(req,res);return {runs:Object.values(store.state.runs).filter(run=>run.ownerId===owner.id).map(publicRun)};}
    if(route==='/device/tasks'&&method==='GET'){
      const value=device(req);return {tasks:Object.values(store.state.runs).filter(run=>run.ownerId===value.ownerId&&run.deviceId===value.id&&!run.cancelRequested&&validAuthorization(run)&&!['awaiting_review','cancelled','failed'].includes(run.status)).map(privateTask)};
    }
    match=route.match(/^\/runs\/([^/]+)(?:\/(authorize|cancel|claim|heartbeat|progress|submissions)|\/artifacts\/([^/]+))?$/);
    if(!match)V.fail(404,'not_found','此协调器接口不存在。');
    const [,runId,action,artifactId]=match;
    if(!action&&!artifactId&&method==='GET'){const run=ownerRun(runId,browser(req,res));return {run:publicRun(run),result:publicResult(run)};}
    if(artifactId&&method==='GET'){
      const run=ownerRun(runId,browser(req,res)),artifact=run.results.flatMap(result=>result.artifacts).find(item=>item.id===artifactId);if(!artifact)V.fail(404,'artifact_not_found','没有找到属于此运行的文件。');const bytes=await store.bytes(artifact.storage);if(V.hash(bytes)!==artifact.sha256)V.fail(409,'artifact_corrupt','保存的文件未通过哈希核对。');return {raw:bytes,artifact};
    }
    if(method!=='POST')V.fail(405,'method_not_allowed','此接口不支持该请求方法。');
    if(action==='authorize'||action==='cancel'){
      const owner=browser(req,res,true),current=ownerRun(runId,owner),run=clone(current);
      if(action==='cancel'){
        V.fields(body,[]);if(run.cancelRequested)return {run:publicRun(run)};run.cancelRequested=true;run.status=!run.lease?'cancelled':'cancel_requested';run.updatedAt=stamp(now());await saveRun(run);return {run:publicRun(run)};
      }
      if(localMode&&updateService?.blocksCourseRequests?.()===true)V.fail(409,'update_in_progress','学院插件正在更新，请更新完成后再开始或续做。');
      V.fields(body,['envelope']);if(run.cancelRequested)V.fail(409,'run_closed','此运行已取消，不能用新授权重开。');
      const value=store.state.devices[run.deviceId],encrypted=V.envelope(body.envelope,{runId:run.id,courseId:run.courseId,courseVersion:run.courseVersion,deviceId:run.deviceId,fingerprint:value.fingerprint},now()),grantId=encrypted.metadata.grantId,digest=V.digest(encrypted);
      if(run.grants[grantId]){if(run.envelope.metadata.grantId===grantId&&run.grants[grantId]===digest)return {run:publicRun(run)};V.fail(409,'authorization_replay','旧授权不能覆盖当前授权，请生成新的授权编号。');}
      if(Object.keys(run.grants).length>=100)V.fail(429,'authorization_limit','此运行的授权更新次数已达试点上限。');run.envelope=encrypted;run.grants[grantId]=digest;run.authorizationGeneration++;run.updatedAt=stamp(now());if(run.status==='awaiting_review'||(!run.lease||run.lease.expiresAt<=now())&&['blocked','failed','needs_input'].includes(run.status))run.status='queued';await saveRun(run);return {run:publicRun(run)};
    }
    const value=device(req),current=deviceRun(runId,value),run=clone(current);
    if(action==='claim'){
      V.fields(body,['claimId']);V.identifier(body.claimId);if(run.cancelRequested||run.status==='awaiting_review'&&(!run.lease||run.lease.expiresAt<=now())||!validAuthorization(run))V.fail(409,'run_unavailable','运行已取消、租约已结束或需要更新授权。');
      if(run.lease&&run.lease.expiresAt>now()){
        if(run.lease.claimId!==body.claimId)V.fail(409,'lease_active','此运行已有有效租约，不会重复启动第二个会话。');
        if(run.lease.authorizationGeneration!==run.authorizationGeneration){run.lease.authorizationGeneration=run.authorizationGeneration;run.updatedAt=stamp(now());await saveRun(run,true);}
      }else{run.lease={token:token(),deviceId:value.id,claimId:body.claimId,expiresAt:now()+leaseMs,authorizationGeneration:run.authorizationGeneration};if(!run.sessionId)run.status='preparing';run.updatedAt=stamp(now());await saveRun(run,true);}
      return {...privateTask(run),leaseToken:run.lease.token,leaseExpiresAt:stamp(run.lease.expiresAt)};
    }
    if(action==='heartbeat'){
      V.fields(body,['leaseToken']);lease(run,value,body.leaseToken);const changed=run.lease.authorizationGeneration!==run.authorizationGeneration;run.lease.expiresAt=now()+leaseMs;
      // Do not acknowledge a new envelope here: the client must actually claim
      // or process it. Repeated heartbeats keep surfacing the current grant.
      run.updatedAt=stamp(now());await saveRun(run,true);return {run:publicRun(run),leaseExpiresAt:stamp(run.lease.expiresAt),cancelRequested:run.cancelRequested,authorizationChanged:changed,authorizationExpired:!validAuthorization(run),...(changed?{envelope:clone(run.envelope)}:{})};
    }
    if(action==='progress'){
      V.fields(body,['leaseToken','eventId','status','workspaceRef','sessionId','message'],['leaseToken','eventId','status']);V.identifier(body.eventId);if(!['preparing','running','needs_input','blocked','failed','cancelled'].includes(body.status))V.fail(400,'invalid_progress','执行状态不符合协议。');
      if(body.workspaceRef!==undefined)V.text(body.workspaceRef,500,1);if(body.sessionId!==undefined)V.identifier(body.sessionId,200);if(body.message!==undefined)V.text(body.message,2000);
      const digest=V.digest(omit(body,'leaseToken')),previous=Object.hasOwn(run.events,body.eventId)&&run.events[body.eventId];if(previous){if(previous!==digest)V.fail(409,'idempotency_conflict','相同事件编号不能改变事件内容。');return {run:publicRun(run)};}
      lease(run,value,body.leaseToken);if(run.cancelRequested&&!['cancelled','blocked','failed'].includes(body.status))V.fail(409,'cancellation_requested','此运行已请求停止，请反馈真实停止状态。');if(!validAuthorization(run)&&!['blocked','failed','cancelled'].includes(body.status))V.fail(409,'authorization_expired','模型授权已过期，请暂停并等待学员更新。');
      if(run.sessionId&&body.sessionId&&run.sessionId!==body.sessionId||run.workspaceRef&&body.workspaceRef&&run.workspaceRef!==body.workspaceRef)V.fail(409,'session_mismatch','此运行必须沿用原有工作区与会话映射。');
      if(body.status==='running'&&(!(body.sessionId||run.sessionId)||!(body.workspaceRef||run.workspaceRef)))V.fail(400,'startup_required','运行状态需要实际工作区和 Harness 会话启动回执。');
      if(Object.keys(run.events).length>=1000)V.fail(429,'event_limit','此运行的进度事件已达试点上限。');run.events[body.eventId]=digest;run.status=body.status;run.sessionId=body.sessionId||run.sessionId;run.workspaceRef=body.workspaceRef||run.workspaceRef;run.message=body.message??run.message;run.updatedAt=stamp(now());if(body.status==='cancelled'||body.status==='failed')run.lease=null;await saveRun(run,true);return {run:publicRun(run)};
    }
    if(action==='submissions'){
      const definition=definitionFor(run),checked=V.submission(body,definition.artifactPolicy,definition.checkpoints),digest=V.digest(omit(body,'leaseToken')),previous=Object.hasOwn(run.submissions,checked.submissionId)&&run.submissions[checked.submissionId];
      if(previous){if(previous.digest!==digest)V.fail(409,'idempotency_conflict','相同提交编号不能替换其它结果。');const result=run.results.find(item=>item.id===previous.resultId);return {run:publicRun(run),result:publicResult(run,result)};}
      lease(run,value,body.leaseToken);if(run.cancelRequested||!validAuthorization(run))V.fail(409,'run_unavailable','运行已请求停止或授权已过期，不能接收新的交付。');if(!run.sessionId||checked.sessionId!==run.sessionId||checked.courseVersion!==run.courseVersion)V.fail(409,'session_mismatch','提交结果必须属于当前课程版本及已登记会话。');
      if(run.results.length>=20)V.fail(429,'result_limit','此运行的结果修订已达试点上限。');const archived=await store.archive(run.id,checked.artifacts);
      try{const result={id:id(),revision:run.results.length+1,submissionId:checked.submissionId,sessionId:checked.sessionId,courseVersion:checked.courseVersion,status:'awaiting_review',summary:checked.summary,checks:checked.checks,artifacts:archived.entries,createdAt:stamp(now())};run.results.push(result);run.submissions[checked.submissionId]={digest,resultId:result.id};run.status='awaiting_review';run.message='当前真实文件已归档，待你核对；可在原客户端会话继续修改。';run.updatedAt=stamp(now());await saveRun(run,true);return {run:publicRun(run),result:publicResult(run,result)};}
      catch(error){await store.removeArchive(archived.directory).catch(()=>{});throw error;}
    }
    V.fail(404,'not_found','此协调器接口不存在。');
  }
  async function staticFile(req,res){
    if(!staticRoot||!['GET','HEAD'].includes(req.method))V.fail(404,'not_found','此资源不存在。');let pathname;try{pathname=decodeURIComponent(new URL(req.url,'http://local.invalid').pathname);}catch{V.fail(400,'invalid_path','资源路径无效。');}
    if(pathname.split('/').some(part=>part.startsWith('.')||['node_modules','harness'].includes(part)||/^(?:credentials?|secrets?|model[-_.]?config|auth[-_.]?state|browser[-_.]?state)(?:\.[^/]*)?$/i.test(part))||/[\\\u0000-\u001f]/.test(pathname))V.fail(404,'not_found','此资源不存在。');
    const filename=path.resolve(staticRoot,'.'+(pathname==='/'?'/index.html':pathname));if(!inside(staticRoot,filename))V.fail(404,'not_found','此资源不存在。');let actual,stat;try{actual=await fsp.realpath(filename);stat=await fsp.stat(actual);}catch{V.fail(404,'not_found','此资源不存在。');}
    if(!inside(staticRoot,actual)||inside(store.directory,actual)||!stat.isFile())V.fail(404,'not_found','此资源不存在。');
    const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.woff2':'font/woff2','.woff':'font/woff','.txt':'text/plain; charset=utf-8','.md':'text/plain; charset=utf-8','.wasm':'application/wasm','.pdf':'application/pdf','.xlsx':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','.csv':'text/csv; charset=utf-8'};
    if(!types[path.extname(actual).toLowerCase()])V.fail(404,'not_found','此资源不存在。');res.statusCode=200;res.setHeader('Content-Type',types[path.extname(actual).toLowerCase()]);res.setHeader('Content-Length',stat.size);res.setHeader('Cache-Control','no-cache');res.setHeader('Content-Security-Policy',"object-src 'none'; frame-ancestors 'self'");if(req.method==='HEAD'){res.end();return;}await new Promise((resolve,reject)=>{const stream=fs.createReadStream(actual);stream.on('error',reject);res.on('finish',resolve);res.on('close',resolve);stream.pipe(res);});
  }
  server=http.createServer(async(req,res)=>{
    res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
    let responseProtocol=V.PROTOCOL;
    try{
      await ready;localHost(req);const pathname=new URL(req.url,'http://local.invalid').pathname,updating=pathname===UPDATE_PREFIX||pathname.startsWith(UPDATE_PREFIX+'/');if(updating)responseProtocol=UPDATE_PROTOCOL;if(!updating&&!pathname.startsWith(PREFIX+'/')&&pathname!==PREFIX){await staticFile(req,res);return;}
      res.setHeader('Cache-Control','no-store');res.setHeader('Content-Security-Policy',"default-src 'none'; frame-ancestors 'none'");origin(req,res);
      if(req.method==='OPTIONS'){origin(req,res,true);res.statusCode=204;res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS');res.setHeader('Access-Control-Allow-Headers','Content-Type, X-Academy-CSRF, X-Academy-Bridge, X-Academy-Update, Authorization');if(localMode&&req.headers['access-control-request-private-network']==='true')res.setHeader('Access-Control-Allow-Private-Network','true');res.end();return;}
      const route=pathname.slice(updating?UPDATE_PREFIX.length:PREFIX.length),body=req.method==='POST'?await readBody(req,updating?4096:route.endsWith('/submissions')?34*1024*1024:route==='/runs'?V.LIMITS.materialRequestBytes:2*1024*1024):null;
      // Update downloads and Host replacement run outside the course store queue;
      // status and existing bridge requests must remain available while checking.
      const result=updating?await handleUpdate(req,res,route,body):await store.serial(()=>handle(req,res,route,body));
      if(result.raw){res.statusCode=200;res.setHeader('Content-Type','application/octet-stream');res.setHeader('Content-Disposition',"attachment; filename=\"artifact\"; filename*=UTF-8''"+encodeURIComponent(result.artifact.path.split('/').at(-1)).replace(/['()*]/g,char=>'%'+char.charCodeAt(0).toString(16).toUpperCase()));res.setHeader('Content-Length',result.raw.length);res.end(result.raw);return;}
      res.statusCode=200;res.setHeader('Content-Type','application/json; charset=utf-8');res.end(JSON.stringify(result));
    }catch(error){if(res.headersSent){res.destroy();return;}const known=error instanceof V.HttpError;res.statusCode=known?error.status:500;res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json; charset=utf-8');res.end(JSON.stringify({protocol:responseProtocol,error:{code:known?error.code:'internal_error',message:known?error.message:'协调器暂时无法完成操作，已有记录保持不变。'}}));}
  });
  server.on('close',()=>{bridgeTokens.clear();updateTokens.clear();});
  server.coordinator={dataDir:store.directory,idle:()=>store.idle(),ready,protocol:V.PROTOCOL,...(localMode?{mode:'local',bridgeId:bridgeIdentity.bridgeId,ownerId:bridgeIdentity.ownerId,deviceId:localDevice.id}:{mode:'remote'})};return server;
}
function readBody(req,limit){
  if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||'')){req.resume();V.fail(415,'json_required','此接口仅接受 JSON 请求。');}
  const length=Number(req.headers['content-length']);if(Number.isFinite(length)&&length>limit){req.resume();V.fail(413,'body_limit','请求超过协调器容量限制。');}
  return new Promise((resolve,reject)=>{let bytes=0,chunks=[],settled=false;const fail=error=>{if(settled)return;settled=true;chunks=[];reject(error);};req.on('error',()=>fail(new V.HttpError(400,'request_read','请求没有完整传输。')));req.on('aborted',()=>fail(new V.HttpError(400,'request_read','请求没有完整传输。')));req.on('data',chunk=>{if(settled)return;bytes+=chunk.length;if(bytes>limit){fail(new V.HttpError(413,'body_limit','请求超过协调器容量限制。'));return;}chunks.push(chunk);});req.on('end',()=>{if(settled)return;settled=true;try{resolve(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks))));}catch{reject(new V.HttpError(400,'invalid_json','请求不是完整有效的 JSON。'));}});});
}
module.exports={createServer,PROTOCOL:V.PROTOCOL,LIMITS:V.LIMITS};
