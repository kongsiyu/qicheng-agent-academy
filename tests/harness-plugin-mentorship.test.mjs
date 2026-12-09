import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readMentorProgress} from '../harness/plugin/core/mentorship.mjs';

const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const artifact=(path,value)=>{const bytes=Buffer.from(typeof value==='string'?value:JSON.stringify(value));return {path,mime:path.endsWith('.json')?'application/json':'text/html',sha256:hash(bytes),base64:bytes.toString('base64')};};
const page=artifact('project/index.html','<!doctype html><h1>Explicit one-room fixture</h1>');
const note=(extra={})=>({schemaVersion:1,artifactVersion:'fixture-v1',stage:'已选房，讨论可撤布置',agreedScope:'沿用学员已经选定的房间，先判断工作区怎么安排。',remaining:['台面尺寸留到选规格前实测。'],nextAction:'按学员选定的用途画条件示意，再核适配。',learnerDecision:'这次更想留出活动空间，还是加大工作台面？',pauseReason:'先让学员确认空间使用取舍。',reviewedArtifacts:[{path:page.path,sha256:page.sha256}],findings:[],...extra});
const files=(extra={},basis=[page])=>[...basis,artifact('evidence/mentor-review.json',note(extra))];

test('one selected room can carry a current mentor progress note without prescribing more listings or declaring acceptance',()=>{
 const value=readMentorProgress(files());assert.equal(value.status,'current');assert.equal(value.stage,'已选房，讨论可撤布置');assert.deepEqual(value.remaining,['台面尺寸留到选规格前实测。']);assert.equal(value.pauseReason,note().pauseReason);assert.equal(value.learnerDecision,note().learnerDecision);assert.equal('passed' in value,false);assert.equal('completed' in value,false);assert.equal('reviewedArtifacts' in value,false);
 const different=readMentorProgress(files({stage:'初筛后请学员判断重点',agreedScope:'本轮只决定先核哪项关键证据。',nextAction:'确认关注点后优先核查会改变候选去留的信息。'}));assert.equal(different.status,'current');assert.equal(different.stage,'初筛后请学员判断重点','the same file count does not choose the teaching stage');
});

test('absent and unbound notes are optional rather than a teaching failure and their prose is not promoted',()=>{
 assert.deepEqual(readMentorProgress([]),{status:'missing'});assert.deepEqual(readMentorProgress([page]),{status:'missing'});assert.deepEqual(readMentorProgress(files({reviewedArtifacts:undefined})),{status:'unbound'});assert.deepEqual(readMentorProgress(files({reviewedArtifacts:[]})),{status:'unbound'});
 const noQuestion=readMentorProgress(files({remaining:[],learnerDecision:null,pauseReason:null}));assert.equal(noQuestion.status,'current');assert.equal(noQuestion.learnerDecision,null);assert.equal(noQuestion.pauseReason,null);
});

test('editing or omitting an expressly reviewed file hides stale mentor claims until the actual basis is reviewed again',()=>{
 const old=files();assert.equal(readMentorProgress(old).status,'current');const revised=artifact(page.path,'<!doctype html><h1>Different actual revision</h1>');assert.deepEqual(readMentorProgress([revised,old[1]]),{status:'stale'});assert.deepEqual(readMentorProgress([old[1]]),{status:'stale'});
 assert.equal(readMentorProgress(files({reviewedArtifacts:[{path:revised.path,sha256:revised.sha256}]},[revised])).status,'current');
 const forged={...revised,sha256:page.sha256};assert.deepEqual(readMentorProgress([forged,old[1]]),{status:'stale'},'descriptor hashes do not replace actual matching bytes');
});

test('progress notes cannot review themselves, reserved execution reports, paths outside the run, or duplicate aliases',()=>{
 for(const path of ['evidence/mentor-review.json','evidence/academy-execution.json','materials/photo.jpg','../outside.html','project/../outside.html','project/.env','project/%2e%2e/out.html','project/secret\\outside.html'])assert.deepEqual(readMentorProgress(files({reviewedArtifacts:[{path,sha256:page.sha256}]})),{status:'invalid'},path);
 assert.deepEqual(readMentorProgress(files({reviewedArtifacts:[{path:page.path,sha256:page.sha256},{path:page.path.toUpperCase(),sha256:page.sha256}]})),{status:'invalid'});
 assert.deepEqual(readMentorProgress(files({reviewedArtifacts:Array.from({length:17},()=>({path:page.path,sha256:page.sha256}))})),{status:'invalid'});
});

test('bounded text and schema handling reject malformed notes while keeping text literal for the rendering layer',()=>{
 for(const extra of [{schemaVersion:2},{stage:''},{stage:'x'.repeat(101)},{stage:'line\nbreak'},{agreedScope:'x'.repeat(241)},{nextAction:'x'.repeat(301)},{remaining:['x'.repeat(161)]},{remaining:Array(6).fill('gap')},{learnerDecision:1},{pauseReason:undefined},{pauseReason:'x'.repeat(241)}])assert.deepEqual(readMentorProgress(files(extra)),{status:'invalid'});
 const literal=readMentorProgress(files({stage:'<script>unchanged</script>',nextAction:'**literal** <img src=x>'}));assert.equal(literal.status,'current');assert.equal(literal.stage,'<script>unchanged</script>');assert.equal(literal.nextAction,'**literal** <img src=x>');
 const wrongHash=files();wrongHash[1].sha256='0'.repeat(64);assert.deepEqual(readMentorProgress(wrongHash),{status:'invalid'});assert.deepEqual(readMentorProgress([artifact('evidence/mentor-review.json','{broken')]),{status:'invalid'});assert.deepEqual(readMentorProgress([artifact('evidence/mentor-review.json','x'.repeat(65537))]),{status:'invalid'});assert.deepEqual(readMentorProgress(Array(33).fill(page)),{status:'invalid'});
 const duplicate=files();duplicate.push(duplicate[1]);assert.deepEqual(readMentorProgress(duplicate),{status:'invalid'});
});
