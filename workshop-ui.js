/* Open project mentorship: conversation and learner-owned artifacts, with optional delivery notes. */
window.createSingleWorkshopUI = function (ctx) {
  'use strict';
  const {main,esc,icon,toast,openDialog,closeDialog,download,courses} = ctx;
  const P = window.AcademyWorkshopProject;
  const Coach = window.AcademyWorkshopCoach;
  const Review = window.AcademyWorkshopReview;
  const Preview = window.AcademyWorkshopPreview;
  const Agent = window.AcademyWorkshopAgent;
  const AssetAPI=window.AcademyWorkshopAssets;
  const Site=window.AcademyWorkshopSite,SiteGuide=window.AcademyWorkshopSiteGuide;
  const assetStore=ctx.assetStore;
  const content = ctx.workshopDefinition || window.AcademyWorkshopContent;
  const storageKey = 'qicheng.workshop.'+content.id+'.v1';
  const modelStorageKey = 'qicheng.tutor.model.v1';
  const projectId = content.id, base = '#/workshop/'+projectId;
  const personalSite=projectId==='personal-site';
  let siteHostId='';
  const own = (value,key) => Object.prototype.hasOwnProperty.call(value,key);
  const trim = value => String(value || '').trim();
  const q = selector => main.querySelector(selector);
  const current = () => location.hash.split('/')[1]==='workshop'&&location.hash.split('/')[2]===projectId;
  const detailCurrent = () => location.hash.split('/')[2] === projectId;
  const chat = () => record.chat;
  const state = () => P.status(record);
  const kindNames = {note:'笔记',plan:'计划',file:'文件',link:'链接'};
  const analysisProject=['excel-analysis','monthly-review'].includes(projectId);
  const presentation={
    'personal-site':{category:'创作表达',filter:'create',input:'想展示的内容、参考和个人表达',outcome:'可直接打开、持续改进的个人网页'},
    'travel-plan':{category:'日常生活',filter:'life',input:'目的地、同行人、时间与预算',outcome:'可核对的行程、预算及切换备选'},
    'research-report':{category:'学习成长',filter:'learn',input:'一个具体问题和有权使用的资料',outcome:'带来源与判断边界的研究报告'},
    'csv-tool':{category:'工作提效',filter:'work',input:'真实CSV或明确合成的小样本',outcome:'可本地读取、筛选与导出的工具'},
    'excel-analysis':{category:'工作提效',filter:'work',input:'原始工作簿与需要确认的统计口径',outcome:'脚本、对账、图表与可复跑报告'},
    'monthly-review':{category:'工作提效',filter:'work',input:'订单、退款、目标和版本说明',outcome:'可追溯、能核对和返工的复盘包'}
  }[projectId];
  const selected = () => record.artifacts.find(item => item.id === record.selectedArtifactId) || record.artifacts[0] || null;
  const siteEntry=()=>personalSite?(record.artifacts.find(item=>item.kind==='file'&&item.path==='index.html')||record.artifacts.find(item=>item.kind==='file'&&/\.html?$/i.test(item.path))):null;
  const urlFor = id => base + (id ? '/' + encodeURIComponent(id) : '');
  let record = P.create(projectId), modelConfig = null, pending = null;
  let modelIssue = 'missing';
  let storageWarning = '', brokenRaw = null, writeBlocked = false, remoteRecord = null, lastSerialized = null;
  let requestError = '', failedMessage = false, actionError = '', lastArtifactIds = [];
  let artifactTab = 'read', mobileOpen = false, previewSize = 'desktop', previewObserver = null;
  let deliveryOpen = false, deliveryConfirmed = false, helpTopic = '';
  let historySelectedId = '', historyView = 'before';
  let previewReport = null, previewError = '', probeRequest = null;
  let localAssets=[],assetsLoading=false,filesImporting=0,toolLogs=[],lastToolResults=[];
  let migrated = false;
  try {
    const raw = localStorage.getItem(storageKey);
    lastSerialized = raw;
    if (raw !== null) { const parsed=JSON.parse(raw),clean=P.normalize(parsed);if(clean.projectId!==projectId)throw new Error('项目记录不匹配');migrated=parsed.schemaVersion!==3;record=clean; }
  } catch {
    writeBlocked = true;
    storageWarning = '原有项目记录未能读取，原记录已保留。可以导出本页内容后再恢复。';
    try { brokenRaw=localStorage.getItem(storageKey); } catch {}
  }
  deliveryConfirmed=!!record.delivery?.confirmed && state().deliveryCurrent;
  function httpsUrl(value) {
    try {const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password?url.href:'';}catch{return '';}
  }
  function external(value,label,className='text-link') {
    const href=httpsUrl(value);
    return href?`<a class="${className}" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>`:'';
  }
  const button=(action,label,kind='secondary',disabled=false,extra='')=>`<button type="button" class="button ${kind}" data-workshop-action="${action}" data-workshop-project="${projectId}" ${disabled?'disabled':''} ${extra}>${label}</button>`;
  function refreshSaveMessage() {
    const node=q('[data-workshop-save]');
    if(node)node.textContent=remoteRecord?'其他标签页有更新，本页输入已保留，请选择继续使用的版本。':storageWarning||'对话和项目产物自动保存在此浏览器。';
  }
  function save() {
    if(writeBlocked||remoteRecord){refreshSaveMessage();ctx.onProgress?.();return false;}
    try{const text=JSON.stringify(record);localStorage.setItem(storageKey,text);lastSerialized=text;storageWarning='';refreshSaveMessage();ctx.onProgress?.();return true;}
    catch{storageWarning='浏览器暂时无法保存，当前内容仍在本页，请先导出项目记录。';refreshSaveMessage();ctx.onProgress?.();return false;}
  }
  function commit(next) {record=next;actionError='';save();refreshProgress();}
  function error(message) {actionError=message;const node=q('[data-workshop-error]');if(node)node.textContent=message;else toast(message);}
  function warning() {
    if(!storageWarning&&!remoteRecord)return '';
    return `<section class="callout workshop-storage-warning" role="status"><p>${esc(remoteRecord?'其他标签页更新了项目。本页对话和编辑已保留，请选择一份继续。':storageWarning)}</p><div class="workshop-actions">${button('export-record','导出本页记录')}${brokenRaw!==null?button('export-original','备份原有记录'):''}${remoteRecord?button('load-remote','载入其他标签页')+button('keep-local','继续用本页'):''}</div></section>`;
  }
  function loadModelConfig() {
    let next=null;
    try{const raw=localStorage.getItem(modelStorageKey),stored=JSON.parse(raw);const key=window.sessionStorage.getItem(modelStorageKey);const ready=typeof window.AcademyTutorProvider?.normalizeConfig==='function';next=ready?window.AcademyTutorProvider.normalizeConfig(stored&&{...stored,key:stored.key||key||''}):null;modelIssue=!ready?'dependency':raw===null?'missing':next?'ready':'invalid';}catch{modelIssue='storage';}
    if(JSON.stringify(next)!==JSON.stringify(modelConfig))cancelPending('模型配置有变化，原消息已保留。');
    modelConfig=next;
  }
  function modelLabel(){return modelConfig?'AI 项目导师 · '+modelConfig.model:modelIssue==='dependency'?'对话组件尚未载入，请刷新后重试':modelIssue==='storage'?'暂时无法读取模型配置，原配置未更改':modelIssue==='invalid'?'已有模型配置暂不可用，请打开设置核对':'先配置模型，再和 AI 一起做项目';}
  function welcome() {
    if(!chat().messages.length||migrated){
      const text=migrated?'接着已有对话继续。现在按你的想法自由整理项目，旧网页和记录都保留，不再要求固定栏目、作品数量或联系方式。你当前最想做哪一部分？':content.opening;
      record=P.setChat(record,{messages:[...chat().messages,{role:'assistant',source:'guide',text,at:new Date().toISOString(),courses:[]}]});migrated=false;
    }
  }
  async function readToolResults(manifests,previous=[]){
    const byCall=new Map();
    const retain=value=>{if(!value||!['ok','error'].includes(value.status)||!['excel.inspect','python.run','preview.run'].includes(value.name)||typeof value.callId!=='string')return;const before=byCall.get(value.callId);if(!before||(Date.parse(value.startedAt)||0)>=(Date.parse(before.startedAt)||0))byCall.set(value.callId,value);};
    for(const receipt of manifests.filter(item=>item.role==='output'&&/^execution-.*\.json$/.test(item.name)).slice(-6)){try{const asset=await assetStore.read(projectId,receipt.id);retain(JSON.parse(new TextDecoder().decode(asset.bytes)));}catch{}}
    for(const value of previous)retain(value);
    return [...byCall.values()].sort((a,b)=>(Date.parse(a.startedAt)||0)-(Date.parse(b.startedAt)||0)).slice(-6);
  }
  async function loadAssets(){if(!assetStore||assetsLoading)return;assetsLoading=true;let changed=false;try{const next=(await assetStore.list(projectId)).map(AssetAPI.manifest);changed=JSON.stringify(next)!==JSON.stringify(localAssets);localAssets=next;if(!pending&&!lastToolResults.length)lastToolResults=await readToolResults(next);}catch(failure){storageWarning=failure.message;}finally{assetsLoading=false;if(current()){const attachments=q('[data-workshop-attachments]');if(attachments)attachments.innerHTML=attachmentMarkup();if(changed||selectedAssetId)renderStudio();}}}
  let selectedAssetId='';
  function attachmentMarkup(){return localAssets.filter(item=>item.role==='input').map(item=>`<span class="workshop-attachment-chip"><button type="button" data-workshop-asset="${item.id}" title="查看这个文件">${esc(item.name)}</button><small>${Math.ceil(item.size/1024)} KB</small></span>`).join('');}
  function fileShelf(){return localAssets.length?`<details class="workshop-file-shelf"><summary>输入与工具文件 · ${localAssets.length} 项</summary>${localAssets.map(item=>`<button type="button" data-workshop-asset="${item.id}"><span>${item.role==='input'?'输入':'运行产物'}</span> ${esc(item.name)}</button>`).join('')}</details>`:'';}
  async function addFiles(files){if(!assetStore)return;const selectedFiles=Array.from(files||[]);if(!selectedFiles.length)return;cancelPending('文件已变化，原消息保留。');filesImporting++;refreshComposer();try{for(const file of selectedFiles){if(file.size>5*1024*1024)throw Error('每个输入文件最多5MB');await assetStore.put(projectId,{name:file.name,bytes:await file.arrayBuffer(),role:'input'});}await loadAssets();toast('文件已保存在本项目，可以直接告诉导师想完成什么；表格内容会在你发出请求后用于分析。');}finally{filesImporting--;if(current()&&detailCurrent())refreshComposer();}}

  function toolEvent(event){if(!pending)return;const text=String(event.text||event.message||'正在处理…').slice(0,500);pending.progress=text;toolLogs.push({at:new Date().toISOString(),text});toolLogs=toolLogs.slice(-20);const stream=q('[data-workshop-stream]');if(stream)stream.textContent=text;scrollChat();}
  function courseCards(items,artifactId) {
    return (items||[]).slice(0,2).map(item=>{const course=courses.find(course=>course.slug===item.slug);return course?`<article><a href="#/tutor/${esc(item.slug)}" data-workshop-course="${esc(item.slug)}" data-workshop-project="${projectId}" data-workshop-return-artifact="${esc(artifactId||'')}" data-workshop-issue="project-help"><strong>${esc(course.title)}</strong><span>${esc(item.reason)}</span></a></article>`:'';}).join('');
  }
  function messageMarkup(message) {
    const label=message.role==='user'?'你':message.source==='model'?'AI 项目导师':'项目说明';
    const body=ctx.answerPreview?ctx.answerPreview(message.text):`<p>${esc(message.text).replace(/\n/g,'<br>')}</p>`;
    return `<article class="workshop-chat-message" data-role="${message.role}" data-source="${message.source}"><span class="workshop-chat-speaker">${message.role==='assistant'?'<span class="workshop-coach-avatar" aria-hidden="true">✧</span>':''}${label}</span><div class="workshop-chat-message-body">${body}</div>${message.courses?.length?`<div class="workshop-chat-recommendations">${courseCards(message.courses,message.artifactId||record.selectedArtifactId)}</div>`:''}</article>`;
  }
  function outgoingMarkup() {
    if(pending)return `<article class="workshop-chat-message" data-role="user"><span class="workshop-chat-speaker">你</span><p>${esc(chat().outbox)}</p></article><article class="workshop-chat-message" data-role="assistant" data-source="model"><span class="workshop-chat-speaker">AI 正在处理</span><p class="workshop-chat-stream" data-workshop-stream role="status">${esc(pending.progress||pending.partial||'正在处理你这次想做的事…')}</p><p class="field-hint" data-workshop-pending-hint role="status">${pending.slow?'导师正在生成或执行检查，可以继续等待，也可以停止。':''}</p>${button('stop-message','停止等待','ghost')}</article>`;
    if(failedMessage&&chat().outbox)return `<article class="workshop-chat-message" data-role="user"><span class="workshop-chat-speaker">待重试消息</span><p>${esc(chat().outbox)}</p></article><div class="workshop-chat-request-error" role="status"><p>${esc(requestError)}</p>${button('retry-message','重试','secondary',!modelConfig)}${button('edit-message','编辑这条消息','ghost')}</div>`;
    return requestError?`<p class="workshop-chat-request-error" role="status">${esc(requestError)}</p>`:'';
  }
  function suggestions() {
    if(record.artifacts.some(item=>item.content.trim()))return [['review-with-ai','让 AI 审这一版'],['guide-acceptance','带我实际验收'],['refine-project','根据观察改一轮'],[personalSite?'start-site-publish':'prepare-delivery',personalSite?'带我发布上线':'准备交付']].map(([action,label])=>button(action,label,'ghost',!!pending||!!probeRequest)).join('');
    return content.startingSuggestions.slice(0,3).map(text=>`<button type="button" data-workshop-suggestion="${esc(text)}" ${pending?'disabled':''}>${esc(text)}</button>`).join('');
  }
  function helpMarkup() {
    const topic=content.helpTopics.find(item=>item.id===helpTopic);
    return `<details class="workshop-chat-recommendations"><summary>遇到卡点，找一门相关课</summary><label class="form-group"><span class="input-label">当前问题</span><select class="form-select" data-workshop-help-topic><option value="">选择问题</option>${content.helpTopics.map(item=>`<option value="${esc(item.id)}" ${topic?.id===item.id?'selected':''}>${esc(item.label)}</option>`).join('')}</select></label>${topic?`<p>${esc(topic.hint)}</p>${courseCards(topic.courses,record.selectedArtifactId)}`:''}</details>`;
  }
  function conversationMarkup() {
    const value=pending||failedMessage?'':chat().outbox;
    return `<header class="workshop-conversation-header"><div><strong><span class="workshop-live-dot" aria-hidden="true"></span>${analysisProject?'教练分析对话':'Agent 实战教练'}</strong><p data-workshop-model>${esc(modelLabel())}</p></div><div class="workshop-actions">${button('model-settings',modelConfig?'模型设置':'配置模型')}${button('open-studio','查看产物')}</div></header><div class="workshop-chat-log" data-workshop-chat-log role="log" aria-label="项目带教对话" tabindex="0"><div data-workshop-messages>${chat().messages.map(messageMarkup).join('')}</div><div class="workshop-chat-outgoing" data-workshop-outgoing>${outgoingMarkup()}</div><div data-workshop-chat-help>${helpMarkup()}</div></div><form class="workshop-chat-composer" id="workshop-chat-form"><div class="workshop-attachments" data-workshop-attachments>${attachmentMarkup()}</div><div class="workshop-chat-suggestions" data-workshop-suggestions>${suggestions()}</div>${assetStore?`<input type="file" accept="${AssetAPI.accept}" multiple data-workshop-attach hidden ${pending||filesImporting?'disabled':''}>`:''}<div class="workshop-chat-input-row">${assetStore?`<button type="button" class="workshop-attach-button" title="添加Excel或资料文件" aria-label="添加Excel或资料文件" data-workshop-action="attach-files" data-workshop-project="${projectId}" ${pending||filesImporting?'disabled':''}>＋ 文件</button>`:''}<textarea id="workshop-chat-input" rows="2" maxlength="1200" aria-label="和 AI 一起做项目" placeholder="${modelConfig?'告诉我你的想法、参考，或当前想改的地方…':'先配置模型，再开始对话；输入会保留。'}" ${pending?'disabled':''}>${esc(value)}</textarea><button type="submit" class="button primary" data-workshop-action="send-message" data-workshop-project="${projectId}" ${pending||!modelConfig||!trim(value)?'disabled':''}><span class="sr-only">发送</span>${icon('arrow')}</button></div><p class="workshop-chat-input-help" data-workshop-chat-input-help></p><p class="workshop-save-status" role="status" data-workshop-save></p></form>`;
  }
  function isHTML(item){return !!item&&item.kind==='file'&&/\.html?$/i.test(item.path);}
  function artifactRead(item) {
    if(item.kind==='file'&&!/\.md(?:own)?$/i.test(item.path))return `<pre class="workshop-artifact-code" tabindex="0"><code>${esc(item.content)}</code></pre>`;
    if(item.kind==='link')return `<p class="workshop-artifact-link">${external(item.content,'打开这个链接','button secondary')||esc(item.content)}</p><p class="field-hint">由你点击后打开，项目不会自动访问这个地址。</p>`;
    const text=item.content.replace(/^<!-- qicheng-content-visual-review target="[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}" -->\r?\n/,'');
    const body=ctx.answerPreview?ctx.answerPreview(text,'workshop-artifact-read'):`<pre class="workshop-artifact-text">${esc(text)}</pre>`;
    const source=item.kind==='file'&&/\.md$/i.test(item.path)&&AssetAPI?.hashSync?localAssets.find(asset=>asset.role==='output'&&asset.runId&&(item.id==='tool-'+asset.id.slice(6)||item.id==='tool-'+asset.sha256.slice(0,16))&&asset.sha256===AssetAPI.hashSync(new TextEncoder().encode(item.content))):null;
    const charts=source?localAssets.filter(asset=>asset.role==='output'&&asset.runId===source.runId&&asset.mime==='image/png').slice(0,3):[];
    return body+charts.map(asset=>`<figure class="workshop-report-figure"><img class="workshop-tool-image" data-tool-image="${asset.id}" alt="本次报告图表：${esc(asset.name)}"><figcaption class="field-hint">${esc(asset.name)}</figcaption>${button('download-asset','下载原图','ghost',false,`data-asset-id="${asset.id}"`)}</figure>`).join('');
  }
  function artifactEditor(item) {
    const limit=128*1024;
    return `<section class="workshop-artifact-editor"><label class="form-group"><span class="input-label">标题</span><input class="form-input" maxlength="160" data-workshop-artifact-field="title" value="${esc(item.title)}"></label>${item.kind==='file'?`<label class="form-group"><span class="input-label">文件路径</span><input class="form-input" data-workshop-artifact-field="path" maxlength="300" value="${esc(item.path)}"><span class="field-hint">使用相对路径，例如 pages/about.html；打包下载会保留目录。</span></label>`:''}<label class="form-group"><span class="input-label">${item.kind==='file'?'文件内容':item.kind==='link'?'完整 HTTPS 地址':'内容 · 支持 Markdown'}</span><textarea class="form-textarea workshop-artifact-source" rows="14" maxlength="${limit}" spellcheck="${item.kind!=='file'}" data-workshop-artifact-field="content">${esc(item.content)}</textarea></label><p class="field-hint">有效修改会自动保存。编辑时到达的旧模型回复不会覆盖你的文字。</p></section>`;
  }
  function previewMarkup(item,project=record) {
    const html=P.previewHTML(project,item.id);
    if(!trim(item.content)||!html)return '<div class="workshop-empty">这份文件还没有可预览的 HTML。可以在对话中继续完善，或打开“编辑”查看代码。</div>';
    return `<div class="workshop-preview-toolbar"><div class="workshop-preview-title"><span class="workshop-browser-dots" aria-hidden="true"><i></i><i></i><i></i></span><span>${esc(item.path)}</span></div><div role="group" aria-label="预览宽度">${button('expand-preview','放大预览','secondary')}${button('preview-desktop','桌面','secondary',false,`aria-pressed="${previewSize==='desktop'}"`)}${button('preview-mobile','手机','secondary',false,`aria-pressed="${previewSize==='mobile'}"`)}</div></div><div class="workshop-preview-frame-wrap" data-size="${previewSize}"><iframe class="workshop-preview-frame" sandbox="allow-scripts" referrerpolicy="no-referrer" title="${esc(item.title)}预览" srcdoc="${esc(html)}"></iframe></div><p class="field-hint">可以放大看实际阅读效果，再切手机观察布局。这里的隔离预览仍需结合真实内容、操作和运行环境验收。</p>`;
  }
  const fileVersionsKey=project=>JSON.stringify(P.files(project).map(item=>({id:item.id,revision:item.revision})).sort((a,b)=>a.id.localeCompare(b.id)));
  function inspectProject(){const report=Review?.inspect(record,isHTML(selected())?{entryId:selected().id}:{})||null;return report?{...report,...(previewReport?{preview:previewReport}:{})}:null;}
  function previewObservationsMarkup(report){
    if(probeRequest)return '<section class="workshop-preview-observations" role="status"><h3>正在采样桌面与窄屏预览</h3><p>观察页面载入时的布局、图片与脚本。实际按钮操作和内容判断仍由导师带你完成。</p></section>';
    const currentReport=previewReport&&report&&previewReport.entryId===report.entryId&&JSON.stringify(previewReport.fileVersions.slice().sort((a,b)=>a.id.localeCompare(b.id)))===fileVersionsKey(record);
    return `<section class="workshop-preview-observations"><h3>隔离预览的实际采样</h3>${previewError?`<p role="status">${esc(previewError)}</p>`:''}${previewReport&&!currentReport?'<p>文件或入口已有变化，旧采样保留供参考；这一版需要重新运行。</p>':''}${currentReport?previewReport.results.map(result=>`<article class="workshop-review-finding" data-severity="${!result.available||result.overflow||result.errors?.length||result.brokenImages?'warning':'info'}"><strong>${result.width===375?'窄屏':'桌面'} · ${result.width}px</strong>${result.available?`<p>${result.overflow?'存在横向溢出，页面内容宽 '+result.documentWidth+'px':'本次载入未见横向溢出'}；${result.brokenImages?'有 '+result.brokenImages+' 张图片未正常载入':'本次未见载入失败图片'}。${result.minTextPx!==null?'采到的最小文字为 '+result.minTextPx+'px。':''}</p><p>${result.errors.length?'载入时捕获报错：'+result.errors.map(esc).join('；'):'载入时未捕获脚本报错；交互仍需亲自操作。'}</p>`:`<p>${esc(result.error)}</p>`}</article>`).join(''):'<p>还没有当前版的预览采样。可以运行一次，再请导师结合代码和这些结果审阅。</p>'}${button('run-preview-check','运行预览检查','secondary',!!pending)}<p class="field-hint">这是两个尺寸在载入时的样本，未自动点击按钮，也不代表真实手机、视觉美观或全部功能已经验收。</p></section>`;
  }
  function reviewMarkup(){
    const report=inspectProject(),findings=report?.findings||[],important=findings.filter(item=>item.severity!=='info');
    return `<section class="workshop-review-panel"><span class="badge neutral">当前文件的代码检查</span><h3>${important.length?'有 '+important.length+' 项值得先处理':'继续深入内容与视觉'}</h3><p>${report?'下面是从现有源码发现的线索。没有列出问题，也不代表显示、交互或内容已经验收通过。':'已有产物可以继续评审内容表达与视觉组织。'}</p><div class="workshop-review-findings">${findings.slice(0,20).map(item=>`<article class="workshop-review-finding" data-severity="${esc(item.severity)}"><strong>${esc(item.message)}</strong><span class="field-hint">${esc(item.path||'项目文件')}${item.line?':'+item.line:''} · ${item.severity==='error'?'先修复':item.severity==='warning'?'需留意':'检查范围'}</span>${item.evidence?`<code>${esc(item.evidence)}</code>`:''}<p>${esc(item.action)}</p></article>`).join('')}</div>${previewObservationsMarkup(report)}<div class="workshop-actions">${button('review-with-ai','让 AI 审这一版','primary',!!pending||!!probeRequest)}${button('guide-acceptance','带我实际验收','secondary',!!pending||!!probeRequest)}${button('refine-project','带着观察改一轮','secondary',!!pending||!!probeRequest)}</div><p class="field-hint">“让 AI 审这一版”会直接分析内容与视觉，生成含重点、依据和具体改法的 Markdown 报告，可阅读和下载。需要实际操作指导时，选择“带我实际验收”。</p></section>`;
  }
  function cancelPreviewCheck(){if(!probeRequest)return;const request=probeRequest;probeRequest=null;request.controller.abort();}
  async function runPreviewCheck(){
    cancelPreviewCheck();if(!Preview?.measure)return true;
    if(!P.files(record).some(isHTML)){previewReport=null;previewError='';return true;}
    const request={controller:new AbortController(),key:fileVersionsKey(record),entryId:isHTML(selected())?selected().id:undefined};probeRequest=request;previewReport=null;previewError='';if(artifactTab==='review')renderStudio();refreshComposer();
    try{const result=await Preview.measure(record,{entryId:request.entryId,signal:request.controller.signal});if(probeRequest!==request||!current()||!detailCurrent()||fileVersionsKey(record)!==request.key)return false;previewReport=result;return true;}
    catch(failure){if(probeRequest!==request||failure?.code==='cancelled')return false;previewError=failure.message||'预览检查未完成，可以请导师继续按源码和你的观察审阅。';return true;}
    finally{if(probeRequest===request){probeRequest=null;if(current()&&detailCurrent()){if(artifactTab==='review')renderStudio();refreshComposer();}}}
  }
  function versionSelection(){const versions=record.history||[];return versions.find(item=>item.id===historySelectedId)||versions[versions.length-1]||null;}
  function versionPreview(){
    const snapshot=versionSelection(),project=historyView==='before'&&snapshot?P.versionRecord(record,snapshot.id):record,item=selected();
    const entry=project.artifacts.find(artifact=>isHTML(artifact)&&(artifact.id===item?.id||artifact.path===item?.path))||project.artifacts.find(isHTML);
    return {project,entry,snapshot};
  }
  function historyMarkup(){
    const versions=record.history||[],snapshot=versionSelection();
    if(!snapshot)return `<section class="workshop-history-panel"><h3>让每次打磨都看得见</h3><p>AI 改动文件前会保留现有版本。你也可以先保存一个起点，再把实际观察带回对话，比较改版前后。</p>${button('checkpoint-version','保存当前文件版本','primary',!!pending||!state().fileCount)}</section>`;
    historySelectedId=snapshot.id;const changes=P.compareVersion(record,snapshot.id),{project,entry}=versionPreview();
    return `<section class="workshop-history-panel"><div class="section-heading"><div><h3>比较文件版本</h3><p class="field-hint">切换同一尺寸看前后变化。聊天、笔记和你的项目方向会继续保留。</p></div>${button('checkpoint-version','保存当前版','secondary',!!pending)}</div><div class="workshop-version-list" role="group" aria-label="保存的文件版本">${versions.slice().reverse().map(version=>`<button type="button" data-workshop-version="${esc(version.id)}" aria-pressed="${version.id===snapshot.id}"><strong>${esc(version.label)}</strong><span>${esc(new Date(version.at).toLocaleString('zh-CN'))} · ${version.files.length} 个文件</span></button>`).join('')}</div><p class="workshop-version-changes">相对所选版本：${changes.changed.length?'修改 '+changes.changed.map(esc).join('、'):'没有修改已有文件'}${changes.added.length?'；新增 '+changes.added.map(esc).join('、'):''}${changes.removed.length?'；移除 '+changes.removed.map(esc).join('、'):''}</p><div class="workshop-actions" role="group" aria-label="版本预览">${button('version-before','所选版本','secondary',false,`aria-pressed="${historyView==='before'}"`)}${button('version-current','当前版本','secondary',false,`aria-pressed="${historyView==='current'}"`)}${button('restore-version','恢复所选版本','ghost',!!pending)}</div>${entry?previewMarkup(entry,project):'<p class="field-hint">这个版本没有 HTML 文件，可以从版本文件包中查看其他产物。</p>'}<p class="field-hint">保留最近至多 5 份文件快照；较大版本受本机保存容量限制。恢复会先保留现在的文件，作为一次新的修改。</p></section>`;
  }
  function expandPreview(){
    const {project,entry}=artifactTab==='history'?versionPreview():{project:record,entry:selected()};if(!isHTML(entry))return;
    openDialog('放大预览 · '+entry.title,`<div class="workshop-expanded-preview"><iframe sandbox="allow-scripts" referrerpolicy="no-referrer" title="${esc(entry.title)}放大预览" srcdoc="${esc(P.previewHTML(project,entry.id))}"></iframe><p class="field-hint">在接近实际页面的大小下阅读和操作。关闭后可回对话描述观察；这里不会替你确认交付。</p></div>`,`<button class="button secondary" data-action="close-dialog">回到项目</button>`);
  }
  function publishGuide() {
    const guide=content.publishGuide;
    if(!guide)return '';
    return `<details class="workshop-publish-guide"><summary>${esc(guide.title)}</summary><ol>${guide.steps.map(item=>`<li><strong>${esc(item.title)}</strong><p>${esc(item.text)}</p>${item.href?external(item.href,'打开相关说明'):''}</li>`).join('')}</ol><dl>${guide.troubleshooting.map(item=>`<dt>${esc(item.problem)}</dt><dd>${esc(item.action)}</dd>`).join('')}</dl></details>`;
  }
  function sitePublishMarkup(){
    if(!personalSite||!SiteGuide||!Site)return '';
    const inspection=Site.inspect(record,localAssets),provider=SiteGuide.host(siteHostId);
    const preparation=inspection.entryId?`找到首页 index.html；本次涉及 ${inspection.files.length} 个网站文件。${inspection.issues.length?'下面这些线索值得先核对。':'可以继续做实际检查和部署准备。'}`:'先让导师帮你形成网站文件，再一起检查和准备发布。';
    return `<section class="workshop-site-publish"><header><span class="eyebrow">从文件到实际使用</span><h3>上线这一步，我陪你走</h3><p>先检查这一版，再选空间、实际打开，最后亲自更新。每次在对话里做一小步。</p></header><section class="site-publish-current"><h4>这一版的发布准备</h4><p>${esc(preparation)}</p>${inspection.issues.length?`<ul>${inspection.issues.slice(0,3).map(issue=>`<li><strong>${esc(issue.path||'当前项目')}</strong>：${esc(issue.message)}<small>${esc(issue.action)}</small></li>`).join('')}</ul>`:''}<p class="field-hint">这里只检查文件与源码线索；没有告警，也不表示功能、公开访问或中国大陆网络已经通过。</p><div class="workshop-actions">${button('site-diagnose',inspection.issues.length?'带我处理这一处':'带我实际检查','secondary',!!pending)}${button('download-site-package','下载仅网站文件','primary',!state().fileCount)}</div><p class="field-hint">发布包按页面引用整理；课堂笔记、未引用资料和执行记录留在项目备份里。</p></section><section><h4>选一条适合你的路径</h4><p class="field-hint">托管空间免费与域名免费分开看。境内可用要由实际访问确认，不以预览成功代替。</p><div class="site-host-options">${SiteGuide.hosts.map(host=>`<details class="site-host-card" data-site-host="${host.id}" ${siteHostId===host.id?'open':''}><summary><strong>${esc(host.name)}</strong><span>${esc(host.fit)}</span></summary><div><p><strong>免费范围：</strong>${esc(host.cost)}</p><p><strong>访问条件：</strong>${esc(host.access)}</p><p><strong>准备：</strong>${esc(host.needs)}</p>${button('choose-site-host','按这个方案带我做','secondary',!!pending,`data-site-host-id="${host.id}"`)}<div class="site-host-sources">${external(host.entry,'打开平台入口')}${host.sources.map(source=>external(source.url,source.title)).join('')}</div></div></details>`).join('')}</div><p class="field-hint">官方资料核对：${esc(SiteGuide.verifiedAt)}。使用前核对平台当前套餐；出现收费或不符合条件时可以换路径。</p></section>${provider?`<details class="site-host-walkthrough"><summary>${esc(provider.name)} · 需要时查看完整操作</summary><ol>${provider.steps.map(step=>`<li><strong>${esc(step.title)}</strong><p>${esc(step.do)}</p><small>观察：${esc(step.look)}</small></li>`).join('')}</ol><p class="field-hint">这是操作参考，实际进度以你在对话里带回的现象为准。</p></details>`:''}<section><h4>网址能打开之后，还要走一步</h4><p>在普通网络和手机流量查看当前版内容，实际试一个重要操作；然后由你选一处内容更新，部署到同一个项目并复看。</p><div class="workshop-actions">${button('site-verify','带我检查正式网址','secondary',!!pending)}${button('site-update','我来更新一次','secondary',!!pending)}</div></section></section>`;
  }
  function deliveryMarkup() {
    const delivery=record.delivery||{summary:'',url:'',note:'',confirmed:false},s=state();
    return `<section class="workshop-delivery-panel"><div class="section-heading"><h3>本次交付记录（选填）</h3>${button('toggle-delivery','返回产物','ghost')}</div><p>按你选择的用途记录一次实际交付或运行观察，不要求固定栏目、联系方式或他人反馈。</p>${record.delivery?`<p class="field-hint">${s.deliveryCurrent?(s.completed?'这次交付已由你确认。':'这份记录尚待确认。'):'产物已有变化，原交付记录保留，请按新内容复核。'}</p>`:''}<label class="form-group"><span class="input-label">这次交付了什么</span><input class="form-input" data-workshop-delivery-field="summary" maxlength="1000" value="${esc(delivery.summary)}"></label><label class="form-group"><span class="input-label">实际地址（选填）</span><input class="form-input" data-workshop-delivery-field="url" maxlength="2048" value="${esc(delivery.url)}"></label><span data-workshop-public-link>${external(delivery.url,'亲自打开地址','button secondary')}</span><label class="form-group"><span class="input-label">实际运行、使用或核查观察</span><textarea class="form-textarea" rows="5" maxlength="3000" data-workshop-delivery-field="note">${esc(delivery.note)}</textarea></label><div class="workshop-checks"><label><input type="checkbox" data-workshop-delivery-confirmed ${deliveryConfirmed?'checked':''}><span>我已经实际查看或使用这次文件/链接，并确认上述记录。</span></label></div><div class="workshop-actions">${button('record-delivery','保存本人确认','primary',!deliveryConfirmed||trim(delivery.summary).length<4)}</div><p class="field-hint">确认需要实际文件、有效链接或你提供的真实公开地址。这里不会替你发布或自动判定运行成功。</p>${publishGuide()}</section>`;
  }
  function changeSummary() {
    if(!chat().undo)return '';
    const titles=lastArtifactIds.map(id=>record.artifacts.find(item=>item.id===id)?.title).filter(Boolean);
    return `<p class="workshop-change-note">${titles.length?'已更新：'+esc(titles.join('、')):'作品会自动保存；需要撤销可打开更多操作。'}</p>`;
  }
  function studioMarkup() {
    const item=selected(),s=state();
    if(artifactTab==='preview'&&!isHTML(item))artifactTab='read';
    const list=record.artifacts.length?`<details class="workshop-artifact-picker"><summary><span>${esc(item?.title||'选择作品')}</span><small>切换 · ${s.artifactCount} 项</small></summary><div class="workshop-artifact-list" role="group" aria-label="项目产物">${record.artifacts.map(artifact=>`<button type="button" data-workshop-artifact="${artifact.id}" aria-pressed="${item?.id===artifact.id}"><span>${kindNames[artifact.kind]}</span><strong>${esc(artifact.title)}</strong></button>`).join('')}</div></details>`:'';
    const views=[...(item?[['read',item.kind==='file'&&!/\.md$/i.test(item.path)?'查看代码':'阅读作品'],['edit','编辑内容'],...(isHTML(item)?[['preview','预览作品']]:[])]:[]),...(s.fileCount?[['review','查看技术检查']]:[]),...(s.fileCount||record.history?.length?[['history','比较与恢复版本']]:[])];
    const quickViews=[...(item?(isHTML(item)?[['preview','网页预览'],['read','源码'],['review','验收检查']]:[...(siteEntry()?[['preview','网页预览']]:[]),['read',analysisProject?'报告阅读':'阅读作品'],['edit','编辑内容']]):[]),...(personalSite?[['publish','发布上线']]:[])];
    const quickTabs=quickViews.length?`<div class="workshop-quick-views" role="group" aria-label="当前作品视图">${quickViews.map(([id,label])=>`<button type="button" aria-pressed="${artifactTab===id}" data-workshop-artifact-tab="${id}">${label}</button>`).join('')}</div>`:'';
    const tabs=`<div class="workshop-view-navigation">${['edit','review','history'].includes(artifactTab)?`<button type="button" class="text-link" data-workshop-artifact-tab="${isHTML(item)?'preview':'read'}">← 回到作品</button><span>${({edit:'编辑内容',review:'技术检查',history:'版本对比'})[artifactTab]}</span>`:''}</div>`;
    let body;
    if(selectedAssetId){const asset=localAssets.find(item=>item.id===selectedAssetId);body=asset?`<section class="workshop-binary-asset"><h3>${esc(asset.name)}</h3><p>${asset.role==='input'?'这是本项目选择的原始文件。导师可以按你的请求读取工作表并运行分析。':'这是工具实际生成并保存的文件。'}</p><p class="field-hint">${Math.ceil(asset.size/1024)} KB · SHA256 ${asset.sha256.slice(0,16)}…</p>${button('download-asset','下载原文件','primary',false,`data-asset-id="${asset.id}"`)}${asset.mime==='image/png'?'<img class="workshop-tool-image" data-tool-image="'+asset.id+'" alt="'+esc(asset.name)+'">':''}${button('back-to-artifact','返回作品','ghost')}</section>`:'<p>这个文件尚未载入。</p>';}
    else if(deliveryOpen)body=deliveryMarkup();
    else if(artifactTab==='publish')body=sitePublishMarkup();
    else if(artifactTab==='review')body=reviewMarkup();
    else if(artifactTab==='history')body=historyMarkup();
    else if(!item)body='<div class="workshop-empty"><h3>对话中按需要形成产物</h3><p>项目笔记、计划、代码文件和链接会放在这里。先说你想做什么，不用填固定资料。</p></div>';
    else body=`${changeSummary()}<div class="workshop-artifact-heading"><h3>${esc(item.title)}</h3>${button('download-artifact',item.kind==='note'||item.kind==='plan'?'下载 MD':'下载','secondary')}</div>${artifactTab==='edit'?artifactEditor(item):artifactTab==='preview'?previewMarkup(item):artifactRead(item)}`;
    return `<header class="workshop-studio-header">${quickTabs}<div class="workshop-output-label ${quickViews.length?'has-quick-views':''}"><strong>${isHTML(item)?'网页预览':analysisProject?'报告与图表':'我的作品'}</strong><p>${item?'想改哪里，直接在对话里说。':'对话中形成的作品会出现在这里。'}</p></div><div class="workshop-actions">${button('close-studio','回到聊天')}</div><details class="workshop-artifact-tools"><summary>更多操作</summary><div class="workshop-tools-menu"><div class="workshop-more-views">${views.map(([id,label])=>`<button type="button" class="button ghost" aria-pressed="${artifactTab===id}" data-workshop-artifact-tab="${id}">${label}</button>`).join('')}</div>${chat().undo?button('undo-coach','撤销最近修改','ghost'):''}${button('download-package','下载全部文件','ghost',!s.fileCount)}${button('add-note','新增笔记','ghost')}${button('add-file','新增文件','ghost')}${button('toggle-delivery','记录交付（选填）','ghost')}${button('export-record','备份项目','ghost')}</div></details></header>${list}${fileShelf()}${tabs}<div class="workshop-studio-body" data-output-kind="${isHTML(item)?'website':item?.kind==='file'&&/\.md$/i.test(item.path)?'report':'other'}">${body}<p class="workshop-error" role="alert" data-workshop-error>${esc(actionError)}</p></div>`;
  }
  function releasePreview(){previewObserver?.disconnect();previewObserver=null;}
  function fitPreview(){
    const wrapper=q('.workshop-preview-frame-wrap'),frame=q('.workshop-preview-frame');if(!wrapper||!frame)return;
    const target=wrapper.dataset.size==='mobile'?375:960;wrapper.style.height='';const cssHeight=typeof window.getComputedStyle==='function'?parseFloat(window.getComputedStyle(wrapper).height):0;
    const height=cssHeight>0?cssHeight:Math.max(340,Math.min(680,(window.innerHeight||820)-360)),width=wrapper.clientWidth||wrapper.getBoundingClientRect().width||target,scale=Math.min(1,width/target);
    Object.assign(wrapper.style,{position:'relative',overflow:'hidden',height:height+'px'});
    Object.assign(frame.style,{position:'absolute',top:'0',left:'0',width:target+'px',minWidth:target+'px',maxWidth:'none',height:Math.ceil(height/scale)+'px',transformOrigin:'top left',transform:'scale('+scale+')'});frame.setAttribute('scrolling','auto');
  }
  function mountAssetImages(){if(!assetStore)return;for(const image of main.querySelectorAll('[data-tool-image]'))assetStore.read(projectId,image.dataset.toolImage).then(asset=>{if(image.isConnected&&asset.mime==='image/png'){const url=URL.createObjectURL(new Blob([asset.bytes],{type:asset.mime}));image.onload=image.onerror=()=>URL.revokeObjectURL(url);image.src=url;}}).catch(failure=>error(failure.message));}
  function mountPreview(){releasePreview();mountAssetImages();const wrapper=q('.workshop-preview-frame-wrap');if(!wrapper)return;fitPreview();if(typeof window.ResizeObserver==='function'){previewObserver=new window.ResizeObserver(fitPreview);previewObserver.observe(wrapper);}}
  function renderStudio(){releasePreview();const node=q('[data-workshop-studio]');if(node){node.innerHTML=studioMarkup();mountPreview();}}
  function refreshProgress(){const s=state(),node=q('[data-workshop-progress-label]');if(node)node.textContent='项目工坊 · '+s.artifactCount+' 项产物'+(s.completed?' · 交付已确认':'');}
  function refreshDelivery(){
    const delivery=record.delivery||{summary:'',url:''},link=q('[data-workshop-public-link]');if(link)link.innerHTML=external(delivery.url,'亲自打开地址','button secondary');
    const checkbox=q('[data-workshop-delivery-confirmed]');if(checkbox)checkbox.checked=deliveryConfirmed;
    const btn=q('[data-workshop-action="record-delivery"]');if(btn)btn.disabled=!deliveryConfirmed||trim(delivery.summary).length<4;
  }
  function refreshComposer(){
    const editor=q('#workshop-chat-input'),send=q('[data-workshop-action="send-message"]');
    if(editor){editor.disabled=!!pending;editor.placeholder=modelConfig?'告诉我你的想法、参考，或当前想改的地方…':'先配置模型，再开始对话；输入会保留。';}
    if(send)send.disabled=!!pending||!!filesImporting||!modelConfig||!trim(editor?.value);
    for(const control of main.querySelectorAll('[data-workshop-attach], [data-workshop-action="attach-files"]'))control.disabled=!!pending||!!filesImporting;
    q('#workshop-chat-form')?.setAttribute('aria-busy',String(!!pending||!!filesImporting));
    const label=q('[data-workshop-model]');if(label){label.textContent=modelLabel();label.dataset.state=modelIssue;}
    const settings=q('[data-workshop-action="model-settings"]');if(settings)settings.textContent=modelConfig?'模型设置':'配置模型';
    const hint=q('[data-workshop-chat-input-help]');if(hint)hint.textContent=filesImporting?'资料正在保存，完成后即可发送。':modelConfig?'Enter 发送 · Shift + Enter 换行':'连接模型后才能获得 AI 回复，已有产物仍可阅读、编辑和下载。';
    const suggest=q('[data-workshop-suggestions]');if(suggest)suggest.innerHTML=suggestions();
    const retry=q('[data-workshop-action="retry-message"]');if(retry)retry.disabled=!!pending||!!filesImporting||!modelConfig;
    for(const action of ['review-with-ai','guide-acceptance','refine-project','prepare-delivery','run-preview-check','checkpoint-version','restore-version','start-site-publish','choose-site-host','site-diagnose','site-verify','site-update'])for(const control of main.querySelectorAll(`[data-workshop-action="${action}"]`))control.disabled=!!pending||!!probeRequest||(action==='checkpoint-version'&&!state().fileCount);
    for(const control of main.querySelectorAll('.workshop-project-header-actions :is([data-workshop-action="download-package"],[data-workshop-action="download-site-package"])'))control.disabled=!state().fileCount;
    refreshSaveMessage();refreshProgress();
  }
  function scrollChat(force=false){const node=q('[data-workshop-chat-log]');if(node&&(force||node.scrollHeight-node.scrollTop-node.clientHeight<100))node.scrollTop=node.scrollHeight;}
  function refreshChat(force=false){const messages=q('[data-workshop-messages]');if(messages)messages.innerHTML=chat().messages.map(messageMarkup).join('');const outgoing=q('[data-workshop-outgoing]');if(outgoing)outgoing.innerHTML=outgoingMarkup();refreshComposer();scrollChat(force);}
  function clearPendingNotice(request){if(request?.noticeTimer!==undefined)window.clearTimeout(request.noticeTimer);}
  function cancelPending(reason){cancelPreviewCheck();if(!pending)return;const request=pending;pending=null;clearPendingNotice(request);request.controller.abort();failedMessage=true;requestError=reason||'已停止等待，原消息保留，可重试或编辑。';save();if(current()&&detailCurrent())refreshChat();}
  async function sendMessage(value,{intent}={}){
    const text=trim(value);if(!text||text.length>1200||pending||filesImporting||!current()||!detailCurrent())return;
    const requestIntent=intent==='review'||text===reviewRequests['review-with-ai']?'review':'coach';
    cancelPreviewCheck();
    loadModelConfig();commit(P.setChat(record,{outbox:text}));
    if(!modelConfig){failedMessage=false;requestError='先点“配置模型”，连接后再和 AI 继续。输入已保留。';const editor=q('#workshop-chat-input');if(editor)editor.value=text;refreshChat();return;}
    if(requestIntent==='review'&&P.files(record).some(isHTML)){
      const entry=isHTML(selected())?selected():P.files(record).find(item=>item.path==='index.html')||P.files(record).find(isHTML);
      const fresh=previewReport&&previewReport.entryId===entry?.id&&JSON.stringify(previewReport.fileVersions.slice().sort((a,b)=>a.id.localeCompare(b.id)))===fileVersionsKey(record);
      if(!fresh&&(!await runPreviewCheck()||chat().outbox!==text||!current()||!detailCurrent()))return;
    }
    const request={controller:new AbortController(),partial:'',revision:record.revision,intent:requestIntent};pending=request;failedMessage=false;requestError='';const editor=q('#workshop-chat-input');if(editor)editor.value='';refreshChat(true);
    request.noticeTimer=window.setTimeout(()=>{if(pending!==request||!current()||!detailCurrent())return;request.slow=true;const hint=q('[data-workshop-pending-hint]');if(hint)hint.textContent='导师还在整理回复或生成文件，可以继续等待，也可以停止。';},15000);
    try{
      const initialRecord=record,changedIds=new Set();
      const delta=partial=>{if(pending!==request||!current()||!detailCurrent())return;request.partial=String(partial||'');request.progress='';const stream=q('[data-workshop-stream]');if(stream)stream.textContent=request.partial;scrollChat();};
      const executor=assetStore&&window.AcademyWorkshopTools?window.AcademyWorkshopTools.create({store:assetStore,onEvent:toolEvent}):null;
      let nextRecord;
      if(Agent&&executor){
      localAssets=(await assetStore.list(projectId)).map(AssetAPI.manifest);
        lastToolResults=await readToolResults(localAssets,lastToolResults);
        if(pending!==request||request.controller.signal.aborted||!current()||!detailCurrent())return;
        nextRecord=await Agent.run(modelConfig,{record,message:text,review:inspectProject(),assets:localAssets,toolResults:lastToolResults,intent:requestIntent},{signal:request.controller.signal,onDelta:delta,onEvent:toolEvent,availableTools:executor.available(),executeTool:executor.execute,
          onRecord(next,meta){if(pending!==request||!current()||!detailCurrent()||record.revision!==request.revision)return false;for(const item of next.artifacts){const before=record.artifacts.find(existing=>existing.id===item.id);if(!before||before.revision!==item.revision)changedIds.add(item.id);}record=next;request.revision=next.revision;save();if(meta.phase!=='final')renderStudio();return true;}});
      }else{const response=await Coach.reply(modelConfig,{record,message:text,review:inspectProject(),intent:requestIntent},{signal:request.controller.signal,onDelta:delta});nextRecord=Coach.apply(record,response,text);for(const item of response.artifacts||[])changedIds.add(item.id);}
      if(pending!==request)return;if(!current()||!detailCurrent()){cancelPending('已离开项目对话，消息保留。');return;}if(record.revision!==request.revision){cancelPending('产物已有新修改，旧回复没有覆盖你的内容。');return;}
      const focusChanged=nextRecord.selectedArtifactId!==initialRecord.selectedArtifactId;
      record=nextRecord;selectedAssetId='';clearPendingNotice(request);pending=null;failedMessage=false;requestError='';lastToolResults=[];lastArtifactIds=[...changedIds];deliveryConfirmed=!!record.delivery?.confirmed&&state().deliveryCurrent;
      const item=selected();if(lastArtifactIds.length||focusChanged){artifactTab=isHTML(item)?'preview':'read';deliveryOpen=false;}history.replaceState(null,'',urlFor(item?.id));save();renderStudio();refreshChat(true);
      await loadAssets();
    }catch(failure){if(pending!==request)return;if(!current()||!detailCurrent()){cancelPending('已离开项目对话，消息保留。');return;}if(Array.isArray(failure.toolResults))lastToolResults=failure.toolResults.slice(-6);clearPendingNotice(request);pending=null;failedMessage=true;requestError=failure?.code==='response'?failure.message:({dependency:'项目对话组件未能更新，请重试；现有配置已保留。',timeout:'等待模型回复超时，已保存的项目产物不受影响。',authentication:'密钥验证未通过，请检查设置。',connection:'暂时连不上模型，请检查网络与跨域设置。'})[failure?.code]||failure?.message||'暂时没有收到模型回复。';requestError+=' 原消息已保留。';save();refreshChat(true);if(failure?.diagnostic){const container=q('[data-workshop-outgoing]'),details=document.createElement('details'),summary=document.createElement('summary'),pre=document.createElement('pre');summary.textContent='组件诊断';pre.textContent=JSON.stringify(failure.diagnostic);details.append(summary,pre);container?.append(details);}await loadAssets();}
  }
  function render(id,artifactId){
    releasePreview();if(id&&id!==projectId){main.innerHTML='<div class="empty-state"><h1>没有找到这个项目</h1><a href="#/workshop">返回实战工坊</a></div>';return;}
    if(!id){cancelPending('已离开项目对话，消息保留。');main.innerHTML=`<div class="page-heading"><div><p class="eyebrow">实战工坊</p><h1>和 AI 一起做你想做的项目。</h1><p>边聊边整理想法，按需要留下笔记、计划、文件与实际观察。</p></div><a class="button secondary" href="#/route">查看课程</a></div>${warning()}${overviewCard()}`;return;}
    if(artifactId&&record.artifacts.some(item=>item.id===artifactId))record=P.select(record,artifactId);
    else if(!record.selectedArtifactId&&record.artifacts.length)record=P.select(record,record.artifacts[0].id);
    welcome();loadModelConfig();save();loadAssets();const item=selected();if(item&&artifactTab==='read'&&isHTML(item))artifactTab='preview';
    main.innerHTML=`<div class="workshop-page workshop-chat-page workshop-design-studio ${analysisProject?'workshop-analysis-studio':''}"><header class="workshop-chat-header"><div class="workshop-project-heading"><a class="button secondary workshop-back-link" href="#/workshop">${icon('arrow')} 返回实战工坊</a><div><div class="workshop-heading-line"><h1>${esc(content.title)}</h1><span class="workshop-project-badge">${esc(content.levelLabel||'初级')} · ${state().completed?'已记录交付':'开放带教'}</span></div><p>${analysisProject?'左侧追问口径与核对结果，右侧阅读实际报告和图表':'左侧告诉教练怎么改，右侧看作品、切换预览并继续完善'}</p><span class="sr-only" data-workshop-progress-label></span></div></div><div class="workshop-project-header-actions">${button(personalSite?'download-site-package':'download-package',personalSite?'下载网站文件':analysisProject?'下载分析文件包':'下载作品文件包','primary',!state().fileCount)}</div></header>${warning()}<div class="workshop-chat-layout" data-mobile-open="${mobileOpen}"><section class="workshop-conversation" aria-label="AI 项目带教">${conversationMarkup()}</section><aside class="workshop-studio" data-workshop-studio aria-label="项目产物工作台">${studioMarkup()}</aside></div></div>`;refreshComposer();mountPreview();scrollChat(true);
  }
  function renderCurrentRoute(){const parts=location.hash.split('/');render(parts[2],parts[3]);}
  function newArtifact(kind){
    cancelPending('你新增了产物，旧请求取消，消息保留。');const id='artifact-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8);
    const item={id,kind,title:kind==='file'?'未命名文件':'未命名笔记',content:'',path:kind==='file'?'untitled-'+Date.now().toString(36)+'.html':''};
    commit(P.select(P.upsert(record,item),id));deliveryConfirmed=false;artifactTab='edit';deliveryOpen=false;history.replaceState(null,'',urlFor(id));renderStudio();
  }
  function readArtifactField(target){
    const item=selected();if(!item)return;cancelPending('你手动修改了产物，旧请求已取消，原消息保留。');
    const value={id:item.id,kind:item.kind,title:item.title,content:item.content,path:item.path,[target.dataset.workshopArtifactField]:target.value};
    commit(P.upsert(record,value));deliveryConfirmed=false;lastArtifactIds=[];refreshComposer();
    const saved=selected();
    const title=q('.workshop-artifact-heading h3');if(title)title.textContent=saved.title;
    const listTitle=q(`[data-workshop-artifact="${saved.id}"] strong`);if(listTitle)listTitle.textContent=saved.title;
    const path=q('.workshop-artifact-heading .field-hint');if(path)path.textContent=saved.path;
    const node=q('[data-workshop-error]');if(node)node.textContent='';
  }
  function editDelivery(target){
    cancelPending('你更新了交付记录，旧请求取消，消息保留。');
    const previous=record.delivery||{summary:'',url:'',note:''};deliveryConfirmed=false;
    commit(P.recordDelivery(record,{summary:previous.summary,url:previous.url,note:previous.note,[target.dataset.workshopDeliveryField]:target.value,confirmed:false}));refreshDelivery();
  }
  function requestRefinement(){
    if(pending)return;cancelPreviewCheck();const text='我实际看到的问题是：\n我希望改成：\n请先帮我改最影响效果的一处，说明改了什么，并带我用同一动作复测。';
    commit(P.setChat(record,{outbox:text}));failedMessage=false;requestError='';mobileOpen=false;q('.workshop-chat-layout')?.setAttribute('data-mobile-open','false');const editor=q('#workshop-chat-input');if(editor){editor.value=text;editor.focus();}refreshChat(true);
  }
  const reviewRequests={
    'review-with-ai':'请直接深度评审当前这一版的内容和视觉，生成一份有标题、分节、加粗重点和优先级的 Markdown 报告。先给总体判断与最值得先改的三件事，再分别深入分析内容表达和视觉设计。每项指出具体原文、位置或源码/布局依据、对读者的影响，以及可执行的改写或版式方案；同时写出值得保留的部分和无法判断的边界。请以专业评审意见为主，不要只指导我去检查，不要修改现有作品或替我确认交付。把完整报告放在右侧产物，聊天只讲最关键结论。',
    'guide-acceptance':'我不熟悉专业验收。请围绕当前这一版和我想达成的用途，带我实际验收一项：去哪里、做什么、预期看到什么，以及我该怎样把观察发给你。先不要替我说已经通过，也不要一下丢给我整张检查表。',
    'prepare-delivery':'请帮我准备这次交付：根据真实记录说明已经检查什么、还有什么需要我实际核查。整理可用文件、打开方法和成果说明；如果我选择公开分享，再给适合这个项目的发布与访问验证步骤。不要替我确认交付，也不要把下载当成已经上线。'
  };
  main.addEventListener('input',event=>{
    if(!current()||!detailCurrent())return;const target=event.target;
    try{if(target.id==='workshop-chat-input'){cancelPreviewCheck();commit(P.setChat(record,{outbox:target.value}));requestError='';failedMessage=false;const node=q('[data-workshop-outgoing]');if(node)node.innerHTML='';refreshComposer();}else if(target.matches('[data-workshop-artifact-field]'))readArtifactField(target);else if(target.matches('[data-workshop-delivery-field]'))editDelivery(target);}catch(failure){error(failure.message+' 当前输入仍留在编辑框，尚未覆盖已保存内容。');}
  });
  main.addEventListener('change',event=>{
    if(!current())return;const target=event.target;
    if(target.matches('[data-workshop-attach]')){const files=Array.from(target.files||[]);target.value='';addFiles(files).catch(failure=>error(failure.message));return;}
    if(target.matches('[data-workshop-help-topic]')){helpTopic=target.value;const node=q('[data-workshop-chat-help]');if(node)node.innerHTML=helpMarkup();}
    if(target.matches('[data-workshop-delivery-confirmed]')){cancelPending('你正在核对本次交付，旧请求取消，原消息保留。');deliveryConfirmed=target.checked;refreshDelivery();}
  });
  main.addEventListener('submit',event=>{if(event.target.id!=='workshop-chat-form'||!current())return;event.preventDefault();sendMessage(q('#workshop-chat-input').value);});
  main.addEventListener('keydown',event=>{if(event.target.id==='workshop-chat-input'&&event.key==='Enter'&&!event.shiftKey&&!event.isComposing&&event.keyCode!==229){event.preventDefault();sendMessage(event.target.value);}});
  main.addEventListener('click',async event=>{
    const target=event.target;
    const asset=target.closest('[data-workshop-asset]');if(asset&&current()){selectedAssetId=asset.dataset.workshopAsset;renderStudio();return;}
    const version=target.closest('[data-workshop-version]');if(version&&current()&&detailCurrent()){historySelectedId=version.dataset.workshopVersion;historyView='before';artifactTab='history';renderStudio();return;}
    const artifact=target.closest('[data-workshop-artifact]');if(artifact&&current()){selectedAssetId='';cancelPreviewCheck();commit(P.select(record,artifact.dataset.workshopArtifact));const item=selected();artifactTab=isHTML(item)?'preview':'read';deliveryOpen=false;history.replaceState(null,'',urlFor(item?.id));renderStudio();return;}
    const tab=target.closest('[data-workshop-artifact-tab]');if(tab&&current()){selectedAssetId='';artifactTab=tab.dataset.workshopArtifactTab;if(artifactTab==='preview'&&!isHTML(selected())&&siteEntry())commit(P.select(record,siteEntry().id));deliveryOpen=false;renderStudio();return;}
    const suggestion=target.closest('[data-workshop-suggestion]');if(suggestion&&current()){await sendMessage(suggestion.dataset.workshopSuggestion);return;}
    const course=target.closest('[data-workshop-course]');if(course&&current()){try{cancelPending('补课前已保留原消息。');const artifactId=record.artifacts.some(item=>item.id===course.dataset.workshopReturnArtifact)?course.dataset.workshopReturnArtifact:record.selectedArtifactId;commit(P.setHelp(record,{courseSlug:course.dataset.workshopCourse,artifactId,issue:course.dataset.workshopIssue}));}catch(failure){event.preventDefault();error(failure.message);}return;}
    const node=target.closest('[data-workshop-action]');if(!node||node.disabled||node.dataset.workshopProject!==projectId)return;const action=node.dataset.workshopAction;
    try{
      if(action==='export-record'){download('启程-项目记录.json',JSON.stringify(exportData(),null,2),'application/json');return;}
      if(action==='export-original'){if(brokenRaw!==null)download('启程-项目原始记录.txt',brokenRaw,'text/plain');return;}
      if(action==='download-package'){if(assetStore){const assets=await assetStore.list(projectId),files=window.AcademyWorkshopTools?.packageFiles?window.AcademyWorkshopTools.packageFiles(record,assets):P.files(record).map(item=>({name:item.path,bytes:new TextEncoder().encode(item.content).buffer}));if(!window.AcademyWorkshopTools?.packageFiles)for(const asset of assets)files.push({name:(asset.role==='input'?'input/':'output/')+asset.name,bytes:asset.bytes});download(projectId+'.zip',files.length?AssetAPI.zip(files):P.zip(record),'application/zip');}else download(projectId+'.zip',P.zip(record),'application/zip');return;}
      if(action==='load-remote'&&remoteRecord){cancelPreviewCheck();if(pending){clearPendingNotice(pending);pending.controller.abort();pending=null;}record=remoteRecord;remoteRecord=null;writeBlocked=false;storageWarning='';requestError='';failedMessage=false;lastArtifactIds=[];renderCurrentRoute();return;}
      if(action==='keep-local'&&remoteRecord){openDialog('继续使用本页项目？','<p>本页对话和产物会替换其他标签页刚保存的版本，可以先导出本页记录。</p>',`<button class="button secondary" data-action="close-dialog">先保留两份</button><button class="button primary" data-workshop-confirm-local="${projectId}">使用本页项目</button>`);return;}
      if(!current()||!detailCurrent())return;
      if(action==='download-site-package'&&personalSite){
        if(!Site||!AssetAPI)throw Error('网站发布文件组件尚未载入，请刷新后重试。');
        const source=record,revision=record.revision,assets=assetStore?await assetStore.list(projectId):[];
        if(!current()||record!==source||record.revision!==revision)throw Error('网站文件刚有更新，请确认当前版后重新下载。');
        const files=Site.deploymentFiles(source,assets);download('personal-site-publish.zip',AssetAPI.zip(files),'application/zip');return;
      }
      if(personalSite&&['start-site-publish','choose-site-host','site-diagnose','site-verify','site-update'].includes(action)){
        if(!SiteGuide)throw Error('上线带教资料尚未载入，请刷新后重试。');
        const provider=action==='choose-site-host'?SiteGuide.host(node.dataset.siteHostId):null;
        if(action==='choose-site-host'&&!provider)return;
        if(provider)siteHostId=provider.id;
        selectedAssetId='';deliveryOpen=false;artifactTab='publish';renderStudio();
        const requestAction=provider?'host':({'start-site-publish':'publish','site-diagnose':'diagnose','site-verify':'verify','site-update':'update'})[action];
        if(mobileOpen){mobileOpen=false;q('.workshop-chat-layout')?.setAttribute('data-mobile-open','false');}
        await sendMessage(SiteGuide.actionPrompt(requestAction,provider?.id));
        if(current()){artifactTab='publish';renderStudio();}
        return;
      }
      if(action==='attach-files'){event.preventDefault();if(!pending&&!filesImporting)q('[data-workshop-attach]')?.click();return;}
      if(own(reviewRequests,action)){if((action==='review-with-ai'||action==='guide-acceptance')&&!await runPreviewCheck())return;if(current()&&detailCurrent())await sendMessage(reviewRequests[action],{intent:action==='review-with-ai'?'review':'coach'});return;}
      if(action==='run-preview-check'){await runPreviewCheck();return;}
      if(action==='refine-project'){requestRefinement();return;}
      if(action==='expand-preview'){expandPreview();return;}
      if(action==='checkpoint-version'){cancelPending('保存版本前已保留原消息。');const files=P.files(record),next=P.checkpoint(record,'手动保存 · 第 '+record.revision+' 版'),saved=next.history.some(version=>version.files.length===files.length&&files.every(file=>version.files.some(before=>before.id===file.id&&before.path===file.path&&before.content===file.content)));commit(next);artifactTab='history';historySelectedId='';historyView='before';renderStudio();if(!saved)error('当前文件集超出了本机历史版本的可用容量，请先下载文件包保留这一版。');return;}
      if(action==='version-before'||action==='version-current'){historyView=action==='version-before'?'before':'current';renderStudio();return;}
      if(action==='restore-version'){const snapshot=versionSelection();if(snapshot)openDialog('恢复这份文件版本？',`<p>将文件恢复为“${esc(snapshot.label)}”。恢复前会保存现在的文件；当前聊天、项目笔记和偏好继续保留。</p>`,`<button class="button secondary" data-action="close-dialog">继续比较</button><button class="button primary" data-workshop-confirm-restore="${esc(snapshot.id)}">恢复文件版本</button>`);return;}
      if(action==='download-asset'){const asset=await assetStore.read(projectId,node.dataset.assetId);download(asset.name,asset.bytes,asset.mime);return;}
      if(action==='back-to-artifact'){selectedAssetId='';renderStudio();return;}
      if(action==='send-message'){event.preventDefault();await sendMessage(q('#workshop-chat-input').value);return;}
      if(action==='retry-message'){await sendMessage(chat().outbox);return;}
      if(action==='edit-message'){failedMessage=false;requestError='';const editor=q('#workshop-chat-input');if(editor){editor.value=chat().outbox;editor.focus();}refreshChat();return;}
      if(action==='stop-message'){cancelPending();return;}
      if(action==='model-settings'){ctx.openModelSettings?.();return;}
      if(action==='open-studio'||action==='close-studio'){mobileOpen=action==='open-studio';q('.workshop-chat-layout')?.setAttribute('data-mobile-open',String(mobileOpen));fitPreview();return;}
      if(action==='preview-desktop'||action==='preview-mobile'){previewSize=action==='preview-mobile'?'mobile':'desktop';renderStudio();return;}
      if(action==='download-artifact'){const item=selected();if(!item)return;const extension=item.kind==='link'?'.txt':'.md',title=item.title.replace(/[\\/:*?"<>|]/g,'_');const filename=item.kind==='file'?item.path.split('/').pop():title+(title.toLowerCase().endsWith(extension)?'':extension);download(filename,item.content,item.kind==='file'&&isHTML(item)?'text/html':item.kind==='file'&&/\.css$/i.test(item.path)?'text/css':item.kind==='file'&&/\.js$/i.test(item.path)?'text/javascript':item.kind==='file'?'text/plain':item.kind==='link'?'text/plain':'text/markdown');return;}
      if(action==='add-note'||action==='add-file'){newArtifact(action==='add-file'?'file':'note');return;}
      if(action==='toggle-delivery'){deliveryOpen=!deliveryOpen;if(deliveryOpen)artifactTab='read';renderStudio();return;}
      if(action==='undo-coach'){cancelPending('撤销前已停止旧请求，消息保留。');commit(P.undo(record));lastArtifactIds=[];deliveryConfirmed=!!record.delivery?.confirmed&&state().deliveryCurrent;artifactTab=isHTML(selected())?'preview':'read';renderStudio();refreshChat();return;}
      if(action==='record-delivery'){cancelPending('正在保存本人确认，原消息保留。');const value=record.delivery||{summary:'',url:'',note:''};commit(P.recordDelivery(record,{summary:value.summary,url:value.url,note:value.note,confirmed:deliveryConfirmed}));renderStudio();toast('已保存你对这次实际交付的确认。');}
    }catch(failure){error(failure.message);}
  });
  document.addEventListener('click',event=>{const target=event.target.closest('[data-workshop-confirm-restore]');if(!target||!current()||!detailCurrent())return;try{cancelPending('恢复文件前已保留原消息。');commit(P.restoreVersion(record,target.dataset.workshopConfirmRestore));closeDialog();lastArtifactIds=[];historySelectedId='';historyView='current';artifactTab='history';deliveryConfirmed=!!record.delivery?.confirmed&&state().deliveryCurrent;renderStudio();refreshChat();toast('已恢复文件，当前聊天与笔记保留。');}catch(failure){error(failure.message);}});
  document.addEventListener('click',event=>{if(event.target.closest('[data-workshop-confirm-local]')?.dataset.workshopConfirmLocal===projectId&&remoteRecord){remoteRecord=null;writeBlocked=false;storageWarning='';closeDialog();save();if(current())renderCurrentRoute();}});
  window.addEventListener('academy-model-config-changed',()=>{loadModelConfig();if(current())refreshComposer();});
  window.addEventListener('focus',()=>{loadModelConfig();if(current())refreshComposer();});
  window.addEventListener('hashchange',()=>{if(!current()||!detailCurrent()){cancelPending('已离开项目对话，消息保留。');releasePreview();}});
  window.addEventListener('pagehide',()=>{cancelPending('已离开页面，消息保留。');releasePreview();save();});
  window.addEventListener('resize',fitPreview);
  window.addEventListener('storage',event=>{
    if(event.key===modelStorageKey){loadModelConfig();if(current())refreshComposer();return;}if(event.key!==storageKey||event.newValue===lastSerialized)return;
    try{const incoming=event.newValue===null?P.create(projectId):P.normalize(JSON.parse(event.newValue));if(incoming.projectId!==projectId)throw new Error('项目记录不匹配');const focused=main.contains(document.activeElement)&&document.activeElement.matches?.('input,textarea,select');
      if(remoteRecord||(current()&&(focused||pending||probeRequest))){remoteRecord=incoming;cancelPending('其他标签页更新了项目，原消息保留，请先选择记录。');refreshSaveMessage();if(current()&&!q('.workshop-storage-warning'))(q('.workshop-chat-page')||main).insertAdjacentHTML('afterbegin',warning());}
      else{record=incoming;remoteRecord=null;lastSerialized=event.newValue;lastArtifactIds=[];deliveryConfirmed=!!record.delivery?.confirmed&&state().deliveryCurrent;if(current())renderCurrentRoute();else ctx.onProgress?.();}
    }catch{writeBlocked=true;storageWarning='其他标签页记录无法读取，本页对话和产物已保留，请先导出再核查。';refreshSaveMessage();}
  });
  function overviewCard(){
    const s=state(),started=record.artifacts.length||chat().messages.some(message=>message.role==='user')||trim(chat().outbox);
    return `<section class="surface-card workshop-overview-card workshop-project-card ${started?'has-project-work':''}" data-workshop-card="${projectId}" data-workshop-category="${presentation.filter}"><div class="workshop-card-copy"><div class="workshop-card-top"><div><span class="workshop-category-tag">${presentation.category}</span>${started?`<span class="workshop-state-tag">${s.completed?'已记录交付':'进行中'}</span>`:''}</div><span class="workshop-level-tag">${esc(content.levelLabel||'初级')}</span></div><h2>${esc(content.title)}</h2><div class="workshop-card-material"><p><strong>输入素材：</strong>${esc(presentation.input)}</p><p><strong>实际产物：</strong>${esc(presentation.outcome)}</p></div></div><div class="workshop-card-footer"><span>${started?(s.fileCount?'已留下 '+s.fileCount+' 个文件，随时继续打磨':'已开始讨论，方向和记录保留'):'按你的目标，从一个小版开始'}</span><a class="button ${started?'primary':'secondary'}" href="${urlFor(record.selectedArtifactId)}">${started?'继续实战':'进入实战'} ${icon('arrow')}</a></div></section>`;
  }
  function artifactsCard(){
    if(!record.artifacts.length&&!chat().messages.some(message=>message.role==='user')&&!trim(chat().outbox))return '';const s=state();
    return `<article class="artifact-card surface-card workshop-artifact"><span class="badge neutral">${esc(content.levelLabel||'实战')} · ${s.artifactCount} 项产物</span><h2>${esc(content.title)}</h2><p>${s.fileCount} 个文件，笔记、对话和项目选择均已保留。</p><div class="workshop-actions"><a class="button primary" href="${urlFor(record.selectedArtifactId)}">继续项目带教 ${icon('arrow')}</a>${button('download-package','下载文件包','secondary',!s.fileCount)}${button('export-record','导出项目记录','ghost')}</div></article>`;
  }
  function returnBanner(slug){const help=record.help;if(!help||help.courseSlug!==slug)return '';const item=record.artifacts.find(item=>item.id===help.artifactId);return `<aside class="workshop-return-banner"><div><strong>正在为自己的项目补课</strong><p>对话与产物已保留，学完回到${item?'“'+esc(item.title)+'”':'项目工作台'}继续。</p></div><a class="button secondary" href="${urlFor(item?.id)}">返回我的项目 ${icon('arrow')}</a></aside>`;}
  function normalizeData(raw){
    if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new Error('工坊备份应为项目记录表。');const proto=Object.getPrototypeOf(raw);if(proto!==null&&Object.getPrototypeOf(proto)!==null)throw new Error('工坊备份格式不正确。');
    if(Object.keys(raw).some(key=>key!==projectId)||!own(raw,projectId))throw new Error('工坊备份含未知项目或缺少项目记录。');const descriptor=Object.getOwnPropertyDescriptor(raw,projectId);if(descriptor.get||descriptor.set)throw new Error('工坊备份不能包含动态字段。');const clean=P.normalize(descriptor.value);if(clean.projectId!==projectId)throw new Error('工坊备份项目与记录不匹配。');return {[projectId]:clean};
  }
  function exportData(){return {[projectId]:P.normalize(record)};}
  function restoreEntries(raw){return [[storageKey,JSON.stringify(normalizeData(raw)[projectId])]];}
  function reload(raw){const clean=normalizeData(raw);cancelPreviewCheck();previewReport=null;previewError='';if(pending){clearPendingNotice(pending);pending.controller.abort();pending=null;}record=clean[projectId];writeBlocked=false;storageWarning='';brokenRaw=null;remoteRecord=null;lastSerialized=JSON.stringify(record);lastArtifactIds=[];requestError='';failedMessage=false;actionError='';deliveryOpen=false;deliveryConfirmed=!!record.delivery?.confirmed&&state().deliveryCurrent;artifactTab=isHTML(selected())?'preview':'read';if(current())renderCurrentRoute();else ctx.onProgress?.();}
  return {render,overviewCard,artifactsCard,returnBanner,exportData,normalizeData,restoreEntries,reload,status:state,storageKey};
};

window.createWorkshopUI = function(ctx){
  'use strict';
  const P=window.AcademyWorkshopProject,definitions=window.AcademyWorkshopCatalog||[window.AcademyWorkshopContent],instances=new Map();
  for(const definition of definitions)instances.set(definition.id,window.createSingleWorkshopUI({...ctx,workshopDefinition:definition}));
  let helpProjectId='',catalogFilter='all';
  ctx.main.addEventListener('click',event=>{const link=event.target.closest('[data-workshop-course]');if(link&&instances.has(link.dataset.workshopProject))helpProjectId=link.dataset.workshopProject;});
  function active(){return instances.get(location.hash.split('/')[2])||instances.get('personal-site');}
  function render(projectId,artifactId){
    if(projectId){const ui=instances.get(projectId);if(ui)ui.render(projectId,artifactId);else ctx.main.innerHTML='<div class="empty-state"><h1>没有找到这个实战</h1><a href="#/workshop">返回实战工坊</a></div>';return;}
    const snapshots=definitions.map(definition=>({definition,record:instances.get(definition.id).exportData()[definition.id]}));
    const started=snapshots.filter(({record})=>record.artifacts.length||record.chat.messages.some(message=>message.role==='user')||record.chat.outbox.trim()).sort((a,b)=>Date.parse(b.record.updatedAt||0)-Date.parse(a.record.updatedAt||0));
    const featured=started[0]||snapshots[0],status=P.status(featured.record),hasStarted=!!started.length;
    const title=hasStarted?featured.definition.title:'从想法，到自己的作品。';
    const headline=hasStarted?(status.completed?'Workshop · 已记录交付':'Active Workshop · 进行中'):'Open Workshop · 开放带教';
    ctx.main.innerHTML=`<div class="workshop-design-catalog"><section class="workshop-featured-banner surface-card"><div class="workshop-featured-copy"><span class="workshop-featured-eyebrow"><i aria-hidden="true"></i>${headline}</span><h1>${ctx.esc(title)}</h1><p>${hasStarted?ctx.esc(featured.definition.summary):'选一个想完成的项目，边聊边形成自己的作品。首版之后，继续核对、改进和准备交付。'}</p></div><div class="workshop-featured-actions"><div class="workshop-featured-progress"><span>${hasStarted?'已留下的产物':'项目选择'}</span><strong>${hasStarted?status.artifactCount+' 项产物':definitions.length+' 个实战'}</strong></div><a class="button primary" href="#/workshop/${featured.definition.id}${featured.record.selectedArtifactId?'/'+featured.record.selectedArtifactId:''}">${ctx.icon('arrow')}${hasStarted?'继续实战带教':'开始一个自己的项目'}</a></div></section><section class="workshop-filterbar"><div class="workshop-filter-buttons" role="group" aria-label="实战方向">${[['all','全部实战 ('+definitions.length+')'],['work','工作提效'],['life','日常生活'],['learn','学习成长'],['create','创作表达']].map(([id,label])=>`<button type="button" data-workshop-filter="${id}" aria-pressed="${catalogFilter===id}" class="${catalogFilter===id?'active':''}">${label}</button>`).join('')}</div><span class="workshop-catalog-count">${definitions.length} 个开放实战 · 对话即出稿</span></section><div class="workshop-catalog workshop-design-grid">${['beginner','intermediate','advanced'].map(level=>{const projects=definitions.filter(item=>(item.level||'beginner')===level);return projects.length?`<section class="workshop-level" aria-label="${({beginner:'初级',intermediate:'中级',advanced:'高级'})[level]}实战"><h2 class="sr-only">${({beginner:'初级',intermediate:'中级',advanced:'高级'})[level]}实战</h2><div class="workshop-level-projects">${projects.map(item=>instances.get(item.id).overviewCard()).join('')}</div></section>`:'';}).join('')}</div><p class="workshop-complexity-note">复杂度看完整交付中的依赖、核对与返工，不按知识难度或代码量分级。你可以按自己的目标往返调整，不必走固定步骤。</p></div>`;
    applyCatalogFilter();
  }
  function applyCatalogFilter(){if(location.hash.split('/')[1]!=='workshop'||location.hash.split('/')[2])return;let count=0;for(const card of ctx.main.querySelectorAll('[data-workshop-card]')){const matches=catalogFilter==='all'||card.dataset.workshopCategory===catalogFilter;card.hidden=!matches;if(matches)count++;}const counter=ctx.main.querySelector('.workshop-catalog-count');if(counter)counter.textContent=(catalogFilter==='all'?definitions.length:count)+' 个开放实战 · 对话即出稿';}
  ctx.main.addEventListener('click',event=>{const button=event.target.closest('[data-workshop-filter]');if(!button||location.hash.split('/')[1]!=='workshop'||location.hash.split('/')[2])return;catalogFilter=button.dataset.workshopFilter;for(const candidate of ctx.main.querySelectorAll('[data-workshop-filter]')){const active=candidate.dataset.workshopFilter===catalogFilter;candidate.classList.toggle('active',active);candidate.setAttribute('aria-pressed',String(active));}applyCatalogFilter();});
  function normalizeData(raw){
    if(!raw||typeof raw!=='object'||Array.isArray(raw)||!Object.keys(raw).length)throw new Error('工坊备份应包含项目记录。');
    const prototype=Object.getPrototypeOf(raw);if(prototype!==null&&Object.getPrototypeOf(prototype)!==null)throw new Error('工坊备份格式不正确。');
    const clean={};for(const id of Object.keys(raw)){if(!instances.has(id))throw new Error('工坊备份含未知项目。');const descriptor=Object.getOwnPropertyDescriptor(raw,id);if(descriptor.get||descriptor.set)throw new Error('工坊备份不能包含动态字段。');clean[id]=instances.get(id).normalizeData({[id]:descriptor.value})[id];}return clean;
  }
  function exportData(){return Object.assign({},...Array.from(instances.values(),ui=>ui.exportData()));}
  function restoreEntries(raw){const clean=normalizeData(raw);return Object.keys(clean).flatMap(id=>instances.get(id).restoreEntries({[id]:clean[id]}));}
  function reload(raw){const clean=normalizeData(raw);for(const id of Object.keys(clean))instances.get(id).reload({[id]:clean[id]});}
  function status(){if(location.hash.split('/')[2]&&instances.has(location.hash.split('/')[2]))return active().status();const states=Array.from(instances.values(),ui=>ui.status());return {completed:states.some(item=>item.completed),artifactCount:states.reduce((sum,item)=>sum+item.artifactCount,0),fileCount:states.reduce((sum,item)=>sum+item.fileCount,0),hasPreview:states.some(item=>item.hasPreview),deliveryCurrent:states.some(item=>item.deliveryCurrent)};}
  return {render,status,exportData,normalizeData,restoreEntries,reload,storageKey:instances.get('personal-site').storageKey,
    overviewCard:()=>`<section class="surface-card workshop-overview-card"><div><span class="badge neutral">初级 · 中级 · 高级</span><h2>跟着导师，做成一个自己的项目</h2><p>${definitions.length} 个实战，覆盖日常计划、个人表达、资料判断和小工具制作。首版之后，继续审稿、改进和验收。</p></div><a class="button primary" href="#/workshop">选择一个实战 ${ctx.icon('arrow')}</a></section>`,
    artifactsCard:()=>Array.from(instances.values(),ui=>ui.artifactsCard()).join(''),
    returnBanner:slug=>{const recent=instances.get(helpProjectId);if(recent?.returnBanner(slug))return recent.returnBanner(slug);const candidates=Array.from(instances.entries()).map(([id,ui])=>({ui,help:ui.exportData()[id].help})).filter(item=>item.help?.courseSlug===slug).sort((a,b)=>b.help.at.localeCompare(a.help.at));return candidates[0]?.ui.returnBanner(slug)||'';},
    blankData:()=>Object.fromEntries(definitions.map(definition=>[definition.id,P.create(definition.id)]))};
};
