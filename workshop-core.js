/* Personal-site workshop records and standalone page generation. No storage or network. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.AcademyWorkshopCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const STAGES = Object.freeze(['goal','content','build','check','publish','feedback']);
  const THEMES = ['paper','night','forest'];
  const MAX_BYTES = 384 * 1024;
  const MAX_CHAT_BYTES = 80 * 1024;
  const EDIT_FIELDS = {
    brief:{name:100,tagline:160,audience:300,purpose:300,contact:2048},
    content:{bio:3000},'project-0':{title:100,description:3000,url:2048},'project-1':{title:100,description:3000,url:2048},
    theme:{theme:20},check:{note:3000},publish:{url:2048,note:3000},
    feedback:{reviewer:100,comment:3000,plan:3000,needsChange:5,followup:3000}
  };
  const stamp = () => new Date().toISOString();
  const blankChecks = () => ({mobile:false,content:false,contact:false,note:''});
  const blankPublish = () => ({url:'',visited:false,mobile:false,links:false,note:''});
  const blankFeedback = () => ({reviewer:'',comment:'',plan:'',needsChange:true,followup:''});
  const emptyProject = () => ({title:'',description:'',url:''});
  const fail = message => { throw new Error(message); };
  const own = (value,key) => Object.prototype.hasOwnProperty.call(value,key);
  function object(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    const prototype = Object.getPrototypeOf(value);
    return prototype === null || Object.getPrototypeOf(prototype) === null;
  }
  function fields(value, allowed, label, required = allowed) {
    if (!object(value) || Object.keys(value).some(key=>!allowed.includes(key)) || required.some(key=>!own(value,key))) fail(label+'字段不完整或含未知内容');
  }
  function text(value, maximum, label, minimum = 0) {
    if (typeof value !== 'string' || value.length > maximum || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) fail(label+'格式无效或超过长度限制');
    const clean = value.trim();
    if (clean.length < minimum) fail(label+'至少填写 '+minimum+' 个字符');
    return clean;
  }
  function bool(value,label) { if (typeof value !== 'boolean') fail(label+'必须是明确的是或否');return value; }
  function revision(value,label) { if (!Number.isSafeInteger(value) || value < 1 || value > 1000000000) fail(label+'无效');return value; }
  function time(value,label) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString() !== value) fail(label+'日期无效');
    return value;
  }
  function utf8Length(value) {
    let count = 0;
    for (let index=0;index<value.length;index++) {
      const unit=value.charCodeAt(index);
      if (unit < 128) count++;
      else if (unit < 2048) count+=2;
      else if (unit>=0xd800 && unit<=0xdbff && value.charCodeAt(index+1)>=0xdc00 && value.charCodeAt(index+1)<=0xdfff) { count+=4;index++; }
      else count+=3;
    }
    return count;
  }
  function guard(raw) {
    let nodes=0;
    const seen=new WeakSet();
    function visit(value,depth) {
      if (++nodes>10000 || depth>12) fail('工坊记录过大或层级过深');
      if (value === null || typeof value !== 'object') {
        if (!['string','number','boolean','undefined'].includes(typeof value) && value !== null) fail('工坊记录包含无效值');
        return;
      }
      if ((!Array.isArray(value) && !object(value)) || seen.has(value)) fail('工坊记录包含无效对象');
      seen.add(value);
      for (const key of Object.keys(value)) {
        const descriptor=Object.getOwnPropertyDescriptor(value,key);
        if (['__proto__','constructor','prototype'].includes(key) || descriptor.get || descriptor.set) fail('工坊记录包含不允许的字段');
        visit(descriptor.value,depth+1);
      }
      seen.delete(value);
    }
    visit(raw,0);
    const encoded=JSON.stringify(raw);
    if (typeof encoded !== 'string' || utf8Length(encoded)>MAX_BYTES) fail('工坊记录超过 384 KiB');
  }
  function localHost(hostname) {
    const host=hostname.toLowerCase().replace(/\.$/,'');
    if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || !host.includes('.')) return true;
    if (host.includes(':') || /^\[/.test(host)) return true;
    if (/^(?:0|10|127)\./.test(host) || /^169\.254\./.test(host) || /^192\.168\./.test(host)) return true;
    const matched=host.match(/^172\.(\d+)\./);
    return Boolean(matched && Number(matched[1])>=16 && Number(matched[1])<=31);
  }
  function placeholderHost(hostname) {
    const host=hostname.toLowerCase().replace(/\.$/,'');
    return /(?:^|\.)(?:example\.(?:com|net|org|test)|[^.]+\.(?:test|invalid|example))$/.test(host) ||
      /(?:^|\.)(?:your-site|your-domain|yourname|your-name|placeholder|replace-me)(?:\.|$)/.test(host);
  }
  function httpsURL(value,label,allowEmpty = false,publicOnly = false) {
    const clean=text(value,2048,label);
    if (!clean && allowEmpty) return '';
    if (!/^https:\/\//i.test(clean) || /[\s\\<>"'`\u0000-\u001f\u007f]/.test(clean) || /%(?:0[0-9a-f]|1[0-9a-f]|7f)/i.test(clean)) fail(label+'请填写完整的 HTTPS 地址');
    let url;
    try { url=new URL(clean); } catch { fail(label+'地址无效'); }
    if (url.protocol !== 'https:' || !url.hostname || url.username || url.password) fail(label+'地址或协议无效');
    if (publicOnly && (localHost(url.hostname) || placeholderHost(url.hostname))) fail(label+'需使用真实公开地址，不能是本机或示例占位地址');
    return url.href;
  }
  function contactURL(value,allowEmpty = false) {
    const clean=text(value,2048,'联系入口');
    if (!clean && allowEmpty) return '';
    if (/^mailto:/i.test(clean)) {
      const email=clean.slice(7);
      if (!/^[A-Za-z0-9.!#$&'*+/=^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?\.[A-Za-z]{2,63}$/.test(email) || email.includes('..')) fail('联系邮箱请使用 mailto: 加一个有效邮箱，不附带其他参数');
      return 'mailto:'+email;
    }
    return httpsURL(clean,'联系入口',false,false);
  }
  function briefOf(raw) {
    fields(raw,['name','tagline','audience','purpose','contact'],'网站目标');
    return {name:text(raw.name,100,'名字'),tagline:text(raw.tagline,160,'一句话介绍'),audience:text(raw.audience,300,'目标读者'),purpose:text(raw.purpose,300,'网站用途'),contact:text(raw.contact,2048,'联系入口草稿')};
  }
  function contentOf(raw) {
    fields(raw,['bio','projects'],'网站内容');
    if (!Array.isArray(raw.projects) || raw.projects.length !== 2 || !own(raw.projects,'0') || !own(raw.projects,'1') || Object.keys(raw.projects).some(key=>!['0','1'].includes(key))) fail('请保留两份作品记录');
    const projects=raw.projects.map(project=>{
      fields(project,['title','description','url'],'作品');
      return {title:text(project.title,100,'作品标题'),description:text(project.description,3000,'作品说明'),url:text(project.url,2048,'作品链接草稿')};
    });
    return {bio:text(raw.bio,3000,'个人介绍'),projects};
  }
  function sourceOf(raw) {
    fields(raw,['brief','content','theme'],'页面来源');
    if (!THEMES.includes(raw.theme)) fail('页面主题无效');
    return {brief:briefOf(raw.brief),content:contentOf(raw.content),theme:raw.theme};
  }
  function goalReady(record) {
    try { return Boolean(record.brief.name && record.brief.tagline.length>=2 && record.brief.audience.length>=2 && record.brief.purpose.length>=2 && contactURL(record.brief.contact)); }
    catch { return false; }
  }
  function contentReady(record) {
    try { return record.content.bio.length>=20 && record.content.projects.every(project=>project.title.length>=2 && project.description.length>=20 && (project.url==='' || Boolean(httpsURL(project.url,'作品链接')))); }
    catch { return false; }
  }
  function requireReady(record) {
    if (!goalReady(record)) fail('请先填写名字、至少两字的一句话介绍、读者、用途及有效联系入口');
    if (!contentReady(record)) fail('请填写至少 20 字的个人介绍，以及两份各有至少两字标题和 20 字说明的真实作品记录；作品链接请留空或填写完整 HTTPS 地址');
  }
  function checksOf(raw) {
    fields(raw,['mobile','content','contact','note'],'页面检查');
    return {mobile:bool(raw.mobile,'手机检查'),content:bool(raw.content,'内容检查'),contact:bool(raw.contact,'联系入口检查'),note:text(raw.note,3000,'检查记录')};
  }
  function publishDraftOf(raw) {
    fields(raw,['url','visited','mobile','links','note'],'发布草稿');
    return {url:text(raw.url,2048,'公开地址草稿'),visited:bool(raw.visited,'访问检查'),mobile:bool(raw.mobile,'线上手机检查'),links:bool(raw.links,'线上链接检查'),note:text(raw.note,3000,'发布记录')};
  }
  function feedbackDraftOf(raw) {
    fields(raw,['reviewer','comment','plan','needsChange','followup'],'反馈草稿');
    return {reviewer:text(raw.reviewer,100,'反馈者'),comment:text(raw.comment,3000,'具体反馈'),plan:text(raw.plan,3000,'处理计划'),needsChange:bool(raw.needsChange,'是否需要改版'),followup:text(raw.followup,3000,'复查记录')};
  }
  function draftsOf(raw) {
    fields(raw,['check','publish','feedback'],'步骤草稿');
    return {check:checksOf(raw.check),publish:publishDraftOf(raw.publish),feedback:feedbackDraftOf(raw.feedback)};
  }
  function editValue(section,field,value) {
    if (!own(EDIT_FIELDS,section) || !own(EDIT_FIELDS[section],field)) fail('教练不能修改这个字段');
    const clean=text(value,EDIT_FIELDS[section][field],'教练修改');
    if (section==='theme' && !THEMES.includes(clean)) fail('教练主题无效');
    if (section==='feedback' && field==='needsChange' && !['true','false'].includes(clean)) fail('反馈改版标记必须为 true 或 false');
    return clean;
  }
  function normalizeChange(raw) {
    fields(raw,['section','field','value'],'教练修改');
    if (typeof raw.section!=='string' || typeof raw.field!=='string') fail('教练修改字段无效');
    return {section:raw.section,field:raw.field,value:editValue(raw.section,raw.field,raw.value)};
  }
  function chatOf(raw,trimRecent = false) {
    fields(raw,['messages','outbox','undo'],'工坊对话');
    if (!Array.isArray(raw.messages) || raw.messages.length>1000 || Array.from({length:raw.messages.length},(_,index)=>index).some(index=>!own(raw.messages,index)) || Object.keys(raw.messages).some(key=>!/^\d+$/.test(key))) fail('对话记录无效');
    let messages=raw.messages.map(message=>{
      fields(message,['role','text','source','at','stage','courses'],'对话消息',['role','text','source','at','stage']);
      if (!['user','assistant'].includes(message.role) || !STAGES.includes(message.stage) || (message.role==='user'?message.source!=='learner':!['model','guide'].includes(message.source))) fail('对话角色或来源无效');
      const rawCourses=own(message,'courses')?message.courses:[];
      if (!Array.isArray(rawCourses) || rawCourses.length>2 || Array.from({length:rawCourses.length},(_,index)=>index).some(index=>!own(rawCourses,index)) || Object.keys(rawCourses).some(key=>!/^\d+$/.test(key)) || message.role==='user' && rawCourses.length) fail('消息课程建议无效');
      const courses=rawCourses.map(course=>{
        fields(course,['slug','reason'],'消息课程建议');
        if (typeof course.slug!=='string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(course.slug) || course.slug.length>100) fail('消息课程编号无效');
        return {slug:course.slug,reason:text(course.reason,300,'课程建议理由',1)};
      });
      if (new Set(courses.map(course=>course.slug)).size!==courses.length) fail('消息课程建议重复');
      return {role:message.role,text:text(message.text,6000,'对话消息',1),source:message.source,at:time(message.at,'消息'),stage:message.stage,courses};
    });
    if (trimRecent) {
      messages=messages.slice(-60);
      while (messages.length && utf8Length(JSON.stringify(messages))>MAX_CHAT_BYTES) messages.shift();
    } else if (messages.length>60 || utf8Length(JSON.stringify(messages))>MAX_CHAT_BYTES) fail('对话超过 60 条或 80 KiB');
    let undo=null;
    if (raw.undo!==null) {
      fields(raw.undo,['changes','at'],'撤销记录');
      if (!Array.isArray(raw.undo.changes) || !raw.undo.changes.length || raw.undo.changes.length>20 || Array.from({length:raw.undo.changes.length},(_,index)=>index).some(index=>!own(raw.undo.changes,index)) || Object.keys(raw.undo.changes).some(key=>!/^\d+$/.test(key))) fail('撤销修改数量无效');
      const changes=raw.undo.changes.map(change=>{
        fields(change,['section','field','before','after'],'撤销字段');
        return {section:change.section,field:change.field,before:editValue(change.section,change.field,change.before),after:editValue(change.section,change.field,change.after)};
      });
      if (new Set(changes.map(change=>change.section+'.'+change.field)).size!==changes.length) fail('撤销字段重复');
      undo={changes,at:time(raw.undo.at,'撤销')};
    }
    return {messages,outbox:text(raw.outbox,1200,'待发送消息'),undo};
  }
  const esc = value => String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const paragraph = value => esc(value).replace(/\r\n?|\n/g,'<br>');
  // Published renderers are immutable: add pageV2 and retain pageV1 when the
  // generated CSS or markup changes, so old source/HTML snapshots remain valid.
  function pageV1(source) {
    const {brief,content,theme}=source;
    const name=brief.name || '名字待填写';
    const tagline=brief.tagline || '一句话介绍待填写';
    let safeContact='';
    try { safeContact=contactURL(brief.contact,true); } catch {}
    const email=safeContact.startsWith('mailto:');
    const projects=content.projects.map((project,index)=>{
      let link='';
      try { link=httpsURL(project.url,'作品链接',true); } catch {}
      return `<article class="project"><div class="project-top"><span class="project-number">0${index+1}</span><span class="project-label">作品与实践</span></div><h3>${esc(project.title || '作品标题待填写')}</h3><p>${paragraph(project.description || '这里会放这份作品的背景、你做了什么，以及值得分享的细节。')}</p>${link?`<a class="project-link" href="${esc(link)}" target="_blank" rel="noopener noreferrer">查看这份作品 <span aria-hidden="true">↗</span></a>`:''}</article>`;
    }).join('');
    const contact=safeContact?`<a class="contact-button" href="${esc(safeContact)}"${email?'':' target="_blank" rel="noopener noreferrer"'}>${email?'发邮件交流':'和我聊聊'} <span aria-hidden="true">↗</span></a>`:'<p class="contact-pending">联系入口待填写或确认</p>';
    return `<!doctype html>
<html lang="zh-CN" data-theme="${theme}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="description" content="${esc(tagline)}">
<meta name="color-scheme" content="${theme==='night'?'dark':'light'}">
<title>${esc(name)} · ${esc(tagline)}</title>
<style>
:root{color-scheme:light;--bg:#f6f3eb;--surface:#fffcf6;--ink:#242920;--muted:#596253;--line:#d8ddcf;--accent:#365c3d;--soft:#e3eadb;--button:#294a31;--button-ink:#fffdf6;--radius:24px}
[data-theme="night"]{color-scheme:dark;--bg:#141b26;--surface:#1d2838;--ink:#edf0f7;--muted:#b3bfd2;--line:#3a4a61;--accent:#b9caff;--soft:#283650;--button:#c0d0ff;--button-ink:#142039}
[data-theme="forest"]{--bg:#edf3ec;--surface:#f9fcf5;--ink:#20392c;--muted:#526b58;--line:#cad9c8;--accent:#2f6848;--soft:#dcebd7;--button:#24543a;--button-ink:#fffdf5}
*{box-sizing:border-box}html{scroll-behavior:smooth;scroll-padding-top:24px}body{margin:0;background:var(--bg);color:var(--ink);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif;line-height:1.75;-webkit-font-smoothing:antialiased}a{color:inherit;text-underline-offset:5px}a:focus-visible{outline:3px solid var(--accent);outline-offset:6px;border-radius:4px}.skip{position:absolute;top:-100px;left:20px;z-index:5;padding:10px 16px;background:var(--surface)}.skip:focus{top:12px}.shell{width:min(1100px,calc(100% - 80px));margin:auto}.header{display:flex;justify-content:space-between;align-items:center;gap:24px;padding:30px 0;border-bottom:1px solid var(--line)}.brand{font-weight:750;text-decoration:none;letter-spacing:.02em;overflow-wrap:anywhere}.nav{display:flex;gap:26px;flex-shrink:0;font-size:14px;color:var(--muted)}.nav a{text-decoration:none}.nav a:hover{color:var(--ink)}.hero{padding:105px 0 90px;max-width:950px}.eyebrow{display:flex;align-items:center;gap:10px;margin:0 0 22px;color:var(--accent);font-size:13px;font-weight:650;letter-spacing:.12em}.eyebrow:before{content:"";width:8px;height:8px;border-radius:50%;background:var(--accent)}h1,h2,h3,p{margin-top:0}h1{font-size:clamp(44px,7vw,82px);line-height:1.15;font-weight:720;letter-spacing:-.045em;margin-bottom:26px;overflow-wrap:anywhere}.tagline{font-size:clamp(20px,2.8vw,30px);line-height:1.55;max-width:810px;color:var(--muted);margin-bottom:34px;overflow-wrap:anywhere}.hero-link{display:inline-flex;align-items:center;gap:28px;font-weight:650;color:var(--accent)}.section{padding:58px 0;border-top:1px solid var(--line)}.about{display:grid;grid-template-columns:1fr 2.1fr;gap:55px}.section-heading{font-size:15px;font-weight:650;letter-spacing:.08em;color:var(--muted)}.bio{font-size:20px;line-height:1.95;margin-bottom:0;overflow-wrap:anywhere}.work-heading{display:flex;align-items:baseline;justify-content:space-between;gap:20px;margin-bottom:28px}.work-heading h2{font-size:32px;font-weight:650;letter-spacing:-.02em;margin-bottom:0}.work-heading p{font-size:14px;color:var(--muted);margin:0}.projects{display:grid;grid-template-columns:1fr 1fr;gap:24px}.project{display:flex;flex-direction:column;min-width:0;background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);padding:32px}.project-top{display:flex;justify-content:space-between;gap:16px;align-items:center;margin-bottom:35px}.project-number{display:grid;place-items:center;width:46px;height:46px;border-radius:50%;background:var(--soft);color:var(--accent);font-size:15px;font-weight:650}.project-label{color:var(--muted);font-size:12px}.project h3{font-size:25px;line-height:1.4;font-weight:650;margin-bottom:17px;overflow-wrap:anywhere}.project p{color:var(--muted);font-size:16px;line-height:1.9;overflow-wrap:anywhere;margin-bottom:28px}.project-link{align-self:flex-start;margin-top:auto;color:var(--accent);font-size:14px;font-weight:650}.contact{display:flex;justify-content:space-between;gap:35px;align-items:center;background:var(--soft);border-radius:var(--radius);margin:26px 0 64px;padding:42px}.contact h2{font-size:clamp(27px,4vw,40px);line-height:1.3;letter-spacing:-.025em;font-weight:650;margin-bottom:10px}.contact p{color:var(--muted);margin-bottom:0}.contact-button{display:inline-flex;justify-content:space-between;gap:35px;align-items:center;flex-shrink:0;background:var(--button);color:var(--button-ink);text-decoration:none;border-radius:999px;padding:16px 24px;font-size:15px;font-weight:650}.contact-pending{font-size:14px}.footer{padding:0 0 32px;display:flex;justify-content:space-between;gap:16px;font-size:12px;color:var(--muted);overflow-wrap:anywhere}
@media(max-width:700px){.shell{width:calc(100% - 40px)}.header{padding:22px 0;align-items:flex-start;gap:16px}.nav{gap:15px;font-size:12px;flex-wrap:wrap;justify-content:flex-end}.hero{padding:68px 0 58px}h1{font-size:clamp(39px,12vw,62px)}.section{padding:38px 0}.about{grid-template-columns:1fr;gap:12px}.bio{font-size:17px}.work-heading{align-items:flex-start;flex-direction:column;gap:7px}.work-heading h2{font-size:27px}.projects{grid-template-columns:1fr;gap:18px}.project{padding:25px}.project-top{margin-bottom:26px}.contact{padding:29px 25px;margin:20px 0 42px;align-items:flex-start;flex-direction:column;gap:25px}.contact-button{width:100%;padding:15px 22px}.footer{flex-direction:column;gap:4px}}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}@media print{body{background:#fff;color:#111}.shell{width:100%}.nav,.skip{display:none}.hero{padding:35px 0}.section{padding:24px 0}.project{break-inside:avoid}.contact{margin-bottom:25px}.contact-button{background:none;color:#111;border:1px solid #555}}
</style>
</head>
<body>
<a class="skip" href="#main">跳到正文</a>
<div class="shell">
<header class="header"><a class="brand" href="#main">${esc(name)}</a><nav class="nav" aria-label="页面导航"><a href="#about">关于我</a><a href="#work">作品</a><a href="#contact">联系</a></nav></header>
<main id="main">
<section class="hero" aria-labelledby="intro-title"><p class="eyebrow">欢迎来到我的小站</p><h1 id="intro-title">你好，我是${esc(name)}。</h1><p class="tagline">${paragraph(tagline)}</p><a class="hero-link" href="#work">看看我的作品 <span aria-hidden="true">↓</span></a></section>
<section class="section about" id="about" aria-labelledby="about-title"><h2 class="section-heading" id="about-title">关于我</h2><p class="bio">${paragraph(content.bio || '个人介绍待填写：你关注什么，喜欢怎样实践，以及为什么想分享这些记录。')}</p></section>
<section class="section" id="work" aria-labelledby="work-title"><div class="work-heading"><h2 id="work-title">做过的事，留下的记录。</h2><p>两份作品，慢慢展开。</p></div><div class="projects">${projects}</div></section>
<section class="contact" id="contact" aria-labelledby="contact-title"><div><h2 id="contact-title">从一次交流开始。</h2><p>如果这里有你也感兴趣的事，欢迎联系我。</p></div>${contact}</section>
</main><footer class="footer"><span>${esc(name)}的个人网站</span><span>认真记录，自在分享。</span></footer>
</div>
</body>
</html>`;
  }
  function page(source,renderVersion = 1) {
    if (renderVersion===1) return pageV1(source);
    fail('不支持的网站渲染版本');
  }
  function create() {
    return {schemaVersion:2,projectId:'personal-site',revision:1,activeStage:'goal',brief:{name:'',tagline:'',audience:'',purpose:'',contact:''},content:{bio:'',projects:[emptyProject(),emptyProject()]},theme:'paper',build:null,checks:null,publication:null,feedback:null,help:null,drafts:{check:blankChecks(),publish:blankPublish(),feedback:blankFeedback()},chat:{messages:[],outbox:'',undo:null},updatedAt:stamp()};
  }
  function normalize(raw) {
    guard(raw);
    const allowed=['schemaVersion','projectId','revision','activeStage','brief','content','theme','build','checks','publication','feedback','help','drafts','updatedAt'];
    if (raw.schemaVersion===2) allowed.push('chat');
    fields(raw,allowed,'工坊记录');
    if (![1,2].includes(raw.schemaVersion) || raw.projectId!=='personal-site' || !STAGES.includes(raw.activeStage) || !THEMES.includes(raw.theme)) fail('不支持的工坊项目、版本或步骤');
    const clean={schemaVersion:2,projectId:'personal-site',revision:revision(raw.revision,'内容版本'),activeStage:raw.activeStage,brief:briefOf(raw.brief),content:contentOf(raw.content),theme:raw.theme,build:null,checks:null,publication:null,feedback:null,help:null,drafts:draftsOf(raw.drafts),chat:raw.schemaVersion===2?chatOf(raw.chat):{messages:[],outbox:'',undo:null},updatedAt:time(raw.updatedAt,'记录更新')};
    if (raw.build!==null) {
      fields(raw.build,['revision','at','html','source','renderVersion'],'网站文件',['revision','at','html','source']);
      const source=sourceOf(raw.build.source), buildRevision=revision(raw.build.revision,'文件版本');
      const renderVersion=own(raw.build,'renderVersion')?raw.build.renderVersion:1;
      requireReady(source);
      if (buildRevision>clean.revision || typeof raw.build.html!=='string' || raw.build.html.length>100000 || raw.build.html!==page(source,renderVersion)) fail('网站文件与来源不一致或版本无效');
      if (buildRevision===clean.revision && JSON.stringify(source)!==JSON.stringify({brief:clean.brief,content:clean.content,theme:clean.theme})) fail('当前网站文件没有对应当前内容');
      clean.build={revision:buildRevision,at:time(raw.build.at,'文件生成'),html:raw.build.html,source,renderVersion};
    }
    if (raw.checks!==null) {
      fields(raw.checks,['revision','at','mobile','content','contact','note'],'已提交检查');
      const checkRevision=revision(raw.checks.revision,'检查版本');
      if (!clean.build || checkRevision>clean.build.revision) fail('检查缺少对应的网站文件');
      clean.checks={revision:checkRevision,at:time(raw.checks.at,'检查'),...checksOf({mobile:raw.checks.mobile,content:raw.checks.content,contact:raw.checks.contact,note:raw.checks.note})};
    }
    if (raw.publication!==null) {
      fields(raw.publication,['revision','at','url','visited','mobile','links','note'],'发布记录');
      const publishedRevision=revision(raw.publication.revision,'发布版本');
      if (!clean.checks || publishedRevision>clean.checks.revision) fail('发布缺少对应的文件与检查');
      const publication={revision:publishedRevision,at:time(raw.publication.at,'发布'),url:httpsURL(raw.publication.url,'公开地址',false,true),visited:bool(raw.publication.visited,'线上访问'),mobile:bool(raw.publication.mobile,'线上手机检查'),links:bool(raw.publication.links,'线上链接检查'),note:text(raw.publication.note,3000,'发布记录')};
      if (!publication.visited || !publication.mobile || !publication.links) fail('发布记录需要完整的本人线上核查');
      clean.publication=publication;
    }
    if (raw.feedback!==null) {
      fields(raw.feedback,['reviewer','comment','plan','needsChange','capturedRevision','resolvedRevision','followup','at'],'反馈');
      const capturedRevision=revision(raw.feedback.capturedRevision,'反馈采集版本');
      if (!clean.publication || capturedRevision>clean.publication.revision) fail('反馈需要对应的发布记录');
      const feedback={reviewer:text(raw.feedback.reviewer,100,'反馈者',1),comment:text(raw.feedback.comment,3000,'具体反馈',8),plan:text(raw.feedback.plan,3000,'处理计划',4),needsChange:bool(raw.feedback.needsChange,'是否需要改版'),capturedRevision,resolvedRevision:raw.feedback.resolvedRevision===null?null:revision(raw.feedback.resolvedRevision,'反馈复验版本'),followup:text(raw.feedback.followup,3000,'复查记录'),at:time(raw.feedback.at,'反馈')};
      if (feedback.resolvedRevision!==null && (feedback.resolvedRevision<capturedRevision || feedback.resolvedRevision>clean.publication.revision || feedback.needsChange && feedback.resolvedRevision<=capturedRevision || feedback.followup.length<8)) fail('反馈复验版本或说明无效');
      clean.feedback=feedback;
    }
    if (raw.help!==null) {
      fields(raw.help,['stage','issue','courseSlug','at'],'求助');
      if (!STAGES.includes(raw.help.stage) || typeof raw.help.courseSlug!=='string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(raw.help.courseSlug) || raw.help.courseSlug.length>100) fail('求助步骤或课程无效');
      clean.help={stage:raw.help.stage,issue:text(raw.help.issue,3000,'求助问题',1),courseSlug:raw.help.courseSlug,at:time(raw.help.at,'求助')};
    }
    guard(clean);
    return clean;
  }
  function finish(record) { record.updatedAt=stamp();return normalize(record); }
  function update(record,section,values) {
    const next=normalize(record);
    if (section==='theme') {
      if (!THEMES.includes(values)) fail('请选择纸色、夜色或森林主题');
      if (next.theme===values) return next;
      next.theme=values;
    } else if (section==='brief' || section==='content') {
      const allowed=section==='brief'?['name','tagline','audience','purpose','contact']:['bio','projects'];
      fields(values,allowed,'编辑内容',[]);
      const merged={...next[section],...values}, clean=section==='brief'?briefOf(merged):contentOf(merged);
      if (JSON.stringify(clean)===JSON.stringify(next[section])) return next;
      next[section]=clean;
    } else fail('只能编辑网站目标、内容或主题');
    next.revision++;
    next.drafts.check={...next.drafts.check,mobile:false,content:false,contact:false};
    next.drafts.publish={...next.drafts.publish,visited:false,mobile:false,links:false};
    return finish(next);
  }
  function updateDraft(record,section,values) {
    const next=normalize(record);
    const validators={check:checksOf,publish:publishDraftOf,feedback:feedbackDraftOf};
    if (!own(validators,section)) fail('步骤草稿类型无效');
    fields(values,Object.keys(next.drafts[section]),'草稿编辑',[]);
    const draft=validators[section]({...next.drafts[section],...values});
    if (section==='publish' && own(values,'url')) {
      const addressKey=value=>{try{return httpsURL(value,'地址草稿');}catch{return value.trim();}};
      if (addressKey(draft.url)!==addressKey(next.drafts.publish.url)) {
        draft.visited=false;draft.mobile=false;draft.links=false;
      }
    }
    next.drafts[section]=draft;
    return finish(next);
  }
  function setChat(record,partial) {
    const next=normalize(record);
    fields(partial,['messages','outbox','undo'],'对话更新',[]);
    next.chat=chatOf({...next.chat,...partial},true);
    return finish(next);
  }
  function visit(record,stage) {
    const next=normalize(record);
    if (!STAGES.includes(stage)) fail('工坊步骤无效');
    if (next.activeStage===stage) return next;
    next.activeStage=stage;
    return finish(next);
  }
  function htmlFor(record) {
    const clean=normalize(record);
    return page({brief:clean.brief,content:clean.content,theme:clean.theme});
  }
  function build(record) {
    const next=normalize(record);
    requireReady(next);
    const source=sourceOf({brief:next.brief,content:next.content,theme:next.theme});
    next.build={revision:next.revision,at:stamp(),html:page(source),source,renderVersion:1};
    next.activeStage='check';
    return finish(next);
  }
  function currentBuild(record) { return Boolean(record.build && record.build.revision===record.revision); }
  function currentChecks(record) { return Boolean(currentBuild(record) && record.checks && record.checks.revision===record.revision && record.checks.mobile && record.checks.content && record.checks.contact); }
  function currentPublication(record) { return Boolean(currentChecks(record) && record.publication && record.publication.revision===record.revision && record.publication.visited && record.publication.mobile && record.publication.links); }
  function completeChecks(record,values) {
    const next=normalize(record);
    if (!currentBuild(next)) fail('请先生成当前版本的网站文件，再做实际检查');
    const check=checksOf(values);
    next.drafts.check=check;
    next.checks={revision:next.revision,at:stamp(),...check};
    if (check.mobile && check.content && check.contact) next.activeStage='publish';
    return finish(next);
  }
  function publish(record,values) {
    const next=normalize(record);
    if (!currentChecks(next)) fail('请先生成并完成当前版本的三项文件检查');
    const draft=publishDraftOf(values), url=httpsURL(draft.url,'公开地址',false,true);
    if (!draft.visited || !draft.mobile || !draft.links) fail('请实际访问公开地址，并完成线上手机与链接检查');
    next.publication={revision:next.revision,at:stamp(),...draft,url};
    next.drafts.publish={...draft,url};
    next.activeStage='feedback';
    return finish(next);
  }
  function captureFeedback(record,values) {
    const next=normalize(record);
    if (!currentPublication(next)) fail('请先发布并检查当前版本，再记录他人的反馈');
    fields(values,['reviewer','comment','plan','needsChange'],'反馈内容');
    const feedback={reviewer:text(values.reviewer,100,'反馈者',1),comment:text(values.comment,3000,'具体反馈',8),plan:text(values.plan,3000,'处理计划',4),needsChange:bool(values.needsChange,'是否需要改版'),capturedRevision:next.revision,resolvedRevision:null,followup:'',at:stamp()};
    next.feedback=feedback;
    next.drafts.feedback={reviewer:feedback.reviewer,comment:feedback.comment,plan:feedback.plan,needsChange:feedback.needsChange,followup:''};
    next.activeStage='feedback';
    return finish(next);
  }
  function resolveFeedback(record,values) {
    const next=normalize(record);
    fields(values,['followup'],'反馈复查');
    if (!next.feedback) fail('请先记录一位真实读者的具体反馈');
    if (!currentPublication(next)) fail('请先重新发布并核查当前版本');
    if (next.feedback.needsChange && next.revision<=next.feedback.capturedRevision) fail('这条反馈需要改版，请修改内容、重新生成检查并发布后再复验');
    const followup=text(values.followup,3000,'复查记录',8);
    next.feedback={...next.feedback,resolvedRevision:next.revision,followup};
    next.drafts.feedback={...next.drafts.feedback,followup};
    return finish(next);
  }
  function setHelp(record,values) {
    const next=normalize(record);
    fields(values,['stage','issue','courseSlug'],'求助内容');
    next.help={...values,at:stamp()};
    return finish(next);
  }
  function status(record) {
    const clean=normalize(record);
    const stages={goal:goalReady(clean),content:contentReady(clean),build:currentBuild(clean),check:currentChecks(clean),publish:currentPublication(clean),feedback:Boolean(currentPublication(clean) && clean.feedback && clean.feedback.resolvedRevision===clean.revision && clean.feedback.followup.length>=8 && (!clean.feedback.needsChange || clean.revision>clean.feedback.capturedRevision))};
    const completedCount=STAGES.filter(stage=>stages[stage]).length;
    return {stages,completed:completedCount===STAGES.length,completedCount,percent:Math.round(completedCount/STAGES.length*100),nextStage:STAGES.find(stage=>!stages[stage]) || 'feedback',staleBuild:Boolean(clean.build && !stages.build)};
  }
  return {STAGES,create,normalize,update,updateDraft,setChat,normalizeChange,visit,htmlFor,build,completeChecks,publish,captureFeedback,resolveFeedback,setHelp,status};
});
