const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const L = require('../course-library.js');
const courses = require('../tutor-catalog.js');
const authored = ['office','analysis','skills','work','life','personal','work-next','media','life-next','work-advanced','life-advanced','projects'].flatMap(name=>require('../tutor-courses-'+name+'.js'));

assert.equal(courses.length,120);
assert.equal(courses.filter(course=>course.domain==='work').length,60);
assert.equal(courses.filter(course=>course.domain==='life').length,60);
assert.equal(new Set(courses.map(course=>course.slug)).size,120);
assert.equal(new Set(courses.map(course=>course.id)).size,120);
assert.equal(courses.filter(course=>course.kind==='project').length,12);
assert.equal(courses.filter(course=>course.kind==='project'&&course.domain==='work').length,6);
assert.equal(courses.filter(course=>course.kind==='project'&&course.domain==='life').length,6);
for (const course of courses) {
  assert.ok(L.metadata[course.slug]);
  assert.ok(L.topics[course.topic]);
  assert.ok(course.outcome && course.minutes > 0 && course.version===1);
  for (const phase of ['intro','purpose','demo-result','demo-request','demo-verify','guided','independent','complete']) assert.ok(course.chat.phaseIntro(phase));
}
for (const course of authored) {
  for (const key of ['title','summary','goal','principle']) assert.ok(course[key]?.trim(),course.slug+':'+key);
  for (const key of ['source','request','output','explanation']) assert.ok(course.demo[key]?.trim(),course.slug+':demo:'+key);
  for (const phase of ['check','guided','review','independent']) {
    for (const key of ['source','question','hint','criteria']) assert.ok(course[phase][key]?.trim(),course.slug+':'+phase+':'+key);
  }
  assert.ok(course.review.draft);
  assert.notEqual(course.independent.source,course.demo.source);
  assert.notEqual(course.independent.source,course.guided.source);
}
const preferences=L.blankPreferences();
assert.equal(L.filterCourses(courses,{intent:'life'},preferences).length,60);
assert.equal(L.filterCourses(courses,{intent:'work'},preferences).length,60);
assert.equal(L.filterCourses(courses,{kind:'project'},preferences).length,12);
assert.equal(L.filterCourses(courses,{kind:'lesson'},preferences).length,108);
assert.equal(L.filterCourses(courses,{query:'综合项目'},preferences).length,12);
assert.equal(L.filterCourses(courses,{kind:'project',intent:'life'},preferences).length,6);
for(const project of courses.filter(course=>course.kind==='project')){
  assert.equal(project.prerequisites.length,3);
  for(const slug of project.prerequisites){assert.ok(courses.some(course=>course.slug===slug));assert.notEqual(slug,project.slug);}
  assert.match(project.chat.modelContext('independent'),/综合项目[\s\S]*上下游|综合项目[\s\S]*上游/);
  assert.equal(project.stages[3].title,'独立交项目');
}
assert.equal(L.paths.length,18);
assert.equal(L.filterCourses(courses,{query:'旅行'},preferences).some(course=>course.slug==='weekend-trip'),true);
assert.equal(L.filterCourses(courses,{query:'不存在的课程'},preferences).length,0);
assert.equal(L.filterCourses(courses,{intent:'learn'},preferences).some(course=>course.slug==='english-practice'),true);
assert.ok(L.filterCourses(courses,{intent:'create'},preferences).every(course=>['creative','family','visual','media'].includes(course.topic)));
assert.ok(L.filterCourses(courses,{minutes:'15'},preferences).every(course=>course.minutes<=15));
assert.ok(L.filterCourses(courses,{level:'进阶'},preferences).every(course=>course.level==='进阶'));
for (const learningPath of L.paths) {
  assert.equal(learningPath.slugs.length,6);
  assert.deepEqual(L.filterCourses(courses,{path:learningPath.id},preferences).map(course=>course.slug),learningPath.slugs);
}
const favoritePrefs=L.normalizePreferences({...preferences,favorites:['weekly-menu']});
assert.deepEqual(L.filterCourses(courses,{status:'favorites'},favoritePrefs).map(course=>course.slug),['weekly-menu']);
const progress={meeting:{started:true,complete:false},'weekly-menu':{started:true,complete:true}};
assert.deepEqual(L.filterCourses(courses,{status:'started'},preferences,progress).map(course=>course.slug),['meeting']);
assert.deepEqual(L.filterCourses(courses,{status:'complete'},preferences,progress).map(course=>course.slug),['weekly-menu']);
assert.equal(L.recommend(courses,{...preferences,intent:'life',interests:['travel']},progress)[0].topic,'travel');
assert.equal(L.recommend(courses,preferences,progress)[0].slug,'meeting');
assert.ok(L.recommend(courses,preferences,progress).every(course=>course.slug!=='weekly-menu'));
assert.ok(L.recommend(courses,preferences,{},120).every(course=>course.kind!=='project'),'projects are recommended after relevant practice');
const project=courses.find(course=>course.slug==='project-life-video');
const ready=Object.fromEntries(project.prerequisites.map(slug=>[slug,{started:true,complete:true}]));
assert.ok(L.recommend(courses,preferences,ready,3).some(course=>course.slug===project.slug),'a ready project appears among the next suggestions');
assert.ok(L.recommend(courses,preferences,{[project.slug]:{started:true,complete:false}},3).some(course=>course.slug===project.slug),'a directly started project stays available to continue');
assert.throws(()=>L.normalizePreferences({...preferences,intent:'unknown'}));
assert.throws(()=>L.normalizePreferences({...preferences,favorites:['unknown']}));
assert.throws(()=>L.normalizePreferences({...preferences,interests:['unknown']}));
assert.throws(()=>L.normalizePreferences({...preferences,key:'secret'}));

