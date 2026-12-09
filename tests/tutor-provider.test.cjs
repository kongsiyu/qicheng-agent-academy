'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { normalizeConfig, reply, testConnection, requestJSON, readStoredConfig } = require('../tutor-provider.js');
const catalog = require('../tutor-catalog.js');

const config = { baseUrl: 'http://127.0.0.1:11434/v1/', model: 'qwen3:4b', reasoningEffort:'default' };
const input = { courseId: 'meeting-tutor', phase: 'comprehension', message: '根据 D02 标为待确认。', history: [] };
const completion = content => Response.json({ choices: [{ message: { content } }] });
const modelReply = value => completion(JSON.stringify(value));
const event = delta => `data: ${JSON.stringify({ choices: [{ index: 0, delta }] })}\r\n\r\n`;

function eventStream(wire) {
  const bytes = new TextEncoder().encode(wire);
  let offset = 0;
  return new Response(new ReadableStream({
    pull(controller) {
      if (offset === bytes.length) controller.close();
      else {
        const end = Math.min(offset + (offset % 5 || 1), bytes.length);
        controller.enqueue(bytes.slice(offset, end));
        offset = end;
      }
    }
  }), { headers: { 'Content-Type': 'text/event-stream; charset=utf-8' } });
}

test('loads course-specific materials and supports every new course progression', async () => {
  const newCourses = catalog.filter(course => course.slug !== 'meeting');
  assert.equal(newCourses.length, 119);
  assert.equal(new Set(catalog.map(course => course.id)).size, catalog.length);
  for (const course of newCourses) {
    const {chat} = course;
    let phase = 'intro';
    for (let step = 1; step <= 5; step += 1) {
      assert.equal(chat.position(phase).current, step);
      phase = chat.reply(phase, chat.phaseActions(phase)[0].value).phase;
    }
    for (const [index, exercise] of ['check', 'guided', 'review', 'independent'].entries()) {
      assert.equal(phase, exercise);
      assert.equal(chat.progress(phase), index);
      const message = '这是我根据本题材料写的答案。';
      const result = await reply(config, {courseId: course.id, phase, message, history: []}, {
        fetch: async (_url, init) => {
          const system = JSON.parse(init.body).messages[0].content;
          assert.ok(system.includes(course.title));
          assert.ok(system.includes(chat.phaseIntro(phase)));
          assert.match(system, /教练判断依据/);
          assert.doesNotMatch(chat.phaseIntro(phase), /教练判断依据/);
          return modelReply({text: '已核对本题答案。', advance: true, artifact: ''});
        }
      });
      assert.equal(chat.modelNextPhase(phase, '我明白了', true, chat.reply(phase, '我明白了')), phase);
      assert.equal(chat.modelNextPhase(phase, '给个提示', true, chat.reply(phase, '给个提示')), phase);
      phase = chat.modelNextPhase(phase, message, result.advance, chat.reply(phase, message));
    }
    assert.equal(phase, 'complete');
    assert.equal(chat.progress(phase), 4);
  }
});

test('requires an explicitly configured model and validates endpoint normalization', () => {
  assert.deepEqual(normalizeConfig({ ...config, key: '  local-key  ' }), {
    baseUrl: 'http://127.0.0.1:11434/v1', model: 'qwen3:4b', key: 'local-key', reasoningEffort:'default', contextWindow:262144, maxTokens:8192, models:[{model:'qwen3:4b',reasoningEffort:'default',contextWindow:262144,maxTokens:8192}]
  });
  assert.deepEqual(normalizeConfig({ baseUrl: 'https://example.com/v1/chat/completions/', model: ' sample-model ' }), {
    baseUrl: 'https://example.com/v1', model: 'sample-model', key: '', reasoningEffort:'high', contextWindow:262144, maxTokens:8192, models:[{model:'sample-model',reasoningEffort:'high',contextWindow:262144,maxTokens:8192}]
  });
  assert.ok(normalizeConfig({ ...config, baseUrl: 'http://[::1]:9090/v1' }));
  for (const baseUrl of [
    'http://example.com/v1', 'file:///opt/models/', 'https://name:pass@example.com/v1',
    'https://example.com/v1?token=fixture-key', 'https://example.com/v1#section'
  ]) assert.equal(normalizeConfig({ ...config, baseUrl }), null);
  assert.equal(normalizeConfig({ ...config, model: ' ' }), null);
  assert.equal(normalizeConfig(null), null);
});

test('tests the requested model with a small real chat request and no transcript', async () => {
  const settings = { baseUrl: 'https://example.com/v1/chat/completions', model: 'sample-model', key: 'fixture-key' };
  const result = await testConnection(settings, { fetch: async (url, init) => {
    assert.equal(url, 'https://example.com/v1/chat/completions');
    assert.equal(init.method, 'POST');
    assert.equal(init.headers.Authorization, 'Bearer fixture-key');
    assert.equal(init.credentials, 'omit');
    assert.equal(init.redirect, 'error');
    assert.equal(init.referrerPolicy, 'no-referrer');
    const request = JSON.parse(init.body);
    assert.equal(request.model, 'sample-model');
    assert.equal(request.max_tokens, 8192);assert.equal(request.reasoning_effort,'high');
    assert.equal(request.stream, false);
    assert.deepEqual(request.messages, [{ role: 'user', content: '请只回复 OK。' }]);
    return completion('OK');
  } });
  assert.deepEqual(result, { model: 'sample-model' });
});

test('shared settings select one primary from a bounded unique model list and never keep role routing',()=>{
 const base={baseUrl:'https://explicit-model.invalid/v1',model:'primary'};
 const profiles=[{model:'primary',reasoningEffort:'medium',contextWindow:524288,maxTokens:16384},{model:'second',reasoningEffort:'low'},{model:'third'}];
 const value=normalizeConfig({...base,models:profiles,reasoningEffort:'high',routingMode:'auto'});
 assert.equal(value.reasoningEffort,'medium','canonical primary profile owns its mirrored parameters');assert.equal(value.contextWindow,524288);assert.equal(value.models.length,3);assert.equal(value.models[2].reasoningEffort,'high');assert.equal('routingMode' in value,false);assert.equal('executionModel' in value,false);
 const switched=normalizeConfig({...value,model:'second'});assert.equal(switched.model,'second');assert.equal(switched.reasoningEffort,'low');assert.equal(switched.maxTokens,8192);assert.equal(switched.models.length,3);
 const legacy=normalizeConfig({...base,executionModel:{model:'second',reasoningEffort:'low'},routingMode:'execution'});assert.deepEqual(legacy.models.map(p=>p.model),['primary','second']);assert.equal(legacy.model,'primary','an old automatic or execution mode cannot change the site primary');
 assert.equal(normalizeConfig(base).models.length,1);assert.equal(normalizeConfig({...base,executionModel:null}).models.length,1);
 for(const extra of [{reasoningEffort:'ultra'},{reasoningEffort:''},{reasoningEffort:null},{contextWindow:32768},{contextWindow:2097153},{maxTokens:100},{maxTokens:32769},{executionModel:{model:'second',reasoningEffort:'unsupported'}},{executionModel:{model:''}},{models:[]},{models:null},{models:[{model:'other'}]},{models:[{model:'primary'},{model:' primary '}]},{models:Array.from({length:9},(_,i)=>({model:i?'model-'+i:'primary'}))},{models:[{model:'primary',contextWindow:32768}]},{models:[{model:'primary',maxTokens:40000}]},{models:[{model:'primary',reasoningEffort:'ultra'}]}])assert.equal(normalizeConfig({...base,...extra}),null,JSON.stringify(extra));
 assert.equal(normalizeConfig({...base,models:Array.from({length:8},(_,i)=>({model:i?'model-'+i:'primary'}))}).models.length,8);
});

