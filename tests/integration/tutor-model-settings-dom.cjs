/* Actual shared settings modal, provider requests and browser storage. Model
 * replies and credentials are explicit fixtures; no real model is contacted. */
'use strict';
const assert=require('node:assert/strict');
const F=require('./harness-practice-dom.cjs'),Crypto=require('../../harness-crypto.js');
const key='qicheng.tutor.model.v1';
let e,d;
const node=selector=>{const value=d.querySelector(selector);assert.ok(value,selector);return value;};
const change=(selector,value)=>{const field=node(selector);if(field.type==='checkbox')field.checked=value;else field.value=value;field.dispatchEvent(new e.w.Event('change',{bubbles:true}));};
const click=selector=>node(selector).click();
async function route(hash,selector){e.w.location.hash=hash;await F.waitFor(()=>d.querySelector(selector),'actual route '+hash);}
const stored=()=>JSON.parse(e.w.localStorage.getItem(key));
const save=()=>node('#tutor-model-form').dispatchEvent(new e.w.Event('submit',{bubbles:true,cancelable:true}));
async function run(){
 const identity=await Crypto.generateDeviceKeyPair();await F.boot(identity,{actualApp:true,courseId:'rental-home-setup'});e=F.getEnvironment();d=e.w.document;
 const learning=Object.fromEntries(Object.entries(e.localBefore).filter(([name])=>name!==key)),original=e.w.localStorage.getItem(key),sessionKey=e.w.sessionStorage.getItem(key),calls=[];
 e.w.fetch=async(url,init)=>{assert.equal(String(url),F.model.baseUrl+'/chat/completions');const body=JSON.parse(init.body);calls.push(body);assert.equal(init.headers.Authorization,'Bearer '+F.syntheticKey);return Response.json({choices:[{message:{content:'OK'},finish_reason:'stop'}]});};
 await route('#/settings','[data-model-settings-summary]');assert.match(node('[data-model-settings-summary]').textContent,/主模型.*思考高/);click('[data-tutor-action="configure-model"]');
 assert.equal(node('#tutor-model-name').value,F.model.model);assert.equal(node('#tutor-model-key').value,F.syntheticKey);assert.equal(node('#tutor-model-effort').value,'high');assert.equal(node('#tutor-model-remember').checked,false);assert.equal(node('#tutor-execution-fields').disabled,true);
 change('#tutor-model-name','site-main');change('#tutor-model-effort','medium');change('#tutor-model-context','524288');change('#tutor-model-dual',true);assert.equal(node('#tutor-execution-fields').hidden,false);assert.equal(node('#tutor-execution-fields').disabled,false);
 change('#tutor-execution-model','gpt-6.1-terra');assert.equal(node('#tutor-execution-effort').value,'high');change('#tutor-model-routing','auto');click('[data-tutor-action="test-model"]');await F.waitFor(()=>calls.length===2&&!node('[data-tutor-action="test-model"]').disabled,'both configured model requests');
 assert.deepEqual(calls.map(body=>[body.model,body.reasoning_effort,body.max_tokens]),[['site-main','medium',8192],['gpt-6.1-terra','high',8192]]);assert.equal(e.w.localStorage.getItem(key),original,'testing does not save new configuration');
 save();await F.waitFor(()=>!d.querySelector('#app-dialog').open,'save closes shared modal');assert.equal(stored().model,'site-main');assert.equal(stored().reasoningEffort,'medium');assert.equal(stored().contextWindow,524288);assert.equal(stored().executionModel.model,'gpt-6.1-terra');assert.equal(stored().executionModel.reasoningEffort,'high');assert.equal(stored().routingMode,'auto');assert.equal(Object.hasOwn(stored(),'key'),false);assert.equal(e.w.sessionStorage.getItem(key),sessionKey);assert.match(node('[data-model-settings-summary]').textContent,/site-main.*思考中/);assert.match(node('[data-model-settings-summary]').textContent,/gpt-6.1-terra.*思考高/);
 await route('#/tutor/meeting','[data-tutor-mode]');click('[data-tutor-action="configure-model"]');assert.equal(node('#tutor-model-name').value,'site-main');assert.equal(node('#tutor-execution-model').value,'gpt-6.1-terra');change('#tutor-model-routing','execution');change('#tutor-model-dual',false);assert.equal(node('#tutor-model-routing').value,'auto','disabling execution cannot preserve a mode which no longer exists');assert.equal(node('#tutor-execution-fields').disabled,true);change('#tutor-model-remember',true);save();await F.waitFor(()=>!d.querySelector('#app-dialog').open,'save from a different course');assert.equal(stored().executionModel,null);assert.equal(stored().key,F.syntheticKey);assert.equal(e.w.sessionStorage.getItem(key),null);
 for(const [name,value]of Object.entries(learning))assert.equal(e.w.localStorage.getItem(name),value,'original learner data '+name);assert.equal(JSON.stringify(await e.rawStore.exportData()),e.rawBefore,'selected original file bytes remain unchanged');assert.equal(e.w.localStorage.getItem('qicheng.harness.models.v1'),null,'a second per-course configuration is not created');
 await route('#/settings','[data-model-settings-summary]');assert.match(node('[data-model-settings-summary]').textContent,/客户端沿用主模型/);await F.close();
 console.log('PASS: one site settings modal shared with course configuration; default-high profiles, actual per-model probe bodies and budgets, shared save/read, session/remembered Key policy, explicit single-model selection and learner-file preservation. Synthetic requests only.');
}
run().catch(async error=>{console.error(error);await F.close().catch(()=>{});process.exitCode=1;});
