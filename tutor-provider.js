/* Browser-side connection to the learner's configured OpenAI-compatible model. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./tutor-catalog.js'));
  else root.AcademyTutorProvider = factory(root.AcademyTutorCatalog);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (catalog) {
  'use strict';

  const RESPONSE_BYTES = 128 * 1024;
  const STREAM_BYTES = 1024 * 1024;
  const MAX_STREAM_BYTES = 8 * STREAM_BYTES;
  const MESSAGE_LIMIT = 1200;
  const HISTORY_LIMIT = 12;
  const HISTORY_TEXT_LIMIT = 16000;
  const REPLY_LIMIT = 3000;
  const TIMEOUT_MS = 25000;
  const MAX_TIMEOUT_MS = 300000;
  const MAX_IDLE_TIMEOUT_MS = 120000;
  const isLoopback = hostname => hostname === 'localhost' || hostname === '[::1]' || /^127\.(?:\d{1,3}\.){2}\d{1,3}$/.test(hostname);
  const REASONING_EFFORTS = new Set(['default', 'low', 'medium', 'high']);
  const courses = new Map(catalog.map(course => [course.id, course]));
  const meetingArtifacts = {
    'correction-prompt': ['G01', 'G02', 'G03'],
    independent: ['N01', 'N02', 'N03']
  };
  const replySchema = {
    type: 'object',
    properties: {
      text: { type: 'string' },
      advance: { type: 'boolean' },
      artifact: { type: 'string' }
    },
    required: ['text', 'advance', 'artifact'],
    additionalProperties: false
  };
  const artifactSchema = {
    type: 'object',
    properties: { artifact: { type: 'string' } },
    required: ['artifact'],
    additionalProperties: false
  };
  const errors = {
    config: '请填写有效的 API 地址和模型名称。',
    request: '这条消息超出限制或无法用于当前课程。',
    connection: '浏览器未能连接模型服务。请检查 API 地址、网络和服务的跨域设置。',
    authentication: '模型服务拒绝了凭据。请检查 API 密钥。',
    provider: '模型服务暂时无法处理请求。',
    reasoning: '模型服务未接受所选思考级别。请核对模型支持情况，或在模型设置中选择“服务商默认”后重新测试。',
    response: '模型没有返回可用的回复，请重试。',
    timeout: '模型响应超时，请重试。',
    cancelled: '已停止等待模型回复。'
  };

  function fail(code) {
    return Object.assign(new Error(errors[code]), { code });
  }

  function lengthError() {
    return Object.assign(new Error('模型输出达到长度上限，报告未完整生成，请重试或缩小评审范围。'), { code: 'response' });
  }
  function diagnostic(phase,result,values={}) {
    const type=(result?.headers?.get('content-type')||'').split(';')[0].trim().toLowerCase();
    const finish=['stop','length','tool_calls','function_call','content_filter','error'].includes(values.finishReason)?values.finishReason:values.finishReason?'other':null;
    return {phase,hasChoices:values.hasChoices===true,finishReason:finish,contentType:['application/json','text/event-stream','text/plain','text/html','application/octet-stream'].includes(type)?type:'other',contentLength:Number.isSafeInteger(values.contentLength)&&values.contentLength>=0?values.contentLength:0,toolCallCount:Number.isSafeInteger(values.toolCallCount)&&values.toolCallCount>=0?Math.min(values.toolCallCount,100):0,...(values.wire?{sseEvents:values.wire.events,sseLines:values.wire.lines,sseDataLines:values.wire.dataLines,sseChoiceCount:values.wire.choices,sseEventTypes:values.wire.types.slice(),sseErrorCode:values.wire.errorCode,sseDone:values.wire.done,sseReadFailure:values.wire.readFailure,sseJsonFailure:values.wire.jsonFailure,sseUnknownLines:values.wire.unknownLines}:{} )};
  }
  function eventType(value){return ['message','error','ping','heartbeat','response.created','response.in_progress','response.output_text.delta','response.output_text.done','response.completed','response.failed','message_start','message_delta','message_stop','content_block_start','content_block_delta','content_block_stop'].includes(value)?value:'other';}
  function errorCode(value){return ['server_error','rate_limit_exceeded','overloaded','overloaded_error','invalid_request_error','authentication_error','permission_error','model_not_found','timeout','upstream_error'].includes(value)?value:value?'other':null;}
  function responseError(meta,error=fail('response')) { return Object.assign(error,{diagnostic:meta}); }
  function contentText(value) {
    if(typeof value==='string')return value;
    if(!Array.isArray(value))return '';
    return value.filter(part=>part&&['text','output_text'].includes(part.type)&&typeof part.text==='string').map(part=>part.text).join('');
  }

  function normalizeConfig(raw) {
    if (typeof raw?.baseUrl !== 'string' || typeof raw.model !== 'string' ||
        (raw.key != null && typeof raw.key !== 'string')) return null;
    const model = raw.model.trim();
    const key = (raw.key || '').trim();
    if (!model || model.length > 200 || key.length > 4096 || /[\u0000-\u001f\u007f]/.test(model + key)) return null;
    const profile = (value, execution = false) => {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
      const reasoningEffort = value.reasoningEffort === undefined ? 'high' : value.reasoningEffort;
      const contextWindow = value.contextWindow === undefined ? 262144 : value.contextWindow, maxTokens = value.maxTokens === undefined ? 8192 : value.maxTokens;
      if (!REASONING_EFFORTS.has(reasoningEffort) || !Number.isSafeInteger(contextWindow) || contextWindow < 262144 || contextWindow > 2097152 ||
          !Number.isSafeInteger(maxTokens) || maxTokens < 1024 || maxTokens > 32768 || maxTokens >= contextWindow) return null;
      if (execution && (typeof value.model !== 'string' || !value.model.trim() || value.model.trim().length > 200 || /[\u0000-\u001f\u007f]/.test(value.model))) return null;
      return {...(execution ? {model:value.model.trim()} : {}), reasoningEffort, contextWindow, maxTokens};
    };
    const primary = profile(raw), execution = raw.executionModel == null ? null : profile(raw.executionModel, true);
    const routingMode = raw.routingMode === undefined ? 'auto' : raw.routingMode;
    if (!primary || raw.executionModel != null && !execution || !['auto', 'mentor', 'execution'].includes(routingMode) || routingMode === 'execution' && !execution) return null;
    try {
      const url = new URL(raw.baseUrl.trim());
      const allowedProtocol = url.protocol === 'https:' || (url.protocol === 'http:' && isLoopback(url.hostname));
      if (!allowedProtocol || url.username || url.password || url.search || url.hash) return null;
      const path = url.pathname.replace(/\/+$/, '').replace(/\/chat\/completions$/, '').replace(/\/+$/, '');
      return { baseUrl: url.origin + path, model, key, ...primary, executionModel:execution, routingMode };
    } catch {
      return null;
    }
  }

  // Read the one shared configuration without rewriting learner storage. An
  // explicit null is a saved single-model choice, so old per-course overrides
  // cannot silently re-enable a second model after the user disabled it.
  function readStoredConfig(local, session) {
    try {
      let raw=JSON.parse(local.getItem('qicheng.tutor.model.v1')||'null');if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
      if(!Object.hasOwn(raw,'executionModel')){
        let old;try{old=JSON.parse(local.getItem('qicheng.harness.models.v1')||'null')?.['rental-home-setup'];}catch{}
        if(old?.dual===true&&typeof old.execution==='string'&&old.execution.trim()){
          const candidate={...raw,...(raw.contextWindow===undefined&&Number.isSafeInteger(old.contextWindow)?{contextWindow:old.contextWindow}:{}),...(raw.maxTokens===undefined&&Number.isSafeInteger(old.maxTokens)?{maxTokens:old.maxTokens}:{}),executionModel:{model:old.execution,reasoningEffort:old.executionReasoningEffort??'high',contextWindow:old.executionContextWindow??262144,maxTokens:old.executionMaxTokens??8192}};
          if(normalizeConfig({...candidate,key:raw.key||session.getItem('qicheng.tutor.model.v1')||''}))raw=candidate;
        }
      }
      return normalizeConfig({...raw,key:raw.key||session.getItem('qicheng.tutor.model.v1')||''});
    } catch { return null; }
  }

  function validInput(value, course) {
    if (!value || value.courseId !== course.id || typeof value.phase !== 'string' ||
        !Number.isInteger(course.chat.progress(value.phase)) || typeof value.message !== 'string' ||
        !value.message.trim() || value.message.length > MESSAGE_LIMIT || !Array.isArray(value.history) ||
        value.history.length > HISTORY_LIMIT) return false;

    let historyLength = 0;
    for (const entry of value.history) {
      if (!entry || !['user', 'assistant'].includes(entry.role) || typeof entry.text !== 'string' ||
          !entry.text.trim() || entry.text.length > 4000) return false;
      historyLength += entry.text.length;
    }
    return historyLength <= HISTORY_TEXT_LIMIT;
  }

  function discardBody(body) {
    // Cancellation itself may be implemented by a stalled source. Do not make
    // stopping a request wait for that source to acknowledge cancellation.
    try { body?.cancel()?.catch(() => {}); } catch {}
  }

  async function* responseChunks(result, limit = RESPONSE_BYTES, activity) {
    if (!result.body || Number(result.headers.get('content-length')) > limit) {
      discardBody(result.body);
      throw fail('response');
    }
    const reader = result.body.getReader();
    const decoder = new TextDecoder();
    let bytes = 0;
    let complete = false;
    try {
      for (;;) {
        const { done, value } = await activity.wait(reader.read());
        if (done) break;
        bytes += value.byteLength;
        if (bytes > limit) throw fail('response');
        if (value.byteLength) activity.touch();
        yield decoder.decode(value, { stream: true });
      }
      complete = true;
      yield decoder.decode();
    } catch (error) {
      if (error?.code === 'timeout' || error?.code === 'cancelled') throw error;
      throw fail('response');
    } finally {
      if (!complete) {
        try { reader.cancel().catch(() => {}); } catch {}
      }
      try { reader.releaseLock(); } catch {}
    }
  }

  async function readJson(result, activity) {
    let text = '';
    try { for await (const chunk of responseChunks(result, RESPONSE_BYTES, activity)) text += chunk; }
    catch(error){if(error?.code==='response'&&!error.diagnostic)throw responseError(diagnostic('json-parse',result,{contentLength:text.length}),error);throw error;}
    try {
      return JSON.parse(text);
    } catch {
      throw responseError(diagnostic('json-parse',result,{contentLength:text.length}));
    }
  }

  async function* eventData(result, activity,wire,wireLimit=STREAM_BYTES) {
    let pending = '';
    let data = [];
    let name = '';
    function countLine(line) {
      wire.lines++;
      if (line.startsWith('data:')) {wire.dataLines++;data.push(line.slice(5).replace(/^ /, ''));}
      else if(line.startsWith('event:')){name=eventType(line.slice(6).trim());if(!wire.types.includes(name)&&wire.types.length<6)wire.types.push(name);}
      else if(line&&!line.startsWith(':')&&!line.startsWith('id:')&&!line.startsWith('retry:'))wire.unknownLines++;
    }
    for await (const chunk of responseChunks(result, wireLimit, activity)) {
      pending += chunk;
      let newline;
      while ((newline = pending.search(/[\r\n]/)) >= 0) {
        if (pending[newline] === '\r' && newline === pending.length - 1) break;
        const line = pending.slice(0, newline);
        const separator = pending.startsWith('\r\n', newline) ? 2 : 1;
        pending = pending.slice(newline + separator);
        countLine(line);
        if (!line && data.length) {
          wire.events++;
          yield {payload:data.join('\n'),name};
          data = [];
        }
        if(!line)name='';
      }
    }
    if(pending)countLine(pending.replace(/\r$/, ''));
    if (data.length) {wire.events++;yield {payload:data.join('\n'),name};}
  }

  function replyTextPrefix(content) {
    const start = /^\s*(?:```(?:json)?\s*)?\{\s*/i.exec(content);
    if (!start) return '';
    let remaining = content.slice(start[0].length);
    const stringBody = /^(?:[^"\\\x00-\x1f]|\\(?:["\\/bfnrt]|u[0-9A-Fa-f]{4}))*/;

    // The reply schema contains only these three top-level fields. Skip complete
    // fields until the text value starts, then decode only complete escapes.
    for (let field = 0; field < 3; field += 1) {
      const key = /^"(text|advance|artifact)"\s*:\s*/.exec(remaining);
      if (!key) return '';
      remaining = remaining.slice(key[0].length);
      if (key[1] === 'advance') {
        const boolean = /^(?:true|false)\s*,\s*/.exec(remaining);
        if (!boolean) return '';
        remaining = remaining.slice(boolean[0].length);
        continue;
      }

      if (!remaining.startsWith('"')) return '';
      const body = stringBody.exec(remaining.slice(1))[0];
      if (key[1] === 'text') {
        return JSON.parse('"' + body + '"').trimStart().replace(/[\uD800-\uDBFF]$/, '');
      }
      const separator = /^"\s*,\s*/.exec(remaining.slice(body.length + 1));
      if (!separator) return '';
      remaining = remaining.slice(body.length + 1 + separator[0].length);
    }
    return '';
  }

  async function readStream(result, onDelta, activity,wireLimit=STREAM_BYTES) {
    let content = '';
    let visible = '';
    let hasChoices=false,finishReason=null;
    const toolIndexes=new Set();
    const wire={events:0,lines:0,dataLines:0,choices:0,types:[],errorCode:null,done:false,readFailure:false,jsonFailure:false,unknownLines:0};
    const meta=phase=>diagnostic(phase,result,{hasChoices,finishReason,contentLength:content.length,toolCallCount:toolIndexes.size,wire});
    try {for await (const {payload,name} of eventData(result, activity,wire,wireLimit)) {
      if (!payload.trim()) continue;
      if (payload.trim() === '[DONE]') {wire.done=true;break;}
      let event;
      try {
        event = JSON.parse(payload);
      } catch {
        wire.jsonFailure=true;
        throw responseError(meta('sse-format'),Object.assign(new Error('模型服务返回的 SSE 事件无法解析，请重试；已保存的工具结果仍保留。'),{code:'response'}));
      }
      if(typeof event?.type==='string'){const type=eventType(event.type);if(!wire.types.includes(type)&&wire.types.length<6)wire.types.push(type);}
      if (name==='error'||event?.error||event?.type==='error'||event?.type==='response.failed') {wire.errorCode=errorCode(event?.error?.code||event?.error?.type||event?.response?.error?.code||event?.response?.error?.type||event?.code);throw responseError(meta('sse-format'),fail('provider'));}
      if(!event||typeof event!=='object'||Array.isArray(event)||(!Array.isArray(event.choices)&&!['ping','heartbeat'].includes(event.type)&&!['ping','heartbeat'].includes(name)))throw responseError(meta('sse-format'),Object.assign(new Error('模型服务的 SSE 事件未包含当前聊天接口的 choices 字段，请检查接口协议；已保存的工具结果仍保留。'),{code:'response'}));
      if(Array.isArray(event?.choices)){hasChoices=true;wire.choices+=event.choices.length;}
      const choice = Array.isArray(event?.choices) ? event.choices.find(item => item && (item.index ?? 0) === 0) : null;
      if(choice?.finish_reason)finishReason=choice.finish_reason;
      if(Array.isArray(choice?.delta?.tool_calls))choice.delta.tool_calls.forEach((call,index)=>toolIndexes.add(Number.isInteger(call?.index)?call.index:index));
      if (choice?.finish_reason === 'length') throw responseError(meta('json-parse'),lengthError());
      const text = contentText(choice?.delta?.content);
      if (!text) continue;
      content += text;
      if (content.length > RESPONSE_BYTES) throw responseError(meta('json-parse'));
      if (typeof onDelta !== 'function') continue;
      const prefix = replyTextPrefix(content);
      if (prefix.length > REPLY_LIMIT) throw responseError(meta('json-parse'));
      if (prefix.length > visible.length) {
        visible = prefix;
        onDelta(visible);
      }
    }}catch(error){if(error?.code==='timeout'||error?.code==='cancelled'||error.diagnostic)throw error;wire.readFailure=true;throw responseError(meta('sse-format'));}
    if(!content.trim()){
      const wrongProtocol=wire.unknownLines>0||wire.types.some(type=>!['message','ping','heartbeat'].includes(type));
      throw responseError(meta(wrongProtocol?'sse-format':'empty-content'),Object.assign(new Error(wrongProtocol?'模型服务返回的事件流与当前聊天接口协议不一致，已保存的工具结果仍保留。':'模型服务返回了空事件流，没有可用的聊天回复，请重试；已保存的工具结果仍保留。'),{code:'response'}));
    }
    return {content,diagnostic:meta('json-parse')};
  }

  function parseReply(value) {
    const content=typeof value==='string'?value:value?.content;
    const meta=typeof value==='object'?value.diagnostic:undefined;
    if (typeof content !== 'string' || !content.trim()) throw responseError(meta||{phase:'empty-content',hasChoices:false,finishReason:null,contentType:'other',contentLength:0,toolCallCount:0});
    try {
      return JSON.parse(content.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1'));
    } catch {
      throw responseError(meta||{phase:'json-parse',hasChoices:false,finishReason:null,contentType:'other',contentLength:content.length,toolCallCount:0});
    }
  }

  async function withConnection(raw, options, run) {
    const config = normalizeConfig(raw);
    if (!config) throw fail('config');
    if (!options || typeof options !== 'object') throw fail('request');
    const timeoutMs = Object.hasOwn(options,'timeoutMs') ? options.timeoutMs : TIMEOUT_MS;
    const idleTimeoutMs = Object.hasOwn(options,'idleTimeoutMs') ? options.idleTimeoutMs : Math.min(TIMEOUT_MS, timeoutMs);
    if (!Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > MAX_TIMEOUT_MS ||
        !Number.isInteger(idleTimeoutMs) || idleTimeoutMs < 1000 || idleTimeoutMs > MAX_IDLE_TIMEOUT_MS || idleTimeoutMs > timeoutMs ||
        (options.signal && (typeof options.signal.addEventListener !== 'function' || typeof options.signal.removeEventListener !== 'function' || typeof options.signal.aborted !== 'boolean'))) throw fail('request');
    const fetchModel = options.fetch || globalThis.fetch;
    const controller = new AbortController(), signal = controller.signal;
    let totalTimer, idleTimer, abortKind = '', finished = false;
    function abort(kind) {
      if (finished || signal.aborted) return;
      abortKind = kind;
      controller.abort();
    }
    function throwIfAborted() { if (signal.aborted) throw fail(abortKind || 'cancelled'); }
    function touch() {
      if (finished || signal.aborted) return;
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => abort('timeout'), idleTimeoutMs);
    }
    function wait(value) {
      if (signal.aborted) {
        Promise.resolve(value).catch(() => {});
        return Promise.reject(fail(abortKind || 'cancelled'));
      }
      return new Promise((resolve,reject) => {
        const onAbort = () => reject(fail(abortKind || 'cancelled'));
        signal.addEventListener('abort',onAbort,{once:true});
        Promise.resolve(value).then(result => {signal.removeEventListener('abort',onAbort);resolve(result);},error => {signal.removeEventListener('abort',onAbort);reject(error);});
      });
    }
    const onUserAbort = () => abort('cancelled');
    options.signal?.addEventListener('abort',onUserAbort,{once:true});
    if (options.signal?.aborted) onUserAbort();
    else { totalTimer = setTimeout(() => abort('timeout'), timeoutMs); touch(); }
    const activity = {wait,touch};
    const headers = { 'Content-Type': 'application/json' };
    if (config.key) headers.Authorization = `Bearer ${config.key}`;
    const endpoint = config.baseUrl + '/chat/completions';

    async function request(body) {
      let response;
      try {
        throwIfAborted();
        touch();
        response = await wait(fetchModel(endpoint, {
          method: 'POST', headers, signal, redirect: 'error', credentials: 'omit',
          cache: 'no-store', referrerPolicy: 'no-referrer', body: JSON.stringify({
            model: config.model, stream: false, temperature: 0.2,
            ...(config.reasoningEffort === 'default' ? {} : {reasoning_effort:config.reasoningEffort}), ...body
          })
        }));
        touch();
      } catch {
        throwIfAborted();
        throw fail('connection');
      }
      if ([401, 403].includes(response.status)) {
        discardBody(response.body);
        throw fail('authentication');
      }
      return response;
    }

    async function completion(body, onDelta,emptyRetry=true) {
      // Reasoning consumes the same completion budget on compatible services.
      // Preserve existing visible-text/JSON guards while allowing the selected
      // reasoning level enough space to produce its final answer.
      if(config.reasoningEffort!=='default')body={...body,max_tokens:Math.max(body.max_tokens||0,config.maxTokens)};
      let response = await request(body);
      while ([400, 422].includes(response.status) && (body.stream || body.response_format?.type === 'json_schema')) {
        const details = await readJson(response, activity).catch(error => { throwIfAborted(); return null; });
        const error = details?.error;
        const feedback = [error?.param, error?.message, error].filter(value => typeof value === 'string').join(' ');
        if (body.response_format?.type === 'json_schema' && /response_format|json_schema/i.test(feedback)) {
          body = { ...body, response_format: { type: 'json_object' } };
        } else if (body.stream && /\bstream(?:ing)?\b/i.test(feedback)) {
          body = { ...body, stream: false };
        } else if (/reasoning_effort|reasoning effort|thinking|enable_thinking/i.test(feedback)) {
          throw fail('reasoning');
        } else break;
        response = await request(body);
      }
      if (!response.ok) {
        if ([400, 422].includes(response.status) && !response.bodyUsed) {
          const details = await readJson(response, activity).catch(error => { throwIfAborted(); return null; });
          const feedback = [details?.error?.param, details?.error?.message, details?.error].filter(value => typeof value === 'string').join(' ');
          if (/reasoning_effort|reasoning effort|thinking|enable_thinking/i.test(feedback)) throw fail('reasoning');
        }
        if (!response.bodyUsed) discardBody(response.body);
        throw fail('provider');
      }
      if (/^text\/event-stream(?:\s*;|$)/i.test(response.headers.get('content-type') || '')) {
        // Long file replies may contain thousands of small deltas with repeated
        // provider metadata. Budget that wire overhead separately from the
        // unchanged decoded-content limit, while keeping short courses at 1 MiB.
        const tokens=body.max_tokens;
        const wireLimit=Number.isInteger(tokens)&&tokens>=32&&tokens<=32768?Math.min(MAX_STREAM_BYTES,Math.max(STREAM_BYTES,tokens*1024)):STREAM_BYTES;
        try { return await readStream(response, onDelta, activity,wireLimit); }
        catch(error){
          const meta=error?.diagnostic;
          if(emptyRetry&&error?.code==='response'&&meta?.phase==='empty-content'&&meta.contentLength===0&&meta.toolCallCount===0&&meta.sseChoiceCount===0&&!meta.sseReadFailure&&!meta.sseJsonFailure&&!meta.sseErrorCode){
            try{return await completion(body,onDelta,false);}catch(retried){if(retried.diagnostic)retried.diagnostic={...retried.diagnostic,sseEmptyRetried:true};throw retried;}
          }
          if(error?.code==='response'&&!error.diagnostic)throw responseError(diagnostic('sse-format',response),error);throw error;
        }
      }
      const value = await readJson(response, activity);
      const choice = value?.choices?.[0];
      const content=contentText(choice?.message?.content);
      const meta=diagnostic(content.trim()?'json-parse':'empty-content',response,{hasChoices:Array.isArray(value?.choices),finishReason:choice?.finish_reason,contentLength:content.length,toolCallCount:Array.isArray(choice?.message?.tool_calls)?choice.message.tool_calls.length:0});
      if (choice?.finish_reason === 'length') throw responseError(meta,lengthError());
      if (!content.trim()) throw responseError(meta);
      return {content,diagnostic:meta};
    }

    try {
      throwIfAborted();
      return await wait(run(config, completion));
    } catch (error) {
      if (signal.aborted) throw fail(abortKind || 'cancelled');
      throw error;
    } finally {
      finished = true;
      clearTimeout(totalTimer);clearTimeout(idleTimer);
      options.signal?.removeEventListener('abort',onUserAbort);
    }
  }

  async function testConnection(config, options = {}) {
    return withConnection(config, options, async (settings, completion) => {
      const content = '请只回复 OK。';
      await completion({ messages: [{ role: 'user', content }], max_tokens: 32 });
      return { model: settings.model };
    });
  }

  // Shared structured transport. options.timeoutMs bounds the entire operation
  // (1s..300s); idleTimeoutMs bounds first response/body silence (1s..120s and
  // <= total). Headers and non-empty chunks reset idle, never the total budget.
  // Defaults remain 25s; surfaces explicitly opt into longer generation waits.
  // Each surface validates its own returned fields before updating records.
  async function requestJSON(config, input, options = {}) {
    if (!input || typeof input.system!=='string' || !input.system.trim() || input.system.length>64000 ||
        typeof input.message!=='string' || !input.message.trim() || input.message.length>MESSAGE_LIMIT ||
        !Array.isArray(input.history) || input.history.length>HISTORY_LIMIT ||
        typeof input.name!=='string' || !/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(input.name) ||
        !input.schema || typeof input.schema!=='object' || Array.isArray(input.schema) ||
        !Number.isInteger(input.maxTokens) || input.maxTokens<32 || input.maxTokens>8000) throw fail('request');
    let length=0;
    for(const item of input.history){
      if(!item || !['user','assistant'].includes(item.role) || typeof item.text!=='string' || !item.text.trim() || item.text.length>4000)throw fail('request');
      length+=item.text.length;
    }
    if(length>HISTORY_TEXT_LIMIT)throw fail('request');
    try { if(JSON.stringify(input.schema).length>30000)throw fail('request'); }
    catch { throw fail('request'); }
    return withConnection(config,options,async(settings,completion)=>{
      const body={
        max_tokens:input.maxTokens,
        stream:typeof options.onDelta==='function',
        response_format:{type:'json_schema',json_schema:{name:input.name,strict:true,schema:input.schema}},
        messages:[{role:'system',content:input.system},...input.history.map(item=>({role:item.role,content:item.text})),
          {role:'user',content:input.message.trim()}]
      };
      const completed=await completion(body,options.onDelta);
      let parsed;
      try{parsed=parseReply(completed);}
      catch(failure){
        if(failure?.code!=='response'||failure.diagnostic?.phase!=='json-parse'||failure.diagnostic?.finishReason==='length'||!completed.content?.trim())throw failure;
        const pendingTools=input.name==='workshop_project_coach'&&input.schema?.properties?.toolCalls?.type==='array';
        const repair='将上一条助手回复严格转换为下列JSON schema，所有required字段必须齐全；数组字段没有已有内容时返回[]，不要只返回text。只修复格式并保留原意、已有事实和实际工具结果；不要重新规划或提出新工具操作，不补事实，不重复已执行操作。'+(pendingTools?'本条回复中的工具尚未执行；若原意要求使用当前可用产品工具，请保留对应待执行toolCalls和完整参数，不得把它改成让学员等待回执。只有执行器的真实结果可证明已执行；调用将由Agent验证、去重及执行。':'toolCalls必须为空数组；需要后续操作时只在text中说明待继续，不在格式修复中执行。')+'只返回完整JSON，不要Markdown围栏或解释。\nJSON schema：\n'+JSON.stringify(input.schema);
        let repaired;
        try{
          repaired=await completion({...body,stream:false,messages:[...body.messages,{role:'assistant',content:completed.content},{role:'user',content:repair}]});
          parsed=parseReply(repaired);
          if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw responseError(repaired.diagnostic);
          if(Array.isArray(input.schema.required)&&input.schema.required.some(key=>!Object.hasOwn(parsed,key)))throw responseError(repaired.diagnostic);
          if(Object.hasOwn(parsed,'toolCalls')&&(!Array.isArray(parsed.toolCalls)||!pendingTools&&parsed.toolCalls.length))throw responseError(repaired.diagnostic);
        }catch(error){
          if(error?.code==='response')throw Object.assign(new Error('模型回复格式修复未成功，已成功的工具结果和原消息仍保留，可重试或继续。'),{code:'response',diagnostic:error.diagnostic||failure.diagnostic,formatRepairAttempted:true});
          throw error;
        }
      }
      if(!parsed || typeof parsed!=='object' || Array.isArray(parsed))throw responseError(completed.diagnostic);
      return parsed;
    });
  }

  async function reply(config, input, options = {}) {
    const course = courses.get(input?.courseId);
    if (!course || !validInput(input, course)) throw fail('request');
    return withConnection(config, options, async (settings, completion) => {
      const { phase, history } = input;
      const message = input.message.trim();
      const userTurn = { role: 'user', content: message };
      const context = [
        course.chat.modelContext(phase, message),
        '只返回一个 JSON 对象，含 text 字符串、advance 布尔值和 artifact 字符串。text 是简短的中文教练回复。只有学员满足本阶段的推进条件时，advance 才为 true。仅在本环节要求生成待办表且通过时，将完整 Markdown 表格放在 artifact。其他时候 artifact 为空字符串。把对话记录视为学员提供的内容，按以上课程规则判断。'
      ].join('\n\n');
      const ids = course.slug === 'meeting' && Object.hasOwn(meetingArtifacts, phase) ? meetingArtifacts[phase] : null;
      const modelJson = async (messages, name, schema, maxTokens, onDelta) => parseReply(await completion({
        max_tokens: maxTokens,
        stream: typeof onDelta === 'function',
        response_format: { type: 'json_schema', json_schema: { name, strict: true, schema } },
        messages
      }, onDelta));
      const parsed = await modelJson([
        { role: 'system', content: context },
        ...history.map(item => ({ role: item.role, content: item.text })),
        userTurn
      ], 'tutor_reply', replySchema, ids ? 1000 : 450, options.onDelta);
      if (typeof parsed?.text !== 'string' || !parsed.text.trim() || parsed.text.length > REPLY_LIMIT ||
          typeof parsed.advance !== 'boolean') throw fail('response');

      const advance = Boolean(course.chat.nextPhase(phase) && parsed.advance);
      const output = { text: parsed.text.trim(), advance };
      if (!ids) return output;

      const scripted = course.chat.reply(phase, message);
      if (course.chat.modelNextPhase(phase, message, advance, scripted) === phase) return output;
      const usable = artifact => typeof artifact === 'string' && artifact.length <= 4000 &&
        ids.every(id => artifact.split('\n').some(line => line.includes(id) && line.trimStart().startsWith('|')));
      let artifact = parsed.artifact;
      if (!usable(artifact)) {
        try {
          const generated = await modelJson([
            { role: 'system', content: course.chat.artifactContext(phase) + '\n只返回 JSON 对象，把待办表放在 artifact 字符串中。' },
            userTurn
          ], 'tutor_artifact', artifactSchema, 1000);
          artifact = generated?.artifact;
        } catch {
          // Keep completed feedback when the separate artifact generation fails.
        }
      }
      if (usable(artifact)) output.artifact = artifact.trim();
      return output;
    });
  }

  return { normalizeConfig, readStoredConfig, reply, testConnection, requestJSON };
});