test('reading shared settings migrates old profiles without overwriting the primary, credentials or learner storage',()=>{
 const key='qicheng.tutor.model.v1',legacyKey='qicheng.harness.models.v1',raw={baseUrl:'https://explicit-model.invalid/v1',model:'site-primary'},legacy={'rental-home-setup':{mentor:'old-course-override',execution:'second',dual:true,contextWindow:524288,executionContextWindow:1048576,executionMaxTokens:16384}};
 const stored=new Map([[key,JSON.stringify(raw)],[legacyKey,JSON.stringify(legacy)],['unrelated-learning','KEEP_LEARNER_RECORD']]),session=new Map([[key,'EXPLICIT_SESSION_SECRET']]);
 const read=store=>({getItem:name=>store.get(name)||null,setItem:()=>assert.fail('read API cannot write'),removeItem:()=>assert.fail('read API cannot delete')});const before=JSON.stringify([...stored]);
 const value=readStoredConfig(read(stored),read(session));assert.equal(value.model,'site-primary');assert.equal(value.key,'EXPLICIT_SESSION_SECRET');assert.equal(value.contextWindow,524288);assert.deepEqual(value.models[1],{model:'second',reasoningEffort:'high',contextWindow:1048576,maxTokens:16384});assert.equal(JSON.stringify([...stored]),before);
 stored.set(key,JSON.stringify({...raw,contextWindow:262144,executionModel:null}));assert.equal(readStoredConfig(read(stored),read(session)).models.length,1,'old explicit single-model choice stays single');
 stored.set(key,JSON.stringify({...raw,models:[{model:'site-primary',reasoningEffort:'low'}]}));const single=readStoredConfig(read(stored),read(session));assert.equal(single.models.length,1);assert.equal(single.reasoningEffort,'low');assert.equal(single.contextWindow,262144,'a canonical list cannot revive old preferences');
 stored.set(key,JSON.stringify({...raw,executionModel:{model:'shared-second',reasoningEffort:'low'},key:'EXPLICIT_REMEMBERED_SECRET'}));assert.equal(readStoredConfig(read(stored),read(session)).models[1].model,'shared-second');assert.equal(readStoredConfig(read(stored),read(session)).key,'EXPLICIT_REMEMBERED_SECRET');assert.equal(stored.get('unrelated-learning'),'KEEP_LEARNER_RECORD');
 stored.set(key,JSON.stringify(raw));stored.set(legacyKey,JSON.stringify({'rental-home-setup':{dual:true,execution:'old-unsupported',executionContextWindow:32768}}));assert.equal(readStoredConfig(read(stored),read(session)).model,'site-primary');assert.equal(readStoredConfig(read(stored),read(session)).models.length,1,'malformed legacy preferences cannot disable a valid site connection');
});

test('actual request bodies send each selected reasoning level and keep provider-default requests uncontrolled',async()=>{
 const settings={baseUrl:'https://explicit-model.invalid/v1',model:'primary',executionModel:{model:'visual',reasoningEffort:'low'},key:'EXPLICIT_SYNTHETIC_SECRET'};
 const calls=[];for(const effort of [undefined,'high','medium','low','default'])await testConnection({...settings,reasoningEffort:effort},{fetch:async(_url,init)=>{calls.push(JSON.parse(init.body));return completion('OK');}});
 assert.deepEqual(calls.map(body=>body.reasoning_effort),['high','high','medium','low',undefined]);assert.deepEqual(calls.map(body=>body.max_tokens),[8192,8192,8192,8192,32]);assert.ok(calls.every(body=>body.model==='primary'&&!JSON.stringify(body).includes('EXPLICIT_SYNTHETIC_SECRET')));
 await testConnection({...settings,...settings.executionModel},{fetch:async(_url,init)=>{const body=JSON.parse(init.body);assert.equal(body.model,'visual');assert.equal(body.reasoning_effort,'low');return completion('OK');}});
 await reply({...config,reasoningEffort:'high'},input,{fetch:async(_url,init)=>{const body=JSON.parse(init.body);assert.equal(body.reasoning_effort,'high');assert.equal(body.max_tokens,8192);assert.equal(body.messages.at(-1).content.includes('/no_think'),false);return modelReply({text:'按高思考配置得到的合成最终答复。',advance:false});}});
});

test('ordinary Web replies use the configured primary from a model list without automatic role selection',async()=>{
 const settings={baseUrl:'https://explicit-model.invalid/v1',model:'third',models:[{model:'first',reasoningEffort:'low'},{model:'second',reasoningEffort:'default'},{model:'third',reasoningEffort:'medium',maxTokens:16384}],routingMode:'execution'};
 let calls=0;await reply(settings,input,{fetch:async(_url,init)=>{calls++;const body=JSON.parse(init.body);assert.equal(body.model,'third');assert.equal(body.reasoning_effort,'medium');assert.equal(body.max_tokens,16384);assert.equal('models' in body,false);assert.equal('routingMode' in body,false);return modelReply({text:'主模型依据本题材料给出的明确合成反馈。',advance:false});}});assert.equal(calls,1);
});

test('reasoning incompatibility is reported without silently dropping the requested level or retrying at a lower level',async()=>{
 for(const streamed of [false,true]){let calls=0;const fetch=async(_url,init)=>{calls++;assert.equal(JSON.parse(init.body).reasoning_effort,'high');return Response.json({error:{param:'reasoning_effort',message:'Selected model does not support reasoning_effort'}},{status:400});};
  await assert.rejects(()=>streamed?reply({...config,reasoningEffort:'high'},input,{fetch,onDelta(){}}):testConnection({...config,reasoningEffort:'high'},{fetch}),failure=>failure.code==='reasoning');assert.equal(calls,1);
 }
});

test('sends authored context and bounded history and restricts advancement to course phases', async () => {
  const calls = [];
  const options = { fetch: async (url, init) => {
    calls.push({ url, init });
    return modelReply({ text: '  找到了原文依据。  ', advance: true });
  } };
  const history = [{ role: 'assistant', text: '先看 D02。' }, { role: 'user', text: '看过了。' }];
  assert.deepEqual(await reply(config, { ...input, history }, options), { text: '找到了原文依据。', advance: true });
  const { url, init } = calls[0];
  assert.equal(url, 'http://127.0.0.1:11434/v1/chat/completions');
  assert.equal(init.headers.Authorization, undefined);
  const request = JSON.parse(init.body);
  assert.equal(request.stream, false);
  assert.equal(request.response_format.type, 'json_schema');
  assert.deepEqual(request.response_format.json_schema.schema.required, ['text', 'advance', 'artifact']);
  assert.match(request.messages[0].content, /D02/);
  assert.match(request.messages[0].content, /advance 布尔值/);
  assert.deepEqual(request.messages.slice(1), [
    { role: 'assistant', content: '先看 D02。' },
    { role: 'user', content: '看过了。' },
    { role: 'user', content: input.message }
  ]);
  assert.deepEqual(await reply(config, { ...input, phase: 'complete' }, options), { text: '找到了原文依据。', advance: false });
});

