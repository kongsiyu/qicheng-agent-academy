/* Search, learning paths and local preferences for work and everyday courses. */
window.createCourseLibraryUI = function (ctx) {
  'use strict';
  const {courses, tutors, main, esc, icon, openDialog, closeDialog, toast, download, onProgress} = ctx;
  const L = window.AcademyCourseLibrary;
  const counts=()=>`工作 ${courses.filter(course=>course.domain==='work').length} 门 / 生活 ${courses.filter(course=>course.domain==='life').length} 门`;
  let preferences = L.blankPreferences();
  const blankFilters = () => ({intent:'all',query:'',topic:'',level:'',minutes:'',path:'',status:'',kind:'',page:0});
  const pageSize=24;
  let filters = blankFilters();
  let storageWarning = '';
  function loadPreferences() {
    try {
      const raw = localStorage.getItem(L.storageKey);
      preferences = raw ? L.normalizePreferences(JSON.parse(raw)) : L.blankPreferences();
    } catch { preferences = L.blankPreferences(); storageWarning = '课程偏好未能读取，可以重新设置。'; }
  }
  loadPreferences();
  function savePreferences() {
    try { localStorage.setItem(L.storageKey,JSON.stringify(preferences)); storageWarning = ''; }
    catch { storageWarning = '浏览器未能保存课程偏好，请导出备份。'; toast(storageWarning); }
  }
  function chats(strict = false) {
    const result = {};
    for (const course of courses) {
      try {
        const saved = localStorage.getItem(L.chatKey(course));
        const raw = tutors.get(course.slug)?.snapshot() || (saved ? JSON.parse(saved) : null);
        if (raw && (saved || raw.messages.length > 1 || raw.outbox)) result[course.slug] = L.normalizeChat(raw,course);
      } catch (error) { if (strict) throw error; }
    }
    return result;
  }
  function records() {
    const saved = chats();
    return Object.fromEntries(courses.map(course=>[course.slug,L.progress(saved[course.slug],course)]));
  }
  function totals() {
    const all = Object.values(records());
    return {started:all.filter(record=>record.started).length,complete:all.filter(record=>record.complete).length};
  }
  function card(course, record) {
    const favorite = preferences.favorites.includes(course.slug);
    const intent=course.domain==='work'?'工作提效':['learning','personal'].includes(course.topic)?'学习成长':['creative','family','visual','media'].includes(course.topic)?'创作表达':'日常生活';
    return `<article class="tutor-course-card surface-card ${record.started&&!record.complete?'course-card-current':''}"><div class="course-card-top"><span class="course-topic">${course.kind==='project'?'综合项目 · ':''}${intent}</span><div class="course-card-state">${record.started?`<span class="course-state-label ${record.complete?'complete':'current'}">${record.complete?'已完成':'继续学习'}</span>`:''}<button type="button" class="course-favorite" data-library-action="favorite" data-slug="${course.slug}" aria-pressed="${favorite}" aria-label="${favorite?'取消收藏':'收藏'}：${esc(course.title)}">${icon('star')}</button></div></div><div class="tutor-course-copy"><h3>${esc(course.title)}</h3><p>${esc(course.summary)}</p></div><p class="course-outcome">做出：${esc(course.outcome)}</p>${course.kind==='project'?`<details class="course-prerequisites"><summary>建议先练 ${course.prerequisites.length} 门相关课</summary>${course.prerequisites.map(slug=>`<a class="text-link" href="#/tutor/${slug}">${esc(courses.find(item=>item.slug===slug).title)}</a>`).join('')}</details>`:''}<div class="course-card-bottom"><span>${course.minutes}m · ${record.complete?'已完成':record.started?`${record.value}/${record.total} 个环节`:course.level}</span><a class="button ${record.started&&!record.complete?'primary':'secondary'}" href="#/tutor/${course.slug}">${record.label} ${icon('arrow')}</a></div>${record.started?`<p class="course-resume-note">${record.complete?'课程练习已完成，可回看对话':`已走完 ${record.value}/${record.total} 个环节，继续上次学习`}</p>`:''}</article>`;
  }
  function results() {
    const progress = records();
    const selected = L.filterCourses(courses,filters,preferences,progress);
    const pages=Math.max(1,Math.ceil(selected.length/pageSize));
    filters.page=Math.max(0,Math.min(filters.page,pages-1));
    const start=filters.page*pageSize,visible=selected.slice(start,start+pageSize);
    const count = `<p class="course-result-count" role="status">找到 ${selected.length} 门课 · 全部 ${courses.length} 门，${counts()}</p>`;
    return count + (selected.length ? `<div class="tutor-course-list">${visible.map(course=>card(course,progress[course.slug])).join('')}</div>${pages>1?`<nav class="course-pagination" aria-label="课程分页"><button type="button" class="button secondary small" data-library-action="page" data-page="${filters.page-1}" ${filters.page===0?'disabled':''}>上一页</button><span>第 ${filters.page+1}/${pages} 页 · ${start+1}–${start+visible.length} 门</span><button type="button" class="button secondary small" data-library-action="page" data-page="${filters.page+1}" ${filters.page===pages-1?'disabled':''}>下一页</button></nav>`:''}` : `<div class="empty-state"><h3>暂时没有匹配的课程</h3><p>可以换个关键词，或清除筛选看看全部课程。</p><button type="button" class="button secondary" data-library-action="clear">清除筛选</button></div>`);
  }
  function selectOptions(values, value, placeholder) {
    return `<option value="">${placeholder}</option>` + values.map(([id,label])=>`<option value="${id}" ${value===id?'selected':''}>${esc(label)}</option>`).join('');
  }
  function centerContents() {
    const progress = records(),complete=Object.values(progress).filter(item=>item.complete).length;
    const controls=[['course-topic',Object.entries(L.topics),filters.topic,'全部主题'],['course-level',[['入门','入门'],['进阶','进阶']],filters.level,'全部难度'],['course-kind',[['lesson','场景短课'],['project','综合项目']],filters.kind,'全部形式'],['course-minutes',[['15','15 分钟以内'],['20','20 分钟以内'],['30','30 分钟以内']],filters.minutes,'全部时长'],['course-status',[['favorites','我的收藏'],['started','正在学习'],['complete','已完成']],filters.status,'全部状态']];
    return `<section class="course-center-hero surface-card"><div class="course-center-heading"><div><span class="sr-only">AI 教练课</span><h1 id="tutor-catalog-title">课程中心：${courses.length} 门 AI 实战教练课</h1><p>先看懂方法，再进教练对话，做出可以核对和继续完善的作品。</p></div><label class="course-search"><span class="sr-only">搜索课程</span>${icon('search')}<input id="course-search" class="form-input" type="search" maxlength="100" placeholder="搜索课程：周报、会议、菜单、英语…" value="${esc(filters.query)}"></label></div><div class="course-short-spotlights"><a class="course-short-spotlight" href="#/lesson/l2"><div><span>短课导读 · 自主学习</span><strong>把模糊需求变成一份清楚的任务说明</strong></div><b>阅读短课</b></a><a class="course-short-spotlight" href="#/lesson/l1"><div><span>入门心法 · 自主学习</span><strong>先看懂 Agent 怎样帮你做成一件事</strong></div><b>阅读短课</b></a></div></section>
      <div class="course-category-bar"><div class="course-intents" aria-label="学习方向">${[['all','全部课程'],...L.intents.map(item=>[item.id,item.title])].map(([id,title])=>`<button type="button" class="filter-button ${filters.intent===id?'active':''}" data-library-action="intent" data-intent="${id}" aria-pressed="${filters.intent===id}">${title} (${id==='all'?courses.length:courses.filter(course=>L.matchesIntent(course,id)).length})</button>`).join('')}</div><span class="course-completion-count">已完成 ${complete} / ${courses.length} 门</span></div>
      <div class="course-discovery-tools"><details class="course-paths" ${filters.path?'open':''}><summary>不知道从哪开始？选一条学习路线${filters.path?' · 已选：'+esc(L.paths.find(path=>path.id===filters.path).title):' · '+L.paths.length+' 条路线'}</summary><div class="course-path-grid">${L.paths.map(path=>`<button type="button" class="course-path ${filters.path===path.id?'active':''}" data-library-action="path" data-path="${path.id}" aria-pressed="${filters.path===path.id}"><strong>${esc(path.title)}</strong><span>${path.slugs.filter(slug=>progress[slug]?.complete).length}/${path.slugs.length} 门已完成</span><p>${esc(path.description)}</p></button>`).join('')}</div></details><details class="course-advanced-filters"><summary>筛选与兴趣 ${icon('settings')}</summary><div class="course-toolbar">${controls.map(([id,values,value,label])=>`<label><span class="sr-only">${esc(label.replace('全部','课程'))}</span><select class="form-select" id="${id}">${selectOptions(values,value,label)}</select></label>`).join('')}<button class="button ghost small" type="button" data-library-action="clear">清除筛选</button><button type="button" class="button ghost small" data-library-action="preferences">设置兴趣</button></div></details></div>
      ${filters.path?`<p class="field-hint">按「${esc(L.paths.find(path=>path.id===filters.path).title)}」的建议顺序展示。<button type="button" class="text-link" data-library-action="clear">查看全部课程</button></p>`:''}${storageWarning?`<p class="field-hint" role="status">${esc(storageWarning)}</p>`:''}<div id="course-results">${results()}</div>`;
  }
  function catalog() { return `<section id="course-center" class="tutor-course-catalog" aria-labelledby="tutor-catalog-title">${centerContents()}</section>`; }
  function refreshCenter() {
    const center = main.querySelector('#course-center');
    if (location.hash.split('/')[1]==='route' && center) center.innerHTML = centerContents();
  }
  function overview() {
    const progress=records();
    let suggested=L.recommend(courses,preferences,progress);
    if (preferences.intent==='all' && !preferences.interests.length && !Object.values(progress).some(record=>record.started)) suggested=['meeting','weekly-menu','learning-plan'].map(slug=>courses.find(course=>course.slug===slug));
    return `<section class="course-home"><div class="section-heading"><div><h2>今天想用 AI 做点什么？</h2><p class="field-hint">工作、生活、学习和兴趣，都可以从一件小事开始。</p></div><a class="text-link" href="#/route">全部 ${courses.length} 门课 ${icon('arrow')}</a></div><div class="intent-grid">${L.intents.map(intent=>`<a class="intent-card surface-card ${preferences.intent===intent.id?'selected':''}" href="#/route" data-library-action="open-intent" data-intent="${intent.id}"><h3>${intent.title}</h3><p>${intent.description}</p><span>选一门开始 ${icon('arrow')}</span></a>`).join('')}</div><div class="section-heading"><h2>${suggested.some(course=>progress[course.slug]?.started)?'继续学习，也试试新任务':'从这几门开始'}</h2><button type="button" class="text-link" data-library-action="preferences">调整兴趣</button></div><div class="course-recommendations">${suggested.map(course=>card(course,progress[course.slug])).join('')}</div></section>`;
  }
  function settings() {
    const stats=totals();
    return `<section class="settings-section surface-card"><div class="section-heading"><h2>我的课程与兴趣</h2>${icon('book')}</div><p>${courses.length} 门 AI 教练课，${counts()}。</p><div class="settings-list"><div class="settings-row"><span>课程练习</span><strong>${stats.complete} 门完成 · ${stats.started-stats.complete} 门学习中</strong></div><div class="settings-row"><span>兴趣方向</span><strong>${esc(preferences.interests.map(id=>L.topics[id]).join('、') || '尚未选择')}</strong></div><div class="settings-row"><span>收藏</span><strong>${preferences.favorites.length} 门</strong></div></div><button class="button secondary" type="button" data-library-action="preferences">调整兴趣与推荐</button><p class="field-hint">教练课对话、课程偏好与收藏已包含在新版完整备份中。</p></section>`;
  }
  function artifacts() {
    const saved=chats();
    const entries=courses.filter(course=>L.progress(saved[course.slug],course).started).sort((a,b)=>(saved[b.slug].updatedAt||'').localeCompare(saved[a.slug].updatedAt||''));
    if (!entries.length) return '';
    return `<section class="tutor-artifacts"><div class="section-heading"><div><h2>工作与生活的教练课记录</h2><p class="field-hint">${entries.length} 门课留下了对话，可继续练习、回看回答或导出记录。</p></div><a class="text-link" href="#/route">回到课程中心 ${icon('arrow')}</a></div><div class="artifact-grid">${entries.map(course=>{
      const record=saved[course.slug], status=L.progress(record,course);
      const last=record.messages.findLast(message=>message.role==='user' && ['independent','source'].includes(message.phase));
      return `<article class="artifact-card surface-card"><span class="badge neutral">${course.domain==='life'?'生活':'工作'} · ${status.complete?'课程练习完成':'学习中'}</span><h3>${esc(course.title)}</h3><p class="field-hint">${esc(course.outcome)}</p><a class="text-link" href="#/works/${course.slug}">保存自己的作品 ${icon('folder')}</a>${last?`<p class="field-hint">最近一次独立练习回答</p><pre class="artifact-preview">${esc(last.text)}</pre>`:''}<div class="task-actions"><a class="button secondary small" href="#/tutor/${course.slug}">${status.label}</a><button type="button" class="button ghost small" data-library-action="download" data-slug="${course.slug}">${icon('download')} 导出对话</button></div></article>`;
    }).join('')}</div></section>`;
  }
  function preferencesDialog() {
    openDialog('选择你感兴趣的方向',`<form id="course-preferences-form"><div class="form-group"><label class="input-label" for="course-preferred-intent">优先推荐</label><select class="form-select" id="course-preferred-intent" name="intent">${[['all','工作和生活都看看'],...L.intents.map(item=>[item.id,item.title])].map(([id,title])=>`<option value="${id}" ${preferences.intent===id?'selected':''}>${title}</option>`).join('')}</select></div><fieldset class="course-interest-options"><legend>感兴趣的主题（可多选）</legend>${Object.entries(L.topics).map(([id,title])=>`<label><input type="checkbox" name="interest" value="${id}" ${preferences.interests.includes(id)?'checked':''}>${title}</label>`).join('')}</fieldset><p class="field-hint">用于首页推荐，所有课程仍可自由选择。</p></form>`,`<button type="button" class="button secondary" data-action="close-dialog">取消</button><button type="submit" form="course-preferences-form" class="button primary">保存兴趣</button>`);
  }
  document.addEventListener('click',event=>{
    const target=event.target.closest('[data-library-action]');
    if (!target) return;
    const {libraryAction:action,slug,intent,path}=target.dataset;
    if(action==='page'){
      const page=Number(target.dataset.page);
      if(Number.isInteger(page)&&page>=0){filters.page=page;main.querySelector('#course-results').innerHTML=results();main.querySelector('#course-center').scrollIntoView({block:'start',behavior:'smooth'});}
    }
    if (action==='preferences') preferencesDialog();
    if (action==='favorite' && courses.some(course=>course.slug===slug)) {
      preferences.favorites=preferences.favorites.includes(slug)?preferences.favorites.filter(value=>value!==slug):[...preferences.favorites,slug];
      savePreferences();
      // Keep focus on the same button when a card stays visible.
      target.setAttribute('aria-pressed',String(preferences.favorites.includes(slug)));
      target.setAttribute('aria-label',(preferences.favorites.includes(slug)?'取消收藏':'收藏')+'：'+courses.find(course=>course.slug===slug).title);
      if (filters.status==='favorites' && location.hash==='#/route') main.querySelector('#course-results').innerHTML=results();
    }
    if (action==='intent' || action==='open-intent') {
      if (!['all',...L.intents.map(item=>item.id)].includes(intent)) return;
      filters={...blankFilters(),intent};
      if (action==='open-intent') { preferences.intent=intent; savePreferences(); }
      refreshCenter();
    }
    if (action==='path' && L.paths.some(item=>item.id===path)) { filters={...blankFilters(),path}; refreshCenter(); }
    if (action==='clear') { filters=blankFilters(); refreshCenter(); }
    if (action==='download') {
      const course=courses.find(item=>item.slug===slug), record=chats(true)[slug];
      if (course && record) download(`启程-${course.title}-对话.md`,'# '+course.title+'\n\n'+record.messages.map(message=>'## '+(message.role==='user'?'我的回答':'教练')+'\n\n'+message.text).join('\n\n'),'text/markdown');
    }
  });
  document.addEventListener('input',event=>{
    if (event.target.id!=='course-search') return;
    filters.query=event.target.value.slice(0,100);
    filters.page=0;
    main.querySelector('#course-results').innerHTML=results();
  });
  document.addEventListener('change',event=>{
    const key={'course-topic':'topic','course-level':'level','course-minutes':'minutes','course-status':'status','course-kind':'kind'}[event.target.id];
    if (key) { filters[key]=event.target.value;filters.page=0; main.querySelector('#course-results').innerHTML=results(); }
  });
  document.addEventListener('submit',event=>{
    if (event.target.id!=='course-preferences-form') return;
    event.preventDefault();
    const data=new FormData(event.target);
    preferences=L.normalizePreferences({intent:data.get('intent'),interests:data.getAll('interest'),favorites:preferences.favorites});
    savePreferences(); closeDialog(); ctx.render(); toast('兴趣已更新，可以按推荐开始学习。');
  });
  window.addEventListener('storage',event=>{
    const course=courses.find(item=>L.chatKey(item)===event.key);
    if (event.key!==L.storageKey && !course) return;
    if (event.key===L.storageKey) loadPreferences();
    if (course) {
      try {
        tutors.get(course.slug)?.replaceState(event.newValue?L.normalizeChat(JSON.parse(event.newValue),course):null,{preserveInput:true});
        if (location.hash===`#/tutor/${course.slug}`) toast('另一标签页已更新这门课，已载入最新对话并保留输入。');
      } catch { return; }
    }
    if (['overview','route','artifacts','settings'].includes(location.hash.split('/')[1])) ctx.render();
    onProgress();
  });
  return {
    catalog,overview,settings,artifacts,totals,records,chats,
    exportData:()=>({courseLibrary:L.normalizePreferences(preferences),tutorChats:chats(true)}),
    restoreEntries(data) {
      return [[L.storageKey,JSON.stringify(data.courseLibrary)],...courses.map(course=>[L.chatKey(course),data.tutorChats[course.slug]?JSON.stringify(data.tutorChats[course.slug]):null])];
    },
    reload(data) {
      loadPreferences(); filters=blankFilters();
      for (const [slug,tutor] of tutors) tutor.replaceState(data?.tutorChats[slug] || null);
    }
  };
};
