'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const Courses=require('../harness-course.js');
const Catalog=require('../tutor-catalog.js');
const V=require('../harness/server/validation.cjs');
const rental=Courses.getCourse('rental-home-setup');
const sha=value=>crypto.createHash('sha256').update(value).digest('hex');
const artifact=(filename,content,mime)=>{const bytes=Buffer.from(content);return {path:filename,mime,sha256:sha(bytes),base64:bytes.toString('base64')};};

test('the rental course keeps its separate identity and preserves the other three complete definitions',()=>{
  const prior={
    'personal-site-delivery':'bf60cc986fd79070931994ba570dd13a8fb883a91384a44f9a78514232ae7eb7',
    'family-memory-album':'c9e51c65c40d59b321fc0909373668a84a8b0a77faed564caf36c2303730c02b',
    'xianyu-idle-listing':'346293a39a4e0ec19746ce5813a6011fd2b475e034ef563b9a58fbeac05f002f'
  };
  for(const [id,digest]of Object.entries(prior))assert.equal(sha(JSON.stringify(Courses.getCourse(id))),digest,id+' must keep its complete versioned contract');
  assert.ok(rental);assert.equal(rental.version,'2026-12-09.4');assert.equal(rental.runtime,'deepseek-harness');assert.equal(rental.level,'高级 · 带着做');assert.equal(sha(rental.instruction),rental.instructionHash);assert.equal(rental.browserMode,'visible-isolated');
  assert.deepEqual(Courses.listCourses().slice(0,4).map(item=>item.id),['personal-site-delivery','family-memory-album',rental.id,'xianyu-idle-listing']);
  assert.deepEqual(rental.requiredCapabilities,['workspace-files','shell','browser-use']);assert.deepEqual(rental.modelPurposes,['conversation','compaction']);
  assert.throws(()=>{rental.checkpoints[0].evidence='already passed';},TypeError);assert.throws(()=>{rental.inputPolicy.textExtensions.push('.pdf');},TypeError);
  const all=Courses.listCourses();all.splice(0,all.length);assert.equal(Courses.getCourse(rental.id),rental);assert.equal(Courses.getCourse('rental'),null);
});

test('browser course loading has the same rental hash and a detached course list',()=>{
  const context={};vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../harness-course.js'),'utf8'),context);
  const browser=context.AcademyHarnessCourses;assert.deepEqual(JSON.parse(JSON.stringify(browser.getCourse(rental.id))),rental);assert.equal(Object.isFrozen(browser.getCourse(rental.id).milestones),true);
  browser.listCourses().pop();assert.equal(browser.listCourses().length,Courses.listCourses().length);
});

test('rental accepts bounded room photo copies and CSV without gaining PDF or unbounded image inputs',()=>{
  assert.deepEqual(rental.inputPolicy,{textExtensions:['.json','.md','.txt','.csv'],imageExtensions:['.jpg','.jpeg','.png','.webp'],imageMimeTypes:['image/jpeg','image/png','image/webp'],maxImageFiles:12,maxImageBytes:1048576,maxImageTotalBytes:8388608});
  const records=[{path:'requirements.md',content:'月租上限与首期现金需分别确认。'},{path:'candidates.csv',content:'id,rent\nsource-1,unknown\n'}];
  assert.deepEqual(V.materials(records,rental.inputPolicy),records);
  assert.throws(()=>V.materials([{path:'notes.pdf',content:'not a PDF input'}],rental.inputPolicy),error=>error.code==='invalid_materials');
  // The real validator checks this PNG signature and bytes; pixel decoding and
  // an actual model reading the image are separate runtime acceptance checks.
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l3sAAAAASUVORK5CYII=','base64');
  const image=(i=1,bytes=png)=>({path:'photos/'+String(i).padStart(3,'0')+'.png',mime:'image/png',sha256:sha(bytes),base64:bytes.toString('base64')});
  const twelve=Array.from({length:12},(_,i)=>image(i+1));assert.equal(V.materials([...records,...twelve],rental.inputPolicy).length,14);
  assert.throws(()=>V.materials([...twelve,image(13)],rental.inputPolicy),error=>error.code==='invalid_materials');
  assert.throws(()=>V.materials([image(1,Buffer.alloc(1048577,1))],rental.inputPolicy),error=>error.code==='invalid_materials');
  const fullSize=Buffer.alloc(1048576,0);png.copy(fullSize);assert.throws(()=>V.materials(Array.from({length:9},(_,i)=>image(i+1,fullSize)),rental.inputPolicy),error=>error.code==='invalid_materials');
  assert.throws(()=>V.materials([{...image(),path:'room.svg',mime:'image/svg+xml'}],rental.inputPolicy),error=>error.code==='material_policy');
  assert.throws(()=>V.materials([{...image(),sha256:'0'.repeat(64)}],rental.inputPolicy),error=>error.code==='invalid_materials');
});