test('uses JSON object mode if the model explicitly rejects JSON schema', async () => {
  const formats = [];
  const result = await reply(config, input, { fetch: async (_url, init) => {
    const format = JSON.parse(init.body).response_format;
    formats.push(format.type);
    if (format.type === 'json_schema') return Response.json({ error: { message: 'response_format json_schema is unsupported' } }, { status: 400 });
    return completion('```json\n{"text":"再核对一处。","advance":false}\n```');
  } });
  assert.deepEqual(formats, ['json_schema', 'json_object']);
  assert.deepEqual(result, { text: '再核对一处。', advance: false });
});

test('streams cumulative decoded feedback through arbitrary byte and JSON escape boundaries', { timeout: 2000 }, async () => {
  const fragments = [
    '{"advance":true,"artifact":"internal draft \\"text\\": text","te',
    'xt":"  看到了', 'D02：\\', 'n请\\"核对', '\\"。\\uD83D', '\\uDE00', '"}'
  ];
  let resolveRemainder;
  const remainder = new Promise(resolve => { resolveRemainder = resolve; });
  const updates = [];
  const result = await reply(config, input, {
    onDelta(text) {
      updates.push(text);
      resolveRemainder();
    },
    fetch: async (_url, init) => {
      assert.equal(JSON.parse(init.body).stream, true);
      const first = eventStream(': heartbeat\r\n\r\n' + event({ reasoning_content: 'private model reasoning' }) +
        fragments.slice(0, 2).map(content => event({ content })).join('')).body.getReader();
      const rest = eventStream(fragments.slice(2).map(content => event({ content })).join('') +
        'data: [DONE]\r\n\r\n').body.getReader();
      let firstComplete = false;
      return new Response(new ReadableStream({
        async pull(controller) {
          if (!firstComplete) {
            const { value, done } = await first.read();
            if (!done) {
              controller.enqueue(value);
              return;
            }
            firstComplete = true;
            await remainder;
          }
          const { value, done } = await rest.read();
          if (done) controller.close();
          else controller.enqueue(value);
        }
      }), { headers: { 'Content-Type': 'text/event-stream' } });
    }
  });
  assert.deepEqual(updates, ['看到了', '看到了D02：', '看到了D02：\n请"核对', '看到了D02：\n请"核对"。', '看到了D02：\n请"核对"。😀']);
  assert.deepEqual(result, { text: '看到了D02：\n请"核对"。😀', advance: true });
});

test('validates the completed SSE response and accepts buffered JSON when streaming is ignored', async () => {
  const updates = [];
  const onDelta = text => updates.push(text);
  await assert.rejects(reply(config, input, { onDelta, fetch: () => eventStream(event({ content: '{"text":"只生成了一部分' })) }), { code: 'response' });
  assert.deepEqual(updates, ['只生成了一部分']);
  updates.length = 0;
  const result = await reply(config, input, { onDelta, fetch: () => modelReply({ text: '一次返回完整内容。', advance: false }) });
  assert.deepEqual(result, { text: '一次返回完整内容。', advance: false });
  assert.deepEqual(updates, []);
});

test('retries buffered output if the provider rejects streaming', async () => {
  const modes = [];
  const result = await reply(config, input, {
    onDelta: () => assert.fail('buffered reply should not emit updates'),
    fetch: async (_url, init) => {
      const { stream, response_format } = JSON.parse(init.body);
      modes.push([stream, response_format.type]);
      if (stream) return Response.json({ error: { param: 'stream', message: 'Streaming is unsupported' } }, { status: 400 });
      if (response_format.type === 'json_schema') return Response.json({ error: { param: 'response_format' } }, { status: 422 });
      return modelReply({ text: '已核对原文。', advance: true });
    }
  });
  assert.deepEqual(modes, [[true, 'json_schema'], [false, 'json_schema'], [false, 'json_object']]);
  assert.deepEqual(result, { text: '已核对原文。', advance: true });
});

test('returns a completed practice table in a generation phase only', async () => {
  const artifact = '| 依据 |\n| --- |\n| N01 |\n| N02 |\n| N03 |';
  const options = { fetch: async () => modelReply({ text: '请对照原文。', advance: true, artifact }) };
  assert.deepEqual(await reply(config, { ...input, phase: 'independent' }, options), { text: '请对照原文。', advance: true, artifact });
  assert.deepEqual(await reply(config, input, options), { text: '请对照原文。', advance: true });
  let calls = 0;
  const withRepair = { onDelta: () => assert.fail('buffered reply should not emit updates'), fetch: async (_url, init) => {
    calls += 1;
    const request = JSON.parse(init.body);
    if (request.response_format.json_schema.name === 'tutor_reply') {
      assert.equal(request.stream, true);
      return modelReply({ text: '请对照原文。', advance: true, artifact: '' });
    }
    assert.equal(request.stream, false);
    return modelReply({ artifact });
  } };
  assert.deepEqual(await reply(config, { ...input, phase: 'independent' }, withRepair), { text: '请对照原文。', advance: true, artifact });
  assert.equal(calls, 2);
});

test('prevents malformed local requests from reaching the provider', async () => {
  const options = { fetch: () => assert.fail('unexpected provider call') };
  for (const invalid of [
    { ...input, phase: 'unavailable' }, { ...input, courseId: 'unknown' }, { ...input, message: ' ' },
    { ...input, message: 'x'.repeat(1201) }, { ...input, history: [{ role: 'system', text: '示例' }] },
    { ...input, history: Array.from({ length: 13 }, () => ({ role: 'user', text: '短消息' })) },
    { ...input, history: Array.from({ length: 5 }, () => ({ role: 'user', text: 'x'.repeat(4000) })) }
  ]) await assert.rejects(reply(config, invalid, options), { code: 'request' });
  await assert.rejects(reply(null, input, options), { code: 'config' });
});

test('limits provider response size and gives controlled errors for network and provider failures', async () => {
  const cloud = { ...config, baseUrl: 'https://example.com/v1', key: 'fixture-key' };
  const fixtures = [
    ['authentication', () => new Response('fixture-key unauthorized', { status: 401 })],
    ['provider', () => new Response('fixture-key unavailable', { status: 500 })],
    ['response', () => modelReply({ text: '回复', advance: 'true' })],
    ['response', () => completion('x'.repeat(132000))],
    ['connection', () => { throw new Error('fixture-key blocked'); }]
  ];
  for (const [code, fixture] of fixtures) {
    await assert.rejects(reply(cloud, input, { fetch: fixture }), error => {
      assert.equal(error.code, code);
      assert.doesNotMatch(error.message, /fixture-key/);
      return true;
    });
  }
});

test('labels a user cancellation separately from connection failures', async () => {
  const controller = new AbortController();
  const promise = reply(config, input, { signal: controller.signal, fetch: (_url, { signal }) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  }) });
  controller.abort();
  await assert.rejects(promise, { code: 'cancelled' });
});

