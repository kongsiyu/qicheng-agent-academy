/* Course discovery and portable tutor records. No model credentials are stored here. */
(function (root, factory) {
  const api = factory(typeof module === 'object' && module.exports ? require('./course-expansion.js') : root.AcademyCourseExpansion);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.AcademyCourseLibrary = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (expansion) {
  'use strict';
  const storageKey = 'qicheng.course-library.v1';
  const topics = {
    office: '办公与表达', analysis: '数据与调研', business: '运营与项目', method: '协作方法',
    everyday: '生活与消费', travel: '旅行与出行', learning: '学习与成长',
    creative: '创作与兴趣', family: '家庭与沟通', personal: '个人知识与助手',
    visual: '图片与视觉', media: '音频与视频', people: '销售客服与团队', automation: '助手与工作流'
  };
  const intents = [
    {id: 'work', title: '工作提效', description: '从办公、数据和业务任务开始。', slug: 'meeting'},
    {id: 'life', title: '日常生活', description: '安排菜单、挑选商品、规划旅行。', slug: 'weekly-menu'},
    {id: 'learn', title: '学习成长', description: '做学习计划，读书，练习英语。', slug: 'learning-plan'},
    {id: 'create', title: '创作作品', description: '从图片、音视频到故事和个人网页。', slug: 'birthday-invite'}
  ];
  const rows = [
    ['meeting','work','office',20,'入门','一份有依据的会议待办'],
    ['chat-change','work','office',15,'入门','一条已确认的变更通知'],
    ['customer-email','work','office',20,'入门','一封明确下一步的客户邮件'],
    ['weekly-report','work','office',20,'入门','一页包含进度与阻塞的周报'],
    ['customer-feedback','work','analysis',25,'进阶','一份可回查的反馈分析'],
    ['expense-policy','work','office',20,'入门','一份引用制度的报销答复'],
    ['conversion-rate','work','analysis',25,'进阶','一份口径一致的转化分析'],
    ['supplier-quotes','work','analysis',25,'进阶','一张同口径报价比较表'],
    ['fact-review','work','method',20,'入门','一份文稿事实修订建议'],
    ['clarify-requirements','work','method',20,'入门','一份可执行的任务说明'],
    ['prompt-testing','work','method',25,'进阶','一组提示词测试与修订规则'],
    ['research-brief','work','analysis',25,'进阶','一份区分证据与推测的调研简报'],
    ['table-cleanup','work','analysis',25,'进阶','一份保留原值的清理预览'],
    ['marketing-calendar','work','business',25,'进阶','一份有目标和资源约束的内容日历'],
    ['project-acceptance','work','business',25,'进阶','一份可以实际检查的项目验收表'],
    ['weekly-menu','life','everyday',20,'入门','一份菜单和按库存扣减的采购单'],
    ['purchase-compare','life','everyday',20,'入门','一张符合预算和硬条件的商品比较表'],
    ['home-budget','life','everyday',20,'入门','一份包含预留的家庭预算'],
    ['weekend-trip','life','travel',20,'入门','一份留出交通与缓冲的周末行程'],
    ['travel-plan-b','life','travel',25,'进阶','一份有明确切换条件的旅行备选方案'],
    ['packing-list','life','travel',15,'入门','一份适合人数与行程的行李清单'],
    ['learning-plan','life','learning',20,'入门','一份可以检查学习成果的短期计划'],
    ['english-practice','life','learning',20,'入门','一段经过反馈和重练的英语对话'],
    ['reading-notes','life','learning',20,'入门','一份区分原文与理解的读书笔记'],
    ['birthday-invite','life','creative',20,'入门','一份生日邀请文案与排版说明'],
    ['life-video-storyboard','life','creative',25,'进阶','一份可拍摄的生活短片分镜'],
    ['family-gathering','life','family',20,'入门','一份有分工和准备时间的聚会计划'],
    ['family-tech-guide','life','family',20,'入门','一份家人能逐步照做的操作指南'],
    ['personal-knowledge','life','personal',25,'进阶','一套可以找回资料的整理规则'],
    ['personal-routine-assistant','life','personal',25,'进阶','一份经过异常测试的个人助手规则'],
    ['data-join','work','analysis',25,'进阶','一张保留未匹配记录的多表汇总'],
    ['chart-choice','work','analysis',20,'入门','一份图表选择与刻度核查说明'],
    ['survey-design','work','analysis',25,'进阶','一份中立且便于统计的小问卷'],
    ['interview-guide','work','analysis',25,'进阶','一份围绕真实经历的访谈提纲'],
    ['sales-discovery','work','people',25,'进阶','一份区分需求与承诺的销售交接单'],
    ['support-triage','work','people',25,'进阶','一份有依据和升级条件的工单分流表'],
    ['onboarding-pack','work','people',20,'入门','一份可找到资料和求助对象的入职导航'],
    ['training-session','work','people',25,'进阶','一份目标、活动与检查对应的培训安排'],
    ['project-risk','work','business',25,'进阶','一份含触发条件和响应的风险清单'],
    ['budget-variance','work','analysis',25,'进阶','一份区分差异与原因的预算分析'],
    ['product-image-brief','work','visual',25,'进阶','一份保留商品事实的出图与改图说明'],
    ['campaign-poster','work','visual',25,'进阶','一份信息层级清楚的宣传海报方案'],
    ['presentation-story','work','business',25,'进阶','一份围绕待决事项的汇报页稿'],
    ['podcast-edit-plan','work','media',25,'进阶','一份保留原意的访谈剪辑单'],
    ['feedback-workflow-design','work','automation',30,'进阶','一份包含审核和异常分支的工作流方案'],
    ['photo-selection','life','visual',20,'入门','一份有故事顺序的照片选片单'],
    ['image-edit-brief','life','visual',20,'入门','一份局部改图指令与前后核对表'],
    ['memory-album','life','visual',25,'进阶','一份保留来源与时间缺口的相册页稿'],
    ['voiceover-script','life','media',20,'入门','一份有停顿和试读要求的配音稿'],
    ['subtitle-repair','life','media',25,'进阶','一份保留原意且时码有效的字幕修订稿'],
    ['story-picture-book','life','creative',25,'进阶','一份角色一致且故事完整的绘本分镜'],
    ['hobby-practice','life','creative',20,'入门','一份经过反馈修改的兴趣练习作品'],
    ['concept-explainer','life','learning',20,'入门','一份说明适用边界的概念解释'],
    ['move-plan','life','everyday',25,'进阶','一份考虑依赖和缓冲的搬家行动表'],
    ['secondhand-listing','life','everyday',20,'入门','一份如实说明状态和瑕疵的闲置描述'],
    ['travel-journal','life','travel',20,'入门','一段区分事实与想象的旅行手记'],
    ['family-interview','life','family',25,'进阶','一份保留时间不确定性的家庭采访提纲'],
    ['language-roleplay','life','learning',25,'进阶','一段本人完成并修订的出行英语对话'],
    ['personal-webpage','life','creative',25,'进阶','一份有明确联系入口的个人网页稿'],
    ['notes-review','life','personal',20,'入门','一份包含检索练习和错题重练的复习包'],
    ...expansion.rows
  ];
  const metadata = Object.fromEntries(rows.map(([slug, domain, topic, minutes, level, outcome], index) =>
    [slug, {domain, topic, minutes, level, outcome, kind:expansion.prerequisites[slug]?'project':'lesson', prerequisites:expansion.prerequisites[slug] || [], version: 1, reviewedAt: index<30?'2026-11-30':'2026-12-03'}]));
  const paths = [
    {id:'office', title:'把办公小事做好', description:'通知、邮件、待办和周报，从清楚表达开始。', domain:'work', slugs:['clarify-requirements','meeting','chat-change','customer-email','weekly-report','fact-review']},
    {id:'analysis', title:'把资料变成判断依据', description:'整理数据，统一口径，再提出有依据的建议。', domain:'work', slugs:['table-cleanup','conversion-rate','supplier-quotes','customer-feedback','research-brief','fact-review']},
    {id:'business', title:'推进一次业务任务', description:'从需求到内容安排和验收，练习跨步骤协作。', domain:'work', slugs:['clarify-requirements','customer-feedback','research-brief','marketing-calendar','project-acceptance','prompt-testing']},
    {id:'everyday', title:'让日常安排轻松一点', description:'把预算、食材、时间和家人的需要一起考虑。', domain:'life', slugs:['purchase-compare','home-budget','weekly-menu','family-gathering','weekend-trip','packing-list']},
    {id:'learning', title:'建立自己的学习方法', description:'从目标和练习开始，形成能回看的个人资料。', domain:'life', slugs:['learning-plan','reading-notes','english-practice','personal-knowledge','personal-routine-assistant','prompt-testing']},
    {id:'creative', title:'完成一份生活作品', description:'从邀请文案和分镜开始，再让作品适合实际使用。', domain:'life', slugs:['birthday-invite','life-video-storyboard','family-tech-guide','family-gathering','travel-plan-b','personal-knowledge']},
    {id:'research', title:'做好一次用户调研', description:'先问对问题，再整合材料和表达结论。', domain:'work', slugs:['clarify-requirements','survey-design','interview-guide','customer-feedback','research-brief','presentation-story']},
    {id:'service', title:'接好一次客户与团队任务', description:'访谈、分流、交接和培训都能回到明确依据。', domain:'work', slugs:['sales-discovery','support-triage','customer-email','onboarding-pack','training-session','feedback-workflow-design']},
    {id:'visual-content', title:'做一套有依据的视觉内容', description:'先保留商品事实，再安排画面、文案和汇报。', domain:'work', slugs:['product-image-brief','campaign-poster','chart-choice','presentation-story','marketing-calendar','fact-review']},
    {id:'audio-video', title:'从素材到音视频作品', description:'排故事顺序，练配音和字幕，再核对剪辑是否改意。', domain:'life', slugs:['photo-selection','life-video-storyboard','voiceover-script','subtitle-repair','podcast-edit-plan','travel-journal']},
    {id:'family-memory', title:'整理一份家庭记忆', description:'采访、选片、编排和局部修图，保留真实与不确定。', domain:'life', slugs:['family-interview','photo-selection','memory-album','image-edit-brief','story-picture-book','personal-knowledge']},
    {id:'personal-project', title:'完成自己的兴趣小项目', description:'练习、解释、复习和展示，做出能继续完善的作品。', domain:'life', slugs:['hobby-practice','concept-explainer','notes-review','language-roleplay','story-picture-book','personal-webpage']},
    {id:'reliable-data', title:'从数据规则到经营汇报', description:'把公式、校验和指标口径串起来，交付经营报告。', domain:'work', slugs:['spreadsheet-formulas','data-validation','metric-dictionary','funnel-diagnosis','experiment-readout','project-operations-report']},
    {id:'reliable-automation', title:'让流程能检查也能恢复', description:'从流程与字段开始，用异常用例检查审核和恢复。', domain:'work', slugs:['process-map','knowledge-retrieval-test','automation-field-mapping','automation-recovery','feedback-workflow-design','project-feedback-automation']},
    {id:'team-delivery', title:'把团队方法交给接手人', description:'写清步骤、版本、资源和复盘，最后做一次完整交接。', domain:'work', slugs:['sop-writing','document-versioning','team-handoff','resource-scheduling','project-retrospective','project-team-onboarding']},
    {id:'learning-evidence', title:'用真实练习改进学习', description:'读论证、先自测、本人试讲，再用项目检查方法。', domain:'life', slugs:['reading-argument','study-self-test','speaking-rehearsal','notes-review','learning-exploration','project-personal-learning']},
    {id:'creative-production', title:'把创作要求变成制作包', description:'先定结构与限制，再安排可拍摄、可试听的作品。', domain:'life', slugs:['personal-logo-brief','comic-dialogue','music-brief','video-shot-list','photo-restoration-plan','project-life-video']},
    {id:'practical-living', title:'用清单和核查完成生活项目', description:'从物品、费用和路线条件，练到完整搬家项目。', domain:'life', slugs:['home-inventory','subscription-audit','recipe-scaling','travel-accessibility','itinerary-map-check','project-home-move']}
  ];
  const blankPreferences = () => ({intent:'all', interests:[], favorites:[]});
  function normalizePreferences(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) ||
        Object.keys(raw).some(key => !['intent','interests','favorites'].includes(key)) ||
        !['all',...intents.map(item=>item.id)].includes(raw.intent) ||
        !Array.isArray(raw.interests) || raw.interests.length > Object.keys(topics).length ||
        raw.interests.some(id=>!Object.hasOwn(topics,id)) ||
        !Array.isArray(raw.favorites) || raw.favorites.length > rows.length ||
        raw.favorites.some(slug=>!Object.hasOwn(metadata,slug))) throw new Error('课程偏好或收藏无效');
    return {intent:raw.intent, interests:[...new Set(raw.interests)], favorites:[...new Set(raw.favorites)]};
  }
  function matchesIntent(course, intent) {
    return !intent || intent === 'all' || (intent === 'work' || intent === 'life' ? course.domain === intent
      : intent === 'learn' ? ['learning','personal'].includes(course.topic)
      : intent === 'create' ? ['creative','family','visual','media'].includes(course.topic) : false);
  }
  function filterCourses(courses, filters = {}, preferences = blankPreferences(), records = {}) {
    const path = paths.find(item=>item.id===filters.path);
    const query = (filters.query || '').normalize('NFKC').toLocaleLowerCase().trim();
    const result = courses.filter(course => matchesIntent(course, filters.intent) &&
      (!filters.topic || course.topic === filters.topic) && (!filters.level || course.level === filters.level) &&
      (!filters.kind || course.kind === filters.kind) &&
      (!filters.minutes || course.minutes <= Number(filters.minutes)) &&
      (!path || path.slugs.includes(course.slug)) &&
      (filters.status !== 'favorites' || preferences.favorites.includes(course.slug)) &&
      (filters.status !== 'started' || records[course.slug]?.started && !records[course.slug]?.complete) &&
      (filters.status !== 'complete' || records[course.slug]?.complete) &&
      (!query || [course.title,course.summary,course.outcome,topics[course.topic],course.domain==='work'?'工作':'生活 日常',course.kind==='project'?'综合项目':'场景短课',course.level].join(' ').normalize('NFKC').toLocaleLowerCase().includes(query)));
    return path ? result.sort((a,b)=>path.slugs.indexOf(a.slug)-path.slugs.indexOf(b.slug)) : result;
  }
  function recommend(courses, preferences, records = {}, count = 3) {
    return courses.filter(course=>matchesIntent(course,preferences.intent) && !records[course.slug]?.complete &&
      (course.kind!=='project' || records[course.slug]?.started || course.prerequisites.every(slug=>records[slug]?.complete)))
      .map((course,index)=>({course,index,score:(records[course.slug]?.started?10:0)+(preferences.interests.includes(course.topic)?4:0)+(course.kind==='project'?3:0)+(course.level==='入门'?1:0)}))
      .sort((a,b)=>b.score-a.score || a.index-b.index).slice(0,count).map(item=>item.course);
  }
  const chatKey = course => 'qicheng.tutor.' + course.id + '.chat.v1';
  function normalizeChat(raw, course) {
    const object = value => value && typeof value === 'object' && !Array.isArray(value);
    const phaseOK = phase => typeof phase === 'string' && Number.isInteger(course.chat.progress(phase));
    if (!object(raw) || Object.keys(raw).some(key=>!['phase','messages','actions','outbox','updatedAt'].includes(key)) ||
        !phaseOK(raw.phase) || !Array.isArray(raw.messages) || !raw.messages.length || raw.messages.length > 120 ||
        !Array.isArray(raw.actions) || raw.actions.length > 12) throw new Error('教练课记录无效：' + course.title);
    const messages = raw.messages.map(message => {
      if (!object(message) || Object.keys(message).some(key=>!['role','text','phase','source'].includes(key)) ||
          !['user','assistant'].includes(message.role) || typeof message.text !== 'string' || message.text.length > 20000 ||
          (Object.hasOwn(message,'phase') && !phaseOK(message.phase)) ||
          (Object.hasOwn(message,'source') && !['lesson','model'].includes(message.source))) throw new Error('教练课消息无效：' + course.title);
      return {...message};
    });
    const actions = raw.actions.map(action => {
      if (!object(action) || Object.keys(action).some(key=>!['label','value'].includes(key)) ||
          typeof action.label !== 'string' || !action.label || action.label.length > 400 ||
          typeof action.value !== 'string' || action.value.length > 1200) throw new Error('教练课操作无效');
      return {label:action.label,value:action.value};
    });
    const clean = {phase:raw.phase,messages,actions};
    if (Object.hasOwn(raw,'outbox')) {
      if (typeof raw.outbox !== 'string' || raw.outbox.length > 1200) throw new Error('待发送消息无效');
      clean.outbox = raw.outbox;
    }
    if (Object.hasOwn(raw,'updatedAt')) {
      if (typeof raw.updatedAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T/.test(raw.updatedAt) || !Number.isFinite(Date.parse(raw.updatedAt))) throw new Error('教练课日期无效');
      clean.updatedAt = raw.updatedAt;
    }
    return clean;
  }
  function normalizeChats(raw, courses) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('教练课备份无效');
    return Object.fromEntries(Object.entries(raw).map(([slug,record])=>{
      const course=courses.find(item=>item.slug===slug);
      if (!course) throw new Error('未知教练课：'+slug);
      return [slug,normalizeChat(record,course)];
    }));
  }
  function progress(record, course) {
    const complete = record ? course.chat.progress(record.phase) === course.stages.length : false;
    return {started: Boolean(record && (record.messages.some(item=>item.role==='user') || record.outbox)), complete,
      value: record ? course.chat.progress(record.phase) : 0, total:course.stages.length,
      updatedAt:record?.updatedAt || '', label:complete?'回顾课程':record && (record.messages.some(item=>item.role==='user') || record.outbox)?'继续上课':'开始上课'};
  }
  // Apply all keys together; a quota error must not leave half of a backup restored.
  function replaceStorage(storage, entries) {
    const before = entries.map(([key])=>[key,storage.getItem(key)]);
    try { for (const [key,value] of entries) value === null ? storage.removeItem(key) : storage.setItem(key,value); }
    catch (error) {
      for (const [key] of entries) storage.removeItem(key);
      for (const [key,value] of before) if (value !== null) storage.setItem(key,value);
      throw error;
    }
  }
  return {storageKey,topics,intents,metadata,paths,blankPreferences,normalizePreferences,matchesIntent,filterCourses,recommend,chatKey,normalizeChat,normalizeChats,progress,replaceStorage};
});