test('rental artifacts use the real submission contract without inheriting the album PDF permission',()=>{
  assert.equal(Object.hasOwn(rental.artifactPolicy,'binaryExtensions'),false);
  const request={leaseToken:'fixture-lease',submissionId:'fixture-rental-submission',sessionId:'fixture-rental-session',courseVersion:rental.version,status:'awaiting_review',summary:'明确协议测试，未查真实房源或联系中介。',checks:[{id:'inquiry',status:'not_run',source:'source',detail:'未授权真实发送；本fixture不声称已咨询。'}],artifacts:[artifact('project/index.html','<!doctype html><h1>待核对的租房候选</h1>','text/html'),artifact('outputs/rental-comparison.md','# 候选\n费用与可租状态待核。','text/markdown'),artifact('outputs/furnishing-list.csv','item,sku,shipping\n待选定,unknown,unknown\n','text/csv'),artifact('evidence/visual-sources.json','{"schemaVersion":1,"visuals":[]}','application/json'),artifact('evidence/room-annotations.json','{"schemaVersion":1,"status":"missing","reason":"未提供房间实拍","sourcePath":null,"annotations":[]}','application/json')]};
  const result=V.submission(request,rental.artifactPolicy,rental.checkpoints);assert.equal(result.checks[0].status,'not_run');assert.equal(result.artifacts[2].bytes.toString(),Buffer.from(request.artifacts[2].base64,'base64').toString());
  for(const filename of ['outputs/rental.pdf','materials/private-notes.md'])assert.throws(()=>V.submission({...request,artifacts:[artifact(filename,'%PDF- fixture not an album permission','application/pdf')]},rental.artifactPolicy,rental.checkpoints),error=>error.code==='artifact_policy');
  assert.throws(()=>V.submission({...request,checks:[{id:'phone-read',status:'passed',source:'tool',detail:'wrong course'}]},rental.artifactPolicy,rental.checkpoints),error=>error.code==='invalid_checks');
  for(const filename of ['outputs/room-annotated.png','project/room-plan.html','evidence/visual-sources.json','evidence/room-annotations.json'])assert.ok(rental.expectedOutputs.includes(filename),filename);
  assert.equal(result.artifacts.some(item=>item.path==='outputs/room-annotated.png'),false,'a missing real photo can be archived honestly without a fabricated PNG');
  for(const filename of rental.expectedOutputs)assert.ok(['project','outputs','evidence'].includes(filename.split('/')[0]));
});

test('consultation and recommendation teaching retains the source, approval and physical inspection boundaries',()=>{
  const text=rental.instruction;
  for(const field of ['listingId','observedAt','availability','duplicateOf','sourceType','listingRef','approvedText','authorization','sendEvidenceRef','replies'])assert.ok(text.includes(field),field);
  assert.match(text,/具体平台\/收件对象、房源ID、准备发送的原文和允许的后续范围/);assert.match(text,/当次明确允许后才操作/);assert.match(text,/连续追问不反复审批/);assert.match(text,/新增对象、房源或扩大内容时再确认/);
  assert.match(text,/不伪造回执、聊天记录或房东答复/);assert.match(text,/超时或状态不明先核对目标会话/);assert.match(text,/不绕过登录\/验证码/);assert.match(text,/不发送真实姓名、手机号、证件/);assert.match(text,/不替本人支付定金\/租金、签约或承诺入住/);
  assert.match(text,/本次独立可见浏览器/);assert.match(text,/其它浏览器\/App登录态不共享/);assert.match(text,/403\/Forbidden只说明实际访问受限，不能当作验证码或未登录/);assert.match(text,/本人主动带回的资料\/回执仍标learner/);assert.match(text,/不能把本人截图\/文本当作工具亲自访问或已发送回执/);assert.match(text,/实际可用表单在本人授权后可操作/);
  assert.match(text,/仅当前工具会话确实可访问并发送时/);assert.match(text,/相关checks\.source为learner，不改标为客户端tool发送或读取/);
  assert.match(text,/等待本人明确回复“已完成”后才重读业务页面，由AI继续找源、筛选和核实/);assert.match(text,/等待期间不反复截图或读取登录输入/);assert.match(text,/不默认要求学员找链接/);assert.match(text,/通过ask_user（如可用）请本人在这个窗口完成/);
  assert.match(text,/普通咨询\/推广遮挡先由AI检查可见关闭按钮并自行关闭/);assert.match(text,/含“请先登录后再咨询经纪人”等字样不等于公开找房必须登录/);assert.match(text,/只有当前目标确实需要登录或出现真实验证码时/);assert.match(text,/不能为找公开房源先要求登录咨询，更不能为了测试制造验证码/);
  assert.match(text,/未获准咨询不点咨询\/联系/);
  assert.match(rental.opening,/普通咨询\/推广遮挡由AI先关可见关闭按钮或走已见公开租房入口/);
  assert.doesNotMatch(text,/没有同一会话可视接管|请本人在自己的浏览器\/App完成该段/);
  assert.match(text,/失效、租出、价格变更或新增关键回复时更新状态并重算比较/);assert.match(text,/实地或有效测量未核就保留未知/);assert.match(text,/选房由本人决定/);assert.match(text,/实际生成第二版对比/);
  assert.match(rental.startAuthorization,/当次明确允许/);assert.match(rental.startAuthorization,/同一窗口完成、明确回复后重读页面继续/);assert.match(rental.opening,/不一次问完整需求表/);
});