test('shares structured model transport with the workshop without course-specific gates',async()=>{
  const schema={type:'object',properties:{text:{type:'string'}},required:['text'],additionalProperties:false};
  const request={system:'根据当前真实资料陪学员做个人网站。',message:'给读书会朋友看，先展示笔记。',history:[{role:'assistant',text:'你希望谁来看网站？'}],name:'workshop_coach',schema,maxTokens:1000};
  const result=await requestJSON(config,request,{fetch:async(url,init)=>{
    const body=JSON.parse(init.body);
    assert.equal(url,'http://127.0.0.1:11434/v1/chat/completions');
    assert.equal(body.messages[0].content,request.system);
    assert.equal(body.messages[1].content,request.history[0].text);
    assert.match(body.messages[2].content,/读书会朋友/);
    assert.equal(body.max_tokens,1000);assert.equal(body.response_format.json_schema.name,'workshop_coach');
    assert.deepEqual(body.response_format.json_schema.schema,schema);
    assert.equal(init.credentials,'omit');assert.equal(init.redirect,'error');
    return modelReply({text:'先说说你想展示哪两份笔记。'});
  }});
  assert.deepEqual(result,{text:'先说说你想展示哪两份笔记。'});
});

test('streams workshop text while preserving structured changes for final validation',async()=>{
  const value={text:'我把你提供的介绍整理到右侧了。',changes:[{section:'brief',field:'purpose',value:'分享笔记并邀请交流'}],focus:'content',courses:[]};
  const json=JSON.stringify(value),deltas=[];
  const wire=[event({content:json.slice(0,15)}),event({content:json.slice(15)}),'data: [DONE]\r\n\r\n'].join('');
  const result=await requestJSON(config,{system:'只根据学员资料更新草稿。',message:'分享笔记。',history:[],name:'workshop',schema:{type:'object'},maxTokens:1200},{fetch:async()=>eventStream(wire),onDelta:partial=>deltas.push(partial)});
  assert.deepEqual(result,value);assert.equal(deltas.at(-1),value.text);
});

test('rejects invalid structured requests before network and rejects a non-object result',async()=>{
  const input={system:'实战上下文',message:'你好',history:[],name:'workshop',schema:{type:'object'},maxTokens:1000};
  for(const patch of [{system:''},{message:'x'.repeat(1201)},{history:[{role:'system',text:'绕过'}]},{name:'bad name'},{schema:[]},{maxTokens:10000}]){
    let reached=false;
    await assert.rejects(()=>requestJSON(config,{...input,...patch},{fetch:async()=>{reached=true;return modelReply({text:'wrong'});}}),error=>error.code==='request');
    assert.equal(reached,false);
  }
  await assert.rejects(()=>requestJSON(config,input,{fetch:async()=>modelReply([])}),error=>error.code==='response');
});

const workshopRequest={system:'根据真实项目生成代码，未运行的如实说明。',message:'继续制作这一版。',history:[],name:'workshop_files',schema:{type:'object'},maxTokens:6000};
const flush=async()=>{for(let index=0;index<24;index++)await Promise.resolve();};
function controlledBody(type='text/event-stream',status=200){
  let controller,cancelled=0;
  const body=new ReadableStream({start(value){controller=value;},cancel(){cancelled++;return new Promise(()=>{});}});
  return {response:new Response(body,{status,headers:{'Content-Type':type}}),send:text=>controller.enqueue(new TextEncoder().encode(text)),close:()=>controller.close(),cancelled:()=>cancelled};
}

function boundedSSE(wire,{contentLength,close=true}={}){
  const bytes=new TextEncoder().encode(wire),state={cancelled:0,read:0};
  const headers={'Content-Type':'text/event-stream'};if(contentLength!==undefined)headers['Content-Length']=String(contentLength);
  const response=new Response(new ReadableStream({
    pull(controller){if(state.read>=bytes.length){if(close)controller.close();return;}const end=Math.min(state.read+16384,bytes.length);controller.enqueue(bytes.slice(state.read,end));state.read=end;},
    cancel(){state.cancelled++;}
  }),{headers});
  return {response,state,size:bytes.length};
}

test('large structured requests allow bounded SSE metadata overhead without increasing the decoded reply limit',async()=>{
  const value={text:'文件已经更新，可以继续实际核对。',artifacts:[{id:'home',kind:'file',title:'个人网站',path:'index.html',content:'<main>'+ 'x'.repeat(14000)+'</main>'}],focus:'home',courses:[],toolCalls:[]},json=JSON.stringify(value);
  const chunks=[];for(let index=0;index<json.length;index+=3)chunks.push('data: '+JSON.stringify({id:'chatcmpl-fixture-repeated-metadata',object:'chat.completion.chunk',created:1796428800,model:'fixture-model-with-normal-provider-metadata',system_fingerprint:'fp_fixture',choices:[{index:0,delta:{content:json.slice(index,index+3)},finish_reason:null}]})+'\n\n');
  const wire=chunks.join('')+'data: '+JSON.stringify({choices:[{index:0,delta:{},finish_reason:'stop'}]})+'\n\ndata: [DONE]\n\n',size=new TextEncoder().encode(wire).length;
  assert.ok(json.length<128*1024);assert.ok(size>1024*1024,'ordinary metadata repeated for token deltas exceeds the former wire cap');assert.ok(size<6000*1024);
  for(const maxTokens of [6000,8000]){
    let calls=0;const updates=[],stream=boundedSSE(wire,maxTokens===6000?{contentLength:size}:{});
    const result=await requestJSON(config,{...workshopRequest,maxTokens},{onDelta:text=>updates.push(text),fetch:async(_url,init)=>{calls++;assert.equal(JSON.parse(init.body).max_tokens,maxTokens);return stream.response;}});
    assert.deepEqual(result,value);assert.equal(updates.at(-1),value.text);assert.equal(calls,1,'a valid long stream needs no replay or format repair');
  }
  for(const maxTokens of [32,450,1000]){
    const stream=boundedSSE(wire,{close:false});let calls=0;
    await assert.rejects(()=>requestJSON(config,{...workshopRequest,maxTokens},{onDelta(){},fetch:async()=>{calls++;return stream.response;}}),failure=>{
      assert.equal(failure.code,'response');assert.equal(failure.diagnostic.phase,'sse-format');assert.equal(failure.diagnostic.sseReadFailure,true);assert.equal(failure.diagnostic.sseJsonFailure,false);assert.ok(failure.diagnostic.contentLength<json.length);return true;
    });assert.equal(stream.state.cancelled,1);assert.equal(calls,1,'wire-limit errors must not trigger a transport retry');
  }
  const courseStream=boundedSSE(wire,{close:false});let courseCalls=0;
  await assert.rejects(()=>reply(config,input,{onDelta(){},fetch:async(_url,init)=>{courseCalls++;assert.equal(JSON.parse(init.body).max_tokens,450);return courseStream.response;}}),failure=>failure.code==='response'&&failure.diagnostic.sseReadFailure===true);
  assert.equal(courseStream.state.cancelled,1);assert.equal(courseCalls,1,'default courses retain their 1 MiB wire budget');
});

