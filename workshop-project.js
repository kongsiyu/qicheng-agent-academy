/* Open workshop project data, reversible artifacts and isolated local previews. */
(function(root,factory){
  const legacy=typeof module==='object'&&module.exports?require('./workshop-core.js'):root.AcademyWorkshopCore;
  const api=factory(legacy);
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.AcademyWorkshopProject=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(Legacy){
  'use strict';
  const MAX_RECORD=2*1024*1024,MAX_TEXT=1024*1024,MAX_ITEM=128*1024,MAX_CHAT=80*1024,MAX_HISTORY=512*1024;
  const PROJECT_IDS=Object.freeze(['personal-site','travel-plan','research-report','csv-tool','excel-analysis','monthly-review']);
  const kinds=['note','plan','file','link'],sources=['model','learner','legacy'];
  const own=(value,key)=>Object.prototype.hasOwnProperty.call(value,key);
  const fail=message=>{throw new Error(message);};
  const now=()=>new Date().toISOString();
  const clone=value=>JSON.parse(JSON.stringify(value));
  function plain(value){if(!value||typeof value!=='object'||Array.isArray(value))return false;const prototype=Object.getPrototypeOf(value);return prototype===null||Object.getPrototypeOf(prototype)===null;}
  function fields(value,allowed,label,required=allowed){
    if(!plain(value)||Object.keys(value).some(key=>!allowed.includes(key))||required.some(key=>!own(value,key)))fail(label+'字段无效');
    for(const key of Object.keys(value)){const descriptor=Object.getOwnPropertyDescriptor(value,key);if(descriptor.get||descriptor.set)fail(label+'包含动态字段');}
  }
  function bytes(value){
    if(typeof TextEncoder!=='undefined')return new TextEncoder().encode(value);
    const result=[];
    for(const character of value){let code=character.codePointAt(0);if(code>=0xd800&&code<=0xdfff)code=0xfffd;if(code<128)result.push(code);else if(code<2048)result.push(192|(code>>6),128|(code&63));else if(code<65536)result.push(224|(code>>12),128|((code>>6)&63),128|(code&63));else result.push(240|(code>>18),128|((code>>12)&63),128|((code>>6)&63),128|(code&63));}
    return Uint8Array.from(result);
  }
  const byteLength=value=>bytes(value).length;
  function text(value,max,label,min=0,trim=true){
    if(typeof value!=='string'||value.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value))fail(label+'格式或长度无效');
    const clean=trim?value.trim():value;
    if(clean.trim().length<min)fail('请填写'+label);
    return clean;
  }
  function stamp(value){if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)||!Number.isFinite(Date.parse(value))||new Date(value).toISOString()!==value)fail('记录日期无效');return value;}
  function rev(value){if(!Number.isSafeInteger(value)||value<1||value>1000000000)fail('项目版本无效');return value;}
  function id(value,allowEmpty=false){if(allowEmpty&&value==='')return '';if(typeof value!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(value))fail('产物编号无效');return value;}
  function dense(value,max,label){if(!Array.isArray(value)||value.length>max||Array.from({length:value.length},(_,index)=>index).some(index=>!own(value,index))||Object.keys(value).some(key=>!/^\d+$/.test(key)))fail(label+'数量或格式无效');}
  function guard(value){
    let count=0;const active=new WeakSet();
    function visit(item,depth){
      if(++count>30000||depth>24)fail('项目记录过大或层级过深');
      if(item===null||typeof item!=='object'){if(!['string','number','boolean','undefined'].includes(typeof item)&&item!==null)fail('记录值无效');return;}
      if((!Array.isArray(item)&&!plain(item))||active.has(item))fail('记录对象无效');active.add(item);
      for(const key of Object.keys(item)){const descriptor=Object.getOwnPropertyDescriptor(item,key);if(['__proto__','constructor','prototype'].includes(key)||descriptor.get||descriptor.set)fail('记录包含不允许字段');visit(descriptor.value,depth+1);}active.delete(item);
    }
    visit(value,0);const serialized=JSON.stringify(value);if(typeof serialized!=='string'||byteLength(serialized)>MAX_RECORD)fail('项目记录超过 2 MiB');
  }
  function pathOf(value){
    const path=text(value,240,'相对文件路径',1).normalize('NFC');
    if(path.startsWith('/')||/[\\:?#%\u0000-\u001f\u007f]/.test(path)||path.split('/').some(part=>!part||part==='.'||part==='..')||/^[a-z]:/i.test(path))fail('文件路径必须是无上级跳转的相对路径');
    return path;
  }
  function publicURL(value,allowEmpty=false){
    const raw=text(value,2048,'公开链接');if(!raw&&allowEmpty)return '';
    if(!/^https:\/\//i.test(raw)||/[\s\\<>"'`]/.test(raw)||/%(?:0[0-9a-f]|1[0-9a-f]|7f)/i.test(raw))fail('链接需使用完整 HTTPS 地址');
    let url;try{url=new URL(raw);}catch{fail('公开链接无效');}
    const host=url.hostname.toLowerCase().replace(/\.$/,'');
    if(url.username||url.password||!host.includes('.')||host.includes(':')||/(?:^|\.)(?:localhost|local)$/.test(host)||/(?:^|\.)(?:example\.(?:com|org|net|test)|[^.]+\.(?:test|invalid|example))$/.test(host)||/^(?:0|10|127|192\.168|169\.254)\./.test(host)||/^172\.(?:1[6-9]|2\d|3[01])\./.test(host)||/(?:^|\.)(?:your-site|your-domain|yourname|placeholder|replace-me)(?:\.|$)/.test(host))fail('请使用实际公开链接，不能填写本机或示例地址');
    return url.href;
  }
  function inputArtifact(raw){
    fields(raw,['id','kind','title','content','path','revision','source','updatedAt'],'产物',['id','kind','title','content','path']);
    const artifactId=id(raw.id);
    if(!kinds.includes(raw.kind))fail('产物类型无效');
    const content=text(raw.content,MAX_ITEM,'产物正文',0,false);
    if(byteLength(content)>MAX_ITEM)fail('单份产物超过 128 KiB');
    const result={id:artifactId,kind:raw.kind,title:text(raw.title,160,'产物标题',1),content,path:raw.kind==='file'?pathOf(raw.path):text(raw.path,240,'产物路径')};
    if(raw.kind!=='file'&&result.path!=='')fail('只有文件产物可以设置路径');
    if(raw.kind==='link')publicURL(content);
    return result;
  }
  function artifactOf(raw){
    fields(raw,['id','kind','title','content','path','revision','source','updatedAt'],'产物记录');
    if(!sources.includes(raw.source))fail('产物来源无效');
    return {...inputArtifact(raw),revision:rev(raw.revision),source:raw.source,updatedAt:stamp(raw.updatedAt)};
  }
  function artifactsOf(raw){
    dense(raw,32,'产物');const artifacts=raw.map(artifactOf);
    if(new Set(artifacts.map(item=>item.id)).size!==artifacts.length)fail('产物编号重复');
    const paths=artifacts.filter(item=>item.kind==='file').map(item=>item.path.toLowerCase());
    if(new Set(paths).size!==paths.length)fail('文件路径重复');
    if(artifacts.reduce((sum,item)=>sum+byteLength(item.content),0)>MAX_TEXT)fail('产物文本合计超过 1 MiB');
    return artifacts;
  }
  function courseOf(raw){fields(raw,['slug','reason'],'课程建议');if(typeof raw.slug!=='string'||raw.slug.length>100||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(raw.slug))fail('课程编号无效');return {slug:raw.slug,reason:text(raw.reason,300,'课程建议理由',1)};}
  function chatOf(raw,trimRecent=false){
    fields(raw,['messages','outbox','undo'],'项目对话');dense(raw.messages,1000,'消息');
    let messages=raw.messages.map(message=>{
      fields(message,['role','text','source','at','stage','courses'],'对话消息',['role','text','source','at']);
      if(!['user','assistant'].includes(message.role)||(message.role==='user'?message.source!=='learner':!['model','guide'].includes(message.source)))fail('消息来源无效');
      const suggestions=own(message,'courses')?message.courses:[];dense(suggestions,2,'消息课程');
      const courses=suggestions.map(courseOf);if(new Set(courses.map(course=>course.slug)).size!==courses.length||message.role==='user'&&courses.length)fail('消息课程无效');
      const clean={role:message.role,text:text(message.text,6000,'消息',1),source:message.source,at:stamp(message.at),courses};
      if(own(message,'stage'))clean.stage=text(message.stage,80,'历史步骤');
      return clean;
    });
    if(trimRecent){messages=messages.slice(-60);while(messages.length&&byteLength(JSON.stringify(messages))>MAX_CHAT)messages.shift();}
    else if(messages.length>60||byteLength(JSON.stringify(messages))>MAX_CHAT)fail('消息超过 60 条或 80 KiB');
    let undo=null;
    if(raw.undo!==null){
      fields(raw.undo,['changes','at'],'撤销');dense(raw.undo.changes,32,'撤销产物');if(!raw.undo.changes.length)fail('撤销记录为空');
      const changes=raw.undo.changes.map(change=>{fields(change,['id','before','afterRevision'],'撤销条目');const artifactId=id(change.id),before=change.before===null?null:artifactOf(change.before);if(before&&before.id!==artifactId)fail('撤销产物编号不一致');return {id:artifactId,before,afterRevision:rev(change.afterRevision)};});
      if(new Set(changes.map(change=>change.id)).size!==changes.length)fail('撤销产物重复');undo={changes,at:stamp(raw.undo.at)};
    }
    return {messages,outbox:text(raw.outbox,1200,'待发送消息',0,false),undo};
  }
  function historyOf(raw,revision){
    dense(raw,5,'文件历史');
    const history=raw.map(snapshot=>{
      fields(snapshot,['id','revision','at','label','files'],'文件版本');
      const snapshotRevision=rev(snapshot.revision),snapshotFiles=artifactsOf(snapshot.files);
      if(snapshotRevision>revision||!snapshotFiles.length||snapshotFiles.some(file=>file.kind!=='file'))fail('文件版本内容无效');
      return {id:id(snapshot.id),revision:snapshotRevision,at:stamp(snapshot.at),label:text(snapshot.label,160,'版本名称',1),files:snapshotFiles};
    });
    if(new Set(history.map(snapshot=>snapshot.id)).size!==history.length)fail('文件版本编号重复');
    if(byteLength(JSON.stringify(history))>MAX_HISTORY)fail('文件历史超过 512 KiB');
    return history;
  }
  function create(projectId='personal-site'){if(!PROJECT_IDS.includes(projectId))fail('不支持这个实战项目');return {schemaVersion:3,projectId,revision:1,selectedArtifactId:'',artifacts:[],chat:{messages:[],outbox:'',undo:null},help:null,delivery:null,legacy:null,history:[],updatedAt:now()};}
  function migrate(raw){
    if(!Legacy)fail('旧版工坊迁移组件尚未载入');
    const old=Legacy.normalize(raw),record=create(),at=old.updatedAt;
    const add=(artifactId,kind,title,content,path='')=>record.artifacts.push({id:artifactId,kind,title,content,path,revision:1,source:'legacy',updatedAt:at});
    const goal=[];
    for(const [key,label] of [['name','已确认称呼'],['tagline','一句说明'],['audience','给谁看'],['purpose','想做什么'],['contact','此前提供的联系信息']])if(old.brief[key])goal.push('- '+label+'：'+old.brief[key]);
    if(goal.length)add('legacy-goal','note','已确认的方向',goal.join('\n'));
    const existing=[];if(old.content.bio)existing.push('## 已写下的介绍\n'+old.content.bio);
    for(const project of old.content.projects)if(project.title||project.description||project.url)existing.push('## '+(project.title||'已有内容记录')+'\n'+[project.description,project.url?'链接：'+project.url:''].filter(Boolean).join('\n'));
    if(existing.length)add('legacy-content','note','之前保存的真实内容',existing.join('\n\n'));
    if(old.build)add('legacy-index','file','之前生成的网站',old.build.html,'index.html');
    const evidence=[];
    if(old.checks)evidence.push('## 此前提交的页面核查\n- 对应第 '+old.checks.revision+' 版\n- 手机宽度：'+(old.checks.mobile?'曾记录通过':'未确认')+'\n- 内容：'+(old.checks.content?'曾记录通过':'未确认')+'\n- 联系与作品入口：'+(old.checks.contact?'曾记录通过':'未确认')+(old.checks.note?'\n- 本人备注：'+old.checks.note:''));
    if(old.publication)evidence.push('## 此前保存的发布记录\n- 对应第 '+old.publication.revision+' 版\n- 地址：'+old.publication.url+(old.publication.note?'\n- 本人备注：'+old.publication.note:''));
    if(old.feedback)evidence.push('## 此前收集的反馈\n- 试用人：'+old.feedback.reviewer+'\n- 对方反馈：'+old.feedback.comment+'\n- 处理计划：'+old.feedback.plan+(old.feedback.followup?'\n- 回访记录：'+old.feedback.followup:''));
    const drafts=[];
    if(old.drafts.check.note)drafts.push('检查草稿：'+old.drafts.check.note);
    const checkSelections=['mobile','content','contact'].filter(key=>old.drafts.check[key]);if(checkSelections.length&&!old.checks)drafts.push('未提交的检查草稿选择：'+checkSelections.map(key=>({mobile:'手机宽度',content:'内容',contact:'入口'})[key]).join('、')+'。这些选择不表示当前项目已完成核查。');
    if(old.drafts.publish.url&&!old.publication)drafts.push('待提交的公开地址草稿：'+old.drafts.publish.url);
    if(old.drafts.publish.note)drafts.push('发布草稿备注：'+old.drafts.publish.note);
    if(!old.feedback)for(const [key,label] of [['reviewer','待整理的试用人'],['comment','反馈草稿'],['plan','处理计划草稿'],['followup','回访草稿']])if(old.drafts.feedback[key])drafts.push(label+'：'+old.drafts.feedback[key]);
    if(drafts.length)evidence.push('## 尚未提交的草稿\n'+drafts.map(item=>'- '+item).join('\n'));
    if(old.help)evidence.push('## 此前求助\n'+old.help.issue+'\n相关课程：'+old.help.courseSlug);
    if(evidence.length)add('legacy-evidence','note','之前的核查、发布与未完记录',evidence.join('\n\n'));
    record.revision=old.revision;record.selectedArtifactId=old.build?'legacy-index':record.artifacts[0]?.id||'';
    record.chat=chatOf({messages:old.chat.messages,outbox:old.chat.outbox,undo:null},true);
    if(old.help)record.help={courseSlug:old.help.courseSlug,artifactId:record.selectedArtifactId,issue:old.help.issue,at:old.help.at};
    record.legacy=old;record.updatedAt=at;
    return record;
  }
  function normalize(raw){
    guard(raw);
    if(raw?.schemaVersion===1||raw?.schemaVersion===2)return normalize(migrate(raw));
    fields(raw,['schemaVersion','projectId','revision','selectedArtifactId','artifacts','chat','help','delivery','legacy','history','updatedAt'],'开放项目',['schemaVersion','projectId','revision','selectedArtifactId','artifacts','chat','help','delivery','legacy','updatedAt']);
    if(raw.schemaVersion!==3||!PROJECT_IDS.includes(raw.projectId))fail('项目或记录版本无效');
    const artifacts=artifactsOf(raw.artifacts),selectedArtifactId=id(raw.selectedArtifactId,true);
    if(selectedArtifactId&&!artifacts.some(item=>item.id===selectedArtifactId))fail('选择的产物不存在');
    const record={schemaVersion:3,projectId:raw.projectId,revision:rev(raw.revision),selectedArtifactId,artifacts,chat:chatOf(raw.chat),help:null,delivery:null,legacy:null,history:historyOf(own(raw,'history')?raw.history:[],raw.revision),updatedAt:stamp(raw.updatedAt)};
    if(raw.help!==null){fields(raw.help,['courseSlug','artifactId','issue','at'],'求助');if(typeof raw.help.courseSlug!=='string'||raw.help.courseSlug.length>100||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(raw.help.courseSlug))fail('求助课程无效');record.help={courseSlug:raw.help.courseSlug,artifactId:id(raw.help.artifactId,true),issue:text(raw.help.issue,3000,'求助问题',1),at:stamp(raw.help.at)};}
    if(raw.delivery!==null){fields(raw.delivery,['revision','at','summary','url','note','confirmed','artifactVersions'],'交付记录',['revision','at','summary','url','note','confirmed']);if(typeof raw.delivery.confirmed!=='boolean'||rev(raw.delivery.revision)>record.revision)fail('交付版本无效');let artifactVersions;if(own(raw.delivery,'artifactVersions')){dense(raw.delivery.artifactVersions,32,'交付文件版本');artifactVersions=raw.delivery.artifactVersions.map(item=>{fields(item,['id','revision'],'交付产物版本');return {id:id(item.id),revision:rev(item.revision)};});if(new Set(artifactVersions.map(item=>item.id)).size!==artifactVersions.length)fail('交付产物版本重复');}else artifactVersions=versions(record);record.delivery={revision:raw.delivery.revision,at:stamp(raw.delivery.at),summary:text(raw.delivery.summary,3000,'交付说明',0,raw.delivery.confirmed),url:text(raw.delivery.url,2048,'交付地址',0,raw.delivery.confirmed),note:text(raw.delivery.note,3000,'交付核查',0,raw.delivery.confirmed),confirmed:raw.delivery.confirmed,artifactVersions};if(record.delivery.confirmed){if(record.delivery.summary.length<4)fail('请说明实际交付了什么');if(record.delivery.url)publicURL(record.delivery.url);}}
    if(raw.legacy!==null){if(!Legacy)fail('旧版核查组件尚未载入');record.legacy=Legacy.normalize(raw.legacy);}
    guard(record);return record;
  }
  function trimHistory(record){
    record.history=record.history.slice(-5);
    while(record.history.length&&byteLength(JSON.stringify(record.history))>MAX_HISTORY)record.history.shift();
    while(record.history.length&&byteLength(JSON.stringify(record))>MAX_RECORD)record.history.shift();
    return record;
  }
  function finish(record){record.updatedAt=now();return normalize(trimHistory(record));}
  function fileIdentity(items){return JSON.stringify(items.map(file=>({id:file.id,revision:file.revision,path:file.path})).sort((a,b)=>a.id.localeCompare(b.id)));}
  function fileContents(items){return JSON.stringify(items.map(file=>({id:file.id,path:file.path,content:file.content})).sort((a,b)=>a.id.localeCompare(b.id)));}
  function addCheckpoint(record,label){
    const snapshotFiles=record.artifacts.filter(file=>file.kind==='file');
    if(!snapshotFiles.length||record.history.some(snapshot=>fileContents(snapshot.files)===fileContents(snapshotFiles)))return record;
    const fingerprint=crc32(bytes(fileIdentity(snapshotFiles))).toString(36),base='version-'+record.revision+'-'+fingerprint;
    let snapshotId=base,suffix=1;while(record.history.some(snapshot=>snapshot.id===snapshotId))snapshotId=base+'-'+suffix++;
    const snapshot={id:snapshotId,revision:record.revision,at:now(),label:text(label,160,'版本名称',1),files:clone(snapshotFiles)};
    // A too-large file set must never prevent a valid live edit from saving.
    // The UI can inspect history after an explicit checkpoint and offer ZIP
    // export when this bounded local history cannot retain that file set.
    if(byteLength(JSON.stringify([snapshot]))>MAX_HISTORY)return record;
    record.history.push(snapshot);return trimHistory(record);
  }
  function checkpoint(record,label='手动保留的文件版本'){
    const next=normalize(record);text(label,160,'版本名称',1);addCheckpoint(next,label);return finish(next);
  }
  function applyArtifacts(record,items,options={}){
    const current=normalize(record);dense(items,32,'产物修改');
    const source=options.source||'model';if(!sources.includes(source))fail('产物修改来源无效');
    const inputs=items.map(inputArtifact);if(new Set(inputs.map(item=>item.id)).size!==inputs.length)fail('同轮产物编号重复');
    const next=clone(current),changes=[],at=now();
    for(const input of inputs){const index=next.artifacts.findIndex(item=>item.id===input.id),before=index<0?null:next.artifacts[index];if(before&&['kind','title','content','path'].every(key=>before[key]===input[key]))continue;const item={...input,revision:before?before.revision+1:1,source,updatedAt:at};if(index<0)next.artifacts.push(item);else next.artifacts[index]=item;changes.push({id:item.id,before,afterRevision:item.revision});}
    if(!changes.length)return current;
    next.artifacts=artifactsOf(next.artifacts);next.revision++;
    if(source==='model'&&changes.some(change=>change.before?.kind==='file'||next.artifacts.find(item=>item.id===change.id)?.kind==='file')){
      const preserved=addCheckpoint(clone(current),'AI 修改前 · 第 '+current.revision+' 版');next.history=preserved.history;
    }
    if(!next.selectedArtifactId)next.selectedArtifactId=changes[0].id;
    if(options.rememberUndo){let remembered=changes;while(remembered.length&&byteLength(JSON.stringify(remembered))>512*1024)remembered=remembered.slice(1);next.chat.undo=remembered.length?{changes:remembered,at}:null;}
    return finish(next);
  }
  function upsert(record,artifact){return applyArtifacts(record,[artifact],{source:'learner',rememberUndo:false});}
  function select(record,artifactId){const next=normalize(record);id(artifactId,true);if(artifactId&&!next.artifacts.some(item=>item.id===artifactId))fail('产物不存在');next.selectedArtifactId=artifactId;return finish(next);}
  function setChat(record,partial){const next=normalize(record);fields(partial,['messages','outbox','undo'],'对话更新',[]);next.chat=chatOf({...next.chat,...partial},true);return finish(next);}
  function setHelp(record,values){const next=normalize(record);fields(values,['courseSlug','artifactId','issue'],'求助内容');next.help={...values,at:now()};return finish(next);}
  function deliverable(record){return record.artifacts.some(item=>item.kind==='file'&&item.content.trim()||item.kind==='link');}
  function versions(record){return record.artifacts.filter(item=>item.kind==='file'||item.kind==='link').map(item=>({id:item.id,revision:item.revision})).sort((a,b)=>a.id.localeCompare(b.id));}
  function recordDelivery(record,values){
    const next=normalize(record);fields(values,['summary','url','note','confirmed'],'交付内容');if(typeof values.confirmed!=='boolean')fail('请明确是否由本人确认');
    const delivery={revision:next.revision,at:now(),summary:text(values.summary,3000,'交付说明',0,values.confirmed),url:text(values.url,2048,'交付地址',0,values.confirmed),note:text(values.note,3000,'实际核查',0,values.confirmed),confirmed:values.confirmed,artifactVersions:versions(next)};
    if(delivery.confirmed){if(delivery.summary.length<4)fail('请说明实际交付了什么');if(delivery.url)publicURL(delivery.url);if(!deliverable(next)&&!delivery.url)fail('先留下实际文件、公开链接或有效交付地址，再确认完成');}
    next.delivery=delivery;return finish(next);
  }
  function status(record){const current=normalize(record),deliveryCurrent=Boolean(current.delivery&&JSON.stringify(current.delivery.artifactVersions.slice().sort((a,b)=>a.id.localeCompare(b.id)))===JSON.stringify(versions(current)));return {completed:Boolean(deliveryCurrent&&current.delivery.confirmed&&(deliverable(current)||current.delivery.url)),artifactCount:current.artifacts.length,fileCount:current.artifacts.filter(item=>item.kind==='file').length,hasPreview:current.artifacts.some(item=>item.kind==='file'&&/\.html?$/i.test(item.path)),deliveryCurrent};}
  function undo(record){
    const next=normalize(record);if(!next.chat.undo)fail('还没有可撤销的产物修改');let changed=0,kept=0;
    for(const change of next.chat.undo.changes.slice().reverse()){
      const index=next.artifacts.findIndex(item=>item.id===change.id),current=next.artifacts[index];if(!current||current.revision!==change.afterRevision){kept++;continue;}
      if(change.before){const candidate={...change.before,revision:current.revision+1,source:'learner',updatedAt:now()};if(candidate.kind==='file'&&next.artifacts.some(item=>item.id!==candidate.id&&item.kind==='file'&&item.path.toLowerCase()===candidate.path.toLowerCase())){kept++;continue;}next.artifacts[index]=candidate;}else next.artifacts.splice(index,1);changed++;
    }
    next.chat.undo=null;if(changed)next.revision++;
    if(!next.artifacts.some(item=>item.id===next.selectedArtifactId))next.selectedArtifactId=next.artifacts[0]?.id||'';
    next.chat=chatOf({...next.chat,messages:[...next.chat.messages,{role:'assistant',source:'guide',text:changed?'已撤销 '+changed+' 份产物的教练修改。'+(kept?'另有 '+kept+' 份后续修改已保留。':''):'产物已有后续修改，本次没有覆盖你的新内容。',at:now(),courses:[]}]},true);
    return finish(next);
  }
  function files(record){return normalize(record).artifacts.filter(item=>item.kind==='file');}
  function historySnapshot(record,snapshotId){const snapshot=record.history.find(item=>item.id===snapshotId);if(!snapshot)fail('找不到这个文件版本');return snapshot;}
  function versionRecord(record,snapshotId){
    const next=normalize(record),snapshot=historySnapshot(next,snapshotId),other=next.artifacts.filter(item=>item.kind!=='file');
    if(snapshot.files.some(file=>other.some(item=>item.id===file.id)))fail('历史文件编号与当前笔记或链接冲突，请先调整编号');
    next.artifacts=artifactsOf([...other,...clone(snapshot.files)]);
    if(!next.artifacts.some(item=>item.id===next.selectedArtifactId))next.selectedArtifactId=snapshot.files[0]?.id||other[0]?.id||'';
    return normalize(next);
  }
  function compareVersion(record,snapshotId){
    const current=normalize(record),snapshot=historySnapshot(current,snapshotId),before=new Map(snapshot.files.map(file=>[file.path,file])),after=new Map(current.artifacts.filter(item=>item.kind==='file').map(file=>[file.path,file]));
    return {added:[...after.keys()].filter(path=>!before.has(path)).sort(),removed:[...before.keys()].filter(path=>!after.has(path)).sort(),changed:[...after.keys()].filter(path=>before.has(path)&&after.get(path).content!==before.get(path).content).sort()};
  }
  function restoreVersion(record,snapshotId){
    const current=normalize(record),snapshot=clone(historySnapshot(current,snapshotId)),next=clone(current),other=next.artifacts.filter(item=>item.kind!=='file');
    if(fileContents(current.artifacts.filter(item=>item.kind==='file'))===fileContents(snapshot.files))return current;
    if(snapshot.files.some(file=>other.some(item=>item.id===file.id)))fail('历史文件编号与当前笔记或链接冲突，请先调整编号');
    addCheckpoint(next,'恢复前 · 第 '+current.revision+' 版');
    next.artifacts=artifactsOf([...other,...snapshot.files.map(file=>{const present=current.artifacts.find(item=>item.id===file.id);return {...file,revision:Math.max(file.revision,present?.revision||0)+1,source:'learner',updatedAt:now()};})]);
    next.revision++;next.chat.undo=null;
    if(!next.artifacts.some(item=>item.id===next.selectedArtifactId))next.selectedArtifactId=snapshot.files[0]?.id||other[0]?.id||'';
    return finish(next);
  }

  // Preview and download helpers below never change the stored source files.
  const esc=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const CSP="default-src 'none'; connect-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src 'none'; frame-src 'none'; child-src 'none'; worker-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; navigate-to 'none'";
  function attributes(tag){const result={};const body=tag.replace(/^<\/?[a-z0-9:-]+/i,'').replace(/\/?\s*>$/,'');for(const match of body.matchAll(/([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g))result[match[1].toLowerCase()]=match[2]??match[3]??match[4]??'';return result;}
  function resolvePath(from,reference){
    if(typeof reference!=='string'||!reference||/^(?:[a-z][a-z0-9+.-]*:|\/\/|\/|#)/i.test(reference)||/[\\\u0000-\u001f]/.test(reference))return null;
    let clean;try{clean=decodeURIComponent(reference.split(/[?#]/)[0]);}catch{return null;}
    const parts=from.split('/').slice(0,-1);for(const part of clean.split('/')){if(part==='.'||part==='')continue;if(part==='..'){if(!parts.length)return null;parts.pop();}else parts.push(part);}return parts.join('/');
  }
  function previewHTML(record,artifactId=''){
    const entries=files(record),entry=artifactId?entries.find(item=>item.id===artifactId&&/\.html?$/i.test(item.path)):entries.find(item=>item.path==='index.html')||entries.find(item=>/\.html?$/i.test(item.path));if(!entry)return '';
    const byPath=new Map(entries.map(item=>[item.path,item]));
    function css(input,from,seen=new Set()){
      if(seen.has(from))return '';const nextSeen=new Set([...seen,from]);
      return input.replace(/@import\s+(?:url\(\s*)?["']?([^\s"')]+)["']?\s*\)?[^;]*;/gi,(_all,reference)=>{const path=resolvePath(from,reference),file=byPath.get(path);return file?css(file.content,path,nextSeen):'';}).replace(/url\(\s*(["']?)(.*?)\1\s*\)/gi,(_all,_quote,reference)=>{if(/^(?:data:|blob:|#)/i.test(reference))return 'url("'+reference.replace(/["\r\n]/g,'')+'")';const path=resolvePath(from,reference),file=byPath.get(path);if(file&&/\.svg$/i.test(file.path))return 'url("data:image/svg+xml;charset=utf-8,'+encodeURIComponent(file.content)+'")';return 'url("")';});
    }
    const deferred=[];
    let html=entry.content.replace(/<link\b(?:[^"'<>]|"[^"]*"|'[^']*')*>/gi,tag=>{const attrs=attributes(tag);if((attrs.rel||'').toLowerCase()!=='stylesheet')return '';const path=resolvePath(entry.path,attrs.href),file=byPath.get(path);return file?'<style>'+css(file.content,path).replace(/<\/style/gi,'<\\/style')+'</style>':'';});
    html=html.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi,tag=>{const opening=tag.match(/^<script\b[^>]*>/i)[0],attrs=attributes(opening);if(!own(attrs,'src'))return tag;const path=resolvePath(entry.path,attrs.src),file=byPath.get(path);if(!file)return '';const module=attrs.type==='module',type=module?' type="module"':'',inline='<script'+type+'>'+file.content.replace(/<\/script/gi,'<\\/script')+'</script>';if(!module&&own(attrs,'defer')&&!own(attrs,'async')){deferred.push(inline);return '';}return inline;});
    let htmlAttrs='',bodyAttrs='';
    html=html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>|<!doctype[^>]*>|<\/?(?:html|head|body)\b[^>]*>|<base\b[^>]*>|<meta\b[^>]*>/gi,tag=>{
      if(/^<(script|style)\b/i.test(tag))return tag;
      if(/^<html\b/i.test(tag)||/^<body\b/i.test(tag)){const allowed=Object.entries(attributes(tag)).filter(([name])=>/^(?:lang|dir|class|id|style|data-[\w-]+|aria-[\w-]+)$/.test(name)).map(([name,value])=>name+'="'+esc(value)+'"').join(' ');if(/^<html/i.test(tag))htmlAttrs=allowed;else bodyAttrs=allowed;return '';}
      if(/^<meta\b/i.test(tag)){const attrs=attributes(tag);return attrs['http-equiv']?'':tag;}
      return '';
    });
    const stopNavigation='<script>document.addEventListener("click",function(e){var a=e.target.closest&&e.target.closest("a[href]");if(a&&a.getAttribute("href").charAt(0)!=="#")e.preventDefault();},true);document.addEventListener("submit",function(e){e.preventDefault();},true);</script>';
    return '<!doctype html><html '+htmlAttrs+'><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="'+esc(CSP)+'"><meta name="viewport" content="width=device-width, initial-scale=1">'+stopNavigation+'</head><body '+bodyAttrs+'>'+html+deferred.join('')+'</body></html>';
  }
  const crcTable=Array.from({length:256},(_,index)=>{let value=index;for(let bit=0;bit<8;bit++)value=value&1?0xedb88320^(value>>>1):value>>>1;return value>>>0;});
  function crc32(data){let value=0xffffffff;for(const byte of data)value=crcTable[(value^byte)&255]^(value>>>8);return (value^0xffffffff)>>>0;}
  function zip(record){
    const entries=files(record);if(!entries.length)fail('还没有可下载的文件');
    const local=[],central=[];let offset=0,centralSize=0;
    for(const file of entries){const name=bytes(file.path),data=bytes(file.content),crc=crc32(data),header=new Uint8Array(30+name.length),view=new DataView(header.buffer);view.setUint32(0,0x04034b50,true);view.setUint16(4,20,true);view.setUint16(6,0x800,true);view.setUint16(12,0x21,true);view.setUint32(14,crc,true);view.setUint32(18,data.length,true);view.setUint32(22,data.length,true);view.setUint16(26,name.length,true);header.set(name,30);local.push(header,data);
      const directory=new Uint8Array(46+name.length),d=new DataView(directory.buffer);d.setUint32(0,0x02014b50,true);d.setUint16(4,20,true);d.setUint16(6,20,true);d.setUint16(8,0x800,true);d.setUint16(14,0x21,true);d.setUint32(16,crc,true);d.setUint32(20,data.length,true);d.setUint32(24,data.length,true);d.setUint16(28,name.length,true);d.setUint32(42,offset,true);directory.set(name,46);central.push(directory);offset+=header.length+data.length;centralSize+=directory.length;
    }
    const end=new Uint8Array(22),view=new DataView(end.buffer);view.setUint32(0,0x06054b50,true);view.setUint16(8,entries.length,true);view.setUint16(10,entries.length,true);view.setUint32(12,centralSize,true);view.setUint32(16,offset,true);
    const result=new Uint8Array(offset+centralSize+22);let index=0;for(const chunk of [...local,...central,end]){result.set(chunk,index);index+=chunk.length;}return result;
  }
  return {PROJECT_IDS,create,normalize,upsert,applyArtifacts,select,setChat,setHelp,recordDelivery,status,undo,checkpoint,restoreVersion,versionRecord,compareVersion,previewHTML,files,zip,resolveReference:resolvePath};
});