test('furnishing depends on confirmed room facts and verifiable products instead of an automatic purchase',()=>{
  const text=rental.instruction;
  assert.match(text,/本人选定房源或主动提供房间实拍后/);assert.match(text,/逐步确认实测尺寸/);assert.match(text,/不凭照片乱测/);assert.match(text,/未允许不建议钻孔、刷墙或改水电/);
  assert.match(text,/真实商品URL、店铺、SKU\/规格、尺寸、数量、当前价格\/币种、查询时间、运费、预计时效/);assert.match(text,/未知费用使总额成为已知小计/);assert.match(text,/不编造链接/);assert.match(text,/不自动下单、加购、支付/);
  assert.match(text,/明确缺货或尺寸不符的商品不能列为首选可买/);
  assert.match(text,/CSV对以=、\+、-、@开头的外部文本做文本转义/);assert.match(text,/不依赖CDN、外部库或远程图片加载/);
  for(const id of ['needs-and-budget','listing-evidence','inquiry','comparison-and-visit','own-update','room-fit','shopping-evidence','handover'])assert.ok(rental.checkpoints.some(check=>check.id===id),id);
  const slugs=[...text.matchAll(/https:\/\/learn\.weavcloud\.com\/#\/tutor\/([a-z0-9-]+)/g)].map(match=>match[1]);assert.ok(slugs.length>=4);
  for(const slug of slugs)assert.ok(Catalog.some(item=>item.slug===slug),'unknown remedial course '+slug);
});

test('visual-first teaching ties photos to sources and annotation coordinates to actual room pixels',()=>{
  const text=rental.instruction;
  assert.match(rental.opening,/只问当前必要问题/);assert.match(text,/照片卡片和并排比较/);assert.match(text,/首屏用一句有依据的有条件结论/);
  for(const item of ['租金','已知月费','首笔现金','面积/户型','到站距离','未知'])assert.ok(text.includes(item),item);
  for(const field of ['visual-sources.json','listing_photo/learner_photo/screenshot/synthetic','sourceUrl','pageUrl','localPath','sha256','photoStatus（available/missing）'])assert.ok(text.includes(field),field);
  assert.match(text,/未取得照片/);assert.match(text,/不得用示意图、通用公寓图或其它房源图冒充/);assert.match(text,/图像每批最多3张/);
  assert.ok(text.includes('academy_annotate_room({sourcePath:"materials/photos/001.jpg"'));
  assert.match(text,/叠图xy为校正方向后房间照片框左上归一化/);assert.match(text,/existing\/proposed\/needs_measurement/);assert.match(text,/原实拍上的二维建议标注，不是重绘、比例图或已实装/);
  assert.match(text,/无房间照片时room-annotations\.json写status:missing和原因/);assert.match(text,/原图不删不改/);assert.match(text,/现有物品、建议规格\/数量、尺寸待核、已知小计与真实商品\/替代链接/);
});

test('room plans show sourced product photos in the actual room without treating the collage as a measured fit',()=>{
  const text=rental.instruction;
  assert.match(text,/把真实商品图叠放到房间实拍中/);assert.match(text,/商品图拼贴 · 位置与比例为示意，尺寸待实测/);
  const example=/productOverlay:\{path:"project\/assets\/lamp\.png",x:([0-9.]+),y:([0-9.]+),width:([0-9.]+),height:([0-9.]+),rotation:([-0-9.]+)\}/.exec(text);assert.ok(example,'the example must follow the supported geometry contract');
  const [x,y,width,height,rotation]=example.slice(1).map(Number);assert.ok(x>=0&&y>=0&&width>0&&height>0&&width<=1&&height<=1&&x+width<=1&&y+height<=1&&rotation>=-30&&rotation<=30);
  assert.match(text,/最多4个商品叠图、总共8项标注/);assert.match(text,/必须有同项productUrl/);assert.match(text,/先用真实浏览器取得该商品实际图片/);
  for(const field of ['productAssets','annotationId','renderedSha256'])assert.ok(text.includes(field),field);
  assert.match(text,/商品页URL、图片URL、取得时间、原字节hash及抠图副本路径\/hash与原件的关系/);assert.match(text,/evidence\/product-images\.json或项目笔记/);
  assert.match(text,/原件哈希不变/);assert.match(text,/不能用拼贴推断适配或伪装实装/);assert.match(text,/图缺失就说明缺失，不生成假商品图/);
  assert.match(text,/不增加验收表或要求先填写尺寸表才能看看/);
});

test('coarse-area discovery tries visible rental-platform navigation before asking learners to source links',()=>{
  const text=rental.instruction;
  assert.match(rental.opening,/从公开租房平台的城市\/区域\/租房导航实际找/);assert.match(rental.opening,/ask_user等待明确回复后AI重读页面继续，不默认请本人找链接/);
  assert.match(text,/通用搜索引擎429或验证码不等于所有房源站点受限/);assert.match(text,/记录实际最终URL/);
  for(const url of ['https://m.fang.com/','https://www.leyoujia.com/'])assert.ok(text.includes(url));
  assert.match(text,/不把找链接默认交给学员/);assert.match(text,/不允许用其它方法绕同一验证码\/平台限制/);assert.match(text,/不猜接口或伪造链接/);
});

test('mentorship follows the current decision without fixed sample counts, mandatory restarts or endless execution',()=>{
  const text=rental.instruction;
  assert.match(text,/当前阶段要支持的决定/);assert.match(text,/仅看一套也可能足够，多套或多图也不自动代表证据充分/);
  assert.match(rental.opening,/已有选房、只做布置或概念答疑时直接从那里继续，不强制重新找房/);
  assert.doesNotMatch(text+rental.opening,/找3套|3套可比|只有1房1图时|除本人明确只看一套、要求暂停或实际阻断外/);
  assert.match(text,/缺少后续咨询、看房或布置结果也不自动判定当前阶段失败/);
  assert.match(text,/证据已足以支持下一决定、继续查询增益有限/);assert.match(text,/不要因为工具还能操作就无限搜索/);
  assert.match(text,/根本条件尚未核实或现有候选偏离条件时/);assert.match(text,/不过早让本人放松原需求/);
  assert.match(text,/不为过关强迫纠错或制造返工/);assert.match(text,/分析不能只复述字段/);
  assert.match(text,/不设固定分数、硬照片数或速度标准/);assert.match(text,/不把模型自审当本人选房\/验收/);
});

test('mentor review names only current actually inspected artifacts and can leave a normal stage pause unfinished',()=>{
  const text=rental.instruction;
  for(const field of ['artifactVersion','stage','agreedScope','findings','evidenceRefs','remaining','nextAction','learnerDecision','pauseReason','reviewedArtifacts'])assert.ok(text.includes(field),field);
  assert.ok(rental.expectedOutputs.includes('evidence/mentor-review.json'));assert.match(text,/当前阶段、已取得什么、离约定目标差什么、AI下一动作或需要本人哪1个决定/);
  assert.match(text,/每项\{path,sha256\}使用该文件当前真实SHA256/);assert.match(text,/不含mentor-review自身与academy-execution/);assert.match(text,/改版后重审并更新/);
  assert.match(text,/澄清问题或暂停而没有新产物时，不编造审查记录/);assert.match(text,/learnerDecision\/pauseReason为null/);
  assert.match(text,/不擅自改变本人目标或把未约定条件升级成硬要求/);assert.match(text,/区分可由AI公开补查、需本人授权咨询、需本人体验或现场测量/);
});