test('even maximum-token requests cannot consume an unbounded SSE wire stream',async()=>{
  const frame='data: '+JSON.stringify({choices:[],provider_metadata:'m'.repeat(32768)})+'\n\n',wire=frame.repeat(Math.ceil((8*1024*1024+1)/frame.length));
  const stream=boundedSSE(wire,{close:false});assert.ok(stream.size>8*1024*1024);let calls=0;
  await assert.rejects(()=>requestJSON(config,{...workshopRequest,maxTokens:8000},{onDelta(){},fetch:async()=>{calls++;return stream.response;}}),failure=>{
    assert.equal(failure.code,'response');assert.equal(failure.diagnostic.sseReadFailure,true);assert.equal(failure.diagnostic.sseJsonFailure,false);assert.equal(failure.diagnostic.contentLength,0);return true;
  });assert.equal(calls,1);assert.equal(stream.state.cancelled,1);assert.ok(stream.state.read<stream.size,'the reader stops before consuming an unlimited metadata stream');
});

test('the unchanged 128 KiB decoded-content guard cancels a large-budget SSE reply before saving or repairing it',async()=>{
  const json=JSON.stringify({text:'短回复',artifacts:[{content:'x'.repeat(128*1024+1)}]}),stream=boundedSSE(event({content:json}),{close:false});let calls=0;
  assert.ok(stream.size<1024*1024,'decoded content, rather than wire overhead, is the exceeded limit');
  await assert.rejects(()=>requestJSON(config,{...workshopRequest,maxTokens:8000},{onDelta(){},fetch:async()=>{calls++;return stream.response;}}),failure=>{
    assert.equal(failure.code,'response');assert.equal(failure.diagnostic.phase,'json-parse');assert.ok(failure.diagnostic.contentLength>128*1024);assert.equal(failure.diagnostic.sseReadFailure,false);assert.equal(failure.diagnostic.sseJsonFailure,false);assert.equal(failure.formatRepairAttempted,undefined);return true;
  });assert.equal(stream.state.cancelled,1);assert.equal(calls,1,'a decoded size failure never reaches format repair');
});

test('an explicitly budgeted workshop stream remains active beyond 25 seconds while bytes arrive',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const stream=controlledBody(),updates=[];let signal;
  const pending=requestJSON(config,workshopRequest,{timeoutMs:180000,idleTimeoutMs:60000,onDelta:value=>updates.push(value),fetch:async(_url,init)=>{signal=init.signal;return stream.response;}});
  await flush();
  t.mock.timers.tick(30000);stream.send(event({content:'{"text":"正在生成代码。",'}));await flush();
  assert.equal(signal.aborted,false);assert.deepEqual(updates,['正在生成代码。']);
  t.mock.timers.tick(50000);stream.send(': provider heartbeat\n\n');await flush();
  assert.equal(signal.aborted,false,'non-empty heartbeat bytes count as transfer activity');
  t.mock.timers.tick(50000);stream.send(event({content:'"artifacts":[]}'}));stream.send('data: [DONE]\n\n');stream.close();
  assert.deepEqual(await pending,{text:'正在生成代码。',artifacts:[]});
  t.mock.timers.tick(300000);assert.equal(signal.aborted,false,'completed requests clear both timers');
});

test('the idle budget covers a silent first response even when a fetch mock ignores AbortSignal',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});let signal;
  const pending=requestJSON(config,workshopRequest,{timeoutMs:180000,idleTimeoutMs:60000,fetch:(_url,init)=>{signal=init.signal;return new Promise(()=>{});}});
  const rejection=assert.rejects(pending,{code:'timeout'});await flush();
  t.mock.timers.tick(59999);await flush();assert.equal(signal.aborted,false);
  t.mock.timers.tick(1);await rejection;assert.equal(signal.aborted,true);
});

test('idle timeout after headers is mapped correctly for streamed, buffered and fallback-error bodies',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  for(const fixture of [{type:'text/event-stream',status:200},{type:'application/json',status:200},{type:'application/json',status:400}]){
    const body=controlledBody(fixture.type,fixture.status);let calls=0;
    const pending=requestJSON(config,workshopRequest,{timeoutMs:180000,idleTimeoutMs:60000,onDelta(){},fetch:async()=>{calls++;return body.response;}});
    const rejection=assert.rejects(pending,{code:'timeout'});await flush();
    t.mock.timers.tick(50000);body.send(fixture.type==='text/event-stream'?': heartbeat\n\n':' ');await flush();
    t.mock.timers.tick(59999);await flush();assert.equal(body.cancelled(),0,'fresh body bytes extend idle after headers');
    t.mock.timers.tick(1);await rejection;await flush();assert.equal(body.cancelled(),1,'a hanging source cancel must not stall timeout delivery');
    assert.equal(calls,1,'a timed-out 400 body must not be swallowed and retried');
  }
});

test('continuous stream activity cannot extend the total generation deadline',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});const body=controlledBody();let signal;
  const pending=requestJSON(config,workshopRequest,{timeoutMs:180000,idleTimeoutMs:60000,onDelta(){},fetch:async(_url,init)=>{signal=init.signal;return body.response;}});
  const rejection=assert.rejects(pending,{code:'timeout'});await flush();
  for(let index=0;index<3;index++){t.mock.timers.tick(50000);body.send(': active\n\n');await flush();assert.equal(signal.aborted,false);}
  t.mock.timers.tick(29999);await flush();assert.equal(signal.aborted,false);
  t.mock.timers.tick(1);await rejection;assert.equal(signal.aborted,true);
});

test('stream-to-buffer fallback shares the original total budget rather than restarting it',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});const buffered=controlledBody('application/json');const modes=[];let firstResponse;
  const pending=requestJSON(config,workshopRequest,{timeoutMs:90000,idleTimeoutMs:60000,onDelta(){},fetch:async(_url,init)=>{modes.push(JSON.parse(init.body).stream);if(modes.length===1)return new Promise(resolve=>{firstResponse=resolve;});return buffered.response;}});
  const rejection=assert.rejects(pending,{code:'timeout'});await flush();
  t.mock.timers.tick(50000);firstResponse(Response.json({error:{param:'stream',message:'stream unsupported'}},{status:400}));await flush();
  assert.deepEqual(modes,[true,false]);
  t.mock.timers.tick(39999);await flush();assert.equal(buffered.cancelled(),0);
  t.mock.timers.tick(1);await rejection;await flush();assert.equal(buffered.cancelled(),1);
});

test('manual cancellation immediately stops stalled body reads and remains distinct from timeout',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});const body=controlledBody(),controller=new AbortController();
  const pending=requestJSON(config,workshopRequest,{timeoutMs:180000,idleTimeoutMs:60000,signal:controller.signal,onDelta(){},fetch:async()=>body.response});
  const rejection=assert.rejects(pending,{code:'cancelled'});await flush();controller.abort();await rejection;await flush();assert.equal(body.cancelled(),1);
  t.mock.timers.tick(300000);
  let reached=false;const alreadyAborted=new AbortController();alreadyAborted.abort();
  await assert.rejects(requestJSON(config,workshopRequest,{signal:alreadyAborted.signal,fetch:async()=>{reached=true;return modelReply({text:'unexpected'});}}),{code:'cancelled'});
  assert.equal(reached,false);
});

test('course calls keep the 25-second total limit and successful calls release cancellation resources',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});const body=controlledBody();let signal;
  const pending=reply(config,input,{onDelta(){},fetch:async(_url,init)=>{signal=init.signal;return body.response;}});
  const rejection=assert.rejects(pending,{code:'timeout'});await flush();t.mock.timers.tick(20000);body.send(': active\n\n');await flush();t.mock.timers.tick(5000);await rejection;assert.equal(signal.aborted,true);
  const external=new AbortController();let completedSignal;
  await requestJSON(config,workshopRequest,{signal:external.signal,timeoutMs:180000,idleTimeoutMs:60000,fetch:async(_url,init)=>{completedSignal=init.signal;return modelReply({text:'完成'});}});
  external.abort();t.mock.timers.tick(300000);assert.equal(completedSignal.aborted,false,'settled operations remove user listeners and timeout timers');
});

