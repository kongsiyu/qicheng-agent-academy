/* 启程 · Client-first learning application for work, life and interests. */
(() => {
  'use strict';
  const C = window.AgentCourseContent;
  const K = window.AgentLearningCore;
  const L = window.AcademyCourseLibrary;
  const W = window.AcademyCourseWorks;
  const WC = window.AcademyWorkshopProject;
  const STORAGE_KEY = 'qicheng.agent-academy.v1';
  const $ = (selector, root = document) => root.querySelector(selector);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const answerPreview = (text, style = 'output-preview') => `<div class="${style} answer-markdown">${window.AgentMarkdown.render(text)}</div>`;
  const answerEditorPreview = `<details class="answer-editor-preview"><summary>预览 Markdown</summary><div class="output-preview answer-markdown"></div></details>`;
  function updateAnswerPreview(details) {
    if (!details?.open || !details.matches('.answer-editor-preview')) return;
    const text = details.previousElementSibling.value;
    $('.answer-markdown', details).innerHTML = text.trim()
      ? window.AgentMarkdown.render(text)
      : '<p>粘贴回答后可在这里预览。</p>';
  }
  const icons = {
    work:'<rect x="4" y="7" width="16" height="14" rx="2"/><path d="M9 7V4h6v3M4 12h16"/>',
    restaurant:'<path d="M5 3v7m3-7v7M5 7h3M6.5 10v11M17 3v18M17 3c-4 4-4 9 0 9"/>',
    school:'<path d="m2 9 10-6 10 6-10 6zM6 12v6l6 3 6-3v-6M22 9v8"/>',
    palette:'<path d="M12 3a9 9 0 1 0 0 18h2a2 2 0 0 0 0-4h-1a2 2 0 0 1 0-4h3a5 5 0 0 0 5-5c0-3-4-5-9-5Z"/><path d="M7 8h.01M11 6h.01M16 7h.01M6 13h.01"/>',
    play:'<circle cx="12" cy="12" r="9"/><path d="m10 8 6 4-6 4z"/>',
    spark:'<path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5z"/>',
    coach:'<path d="M9 18h6m-6 3h6M7 14a7 7 0 1 1 10 0l-2 3H9z"/>',
    receipt:'<path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 7h6m-6 4h6m-6 4h4"/>',
    home:'<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
    route:'<circle cx="6" cy="5" r="2"/><circle cx="18" cy="19" r="2"/><path d="M6 7v7a4 4 0 0 0 4 4h6M8 5h6a4 4 0 0 1 0 8H9"/>',
    lab:'<path d="M9 3h6M10 3v6L4 19a1 1 0 0 0 1 2h14a1 1 0 0 0 1-2L14 9V3M7 15h10"/>',
    folder:'<path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    settings:'<path d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM9 3h6l1 3 3 1 2 5-2 5-3 1-1 3H9l-1-3-3-1-2-5 2-5 3-1z"/>',
    arrow:'<path d="M5 12h14m-6-6 6 6-6 6"/>',
    check:'<path d="m5 12 4 4L19 6"/>',
    book:'<path d="M12 5v15M3 4l9 2 9-2v15l-9 2-9-2z"/>',
    target:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
    clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    star:'<path d="m12 3 2.8 5.8 6.2.9-4.5 4.4 1.1 6.2L12 17.4l-5.6 2.9 1.1-6.2L3 9.7l6.2-.9z"/>',
    download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
    upload:'<path d="M12 16V4m-5 5 5-5 5 5M4 16v5h16v-5"/>',
    copy:'<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V3H3v13h5"/>',
    meeting:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 11h18m-14 4h4m-4 3h8"/>',
    research:'<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6M7 10h6m-3-3v6"/>',
    spreadsheet:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M8 9v11m7-11v11M3 14h18"/>',
    knowledge:'<path d="M4 3h12l4 4v14H4zM15 3v5h5M8 12h8m-8 4h6"/>',
    review:'<path d="M4 3h12l4 4v14H4zM8 12l2 2 5-5m-7 9h8"/>',
    weekly:'<path d="M4 20h16M7 16v-4m5 4V5m5 11V9"/>',
    chevron:'<path d="m9 5 7 7-7 7"/>',
    close:'<path d="m6 6 12 12M6 18 18 6"/>',
    info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v1"/>'
  };
  const iconAliases = {pdf:'knowledge',email:'meeting',feedback:'research',presentation:'weekly',cleanup:'spreadsheet',files:'folder'};
  const icon = name => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] || icons[iconAliases[name]] || icons.book}</svg>`;
  let storageAvailable = true;
  let loadWarning = '';
  let state;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    state = raw ? K.normalizeState(JSON.parse(raw), C, {strict:true}) : K.createState(C);
  } catch (error) {
    state = K.createState(C);
    loadWarning = '原有学习记录未能读取。你仍可使用课程，也可从备份恢复记录。';
  }
  const ui = {filter:'全部',search:'',choices:{},feedback:{}};
  let toastTimer, pendingBackup;
  const main = $('#main');
  const dialog = $('#app-dialog');
  const lessonById = id => C.lessons.find(item => item.id === id);
  const taskById = id => C.tasks.find(item => item.id === id);
  const getStats = () => K.getStats(state, C);
  const P = window.createProjectUI({C,K,esc,icon,answerPreview,answerEditorPreview,main,getState:()=>state,save:()=>persist({quiet:true}),toast,download,copyText,openDialog,closeDialog:()=>dialog.close()});
  const tutorCourses = window.AcademyTutorCatalog;
  const tutors = new Map();
  let workshopUI;
  function getTutor(slug) {
    const content=tutorCourses.find(course=>course.slug===slug);
    if (!content) return null;
    if (!tutors.has(slug)) tutors.set(slug,window.createTutorUI({
      main,esc,icon,answerPreview,openDialog,closeDialog:()=>dialog.close(),content,onProgress:updateShell,
      supportBanner:()=>workshopUI?.returnBanner(content.slug) || ''
    }));
    return tutors.get(slug);
  }
  const libraryUI = window.createCourseLibraryUI({
    courses:tutorCourses,tutors,main,esc,icon,openDialog,closeDialog:()=>dialog.close(),toast,download,onProgress:updateShell,render
  });
  const worksStore = W.createStore(tutorCourses);
  const workshopAssetsAPI=window.AcademyWorkshopAssets;
  const workshopAssetStore=workshopAssetsAPI?.createStore();
  const worksUI = window.createCourseWorksUI({courses:tutorCourses,main,esc,icon,toast,openDialog,closeDialog:()=>dialog.close(),download,store:worksStore});
  workshopUI = window.createWorkshopUI({main,esc,icon,toast,openDialog,closeDialog:()=>dialog.close(),download,copyText,
    courses:tutorCourses,answerPreview,assetStore:workshopAssetStore,openModelSettings:()=>getTutor('meeting').configureModel(),renderApp:render,onProgress:()=>{if(workshopUI)updateShell();}});
  const harnessUI=window.createHarnessPracticeUI?.({main,esc,icon,toast,openDialog,closeDialog:()=>dialog.close(),
    openModelSettings:()=>getTutor('meeting').configureModel(),
    getWebMaterials:courseId=>{if(courseId&&courseId!=='personal-site-delivery')return [];const record=workshopUI.exportData()['personal-site'];return (record?.artifacts||[]).filter(item=>item.kind==='file'&&/\.(?:html?|css|js|json|svg|txt|xml|webmanifest)$/i.test(item.path)||['note','plan'].includes(item.kind)).map(item=>({path:item.kind==='file'?'project/'+item.path:'materials/'+item.id+'.md',content:item.content}));}});
  const homeUI=window.createHomeUI?.({main,esc,icon,courses:tutorCourses,library:libraryUI,worksStore,answerPreview,openModelSettings:()=>getTutor('meeting').configureModel(),toast,copyText,saveWork:saveCoachWork,onProgress:updateShell});
  const labUI=window.createLabUI?.({main,esc,icon,worksStore,answerPreview,openModelSettings:()=>getTutor('meeting').configureModel(),toast,saveWork:saveCoachWork,onProgress:updateShell});
  const themePicker=$('#theme-picker');if(themePicker&&window.AcademyTheme)themePicker.innerHTML=window.AcademyTheme.selectorMarkup();
  const workflowCatalog = window.AcademyWorkflowContent;
  const workflows = new Map(workflowCatalog.map(definition => [definition.id, window.createWorkflowUI({
    definition, sampleInput:definition.sampleInput ?? taskById(definition.taskId).sampleInput,
    esc,icon,main,answerPreview,answerEditorPreview,copyText,download,today:K.today,toast,
    getState:()=>state.workflows?.[definition.id]?.record,
    save:record=>{
      state.workflows ||= {};
      state.workflows[definition.id] = {record,updatedAt:new Date().toISOString()};
      return persist({quiet:true});
    }
  })]));
  function workflowCards(entries) {
    return entries.length ? `<section class="workflow-catalog" aria-label="工作流实验"><h2>工作流实验</h2>${entries.map(entry=>entry.entry()).join('')}</section>` : '';
  }
  function saveCoachWork(record){return new Promise(resolve=>{openDialog('保存到我的成果',`<p class="field-hint">选择相关课程归档，保存文稿与本次核查提示。</p><label class="form-group"><span class="input-label">作品标题</span><input id="coach-save-title" class="form-input" maxlength="100" value="${esc(record.title)}"></label><label class="form-group"><span class="input-label">归档课程</span><select id="coach-save-course" class="form-select">${tutorCourses.map(c=>`<option value="${c.slug}" ${c.slug===(record.slug||'meeting')?'selected':''}>${esc(c.title)}</option>`).join('')}</select></label>`,`<button class="button secondary" data-action="close-dialog">取消</button><button type="button" class="button primary" id="coach-save-confirm">保存作品</button>`);let settled=false;const end=value=>{if(settled)return;settled=true;dialog.removeEventListener('close',closed);resolve(value);},closed=()=>end(false);dialog.addEventListener('close',closed);$('#coach-save-confirm').onclick=async event=>{const button=event.currentTarget,title=$('#coach-save-title').value.trim(),slug=$('#coach-save-course').value;if(!title){toast('给这份作品写一个标题。');return;}button.disabled=true;try{await worksStore.save({id:'coach-'+Date.now().toString(36),slug,title,text:record.text,note:(record.note||'').slice(0,2000),createdAt:new Date().toISOString(),file:null});const current=button.isConnected&&dialog.contains(button);end(true);if(current)dialog.close();toast('已保存到我的成果。');updateShell();}catch(error){toast(error.message);button.disabled=false;}};});}
  function toast(text) {
    clearTimeout(toastTimer); $('#toast').textContent = text; $('#toast').hidden = false;
    toastTimer = setTimeout(() => { $('#toast').hidden = true; }, 3600);
  }
  function persist({quiet=false}={}) {
    state.updatedAt = new Date().toISOString();
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      storageAvailable = true; $('#save-status').textContent = '已保存在本机';
      $('#storage-label').textContent = '学习记录保存在本机';
    } catch (error) {
      storageAvailable = false; $('#save-status').textContent = '本地保存不可用';
      $('#storage-label').textContent = '请导出备份保存进度';
      if (!quiet) toast('浏览器未能保存记录。请到设置导出备份。');
    }
    updateShell();
    return storageAvailable;
  }
  function activity(type,id) {
    state.activities.push({type,id,date:K.today(),at:new Date().toISOString()});
    if (state.activities.length > 3000) state.activities = state.activities.slice(-3000);
  }
  function bar(value) { return `<div class="progress-track" role="progressbar" aria-valuenow="${value}" aria-valuemin="0" aria-valuemax="100" aria-label="完成进度"><div class="progress-fill" style="width:${value}%"></div></div>`; }
  function pageHeading(eyebrow,title,description,actions='') {
    return `<div class="page-heading"><div><p class="eyebrow">${eyebrow}</p><h1>${title}</h1><p>${description}</p></div><div class="heading-actions">${actions}</div></div>`;
  }
  function updateShell() {
    const stats = getStats();
    const section = (location.hash.split('/')[1] || 'overview');
    const active = ['lesson','tutor'].includes(section) ? 'route' : ['task','project','workflow'].includes(section) ? 'tasks' : section==='works'?'artifacts':section;
    const links = [['overview','home','学习总览'],['workshop','target','实战工坊'],['route','route','课程中心'],['tasks','lab','任务实验室'],['artifacts','folder','我的成果'],['settings','settings','学习设置']];
    const savedPractices = state.learning.runs.filter(run=>!state.learning.withdrawnRunIds.includes(run.id) && !['baseline','pretest'].includes(run.kind)).length;
    if(document.body)document.body.dataset.page=section;
    $('#nav-links').innerHTML = links.filter(([id])=>id!=='settings').map(([id,ic,label]) => `<a class="nav-item ${active===id?'active':''}" href="#/${id}" ${active===id?'aria-current="page"':''} aria-label="${label}">${icon(ic)}<span class="nav-label">${label}${id==='route'?' (120)':''}</span>${id==='artifacts'&&savedPractices?`<span class="nav-count">${savedPractices}</span>`:''}</a>`).join('');
    const headerProgress=$('#header-progress');if(headerProgress){const records=libraryUI.records(),projects=tutorCourses.filter(c=>c.kind==='project'),done=projects.filter(c=>records[c.slug]?.complete).length;headerProgress.innerHTML=`<span>${icon('clock')} 学习 ${stats.minutes} 分钟</span><span>${icon('star')} ${done} / ${projects.length} 综合课</span>`;}
    $('#breadcrumb').innerHTML = `我的学习空间 <span>/</span> <strong>${section==='task'?'动手练习':section==='project'?(['start','path'].includes(location.hash.split('/')[2])?'动手练习':'学习计划与记录'):links.find(x=>x[0]===active)?.[2] || '学习总览'}</strong>`;
    $('#sidebar-progress').innerHTML = ['overview','tasks','task','artifacts'].includes(section) || /^#\/project\/(start|path|records|train|pack)/.test(location.hash) ? `<div class="sidebar-practice-note"><strong>${savedPractices ? `已保存 ${savedPractices} 次练习` : '先完成一次练习'}</strong><p>准备资料，交给 Agent，再核对结果。</p><a class="text-link" href="#/route">之后再学课程 ${icon('arrow')}</a></div>` : `<div class="sidebar-progress-heading"><span>课程与项目记录</span><strong>${stats.percent}%</strong></div>${bar(stats.percent)}<p class="sidebar-note">${esc(stats.goal.title)}<br>${stats.completedLessons}/${stats.requiredLessons.length} 课理解检查 · ${stats.weeks.slice(0,stats.goal.weeks).filter(w=>w.done).length}/${stats.goal.weeks} 周项目证据</p>`;
    if (['overview','route','tutor','artifacts'].includes(section)) {
      const courses=libraryUI.totals();
      $('#sidebar-progress').innerHTML=`<div class="sidebar-practice-note"><strong>${courses.complete} 门教练课练习完成</strong><p>${courses.started-courses.complete} 门学习中 · 共 ${tutorCourses.length} 门<br>工作、生活和兴趣，按需要选。</p><a class="text-link" href="#/route">去课程中心 ${icon('arrow')}</a></div>`;
    }
    if(section==='workshop'){
      const progress=workshopUI.status();
      $('#sidebar-progress').innerHTML=`<div class="sidebar-practice-note"><strong>${progress.completed?'已记录一次交付':'和 AI 一起推进项目'}</strong><p>${progress.artifactCount} 项项目产物 · ${progress.fileCount} 个文件<br>围绕你的目标，按需要留下笔记、计划和可用成果。</p></div>`;
    }
  }
  function taskCard(task) {
    return `<article class="task-card surface-card beginner-task-card"><div class="task-card-top"><div class="task-icon">${icon(task.id)}</div>${task.id==='meeting'?'<span class="badge green">首次推荐</span>':''}</div><h3 class="task-title">${esc(task.title)}</h3><p class="task-description">${esc(task.summary)}</p><div class="task-footer"><span>约 ${task.minutes} 分钟 · 示例已备好</span><a class="button small secondary" href="#/project/start" data-project-action="choose-task" data-task="${task.id}">开始练习 ${icon('arrow')}</a></div></article>`;
  }
  function renderOverview() {
    if(homeUI){homeUI.render();return;}
    const draft=state.learning.draft;
    const continuing=draft.kind==='practice' && !!(draft.input.trim() || draft.output.trim());
    const currentTask=continuing?taskById(draft.taskId):taskById('meeting');
    main.innerHTML=pageHeading('工作 · 生活 · 兴趣','把 AI 用进你的每一天。','从一个想完成的小任务开始，和教练一起试，做出自己的成果。',`<a class="button secondary" href="#/route">查看 AI 教练课</a>`)+workshopUI.overviewCard()+libraryUI.overview()+
      `<section class="home-practice-entry surface-card"><div><span class="badge neutral">三步练习 · 示例已备好</span><h2>${continuing?'接着上次的练习':'也可以直接动手做一次'}</h2><p>${continuing?esc(currentTask.title)+'，资料和编辑内容已保留。':'用一段会议记录体验：准备资料 → 交给 Agent → 对照检查。'}</p></div><a class="button secondary" href="#/project/start" ${continuing?'':'data-project-action="choose-task" data-task="meeting"'}>${continuing?'继续上次练习':'开始会议待办练习'} ${icon('arrow')}</a></section>`;
  }
  function renderRoute() {
    const s=getStats();
    main.innerHTML=libraryUI.catalog()+
      `<details class="route-self-study" aria-labelledby="route-self-study-title">
        <summary id="route-self-study-title">自主学习 · 短课与学习计划</summary>
        <div class="route-summary surface-card"><div><h3>${esc(s.goal.title)}</h3><p class="muted">${s.completedLessons}/${s.requiredLessons.length} 节目标课程 · ${s.weeks.slice(0,s.goal.weeks).filter(w=>w.done).length}/${s.goal.weeks} 周项目证据</p></div><div><strong>${s.percent}%</strong>${bar(s.percent)}</div></div>`+C.modules.map(m=>{
      const done=m.lessonIds.filter(id=>state.lessons[id]?.passed).length;
      return `<section class="module-card surface-card"><header class="module-header"><span class="module-number">${m.scenario?'练':String(m.week).padStart(2,'0')}</span><div class="module-copy"><h2>${esc(m.title)} ${m.optional?'<span class="badge orange">'+(m.scenario?'按需':'选修')+'</span>':''}</h2><p>${esc(m.subtitle)}</p></div><div class="module-progress"><span>${done}/${m.lessonIds.length} 完成</span>${bar(Math.round(done/m.lessonIds.length*100))}</div></header><div class="lesson-list">${m.lessonIds.map(id=>{const l=lessonById(id),passed=state.lessons[id]?.passed;return `<a class="lesson-row" href="#/lesson/${id}"><span class="lesson-symbol ${passed?'done':''}">${icon(passed?'check':'book')}</span><span class="lesson-details"><strong>${esc(l.title)}</strong><p>${esc(l.summary)}</p></span><span class="lesson-meta"><span>${l.minutes} 分钟</span><span>${passed?'理解检查通过':'开始学习'}</span>${icon('chevron')}</span></a>`;}).join('')}</div>${m.scenario?'':P.weekCard('w'+m.week)}</section>`;
    }).join('')+'</details>';
  }
  function renderLesson(id) {
    const l=lessonById(id);if(!l)return renderNotFound();
    const m=C.modules.find(x=>x.id===l.moduleId),passed=state.lessons[id]?.passed;
    const selected=ui.choices[id] ?? state.lessons[id]?.answerIndex;
    const feedback=ui.feedback[id];
    const related=C.tasks.filter(t=>t.lessonIds.includes(id));
    const relatedExperiments=workflowCatalog.filter(definition=>related.some(task=>task.id===definition.taskId));
    const workflowLinks=relatedExperiments.map(definition=>`<a class="related-task" href="${workflows.get(definition.id).href}">${icon('route')}<span>${esc(definition.title)}<small>工作流实验</small></span>${icon('chevron')}</a>`).join('');
    const next=C.lessons[C.lessons.indexOf(l)+1];
    main.innerHTML=`<div class="design-reading-top"><a class="button secondary" href="#/route">${icon('arrow')} 返回课程中心</a><span>短课阅读 · 约 ${l.minutes} 分钟</span></div>`+`<div class="lesson-layout"><article class="lesson-main"><section class="lesson-section surface-card"><header class="reading-heading"><span class="badge neutral">${m.scenario?'场景加练 · 按需选学':'第 '+m.week+' 周 · 导读短课'}</span><h1>${esc(l.title)}</h1><p>${esc(l.skill||m.subtitle)}</p></header><p class="lesson-intro">${esc(l.summary)}</p>${m.scenario?`<div class="callout scenario-outcome"><strong>这次做出什么</strong><p>${esc(related[0]?.outcome)}</p><a class="text-link" href="#/project/start" data-project-action="choose-task" data-task="${related[0]?.id}">跟着三步做一次 ${icon('arrow')}</a></div>`:''}${l.blocks.map((block,i)=>`<section class="lesson-block"><span class="block-index">${String(i+1).padStart(2,'0')}</span><div><h2>${esc(block.title)}</h2><p>${esc(block.text).replace(/\n/g,'<br>')}</p></div></section>`).join('')}<footer class="reading-next"><span>看完思路了？用自己的资料再练一次。</span><a class="button primary" href="#/tutor/${related[0]?.id==='weekly'?'weekly-report':tutorCourses.some(c=>c.slug===related[0]?.id)?related[0].id:'meeting'}">进入 AI 课程对话 →</a></footer></section><section class="quiz-card surface-card" aria-label="本课小测"><div class="section-heading"><div><p class="eyebrow">CHECK YOUR UNDERSTANDING</p><h2>检查本课的理解。</h2></div>${passed?'<span class="badge green">已通过</span>':''}</div><h3>${esc(l.quiz.question)}</h3><div class="quiz-options" role="radiogroup" aria-label="选择答案">${l.quiz.options.map((option,i)=>`<button type="button" role="radio" aria-checked="${selected===i}" class="quiz-option ${selected===i?'selected':''} ${feedback&&selected===i?(i===l.quiz.answerIndex?'correct':'incorrect'):''}" data-action="quiz-choice" data-id="${id}" data-index="${i}"><span class="option-letter">${String.fromCharCode(65+i)}</span><span>${esc(option)}</span></button>`).join('')}</div>${feedback?`<div class="quiz-feedback ${feedback.correct?'success':'error'}" role="status"><strong>${feedback.correct?'理解检查通过。可以选一个相关任务，动手试一次。':'再想一想，你可以重新选择。'}</strong><p>${esc(l.quiz.explanation)}</p></div>`:''}<div class="lesson-navigation"><button class="button primary" data-action="quiz-submit" data-id="${id}" ${selected===undefined?'disabled':''}>${passed?'再次检查理解':'提交理解检查'} ${icon('check')}</button>${passed&&next?`<a class="button secondary" href="#/lesson/${next.id}">下一课 ${icon('arrow')}</a>`:''}</div></section></article><aside class="lesson-aside"><div class="sticky-summary surface-card"><p class="eyebrow">${m.scenario?'场景加练':'本周学习'}</p><h3>${esc(m.title)}</h3><div class="aside-lessons">${m.lessonIds.map(lid=>`<a class="aside-lesson ${lid===id?'active':''}" href="#/lesson/${lid}">${icon(state.lessons[lid]?.passed?'check':'book')}<span>${esc(lessonById(lid).title)}</span></a>`).join('')}</div></div><div class="sticky-summary surface-card"><p class="eyebrow">把方法用起来</p><h3>相关任务</h3>${related.slice(0,2).map(t=>`<a class="related-task" href="#/project/start" data-project-action="choose-task" data-task="${t.id}">${icon(t.id)}<span>${esc(t.title)}<small>按三步开始练习</small></span>${icon('chevron')}</a>`).join('')||'<p class="muted">到任务实验室，选择一件正在做的工作。</p>'}${workflowLinks}</div></aside></div>`;
  }
  function renderTaskCards() {
    const filtered=C.tasks.filter(t=>(ui.filter==='全部'||t.category===ui.filter)&&(`${t.title} ${t.summary} ${t.skills.join(' ')}`.includes(ui.search)));
    const groups=[['先从熟悉的小事开始',filtered.filter(t=>!t.scenario)],['场景加练 · 按需要选一个',filtered.filter(t=>t.scenario)]];
    $('#task-list').innerHTML=filtered.length?groups.filter(([,tasks])=>tasks.length).map(([title,tasks])=>`<section class="lab-task-group"><h2>${title}</h2><div class="task-grid beginner-task-grid">${tasks.map(taskCard).join('')}</div></section>`).join(''):'<div class="empty-state"><h3>暂时没有匹配的任务</h3><p>试试更短的关键词，或切换到全部任务。</p></div>';
  }
  function renderTasks() {
    ui.filter='全部';ui.search='';
    main.innerHTML=`<header class="design-lab-heading surface-card"><div><h1>任务实验室：三步拆解与自定义验收</h1><p>把平时最头疼的真实任务丢进来，用“定目标 → 加约束 → 教练验收”三步稳定出稿</p></div><div class="lab-step-chips"><span>1. 丢入素材</span><b>→</b><span>2. 设定约束</span><b>→</b><span>3. 教练验收</span></div></header>`+(labUI?labUI.markup():'')+`<section class="task-template-section"><div class="section-heading"><div><h2>从一份任务模板开始</h2><p class="field-hint">示例资料已经准备好，按需练习。</p></div><a class="text-link" href="#/project/plan">我的学习计划 →</a></div><div id="task-list"></div></section>`+workflowCards([...workflows.values()]);
    renderTaskCards();
  }
  function renderArtifacts() {
    const s=getStats(),progress=libraryUI.records(),runs=state.learning.runs.filter(r=>!state.learning.withdrawnRunIds.includes(r.id)&&!['baseline','pretest'].includes(r.kind)).slice().reverse(),oldTasks=C.tasks.filter(t=>{const r=state.tasks[t.id];return r.input||r.output||r.notes;}),completedWorkflows=[...workflows.values()].filter(w=>w.isComplete()),projects=tutorCourses.filter(c=>c.kind==='project'),complete=projects.filter(c=>progress[c.slug]?.complete).length;
    const count=runs.length+completedWorkflows.length+workshopUI.status().fileCount;
    main.innerHTML=`<div class="design-results"><section class="result-metrics">${[['已保存成果',count+' 份','自己的文稿、作品与项目文件'],['累计学习时间',s.minutes+'m','按已完成短课的建议时长记录'],['综合课练习',complete+' / '+projects.length,'完成课程练习后点亮'],['累计学习天数',s.learningDays+' 天','留住每次练习与修改的记录']].map(([label,value,note],i)=>`<article class="surface-card"><p>${label}</p><strong ${i===0?'data-results-count="'+count+'"':''}>${value}</strong><small>${note}</small></article>`).join('')}</section><div class="results-layout"><section class="results-archive"><div class="section-heading"><h1>我的成果档案</h1><span>RECEIPT ARCHIVE</span></div><div data-saved-works></div>`+
      workshopUI.artifactsCard()+libraryUI.artifacts()+workflowCards(completedWorkflows)+
      (runs.length?`<div class="artifact-grid beginner-artifacts">${runs.slice(0,6).map(r=>`<article class="artifact-card surface-card"><div class="section-heading"><span class="badge neutral">${r.kind==='practice'?'普通练习已保存':'项目自评记录'}</span><span class="field-hint">${esc(r.date)}</span></div><h2>${esc(taskById(r.taskId).title)}</h2>${answerPreview(r.output,'artifact-preview')}<p class="field-hint">对照原始资料继续核查与改进。</p><a class="button secondary small" href="#/project/records">查看练习记录 ${icon('arrow')}</a></article>`).join('')}</div>`:'')+
      `<div class="results-empty surface-card" data-results-empty><span class="design-symbol">${icon('receipt')}</span><h2>每一次小练习，都能留下自己的作品。</h2><p>完成后保存文稿、图片或项目文件，在这里继续打磨。</p><a class="button primary" href="#/workshop">开始一个实战 ${icon('arrow')}</a></div><div class="results-actions"><a class="button secondary" href="#/works">查看作品区 ${icon('folder')}</a><a class="button secondary" href="#/project/records">全部练习记录</a><button class="button secondary" data-action="export">${icon('download')} 备份全部记录</button></div>`+
      (oldTasks.length?`<details class="legacy-history"><summary>以前的自检成果 · ${oldTasks.length} 份</summary><div class="artifact-grid">${oldTasks.map(t=>legacyRecord(t,s.completedTaskIds.includes(t.id))).join('')}</div></details>`:'')+
      `</section><aside class="badge-cabinet surface-card"><header><div><p>YOUR SKILL CABINET</p><h2>我的技能徽章柜</h2></div>${icon('star')}</header><div class="cabinet-grid">${projects.map(c=>`<a href="#/tutor/${c.slug}" class="skill-badge ${progress[c.slug]?.complete?'is-earned':''}"><span>${icon(progress[c.slug]?.complete?'check':'target')}</span><strong>${esc(c.title.replace('综合项目：',''))}</strong><small>${progress[c.slug]?.complete?'练习已完成':'尚未完成'}</small></a>`).join('')}</div><p class="field-hint">徽章只对应课程练习记录，独立能力仍需结合真实任务核查。</p><a class="text-link" href="#/route">探索下一门课 →</a></aside></div></div>`;
    const empty=main.querySelector('[data-results-empty]');if(empty)empty.hidden=!!(count||libraryUI.totals().started);
    worksStore.list().then(records=>{if(location.hash!=='#/artifacts')return;const node=main.querySelector('[data-saved-works]');if(!node)return;node.innerHTML=records.slice().sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).slice(0,6).map(r=>`<article class="artifact-card surface-card saved-result"><div class="section-heading"><span class="badge neutral">${esc(tutorCourses.find(c=>c.slug===r.slug)?.title||'自己保存的作品')}</span><a class="button secondary small" href="#/works/${r.slug}">查看作品 →</a></div><h2>${esc(r.title)}</h2><p class="field-hint">${esc(r.createdAt.slice(0,10))} · 已保存在此浏览器</p>${r.text?answerPreview(r.text,'artifact-preview'):''}${r.file?'<p class="field-hint">含 '+esc(r.file.name)+'，可在作品区预览和下载。</p>':''}</article>`).join('');const metric=main.querySelector('[data-results-count]');if(metric)metric.textContent=(count+records.length)+' 份';if(records.length&&empty)empty.hidden=true;}).catch(()=>{});
  }
  function legacyRecord(t,done) {
    const r=state.tasks[t.id];
    return `<article class="artifact-card surface-card"><span class="badge neutral">${done?'普通自检完成':'历史草稿'}</span><h3>${esc(t.title)}</h3>${r.output?answerPreview(r.output,'artifact-preview'):`<pre class="artifact-preview">${esc(r.input||r.notes)}</pre>`}<details class="task-faq"><summary>查看原记录</summary>${[['资料',r.input],['实际输出',r.output],['复盘',r.notes]].map(([label,value])=>`<h4>${label}</h4><pre class="output-preview">${esc(value||'未填写')}</pre>`).join('')}<h4>当时的自检记录</h4><ul class="project-list">${t.criteria.map(c=>`<li>${r.checks[c.id]?'已确认':'未确认'}：${esc(c.label)}</li>`).join('')}</ul></details><div class="task-actions"><button type="button" class="button secondary small" data-project-action="legacy-task" data-task="${t.id}">按步骤继续 ${icon('arrow')}</button><button class="button ghost small" data-action="download-artifact" data-id="${t.id}">${icon('download')} 导出原记录</button></div></article>`;
  }
  function getCoachStyle(){try{return localStorage.getItem('qicheng.coach.style.v1')==='fast'?'fast':'coach';}catch{return 'coach';}}
  function modelSettingsSummary(){
    try{const settings=window.AcademyTutorProvider?.readStoredConfig(localStorage,window.sessionStorage);if(!settings)return '<p class="field-hint">尚未配置模型。课程、首页、网页实战和客户端共用一份配置。</p>';
      const effort=value=>({high:'高',medium:'中',low:'低',default:'服务商默认'}[value]||'高');
      return `<p class="field-hint">主模型：${esc(settings.model)} · 思考${effort(settings.reasoningEffort)}</p>${settings.executionModel?`<p class="field-hint">操作／看图：${esc(settings.executionModel.model)} · 思考${effort(settings.executionModel.reasoningEffort)} · 客户端${({auto:'Auto',mentor:'固定主模型',execution:'固定操作模型'})[settings.routingMode]}</p>`:'<p class="field-hint">客户端沿用主模型，可在模型设置中增加操作／看图模型。</p>'}`;
    }catch{return '<p class="field-hint">模型配置暂时无法读取，可打开设置核对；原配置仍保留。</p>';}
  }
  window.addEventListener('academy-model-config-changed',()=>{if(location.hash==='#/settings'){const summary=main.querySelector('[data-model-settings-summary]');if(summary)summary.innerHTML=modelSettingsSummary();}});
  function renderSettings() {
    getTutor('meeting');
    const s=getStats();
    main.innerHTML=`<div class="design-settings"><header class="page-heading"><div><h1>学习设置与偏好</h1><p>调整教练带教风格、学习方向与默认外观主题</p></div></header><section class="settings-preferences surface-card"><div class="preference-group"><h2>首页 AI 教练风格</h2><div class="coach-style-options">${[['coach','实战带教（含验收清单）','先拆解思路并标出缺失信息，再给出可核对的成稿。'],['fast','极速出稿模式','先输出精简文稿，需要时继续补充与核查。']].map(([id,title,hint])=>`<label><div><strong>${title}</strong><input type="radio" name="coach-style" value="${id}" data-coach-style ${getCoachStyle()===id?'checked':''}></div><p>${hint}</p></label>`).join('')}</div></div><div class="preference-group"><h2>优先推荐的技能路线</h2><div class="settings-interest-row">${L.intents.map(i=>`<button type="button" class="filter-button" data-library-action="preferences">${i.title}</button>`).join('')}</div><p class="field-hint">选择兴趣后更新首页和课程推荐，所有课程仍可自由浏览。</p></div><div class="preference-group theme-preference"><div><h2>外观主题</h2><p class="field-hint">四套主题整站同步，自动记住你的选择。</p></div>${window.AcademyTheme?.selectorMarkup({variant:'cards'})||''}</div><div class="preference-group font-size-preference"><h2>字体大小</h2><p class="field-hint">调整课程、对话和界面文字的大小，立即生效并记住选择。</p>${window.AcademyTypography?.selectorMarkup()||''}</div></section><div class="settings-grid">${libraryUI.settings()}<section class="settings-section surface-card"><div class="section-heading"><h2>模型配置</h2>${icon('spark')}</div><p class="muted">连接自己的模型服务，课程、首页、网页实战和客户端使用同一份配置。</p><div data-model-settings-summary>${modelSettingsSummary()}</div><button type="button" class="button secondary" data-tutor-action="configure-model">配置模型</button></section><section class="settings-section surface-card"><div class="section-heading"><h2>我的学习计划</h2>${icon('target')}</div><p>${esc(s.goal.title)} · 每周 ${state.profile.weeklyMinutes} 分钟</p><p class="field-hint">目标、岗位与节奏可以随时调整，学习记录会保留。</p><button class="button secondary" data-action="goal">调整目标与节奏</button></section><section class="settings-section surface-card"><div class="section-heading"><h2>数据与备份</h2>${icon('folder')}</div><p>记录保存在当前浏览器，换设备前可以导出完整备份。</p><div class="backup-actions"><button class="button primary" data-action="export">${icon('download')} 导出完整备份</button><button class="button secondary" data-action="import">${icon('upload')} 从备份恢复</button></div></section></div><details class="settings-advanced surface-card"><summary>本地空间与更多信息</summary><p>课程、进度、作品和工具文件保存在本机；AI对话按需发送到你配置的模型。${C.lessons.length} 节短课 · ${C.tasks.length} 个任务包，${tutorCourses.length} 门教练课及6个实战可按需使用。</p><button class="button danger" data-action="reset-dialog">清空本机学习记录</button></details></div>`;

  }
  function renderNotFound() {main.innerHTML=`<div class="empty-state"><h1>这个页面暂时没有找到</h1><p>可以回到学习总览，接着完成下一步。</p><a class="button primary" href="#/overview">返回总览</a></div>`;}
  function render() {
    if(dialog.open)dialog.close();
    const [,page='overview',id,step]=location.hash.split('/');
    if(document.body)document.body.dataset.page=page;
    const routes={overview:renderOverview,route:renderRoute,tasks:renderTasks,artifacts:renderArtifacts,settings:renderSettings};
    if(page==='lesson')renderLesson(id);
    else if(page==='task'){if(taskById(id))P.openLegacy(id);else renderNotFound();}
    else if(page==='project')P.render(id);
    else if(page==='tutor'){const tutor=getTutor(id);if(tutor && location.hash===tutor.href)tutor.render();else renderNotFound();}
    else if(page==='works')worksUI.render(id);
    else if(page==='workshop'){if(harnessUI?.handles?.(id))harnessUI.render(id);else{workshopUI.render(id,step);if(!id&&harnessUI)main.insertAdjacentHTML('beforeend',harnessUI.directoryCard());}}
    else if(page==='workflow'){const experiment=workflows.get(id);if(experiment)experiment.render();else renderNotFound();}
    else (routes[page]||renderNotFound)();
    if(page==='settings'&&harnessUI)main.querySelector('.settings-grid')?.insertAdjacentHTML('beforeend',harnessUI.settingsCard());
    if(page==='artifacts')harnessUI?.attachResults();
    updateShell();window.scrollTo({top:0,behavior:'instant'});
    document.title=`${({overview:'学习总览',workshop:'实战工坊',route:'课程中心',tasks:'任务实验室',artifacts:'我的成果',settings:'学习设置',works:'我的作品',tutor:'AI 教练课',workflow:'工作流实验',project:['start','path'].includes(id)?'动手练习':'学习计划与记录',lesson:lessonById(id)?.title,task:taskById(id)?.title})[page] || '启程'} · 启程`;
  }
  function openDialog(title,body,footer='') {
    if(dialog.open)dialog.close();
    dialog.innerHTML=`<div class="dialog-card"><div class="dialog-header"><h2>${title}</h2><button class="icon-btn" data-action="close-dialog" aria-label="关闭">${icon('close')}</button></div><div class="dialog-body">${body}</div>${footer?`<div class="dialog-footer">${footer}</div>`:''}</div>`;
    dialog.showModal();
  }
  function goalDialog() {
    openDialog('学习计划与节奏',`<form id="goal-form" class="learning-plan-form"><div class="learning-plan-intro"><span class="design-symbol">${icon('target')}</span><div><strong>按自己的节奏来</strong><p>用于安排学习计划，可以随时调整；进入实战无需先填写。</p></div></div><div class="form-group"><label class="input-label" for="goal-id">学习目标</label><select class="form-select" id="goal-id" name="goalId">${C.goals.map(g=>`<option value="${g.id}" ${state.profile.goalId===g.id?'selected':''}>${esc(g.title)} · ${g.weeks} 周</option>`).join('')}</select><p class="field-hint" id="goal-description">${esc(getStats().goal.description)}</p></div><div class="form-row"><div class="form-group"><label class="input-label" for="goal-role">应用方向</label><select class="form-select" id="goal-role" name="role">${['通用办公','行政与人事','运营与市场','销售与客服','项目与管理','学习与研究'].map(role=>`<option ${state.profile.role===role?'selected':''}>${role}</option>`).join('')}</select></div><div class="form-group"><label class="input-label" for="goal-minutes">每周投入</label><select class="form-select" id="goal-minutes" name="weeklyMinutes">${[60,120,180,240].map(n=>`<option value="${n}" ${state.profile.weeklyMinutes===n?'selected':''}>${n} 分钟 / 周</option>`).join('')}</select></div></div><div class="learning-plan-note"><strong>用实际作品记录进步</strong><p>围绕自己的任务练习，检查结果、修改完善，再把方法用到下一件事。已完成的学习记录会继续保留。</p></div></form>`,`<button class="button secondary" data-action="close-dialog">暂不调整</button><button class="button primary" type="submit" form="goal-form">保存计划 ${icon('arrow')}</button>`);
  }
  async function copyText(text) {
    try {
      if(!navigator.clipboard)throw new Error('manual');
      await navigator.clipboard.writeText(text);toast('任务说明已复制，可以带到你常用的 Agent。');
    }catch(error){
      openDialog('复制任务说明',`<p class="field-hint">下方内容已选中，请按 Ctrl+C，或使用设备的复制操作。</p><textarea class="form-textarea" id="manual-copy" readonly>${esc(text)}</textarea>`,`<button class="button primary" data-action="close-dialog">完成</button>`);
      $('#manual-copy').focus();$('#manual-copy').select();
    }
  }
  function download(name,text,type='application/json') {
    const url=URL.createObjectURL(new Blob([text],{type:`${type};charset=utf-8`}));
    const a=document.createElement('a');a.href=url;a.download=name;a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function workspaceData(){return homeUI&&labUI?{home:homeUI.exportData(),lab:labUI.exportData(),theme:window.AcademyTheme?.get()||'light',coachStyle:getCoachStyle(),fontSize:window.AcademyTypography?.get()||'standard'}:null;}
  function normalizeWorkspace(raw){if(raw===undefined)return null;if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(key=>!['home','lab','theme','coachStyle','fontSize'].includes(key))||!['light','dark','mint','lavender'].includes(raw.theme)||!['coach','fast'].includes(raw.coachStyle)||(raw.fontSize!==undefined&&!window.AcademyTypography?.choices.some(choice=>choice.id===raw.fontSize))||!homeUI||!labUI)throw Error('工作台偏好备份格式无效');return {home:homeUI.normalizeData(raw.home),lab:labUI.normalizeData(raw.lab),theme:raw.theme,coachStyle:raw.coachStyle,...(raw.fontSize!==undefined?{fontSize:raw.fontSize}:{})};}
  function workspaceEntries(v){return v?[['qicheng.home-coach.v1',JSON.stringify(v.home)],['qicheng.lab-workbench.v1',JSON.stringify(v.lab)],['qicheng.theme.v1',v.theme],['qicheng.coach.style.v1',v.coachStyle],...(v.fontSize!==undefined?[['qicheng.font-size.v1',v.fontSize]]:[])]:[];}
  async function exportBackup() {
    try {
      const text=JSON.stringify({app:'qicheng-agent-academy',version:5,exportedAt:new Date().toISOString(),state,...libraryUI.exportData(),courseWorks:await worksStore.exportData(),workshops:workshopUI.exportData(),...(workspaceData()?{workspace:workspaceData()}:{}),...(workshopAssetStore?{workshopFiles:await workshopAssetStore.exportData()}: {})},null,2);
      if (new Blob([text]).size>64*1024*1024) throw new Error('完整备份超过 64 MB，请先分别导出课程对话');
      download(`启程-学习备份-${K.today()}.json`,text);
      toast('备份已导出，包含实战工坊、作品文件、教练对话和学习记录。');
    } catch (error) { toast('未能导出备份：'+error.message); }
  }
  function downloadArtifact(id) {
    const t=taskById(id),r=state.tasks[id];
    download(`启程-${t.title}-${K.today()}.md`,`# ${t.title}\n\n## 我的资料\n${r.input || '未填写'}\n\n## 实际成果\n${r.output || '未填写'}\n\n## 验收记录\n${t.criteria.map(c=>`- [${r.checks[c.id]?'x':' '}] ${c.label}`).join('\n')}\n\n## 我的复盘\n${r.notes || '未填写'}\n`,'text/markdown');
  }
  async function replaceLearningStorage(nextState,data,works,workshops=null,workshopFiles=null,workspace=null) {
    const entries=[[STORAGE_KEY,JSON.stringify(nextState)],...(data?libraryUI.restoreEntries(data):[]),...(workshops?workshopUI.restoreEntries(workshops):[]),...workspaceEntries(workspace)];
    if(workshopFiles!==null&&workshopAssetStore){let previous;await workshopAssetStore.replaceBundle(workshopFiles,{works,effect:()=>{previous=entries.map(([key])=>[key,localStorage.getItem(key)]);L.replaceStorage(localStorage,entries);},rollback:()=>L.replaceStorage(localStorage,previous)});return;}
    if (works===null) { L.replaceStorage(localStorage,entries);return; }
    let previous;
    await worksStore.replaceWith(works,()=>{
      previous=entries.map(([key])=>[key,localStorage.getItem(key)]);
      L.replaceStorage(localStorage,entries);
    },()=>L.replaceStorage(localStorage,previous));
  }
  async function readBackup(file) {
    if(!file)return;
    try {
      if(file.size>64*1024*1024)throw new Error('备份文件超过 64 MB，无法导入。');
      const raw=JSON.parse(await file.text());
      if(raw.app!=='qicheng-agent-academy'||![1,2,3,4,5].includes(raw.version)||!raw.state)throw new Error('这不是兼容的启程学习备份。');
      const restoredState=K.normalizeState(raw.state,C,{strict:true});
      const data=raw.version>=3?{courseLibrary:L.normalizePreferences(raw.courseLibrary),tutorChats:L.normalizeChats(raw.tutorChats,tutorCourses)}:null;
      const works=raw.version>=4?W.restorePortable(raw.courseWorks,tutorCourses):null;
      const workshops=raw.version===5?workshopUI.normalizeData(raw.workshops):null;
      const workshopFiles=raw.workshopFiles===undefined?null:workshopAssetsAPI?await workshopAssetsAPI.restorePortable(raw.workshopFiles):(()=>{throw Error('此版本暂不能读取工具文件备份');})();
      const workspace=normalizeWorkspace(raw.workspace);
      pendingBackup={state:restoredState,data,works,workshops,workshopFiles,workspace};
      const s=K.getStats(restoredState,C);
      openDialog('恢复这份学习记录？',`<p>备份包含以下内容：</p><div class="settings-list"><div class="settings-row"><span>学习目标</span><strong>${esc(s.goal.title)}</strong></div><div class="settings-row"><span>理解检查通过</span><strong>${s.allCompletedLessons} 节</strong></div><div class="settings-row"><span>项目练习 / 普通草稿</span><strong>${restoredState.learning.runs.length} / ${s.drafts}</strong></div><div class="settings-row"><span>工作流记录</span><strong>${Object.keys(restoredState.workflows || {}).length} 份</strong></div>${data?`<div class="settings-row"><span>教练课对话 / 收藏</span><strong>${Object.keys(data.tutorChats).length} / ${data.courseLibrary.favorites.length} 门</strong></div>`:''}</div>${works?`<p class="field-hint">含 ${works.length} 份作品及其文件，将替换当前作品区。</p>`:'<p class="field-hint">这份备份不含作品区，现有作品会保留。</p>'}${workshops?`<p class="field-hint">含 ${Object.keys(workshops).length} 个实战、${Object.values(workshops).reduce((sum,record)=>sum+WC.status(record).artifactCount,0)} 项产物及对话，将恢复备份中的项目；其它实战会保留。</p>`:'<p class="field-hint">这份备份不含实战工坊，当前实战进度会保留。</p>'}<p class="field-hint">${data?'恢复会替换当前浏览器的学习记录、教练课对话与课程偏好。':'这是旧版备份，只替换原学习与项目记录，现有教练课对话和收藏会保留。'}可以先关闭此窗口，导出当前备份。</p>`,`<button class="button secondary" data-action="close-dialog">取消</button><button class="button primary" data-action="restore-backup">确认恢复</button>`);
    }catch(error){pendingBackup=null;const reason=error instanceof SyntaxError?'备份文件内容不完整或格式有误':error.message||'备份文件格式有误';toast(`无法恢复：${reason}。当前记录已保留。`);}
  }
  document.addEventListener('click',async event=>{
    const target=event.target.closest('[data-action]');
    if(!target)return;
    const action=target.dataset.action,id=target.dataset.id;
    if(action==='goal')goalDialog();
    if(action==='close-dialog')dialog.close();
    if(action==='export')await exportBackup();
    if(action==='import'){$('#backup-file').value='';$('#backup-file').click();}
    if(action==='restore-backup'&&pendingBackup){
      try {
        const next=pendingBackup;
        next.state.updatedAt=new Date().toISOString();
        await replaceLearningStorage(next.state,next.data,next.works,next.workshops,next.workshopFiles,next.workspace);
        state=next.state;
        if(next.data)libraryUI.reload(next.data);
        if(next.works)worksUI.resetDrafts();
        if(next.workshops)workshopUI.reload(next.workshops);
        if(next.workspace){homeUI.reload(next.workspace.home);labUI.reload(next.workspace.lab);window.AcademyTheme?.set(next.workspace.theme);if(next.workspace.fontSize!==undefined)window.AcademyTypography?.set(next.workspace.fontSize);}
        pendingBackup=null;Object.assign(ui,{choices:{},feedback:{}});dialog.close();render();toast('学习记录已恢复。');
      } catch { toast('浏览器未能保存完整备份，原记录已保留。请先导出当前记录，再释放存储空间。'); }
    }
    if(action==='reset-dialog')openDialog('清空本机学习记录？','<p>这会移除当前浏览器中的目标、课程进度、实战工坊、草稿、作品文件和成果。建议先导出一份备份。</p>','<button class="button secondary" data-action="close-dialog">取消</button><button class="button danger" data-action="reset-confirm">确认清空并重新开始</button>');
    if(action==='reset-confirm'){
      try {
        const clean=K.createState(C), data={courseLibrary:L.blankPreferences(),tutorChats:{}};
        const workshops=workshopUI.blankData();
        const workspace=homeUI&&labUI?{home:homeUI.blankData(),lab:labUI.blankData(),theme:window.AcademyTheme?.get()||'light',coachStyle:getCoachStyle()}:null;
        await replaceLearningStorage(clean,data,[],workshops,workshopAssetStore?[]:null,workspace);
        if(workspace){homeUI.reload(workspace.home);labUI.reload(workspace.lab);}
        worksUI.resetDrafts();
        workshopUI.reload(workshops);
        state=clean;libraryUI.reload(data);Object.assign(ui,{choices:{},feedback:{}});dialog.close();location.hash='#/overview';render();toast('已开启新的学习记录。');
      } catch { toast('未能清空记录，当前记录已保留。'); }
    }
    if(action==='quiz-choice'){ui.choices[id]=Number(target.dataset.index);delete ui.feedback[id];renderLesson(id);}
    if(action==='quiz-submit'){
      const l=lessonById(id),answer=ui.choices[id]??state.lessons[id]?.answerIndex;
      if(answer===undefined)return;
      const correct=answer===l.quiz.answerIndex;ui.feedback[id]={correct};
      if(correct){const first=!state.lessons[id]?.passed;state.lessons[id]={passed:true,answerIndex:answer,answeredAt:new Date().toISOString()};if(first)activity('lesson',id);persist();}
      renderLesson(id);
      const quiz=$('.quiz-card');if(quiz)quiz.scrollIntoView({block:'nearest',behavior:'smooth'});
    }
    if(action==='filter'){ui.filter=target.dataset.value;renderTasks();}
    if(action==='copy-prompt')await copyText(taskById(id).prompt);
    if(action==='download-artifact')downloadArtifact(id);
  });
  document.addEventListener('input',event=>{
    const el=event.target;
    if(el.id==='task-search'){ui.search=el.value.trim();renderTaskCards();}
    updateAnswerPreview(el.nextElementSibling);
  });
  document.addEventListener('toggle',event=>updateAnswerPreview(event.target),true);
  document.addEventListener('change',async event=>{
    const el=event.target;
    if(el.id==='goal-id')$('#goal-description').textContent=C.goals.find(g=>g.id===el.value).description;
    if(el.id==='backup-file')await readBackup(el.files[0]);
  });
  document.addEventListener('submit',event=>{
    if(event.target.id!=='goal-form')return;
    event.preventDefault();const data=new FormData(event.target);
    state.profile.goalId=data.get('goalId');state.profile.role=data.get('role');state.profile.weeklyMinutes=Number(data.get('weeklyMinutes'));
    activity('goal',state.profile.goalId);persist();dialog.close();render();toast('目标已更新，已完成的记录会继续保留。');
  });
  $('.skip-link').addEventListener('click',event=>{event.preventDefault();main.focus();});
  main.addEventListener('change',event=>{if(event.target.matches('[data-coach-style]')){try{localStorage.setItem('qicheng.coach.style.v1',event.target.value);toast('教练风格已保存。');}catch{toast('当前浏览器未能保存偏好。');}}});
  window.addEventListener('hashchange',render);
  window.addEventListener('storage',event=>{
    if(event.key!==STORAGE_KEY||!event.newValue)return;
    try{
      const incoming=K.normalizeState(JSON.parse(event.newValue),C,{strict:true});
      const localLearning=state.learning;
      const mergedRuns=new Map([...incoming.learning.runs,...localLearning.runs].map(run=>[run.id,run]));
      if(mergedRuns.size>500)throw new Error('多标签页记录合并超出容量，请导出备份。');
      const withdrawn=[...new Set([...incoming.learning.withdrawnRunIds,...localLearning.withdrawnRunIds])];
      if(state.updatedAt>incoming.updatedAt||document.activeElement?.matches('[data-beginner-field],[data-project-field],[data-project-select],[data-project-time]'))incoming.learning=localLearning;
      incoming.learning.withdrawnRunIds=withdrawn;
      incoming.learning.runs=[...mergedRuns.values()].sort((a,b)=>a.createdAt.localeCompare(b.createdAt));
      incoming.learning=window.AgentQualityCore.normalizeLearning(incoming.learning,C,{strict:true});
      for(const task of C.tasks){if((state.tasks[task.id].savedAt||'')>(incoming.tasks[task.id].savedAt||''))incoming.tasks[task.id]=state.tasks[task.id];}
      for(const lesson of C.lessons){if((state.lessons[lesson.id]?.answeredAt||'')>(incoming.lessons[lesson.id]?.answeredAt||''))incoming.lessons[lesson.id]=state.lessons[lesson.id];}
      const events=new Map([...state.activities,...incoming.activities].map(item=>[item.at+'|'+item.type+'|'+item.id,item]));
      incoming.activities=[...events.values()].sort((a,b)=>a.at.localeCompare(b.at)).slice(-3000);
      const workflowEditor = document.activeElement?.id==='workflow-output' || !!document.activeElement?.dataset?.workflowRoute;
      const editingWorkflowId = workflowEditor ? location.hash.split('/')[2] : null;
      if (state.workflows && incoming.workflows) {
        const remoteWins = Object.fromEntries(Object.entries(incoming.workflows).filter(([id,entry]) =>
          id !== editingWorkflowId && entry.updatedAt >= (state.workflows[id]?.updatedAt || '')));
        incoming.workflows = {...state.workflows,...remoteWins};
      } else if (state.workflows && (state.updatedAt > incoming.updatedAt || workflowEditor)) {
        incoming.workflows = state.workflows;
      }
      if(state.updatedAt>incoming.updatedAt)incoming.profile=state.profile;
      state=incoming;P.checkpoint();Object.assign(ui,{choices:{},feedback:{}});
      if(location.hash.split('/')[1]==='workshop'){updateShell();toast('另一标签页已更新学习记录，当前实战输入已保留。');}
      else if(document.activeElement?.matches('[data-beginner-field],[data-project-field],[data-project-time]')){updateShell();toast('另一标签页已更新，当前正在编辑的草稿已保留。');}
      else if(workflowEditor){updateShell();toast('另一标签页已更新，当前正在编辑的工作流记录已保留。');}
      else{render();toast('已同步另一个标签页中的学习记录。');}
    }catch(error){toast('另一个标签页的记录未能读取，当前内容已保留。');}
  });
  if(!location.hash||location.hash==='#')history.replaceState(null,'','#/overview');
  render();
  try{localStorage.setItem('qicheng.storage-check','1');localStorage.removeItem('qicheng.storage-check');}catch(error){storageAvailable=false;$('#save-status').textContent='本地保存不可用';$('#storage-label').textContent='请导出备份保存进度';}
  if(loadWarning)toast(loadWarning);
  if('serviceWorker' in navigator&&/^https?:$/.test(location.protocol))navigator.serviceWorker.register('./sw.js').catch(()=>{});
})();
