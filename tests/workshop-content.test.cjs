const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const content=require('../workshop-content.js');
const courses=require('../tutor-catalog.js');

assert.equal(content.id,'personal-site');
for(const field of ['title','summary','duration','opening'])assert.ok(content[field]?.trim(),field);
assert.equal(Object.hasOwn(content,'steps'),false,'project guidance has no mandatory stage sequence');
assert.ok(content.mentorPrinciples.length>=8);
assert.ok(content.mentorPrinciples.every(value=>typeof value==='string'&&value.trim()));
assert.ok(content.startingSuggestions.length>=3);
const ids=[];
assert.ok(content.helpTopics.length>=10);
for(const issue of content.helpTopics){
    ids.push(issue.id);
    assert.ok(issue.label&&issue.hint);
    assert.ok(issue.courses.length>=1&&issue.courses.length<=2);
    for(const suggestion of issue.courses){
      assert.ok(courses.some(course=>course.slug===suggestion.slug),issue.id+':'+suggestion.slug);
      assert.ok(suggestion.reason?.trim());
    }
}
assert.equal(new Set(ids).size,ids.length);
assert.ok(content.publishGuide.steps.length>=5);
assert.ok(content.publishGuide.troubleshooting.length>=4);
for(const step of content.publishGuide.steps){if(step.href)assert.equal(new URL(step.href).protocol,'https:');}
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const sw=fs.readFileSync(path.join(__dirname,'..','sw.js'),'utf8');
const cached=[...sw.matchAll(/'(\.\/[^']*)'/g)].map(match=>match[1].split('?')[0]);
for(const filename of ['workshop-content.js','workshop-catalog.js','workshop-core.js','workshop-project.js','workshop-review.js','workshop-preview.js','workshop-coach.js','workshop-ui.js','workshop.css']){
  assert.ok(html.includes('./'+filename));assert.ok(cached.includes('./'+filename));
}
assert.ok(html.indexOf('./workshop-core.js')<html.indexOf('./workshop-project.js'));
assert.ok(html.indexOf('./workshop-project.js')<html.indexOf('./workshop-coach.js'));
assert.ok(html.indexOf('./workshop-ui.js')<html.indexOf('./app.js'));
console.log('PASS: open mentoring, specific course help, optional publishing guidance and offline asset wiring.');