test('invalid explicit timeout budgets are rejected before any network call',async()=>{
  const invalid=[{timeoutMs:0},{timeoutMs:999},{timeoutMs:300001},{timeoutMs:1500.5},{timeoutMs:null},{timeoutMs:'180000'},{idleTimeoutMs:120001},{idleTimeoutMs:999},{timeoutMs:1000,idleTimeoutMs:1001},{idleTimeoutMs:null}];
  for(const patch of invalid){let reached=false;await assert.rejects(requestJSON(config,workshopRequest,{...patch,fetch:async()=>{reached=true;return modelReply({text:'unexpected'});}}),{code:'request'});assert.equal(reached,false);}
});

const lengthMessage='模型输出达到长度上限，报告未完整生成，请重试或缩小评审范围。';
const isLengthFailure=error=>{assert.equal(error.code,'response');assert.equal(error.message,lengthMessage);return true;};
test('an SSE final length event without delta content rejects a truncated report after partial feedback',async()=>{
  const updates=[];
  const wire=event({content:'{"text":"这轮报告还没有完整生成。","artifacts":[{"id":"report","content":"一部分'})+
    'data: '+JSON.stringify({choices:[{index:0,delta:{},finish_reason:'length'}]})+'\n\ndata: [DONE]\n\n';
  let returned=false;
  await assert.rejects(requestJSON(config,workshopRequest,{onDelta:text=>updates.push(text),fetch:async()=>eventStream(wire)}).then(value=>{returned=true;return value;}),isLengthFailure);
  assert.equal(updates.at(-1),'这轮报告还没有完整生成。');assert.equal(returned,false,'partial artifacts are never handed to a surface for saving');
});

test('complete streamed JSON marked length is still rejected, including a finish reason on the content event',async()=>{
  const value={text:'模型给出一段看似完整的报告。',artifacts:[{id:'report',kind:'note',title:'报告',content:'# 当前结果',path:''}]};
  const json=JSON.stringify(value);
  for(const wire of [
    event({content:json})+'data: '+JSON.stringify({choices:[{index:0,finish_reason:'length'}]})+'\n\ndata: [DONE]\n\n',
    'data: '+JSON.stringify({choices:[{index:0,delta:{content:json},finish_reason:'length'}]})+'\n\ndata: [DONE]\n\n'
  ])await assert.rejects(requestJSON(config,workshopRequest,{onDelta(){},fetch:async()=>eventStream(wire)}),isLengthFailure);
});

test('buffered reports marked length reject both incomplete and syntactically complete JSON rather than masquerading as a final report',async()=>{
  for(const content of ['{"text":"报告还在生成','{"text":"语法完整也不代表模型正常完成。","artifacts":[]}']){
    const fetch=async()=>Response.json({choices:[{finish_reason:'length',message:{content}}]});
    await assert.rejects(requestJSON(config,workshopRequest,{fetch}),isLengthFailure);
  }
  const valid={text:'这份报告正常结束。',artifacts:[]};
  const completed=await requestJSON(config,workshopRequest,{fetch:async()=>Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(valid)}}]})});
  assert.deepEqual(completed,valid);
});

test('empty buffered native tool-call responses expose only safe structural diagnostics',async()=>{
  const privateText='DO_NOT_ECHO_NATIVE_TOOL_PAYLOAD_OR_KEY';
  const cases=[
    {value:{choices:[{finish_reason:'tool_calls',message:{content:null,tool_calls:[{id:privateText,type:'function',function:{name:privateText,arguments:JSON.stringify({secret:privateText})}}]}}]},expected:{hasChoices:true,finishReason:'tool_calls',toolCallCount:1}},
    {value:{choices:[{finish_reason:'stop',message:{content:''}}]},expected:{hasChoices:true,finishReason:'stop',toolCallCount:0}},
    {value:{output:privateText,reasoning:privateText},expected:{hasChoices:false,finishReason:null,toolCallCount:0}}
  ];
  for(const fixture of cases){
    await assert.rejects(()=>requestJSON(config,workshopRequest,{fetch:async()=>Response.json(fixture.value)}),failure=>{
      assert.equal(failure.code,'response');assert.deepEqual(failure.diagnostic,{phase:'empty-content',...fixture.expected,contentType:'application/json',contentLength:0});assert.doesNotMatch(JSON.stringify(failure.diagnostic)+failure.message,new RegExp(privateText));return true;
    });
  }
});

test('SSE native tool calls without text retain counts and finish reason rather than losing the response shape',async()=>{
  const secret='DO_NOT_ECHO_STREAM_TOOL_DETAILS';
  const wire=[
    {choices:[{index:0,delta:{role:'assistant',tool_calls:[{index:0,id:secret,type:'function',function:{name:secret,arguments:'{"'}}]}}]},
    {choices:[{index:0,delta:{tool_calls:[{index:0,function:{arguments:secret}},{index:1,id:'another',function:{name:'another',arguments:'{}'}}]}}]},
    {choices:[{index:0,delta:{},finish_reason:'tool_calls'}]}
  ].map(value=>'data: '+JSON.stringify(value)+'\n\n').join('')+'data: [DONE]\n\n';
  let calls=0;
  await assert.rejects(()=>requestJSON(config,workshopRequest,{onDelta(){assert.fail('there is no visible text');},fetch:async()=>{calls++;return eventStream(wire);}}),failure=>{
    assert.deepEqual(failure.diagnostic,{phase:'empty-content',hasChoices:true,finishReason:'tool_calls',contentType:'text/event-stream',contentLength:0,toolCallCount:2,sseEvents:4,sseLines:8,sseDataLines:4,sseChoiceCount:3,sseEventTypes:[],sseErrorCode:null,sseDone:true,sseReadFailure:false,sseJsonFailure:false,sseUnknownLines:0});assert.doesNotMatch(JSON.stringify(failure.diagnostic)+failure.message,new RegExp(secret));return true;
  });
  assert.equal(calls,1,'native tool calls never start a transport retry');
});

