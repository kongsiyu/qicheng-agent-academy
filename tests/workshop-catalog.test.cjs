const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {test}=require('node:test');
const catalog=require('../workshop-catalog.js');
const personal=require('../workshop-content.js');
const courses=require('../tutor-catalog.js');
const Project=require('../workshop-project.js');

test('six stable project identities distinguish basic versions from evidence-dependent analysis',()=>{
  assert.deepEqual(catalog.map(item=>item.id),['personal-site','travel-plan','research-report','csv-tool','excel-analysis','monthly-review']);
  assert.deepEqual(catalog.map(item=>item.id),Project.PROJECT_IDS);
  assert.equal(new Set(catalog.map(item=>item.id)).size,catalog.length);
  assert.deepEqual(catalog.map(item=>[item.level,item.levelLabel]),[['beginner','初级'],['beginner','初级'],['beginner','初级'],['beginner','初级'],['intermediate','中级'],['advanced','高级']]);
  assert.deepEqual(catalog.map(item=>item.outputKind),['website','document','document','tool','analysis','analysis']);
  for(const item of catalog){
    for(const field of ['id','title','summary','level','levelLabel','duration','opening','mentorContext','reviewFocus','deliverable'])assert.ok(typeof item[field]==='string'&&item[field].trim(),item.id+'/'+field);
    assert.ok(item.startingSuggestions.length>=3&&item.startingSuggestions.length<=4);
    assert.ok(item.startingSuggestions.every(text=>typeof text==='string'&&text.trim()));
    assert.equal(Object.hasOwn(item,'steps'),false,'projects cannot recreate mandatory step forms');
    assert.ok(item.toolNeeds?.trim());
    assert.ok(Array.isArray(item.capabilities)&&new Set(item.capabilities).size===item.capabilities.length);
    assert.ok(item.capabilities.every(capability=>['excel.inspect','python.run','preview.run'].includes(capability)));
    for(const key of ['dependencies','evidenceAndTools','reconciliation','rework','delivery','scopeNote'])assert.ok(item.complexityBasis?.[key]?.trim(),item.id+'/'+key);
  }
});

test('the existing personal workshop and all linked courses remain usable',()=>{
  const first=catalog[0];
  for(const field of ['id','title','opening','summary','publishGuide','mentorPrinciples','helpTopics'])assert.deepEqual(first[field],personal[field],field);
  const slugs=new Set(courses.map(item=>item.slug));
  for(const project of catalog){
    assert.ok(project.helpTopics.length>=3,project.id);
    assert.equal(new Set(project.helpTopics.map(item=>item.id)).size,project.helpTopics.length);
    for(const topic of project.helpTopics){
      assert.ok(topic.label?.trim()&&topic.hint?.trim(),project.id+'/'+topic.id);
      assert.ok(topic.courses.length>=1&&topic.courses.length<=2);
      for(const course of topic.courses){assert.ok(slugs.has(course.slug),project.id+'/'+course.slug);assert.ok(course.reason?.trim());}
    }
  }
});

test('project contexts distinguish travel, evidence research and a locally runnable CSV tool',()=>{
  const [,travel,research,csv]=catalog;
  assert.match(travel.mentorContext,/非|没有实时查询/);
  assert.match(travel.mentorContext,/合成/);assert.match(travel.mentorContext,/720/);assert.match(travel.mentorContext,/800/);
  assert.equal(220+2*80+2*2*60+2*20+2*30,720);
  assert.equal(900-(720+80),100);
  assert.match(research.mentorContext,/编号/);assert.match(research.mentorContext,/事实/);assert.match(research.mentorContext,/不编真实网页/);
  assert.match(research.reviewFocus,/事实\/推断\/建议/);
  assert.match(csv.mentorContext,/无后端/);assert.match(csv.mentorContext,/不要求学员先会代码/);assert.match(csv.mentorContext,/125\.5/);
  assert.equal(100+0+25.5,125.5);
  assert.match(csv.mentorContext,/0001/);assert.match(csv.mentorContext,/空白\/零|零不作缺失/);assert.match(csv.mentorContext,/引号/);assert.match(csv.mentorContext,/导出/);
  for(const project of catalog){assert.match(project.mentorContext,/本人|学员/);assert.match(project.reviewFocus,/具体|原句|改法|修正/);}
});

test('analysis projects require actual evidence and rework through a reproducible deliverable',()=>{
  const excel=catalog.find(item=>item.id==='excel-analysis'),monthly=catalog.find(item=>item.id==='monthly-review');
  for(const item of [excel,monthly]){
    assert.deepEqual(item.capabilities,['excel.inspect','python.run','preview.run']);
    assert.match(item.mentorContext,/实际/);assert.match(item.mentorContext,/对账/);assert.match(item.mentorContext,/重跑/);assert.match(item.mentorContext,/不能.*(?:伪造|虚构)|不虚构/);
    assert.match(item.deliverable,/原件|原始工作簿/);assert.match(item.deliverable,/脚本/);assert.match(item.deliverable,/README/);
    assert.match(item.complexityBasis.scopeNote,/步数/);
  }
  assert.match(monthly.mentorContext,/orders、refunds、targets/);assert.match(monthly.mentorContext,/版本/);assert.match(monthly.mentorContext,/反例|反证/);assert.match(monthly.mentorContext,/一个脚本/);
  assert.match(excel.mentorContext,/公式重算|重算公式/);assert.match(excel.mentorContext,/没有执行结果/);
});

test('browser loading publishes the same catalog after the personal workshop definition',()=>{
  const root=path.resolve(__dirname,'..'),context={};vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(root,'workshop-content.js'),'utf8'),context);
  vm.runInContext(fs.readFileSync(path.join(root,'workshop-catalog.js'),'utf8'),context);
  assert.equal(context.AcademyWorkshopCatalog.length,6);
  assert.deepEqual(JSON.parse(JSON.stringify(context.AcademyWorkshopCatalog)),catalog);
});
