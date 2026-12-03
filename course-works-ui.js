/* Save and inspect learners' own works without sending attachments to the coach. */
window.createCourseWorksUI = function (ctx) {
  'use strict';
  const {courses,main,esc,icon,toast,openDialog,closeDialog,download,store}=ctx;
  const W=window.AcademyCourseWorks;
  let urls=[],ticket=0,busy=false;
  const drafts=new Map();
  const currentSlug=()=>location.hash.startsWith('#/works/')?location.hash.split('/')[2]:null;
  function release() { for(const url of urls)URL.revokeObjectURL(url);urls=[]; }
  function url(blob) { const value=URL.createObjectURL(blob);urls.push(value);return value; }
  function saveDraft() {
    const slug=currentSlug(), form=main.querySelector('#course-work-form');
    if (!slug || !form) return;
    const old=drafts.get(slug)||{};
    drafts.set(slug,{...old,title:form.elements.title.value,text:form.elements.text.value,note:form.elements.note.value,file:form.elements.file.files[0] || old.file || null});
  }
  function workCard(record) {
    const course=courses.find(item=>item.slug===record.slug),file=record.file;
    let preview='';
    if(file){
      const source=url(file.blob);
      if(file.type.startsWith('image/'))preview=`<img class="work-image" src="${source}" alt="${esc(record.title)}" loading="lazy">`;
      else if(file.type.startsWith('audio/'))preview=`<audio controls preload="metadata" src="${source}"></audio>`;
      else if(file.type.startsWith('video/'))preview=`<video controls preload="metadata" playsinline src="${source}"></video>`;
      else preview=`<p class="field-hint">文本附件，可下载后打开。</p>`;
      preview+=`<p class="work-file-name">${esc(file.name)} · ${(file.size/1024/1024).toFixed(2)} MB</p><a class="text-link" href="${source}" download="${esc(file.name)}">${icon('download')} 下载原文件</a>`;
    }
    return `<article class="artifact-card surface-card course-work"><span class="badge neutral">${esc(course.title)}</span><h2>${esc(record.title)}</h2><p class="field-hint">${esc(record.createdAt.slice(0,10))} · 自己保存的作品</p>${preview}${record.text?`<pre class="work-text">${esc(record.text)}</pre>`:''}${record.note?`<h3>检查与改进</h3><p class="work-note">${esc(record.note)}</p>`:''}<div class="task-actions"><a class="button secondary small" href="#/tutor/${record.slug}">回到课程</a><button type="button" class="button ghost small" data-work-action="export" data-id="${record.id}">导出文字记录</button><button type="button" class="button ghost small" data-work-action="remove" data-id="${record.id}">移除作品</button></div></article>`;
  }
  async function render(slug) {
    const active=++ticket;
    release();
    const course=courses.find(item=>item.slug===slug);
    if(slug && !course){main.innerHTML='<div class="empty-state"><h1>没有找到这门课程</h1><a href="#/route">返回课程中心</a></div>';return;}
    main.innerHTML='<p role="status">正在读取作品…</p>';
    try {
      const all=await store.list();
      if(active!==ticket || !location.hash.startsWith('#/works'))return;
      const selected=course?all.filter(record=>record.slug===slug):all,draft=drafts.get(slug)||{};
      main.innerHTML=`<div class="page-heading"><div><p class="eyebrow">我的作品</p><h1>${course?esc(course.title)+' · 作品区':'工作与生活的作品'}</h1><p>保存文字、图片、音频和短视频，回看自己的修改。</p></div><a class="button secondary" href="${course?'#/tutor/'+slug:'#/artifacts'}">${course?'返回课程':'返回我的成果'}</a></div>${!store.available?'<p class="callout" role="status">当前浏览器不支持作品保存。可以继续上课并导出对话。</p>':''}
        ${course?`<section class="work-editor surface-card"><h2>保存一份自己的成果</h2><p class="field-hint">${esc(course.outcome)}。文件保存在此浏览器；教练反馈依据对话里的内容。</p><form id="course-work-form" data-slug="${slug}"><label class="form-group"><span class="input-label">作品标题</span><input class="form-input" name="title" maxlength="100" required value="${esc(draft.title||course.title+' · 我的练习')}"></label><label class="form-group"><span class="input-label">作品正文或方案</span><textarea class="form-textarea" name="text" maxlength="20000" placeholder="可以保存方案、脚本、清单、字幕或网页源代码…">${esc(draft.text||'')}</textarea></label><label class="form-group"><span class="input-label">附上作品文件（选填）</span><input class="form-input" name="file" type="file" accept="${W.accept}"><span class="field-hint">图片 PNG/JPG/WebP/GIF；音频 MP3/WAV/OGG/M4A；视频 MP4/WebM；文本 TXT/MD/CSV。每份最多 8 MB，每门课最多 3 份，文件总量最多 24 MB。</span>${draft.file?`<span class="field-hint">已保留待保存文件：${esc(draft.file.name)}</span>`:''}</label><label class="form-group"><span class="input-label">检查与改进（选填）</span><textarea class="form-textarea work-check" name="note" maxlength="2000" placeholder="核对了什么，哪一处准备继续修改？">${esc(draft.note||'')}</textarea></label><p class="field-hint">作品会包含在完整备份中；保存作品单独记录，不改变课程的练习进度。</p><p role="status" id="work-save-status"></p><button type="submit" class="button primary" ${!store.available||busy?'disabled':''}>保存作品</button></form></section>`:''}
        <section class="work-records"><div class="section-heading"><h2>已保存 ${selected.length} 份${course?' / 最多 3 份':''}</h2>${!course?'<a class="text-link" href="#/route">到课程里添加作品</a>':''}</div>${selected.length?`<div class="artifact-grid">${selected.map(workCard).join('')}</div>`:'<div class="empty-state"><h3>这里会留下你的成果</h3><p>从课程里的「保存自己的作品」进入，文字和文件都可以保存。</p></div>'}</section>`;
    }catch(error){if(active===ticket)main.innerHTML=`<div class="empty-state"><h2>暂时无法读取作品</h2><p>${esc(error.message)}</p><button class="button secondary" type="button" data-work-action="retry">重试</button></div>`;}
  }
  main.addEventListener('input',event=>{if(event.target.closest?.('#course-work-form'))saveDraft();});
  main.addEventListener('change',event=>{if(event.target.closest?.('#course-work-form'))saveDraft();});
  main.addEventListener('submit',async event=>{
    if(event.target.id!=='course-work-form')return;
    event.preventDefault();
    if(busy)return;
    saveDraft();
    const slug=event.target.dataset.slug,draft=drafts.get(slug),button=event.target.querySelector('[type="submit"]');
    busy=true;button.disabled=true;
    try{
      const file=await W.fromFile(draft.file);
      await store.save({id:crypto.randomUUID(),slug,title:draft.title.trim(),text:draft.text,note:draft.note,createdAt:new Date().toISOString(),file});
      if(drafts.get(slug)===draft){drafts.delete(slug);toast('作品已保存在此浏览器。');}
      else toast('已保存提交时的作品，之后的编辑仍保留在表单中。');
      busy=false;
      if(currentSlug()===slug)await render(slug);
    }catch(error){const status=main.querySelector('#work-save-status');if(currentSlug()===slug&&status)status.textContent=error.message;else toast(error.message);}
    finally{busy=false;if(button.isConnected)button.disabled=false;}
  });
  document.addEventListener('click',async event=>{
    const target=event.target.closest('[data-work-action]');
    if(!target)return;
    const {workAction:action,id}=target.dataset;
    if(action==='retry'){await render(currentSlug());return;}
    if(busy)return;
    try{
      const record=(await store.list()).find(item=>item.id===id);
      if(!record)return;
      if(action==='export')download(`启程-${record.title}.md`,`# ${record.title}\n\n${record.text}\n\n## 检查与改进\n\n${record.note}\n\n${record.file?'附件：'+record.file.name+'（请另行下载原文件）':''}`,'text/markdown');
      if(action==='remove')openDialog('移除这份作品？',`<p>${esc(record.title)}</p><p>移除前可以下载原文件或导出完整备份。</p>`,`<button type="button" class="button secondary" data-action="close-dialog">取消</button><button type="button" class="button primary" data-work-action="confirm-remove" data-id="${record.id}">确认移除</button>`);
      if(action==='confirm-remove'){saveDraft();await store.remove(id);closeDialog();if(location.hash.startsWith('#/works'))await render(currentSlug());toast('作品已移除。');}
    }catch(error){toast(error.message);}
  });
  window.addEventListener('hashchange',()=>{ticket++;release();});
  return {render,resetDrafts(){drafts.clear();ticket++;release();},release};
};