test('malformed wrappers, model JSON and SSE events identify their parse phase without exposing raw bytes',async()=>{
  const secret='DO_NOT_ECHO_MALFORMED_RESPONSE';
  const fixtures=[
    {fetch:async()=>new Response(secret,{headers:{'Content-Type':'text/plain'}}),phase:'json-parse',hasChoices:false,length:secret.length,type:'text/plain'},
    {fetch:async()=>Response.json({choices:[{finish_reason:'stop',message:{content:'{"secret":"'+secret}}]}),phase:'json-parse',hasChoices:true,length:('{"secret":"'+secret).length,type:'application/json'},
    {fetch:async()=>eventStream('data: not-json-'+secret+'\n\n'),phase:'sse-format',hasChoices:false,length:0,type:'text/event-stream'},
    {fetch:async()=>eventStream(event({content:'{"secret":"'+secret})+'data: [DONE]\n\n'),phase:'json-parse',hasChoices:true,length:('{"secret":"'+secret).length,type:'text/event-stream'}
  ];
  for(const fixture of fixtures)await assert.rejects(()=>requestJSON(config,workshopRequest,{onDelta(){},fetch:fixture.fetch}),failure=>{
    assert.equal(failure.code,'response');assert.equal(failure.diagnostic.phase,fixture.phase);assert.equal(failure.diagnostic.hasChoices,fixture.hasChoices);assert.equal(failure.diagnostic.contentLength,fixture.length);assert.equal(failure.diagnostic.contentType,fixture.type);assert.doesNotMatch(JSON.stringify(failure.diagnostic)+failure.message,new RegExp(secret));return true;
  });
  await assert.rejects(()=>requestJSON(config,workshopRequest,{fetch:async()=>Response.json({choices:[{finish_reason:secret,message:{content:''}}]})}),failure=>{assert.equal(failure.diagnostic.finishReason,'other');assert.doesNotMatch(JSON.stringify(failure.diagnostic),new RegExp(secret));return true;});
});

test('malformed SSE is diagnosed at its first frame without transport retry or model-format repair',async()=>{
  const secret='PRIVATE_BAD_SSE_PAYLOAD';let calls=0;
  await assert.rejects(()=>requestJSON(config,workshopRequest,{onDelta(){assert.fail('malformed SSE has no reply text');},fetch:async()=>{calls++;return eventStream('data: '+secret+'\n\n');}}),failure=>{
    assert.equal(failure.code,'response');assert.equal(failure.diagnostic.phase,'sse-format');assert.equal(failure.diagnostic.sseEvents,1);assert.equal(failure.diagnostic.sseDataLines,1);assert.equal(failure.diagnostic.sseJsonFailure,true);assert.equal(failure.diagnostic.sseReadFailure,false);assert.equal(failure.diagnostic.hasChoices,false);assert.equal(failure.formatRepairAttempted,undefined);assert.doesNotMatch(JSON.stringify(failure.diagnostic)+failure.message,new RegExp(secret));return true;
  });assert.equal(calls,1);
});

test('named SSE errors expose only normalized event types and error codes',async()=>{
  const secret='PRIVATE_PROVIDER_ERROR';
  const fixtures=[
    {wire:'event: error\ndata: '+JSON.stringify({error:{code:'overloaded',message:secret}})+'\n\n',type:'error',code:'overloaded'},
    {wire:'data: '+JSON.stringify({type:'error',error:{type:'overloaded_error',message:secret}})+'\n\n',type:'error',code:'overloaded_error'},
    {wire:'data: '+JSON.stringify({type:'response.failed',response:{error:{code:'server_error',message:secret}}})+'\n\n',type:'response.failed',code:'server_error'},
    {wire:'event: '+secret+'\ndata: '+JSON.stringify({error:{code:secret,message:secret}})+'\n\n',type:'other',code:'other'}
  ];
  for(const fixture of fixtures){let calls=0;
    await assert.rejects(()=>requestJSON(config,workshopRequest,{onDelta(){},fetch:async()=>{calls++;return eventStream(fixture.wire);}}),failure=>{
      assert.equal(failure.code,'provider');assert.equal(failure.diagnostic.phase,'sse-format');assert.deepEqual(failure.diagnostic.sseEventTypes,[fixture.type]);assert.equal(failure.diagnostic.sseErrorCode,fixture.code);assert.equal(failure.diagnostic.sseEvents,1);assert.equal(failure.diagnostic.sseJsonFailure,false);assert.doesNotMatch(JSON.stringify(failure.diagnostic)+failure.message,new RegExp(secret));return true;
    });assert.equal(calls,1);
  }
});

test('SSE protocol mismatches identify their shape without guessing another provider format',async()=>{
  const secret='PRIVATE_UNSUPPORTED_PROTOCOL';
  const fixtures=[
    {wire:'event: response.created\ndata: '+JSON.stringify({type:'response.created',response:{output:secret}})+'\n\n',types:['response.created'],events:1,unknown:0},
    {wire:'event: message_start\ndata: '+JSON.stringify({type:'message_start',message:{content:secret}})+'\n\n',types:['message_start'],events:1,unknown:0},
    {wire:'data: '+JSON.stringify({type:secret,payload:secret})+'\n\n',types:['other'],events:1,unknown:0},
    {wire:JSON.stringify({choices:[{message:{content:secret}}]}),types:[],events:0,unknown:1},
    {wire:'data: '+JSON.stringify({output:secret})+'\n\n',types:[],events:1,unknown:0}
  ];
  for(const fixture of fixtures){let calls=0;
    await assert.rejects(()=>requestJSON(config,workshopRequest,{onDelta(){},fetch:async()=>{calls++;return eventStream(fixture.wire);}}),failure=>{
      assert.equal(failure.code,'response');assert.equal(failure.diagnostic.phase,'sse-format');assert.equal(failure.diagnostic.hasChoices,false);assert.deepEqual(failure.diagnostic.sseEventTypes,fixture.types);assert.equal(failure.diagnostic.sseEvents,fixture.events);assert.equal(failure.diagnostic.sseUnknownLines,fixture.unknown);assert.match(failure.message,/接口/);assert.doesNotMatch(JSON.stringify(failure.diagnostic)+failure.message,new RegExp(secret));return true;
    });assert.equal(calls,1,'another wire protocol must not trigger a blind retry');
  }
});

test('genuinely empty SSE gets one identical transport retry without assistant repair messages',async()=>{
  const final={text:'第二次传输正常。',artifacts:[],toolCalls:[]};
  for(const empty of ['',': heartbeat\n\n','data: {"choices":[]}\n\ndata: [DONE]\n\n','event: ping\ndata: {}\n\n']){
    const requests=[];
    const result=await requestJSON(config,workshopRequest,{onDelta(){},fetch:async(_url,init)=>{requests.push(JSON.parse(init.body));return requests.length===1?eventStream(empty):modelReply(final);}});
    assert.deepEqual(result,final);assert.equal(requests.length,2);assert.deepEqual(requests[0],requests[1]);assert.equal(requests[1].messages.length,2);
  }
  let calls=0;
  await assert.rejects(()=>requestJSON(config,workshopRequest,{onDelta(){},fetch:async()=>{calls++;return eventStream('data: {"choices":[]}\n\ndata: [DONE]\n\n');}}),failure=>{
    assert.equal(failure.code,'response');assert.equal(failure.diagnostic.phase,'empty-content');assert.equal(failure.diagnostic.sseEmptyRetried,true);assert.equal(failure.diagnostic.sseChoiceCount,0);assert.equal(failure.diagnostic.sseDone,true);assert.equal(failure.formatRepairAttempted,undefined);assert.match(failure.message,/空事件流/);return true;
  });assert.equal(calls,2,'an empty upstream may retry only once');
});