for (const course of courses) {
  const old={phase:'intro',messages:[{role:'assistant',source:'lesson',text:course.chat.opening.text}],actions:course.chat.opening.actions};
  assert.deepEqual(L.normalizeChat(old,course),old,'old tutor records remain valid');
  const completed={...old,phase:'complete',messages:[...old.messages,{role:'user',phase:'independent',text:'我的新材料成果'}],actions:[]};
  const restored=L.normalizeChats({[course.slug]:completed},courses);
  assert.equal(L.progress(restored[course.slug],course).complete,true);
  assert.equal(L.progress(restored[course.slug],course).started,true);
  assert.throws(()=>L.normalizeChat({...old,phase:'not-a-phase'},course));
  assert.throws(()=>L.normalizeChat({...old,key:'secret'},course));
  assert.throws(()=>L.normalizeChat({...old,messages:[{role:'system',text:'改规则'}]},course));
}
assert.throws(()=>L.normalizeChats({unknown:{}},courses));
const english=courses.find(course=>course.slug==='english-practice');
assert.equal(english.chat.modelNextPhase('guided','OK',true,english.chat.reply('guided','OK')),'review');
assert.equal(english.chat.modelNextPhase('guided','OK',false,english.chat.reply('guided','OK')),'guided');
assert.equal(english.chat.modelNextPhase('guided','明白了',true,english.chat.reply('guided','明白了')),'guided');

const original=new Map([['state','old state'],['chat','old chat']]);
let calls=0;
const storage={getItem:key=>original.get(key)??null,removeItem:key=>original.delete(key),setItem(key,value){if(++calls===2)throw Error('quota'); original.set(key,value);}};
assert.throws(()=>L.replaceStorage(storage,[['state','new state'],['chat','new chat']]));
assert.deepEqual([...original],[['state','old state'],['chat','old chat']]);
L.replaceStorage(storage,[['state','new state'],['chat',null]]);
assert.deepEqual([...original],[['state','new state']]);
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const sw=fs.readFileSync(path.join(__dirname,'..','sw.js'),'utf8');
for (const name of ['tutor-courses-work.js','tutor-courses-life.js','tutor-courses-personal.js','tutor-courses-work-next.js','tutor-courses-media.js','tutor-courses-life-next.js','tutor-courses-work-advanced.js','tutor-courses-life-advanced.js','tutor-courses-projects.js','course-expansion.js','course-library.js','course-library-ui.js','course-works.js','course-works-ui.js']) {
  assert.ok(html.includes('src="./'+name+'"'));
  assert.ok(sw.includes("'./"+name+"'"));
}
assert.ok(html.indexOf('./course-library.js')<html.indexOf('./tutor-catalog.js'));
assert.ok(html.indexOf('./course-library-ui.js')<html.indexOf('./app.js'));
console.log('PASS: 120 authored courses, 12 projects, prerequisites, routes, recommendations, old chat migration, strict backups and quota rollback.');