test('a broken SSE reader retains structural diagnostics and never replays a partially received answer',async()=>{
  for(const partial of ['',event({content:'{"text":"已经收到部分'})]){let calls=0,pulled=false;
    await assert.rejects(()=>requestJSON(config,workshopRequest,{onDelta(){},fetch:async()=>{calls++;return new Response(new ReadableStream({pull(controller){if(!pulled){pulled=true;controller.enqueue(new TextEncoder().encode(partial));}else controller.error(new Error('PRIVATE_READ_FAILURE'));}}),{headers:{'Content-Type':'text/event-stream'}});}}),failure=>{
      assert.equal(failure.code,'response');assert.equal(failure.diagnostic.phase,'sse-format');assert.equal(failure.diagnostic.sseReadFailure,true);assert.equal(failure.diagnostic.sseJsonFailure,false);assert.equal(failure.diagnostic.contentLength>0,Boolean(partial));assert.doesNotMatch(JSON.stringify(failure.diagnostic)+failure.message,/PRIVATE_READ_FAILURE/);return true;
    });assert.equal(calls,1);
  }
});

test('an empty SSE transport retry shares the original total deadline',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});let firstResponse,calls=0,retrySignal;
  const pending=requestJSON(config,workshopRequest,{timeoutMs:90000,idleTimeoutMs:60000,onDelta(){},fetch:async(_url,init)=>{calls++;if(calls===1)return new Promise(resolve=>{firstResponse=resolve;});retrySignal=init.signal;return new Promise(()=>{});}});
  const rejected=assert.rejects(pending,{code:'timeout'});await flush();t.mock.timers.tick(50000);firstResponse(eventStream(''));await flush();assert.equal(calls,2);assert.equal(retrySignal.aborted,false);t.mock.timers.tick(39999);await flush();assert.equal(retrySignal.aborted,false);t.mock.timers.tick(1);await rejected;assert.equal(retrySignal.aborted,true);assert.equal(calls,2);
});

test('OpenAI text content arrays are accepted without converting native function calls into product tools',async()=>{
  const value={text:'文本数组的正常回复。',artifacts:[],toolCalls:[]},json=JSON.stringify(value),half=Math.floor(json.length/2);
  const buffered=await requestJSON(config,workshopRequest,{fetch:async()=>Response.json({choices:[{finish_reason:'stop',message:{content:[{type:'text',text:json.slice(0,half)},{type:'image_url',image_url:{url:'not-used'}},{type:'output_text',text:json.slice(half)}]}}]})});
  assert.deepEqual(buffered,value);
  const streamed=await requestJSON(config,workshopRequest,{onDelta(){},fetch:async()=>eventStream('data: '+JSON.stringify({choices:[{index:0,delta:{content:[{type:'text',text:json}]},finish_reason:'stop'}]})+'\n\ndata: [DONE]\n\n')});
  assert.deepEqual(streamed,value);
  await assert.rejects(()=>requestJSON(config,workshopRequest,{fetch:async()=>Response.json({choices:[{finish_reason:'stop',message:{content:[{type:'image_url',text:'not text'}]}}]})}),failure=>failure.diagnostic.phase==='empty-content');
});

test('a non-JSON final answer is formatted once with the same schema, context and budget without replaying tools',async()=>{
  const requests=[],answer='工具已读取4行，金额合计125.5，未知1。当前只是整理结果，没有新操作。';
  const final={text:'实际读取4行，已知金额125.5，未知1。',nextStep:'',artifacts:[],focus:'',courses:[],toolCalls:[]};
  const options={timeoutMs:180000,idleTimeoutMs:60000,onDelta(){},fetch:async(_url,init)=>{
    const body=JSON.parse(init.body);requests.push(body);
    if(requests.length===1)return eventStream(event({content:answer})+'data: '+JSON.stringify({choices:[{index:0,delta:{},finish_reason:'stop'}]})+'\n\ndata: [DONE]\n\n');
    assert.equal(body.stream,false);assert.equal(body.max_tokens,workshopRequest.maxTokens);assert.deepEqual(body.response_format,requests[0].response_format);assert.deepEqual(body.messages.slice(0,-2),requests[0].messages);assert.deepEqual(body.messages.at(-2),{role:'assistant',content:answer});assert.match(body.messages.at(-1).content,/只修复格式并保留原意、已有事实和实际工具结果/);assert.match(body.messages.at(-1).content,/不要重新规划或提出新工具操作/);return modelReply(final);
  }};
  const result=await requestJSON(config,{...workshopRequest,system:'已有真实工具结果call-1:ok，rows4/total125.5/unknown1。不得重复执行。'},options);
  assert.deepEqual(result,final);assert.equal(requests.length,2);
});

test('format repair accepts a small JSON syntax fix but does not loop or repair length and empty-content failures',async()=>{
  let calls=0;
  const invalid='{"text":"已有真实结果" "toolCalls":[]}';
  assert.deepEqual(await requestJSON(config,workshopRequest,{fetch:async()=>{calls++;return calls===1?completion(invalid):modelReply({text:'已有真实结果',toolCalls:[]});}}),{text:'已有真实结果',toolCalls:[]});assert.equal(calls,2);
  calls=0;
  await assert.rejects(()=>requestJSON(config,workshopRequest,{fetch:async()=>{calls++;return completion('原文DO_NOT_ECHO_PRIVATE_RESPONSE');}}),failure=>{assert.equal(failure.code,'response');assert.equal(failure.formatRepairAttempted,true);assert.match(failure.message,/格式修复未成功/);assert.match(failure.message,/已成功的工具结果/);assert.doesNotMatch(failure.message+JSON.stringify(failure.diagnostic),/DO_NOT_ECHO_PRIVATE_RESPONSE/);return true;});assert.equal(calls,2);
  for(const fixture of [()=>Response.json({choices:[{finish_reason:'length',message:{content:'{"text":"incomplete'}}]}),()=>completion('')]){
    calls=0;await assert.rejects(()=>requestJSON(config,workshopRequest,{fetch:async()=>{calls++;return fixture();}}),failure=>failure.code==='response');assert.equal(calls,1,'length or empty replies must not start format repair');
  }
  for(const repaired of [{text:'缺required数组'},{text:'不允许修复时发起新操作',toolCalls:[{id:'new',name:'python.run',arguments:'{}'}]}]){
    calls=0;await assert.rejects(()=>requestJSON(config,{...workshopRequest,schema:{type:'object',properties:{text:{type:'string'},toolCalls:{type:'array'}},required:['text','toolCalls']}},{fetch:async(_url,init)=>{calls++;if(calls===1)return completion('这是一段自然总结。');const body=JSON.parse(init.body);assert.match(body.messages.at(-1).content,/所有required字段必须齐全/);assert.match(body.messages.at(-1).content,/"required":\["text","toolCalls"\]/);return modelReply(repaired);}}),failure=>failure.code==='response'&&failure.formatRepairAttempted===true);assert.equal(calls,2);
  }
});

test('format repair consumes the original total deadline rather than opening a fresh generation budget',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});let firstResponse,calls=0,repairSignal;
  const pending=requestJSON(config,workshopRequest,{timeoutMs:90000,idleTimeoutMs:60000,fetch:async(_url,init)=>{calls++;if(calls===1)return new Promise(resolve=>{firstResponse=resolve;});repairSignal=init.signal;return new Promise(()=>{});}});
  const rejected=assert.rejects(pending,{code:'timeout'});await flush();t.mock.timers.tick(50000);firstResponse(completion('语义已完整但不是JSON。'));await flush();assert.equal(calls,2);assert.equal(repairSignal.aborted,false);t.mock.timers.tick(39999);await flush();assert.equal(repairSignal.aborted,false);t.mock.timers.tick(1);await rejected;assert.equal(repairSignal.aborted,true);assert.equal(calls,2);
});
