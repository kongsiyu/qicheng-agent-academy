const {test,before}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {webcrypto,randomUUID,createHash,createPublicKey,createPrivateKey,publicEncrypt,privateDecrypt,createCipheriv,createDecipheriv,randomBytes,constants}=require('node:crypto');
const Crypto=require('../harness-crypto.js');
const config={baseUrl:' https://api.example.com/v1/chat/completions/ ',model:' fixture-model ',key:' PRIVATE_TEST_API_KEY ',rememberKey:true};
const normalized={baseUrl:'https://api.example.com/v1',model:'fixture-model',key:'PRIVATE_TEST_API_KEY',protocol:'openai-completions'};
let first,second;
before(async()=>{[first,second]=await Promise.all([Crypto.generateDeviceKeyPair(),Crypto.generateDeviceKeyPair()]);});
const metadata=identity=>({protocol:'qicheng-harness/1',runId:randomUUID(),courseId:'personal-site',courseVersion:'pilot-v1',deviceId:'device-fixture-one',grantId:randomUUID(),expiresAt:new Date(Date.now()+60*60*1000).toISOString(),fingerprint:identity.fingerprint});
const canonical=value=>JSON.stringify(Object.fromEntries(Object.keys(value).sort().map(key=>[key,value[key]])));
const clone=value=>JSON.parse(JSON.stringify(value));
const safeFailure=error=>{assert.match(error.code,/^harness_crypto_/);assert.doesNotMatch(error.message+JSON.stringify(error),/PRIVATE_TEST_API_KEY|PRIVATE_THROWN_SECRET|PRIVATE_INPUT_SECRET/);assert.ok(error.message.length<200);return true;};
test('two configured model budgets stay inside the same encrypted run grant, with no second endpoint or key',async()=>{
 const m=metadata(first),input={...config,contextWindow:262144,maxTokens:8192,executionModel:{model:'gpt-6.1-terra',contextWindow:524288,maxTokens:16384,vision:true}};
 const envelope=await Crypto.encryptAuthorization(input,first.publicKeyJwk,m);assert.equal(JSON.stringify(envelope).includes('gpt-6.1-terra'),false);
 assert.deepEqual(await Crypto.decryptAuthorization(envelope,first.privateKeyJwk,m),{...normalized,contextWindow:262144,maxTokens:8192,executionModel:{model:'gpt-6.1-terra',contextWindow:524288,maxTokens:16384,vision:true}});
 for(const patch of [{contextWindow:32768},{contextWindow:262144.5},{maxTokens:999999},{vision:'yes'},{executionModel:{model:'terra',key:'another secret'}},{executionModel:{model:'terra',baseUrl:'https://other.invalid'}},{executionModel:{model:'terra',contextWindow:131072}}])await assert.rejects(Crypto.encryptAuthorization({...input,...patch},first.publicKeyJwk,m),safeFailure);
});

test('independent route thinking and manual selection are encrypted and reject unsupported levels or a missing second model',async()=>{
 const m=metadata(first),input={...config,reasoningEffort:'high',routingMode:'execution',executionModel:{model:'operator',reasoningEffort:'low',contextWindow:262144,maxTokens:8192}};
 const envelope=await Crypto.encryptAuthorization(input,first.publicKeyJwk,m),value=await Crypto.decryptAuthorization(envelope,first.privateKeyJwk,m);
 assert.deepEqual(value,{...normalized,reasoningEffort:'high',routingMode:'execution',executionModel:{model:'operator',contextWindow:262144,maxTokens:8192,reasoningEffort:'low'}});assert.equal(JSON.stringify(envelope).includes('reasoningEffort'),false);assert.equal(JSON.stringify(envelope).includes('operator'),false);
 const providerDefault={...input,reasoningEffort:'default',routingMode:'auto',executionModel:{model:'operator',reasoningEffort:'medium'}};assert.equal((await Crypto.decryptAuthorization(await Crypto.encryptAuthorization(providerDefault,first.publicKeyJwk,m),first.privateKeyJwk,m)).reasoningEffort,'default');
 for(const patch of [{reasoningEffort:'max'},{reasoningEffort:false},{reasoningEffort:' HIGH'},{routingMode:'random'},{routingMode:1},{routingMode:'execution',executionModel:undefined},{executionModel:{model:'operator',reasoningEffort:'off'}},{executionModel:{model:'operator',routingMode:'mentor'}},{executionModel:{model:'operator',key:'PRIVATE_INPUT_SECRET'}}])await assert.rejects(Crypto.encryptAuthorization({...input,...patch},first.publicKeyJwk,m),safeFailure);
});

test('an encrypted one-to-eight model list retains per-model settings and the primary without adding separate credentials',async()=>{
 const m=metadata(first),models=[{model:'fixture-model',reasoningEffort:'high',contextWindow:262144,maxTokens:8192},{model:'second',reasoningEffort:'low',contextWindow:524288,maxTokens:16384,vision:true},{model:'third',reasoningEffort:'default',contextWindow:1048576,maxTokens:12288}],input={...config,models},before=JSON.stringify(input),envelope=await Crypto.encryptAuthorization(input,first.publicKeyJwk,m),value=await Crypto.decryptAuthorization(envelope,first.privateKeyJwk,m);
 assert.deepEqual(value,{...normalized,reasoningEffort:'high',contextWindow:262144,maxTokens:8192,models});assert.equal(JSON.stringify(input),before);for(const token of ['fixture-model','second','third','PRIVATE_TEST_API_KEY'])assert.equal(JSON.stringify(envelope).includes(token),false);
 const eight=Array.from({length:8},(_,index)=>({model:index===0?'fixture-model':'option-'+index})),accepted=await Crypto.decryptAuthorization(await Crypto.encryptAuthorization({...config,models:eight},first.publicKeyJwk,m),first.privateKeyJwk,m);assert.equal(accepted.models.length,8);assert.ok(accepted.models.every(profile=>profile.reasoningEffort==='high'&&profile.contextWindow===262144&&profile.maxTokens===8192));
 for(const list of [[],Array(9).fill(models[0]),[models[0],models[0]],[models[1]],[models[0],{model:'second',key:'PRIVATE_INPUT_SECRET'}],[models[0],{model:'second',baseUrl:'https://other.invalid'}],[models[0],{model:'second',selectedModel:'third'}],[models[0],{model:'second',reasoningEffort:'max'}],[models[0],{model:'second',contextWindow:32768}]])await assert.rejects(Crypto.encryptAuthorization({...config,models:list},first.publicKeyJwk,m),safeFailure);
 for(const patch of [{executionModel:{model:'second'}},{routingMode:'auto'},{reasoningEffort:'low'},{contextWindow:524288}])await assert.rejects(Crypto.encryptAuthorization({...input,...patch},first.publicKeyJwk,m),safeFailure);
 const getter=[models[0],models[1]];Object.defineProperty(getter,1,{get(){throw Error('PRIVATE_THROWN_SECRET');},enumerable:true});await assert.rejects(Crypto.encryptAuthorization({...config,models:getter},first.publicKeyJwk,m),safeFailure);
});

test('real RSA3072/AES256-GCM roundtrip preserves only normalized per-run model settings without mutating callers',async()=>{
  const meta=metadata(first),before=JSON.stringify({config,meta,first}),envelope=await Crypto.encryptAuthorization(config,first.publicKeyJwk,meta);
  assert.equal(envelope.algorithm,'RSA-OAEP-256+A256GCM');assert.deepEqual(Object.keys(envelope.metadata),Object.keys(meta).sort());
  assert.deepEqual(await Crypto.decryptAuthorization(envelope,first.privateKeyJwk,meta),normalized);
  assert.equal(Buffer.from(envelope.iv,'base64url').length,12);assert.equal(Buffer.from(envelope.wrappedKey,'base64url').length,384);
  for(const name of ['iv','wrappedKey','ciphertext'])assert.match(envelope[name],/^[A-Za-z0-9_-]+$/);
  assert.doesNotMatch(JSON.stringify(envelope),/PRIVATE_TEST_API_KEY|fixture-model|api\.example\.com/);
  assert.equal(JSON.stringify({config,meta,first}),before,'caller-owned credentials and key identity remain unchanged');
  const again=await Crypto.encryptAuthorization(config,first.publicKeyJwk,meta);assert.notEqual(again.iv,envelope.iv);assert.notEqual(again.wrappedKey,envelope.wrappedKey);assert.notEqual(again.ciphertext,envelope.ciphertext);
});

test('generated device public keys and SHA256-SPKI fingerprints interoperate with native Node RSA',async()=>{
  const publicKey=createPublicKey({key:first.publicKeyJwk,format:'jwk'}),privateKey=createPrivateKey({key:first.privateKeyJwk,format:'jwk'});
  assert.equal(publicKey.asymmetricKeyType,'rsa');assert.equal(publicKey.asymmetricKeyDetails.modulusLength,3072);assert.equal(privateKey.asymmetricKeyDetails.publicExponent,65537n);
  const expected=createHash('sha256').update(publicKey.export({type:'spki',format:'der'})).digest('hex');assert.equal(first.fingerprint,expected);assert.equal(await Crypto.fingerprint(publicKey.export({format:'jwk'})),expected);
  const meta=metadata(first),envelope=await Crypto.encryptAuthorization(config,publicKey.export({format:'jwk'}),meta);
  const rawKey=privateDecrypt({key:privateKey,padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:'sha256'},Buffer.from(envelope.wrappedKey,'base64url'));
  assert.equal(rawKey.length,32);
  const encrypted=Buffer.from(envelope.ciphertext,'base64url'),decipher=createDecipheriv('aes-256-gcm',rawKey,Buffer.from(envelope.iv,'base64url'));
  decipher.setAAD(Buffer.from(canonical(meta)));decipher.setAuthTag(encrypted.subarray(-16));
  assert.deepEqual(JSON.parse(Buffer.concat([decipher.update(encrypted.subarray(0,-16)),decipher.final()]).toString('utf8')),normalized);
});

test('native RSA-OAEP SHA256 and AES-GCM output decrypts with standard JWK exports and sorted metadata AAD',async()=>{
  const meta=metadata(first),aesKey=randomBytes(32),iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',aesKey,iv);
  cipher.setAAD(Buffer.from(canonical(meta)));const encrypted=Buffer.concat([cipher.update(JSON.stringify(normalized),'utf8'),cipher.final(),cipher.getAuthTag()]);
  const envelope={algorithm:'RSA-OAEP-256+A256GCM',metadata:Object.fromEntries(Object.entries(meta).reverse()),iv:iv.toString('base64url'),wrappedKey:publicEncrypt({key:createPublicKey({key:first.publicKeyJwk,format:'jwk'}),oaepHash:'sha256',padding:constants.RSA_PKCS1_OAEP_PADDING},aesKey).toString('base64url'),ciphertext:encrypted.toString('base64url')};
  const standardPrivate=createPrivateKey({key:first.privateKeyJwk,format:'jwk'}).export({format:'jwk'});
  assert.equal(standardPrivate.alg,undefined);assert.deepEqual(await Crypto.decryptAuthorization(envelope,standardPrivate,meta),normalized);
});

test('a second device cannot decrypt or receive an envelope addressed to the first device',async()=>{
  const meta=metadata(first),envelope=await Crypto.encryptAuthorization(config,first.publicKeyJwk,meta);
  assert.notEqual(first.fingerprint,second.fingerprint);
  await assert.rejects(Crypto.decryptAuthorization(envelope,second.privateKeyJwk,meta),safeFailure);
  await assert.rejects(Crypto.encryptAuthorization(config,second.publicKeyJwk,meta),safeFailure);
  await assert.rejects(Crypto.encryptAuthorization(config,first.publicKeyJwk,{...meta,fingerprint:'0'.repeat(64)}),safeFailure);
});

test('expected run/course/version/device/grant/fingerprint bind every authorization and cannot be omitted',async()=>{
  const meta=metadata(first),envelope=await Crypto.encryptAuthorization(config,first.publicKeyJwk,meta);
  for(const field of ['runId','courseId','courseVersion','deviceId','grantId','fingerprint']){
    const changed={...meta,[field]:field==='fingerprint'?'0'.repeat(64):['runId','grantId'].includes(field)?randomUUID():'other-id'};
    await assert.rejects(Crypto.decryptAuthorization(envelope,first.privateKeyJwk,changed),safeFailure);
    const absent={...meta};delete absent[field];await assert.rejects(Crypto.decryptAuthorization(envelope,first.privateKeyJwk,absent),safeFailure);
  }
  const minimal=Object.fromEntries(['runId','courseId','courseVersion','deviceId','grantId','fingerprint'].map(key=>[key,meta[key]]));
  assert.deepEqual(await Crypto.decryptAuthorization(envelope,first.privateKeyJwk,minimal),normalized);
  await assert.rejects(Crypto.decryptAuthorization(envelope,first.privateKeyJwk,{...meta,sessionId:'other-session'}),safeFailure);
  await assert.rejects(Crypto.decryptAuthorization(envelope,first.privateKeyJwk,{...meta,protocol:'other/1'}),safeFailure);
});

test('metadata remains authenticated even if an attacker changes the expected metadata along with the envelope',async()=>{
  const meta=metadata(first),envelope=await Crypto.encryptAuthorization(config,first.publicKeyJwk,meta);
  for(const patch of [{runId:randomUUID()},{grantId:randomUUID()},{courseId:'another-course'},{courseVersion:'pilot-v2'},{deviceId:'other-device'},{expiresAt:new Date(Date.now()+2*60*60*1000).toISOString()}]){
    const changed={...envelope,metadata:{...meta,...patch}};
    await assert.rejects(Crypto.decryptAuthorization(changed,first.privateKeyJwk,changed.metadata),safeFailure);
  }
  for(const field of ['iv','wrappedKey','ciphertext']){
    const bytes=Buffer.from(envelope[field],'base64url');bytes[0]^=1;
    await assert.rejects(Crypto.decryptAuthorization({...envelope,[field]:bytes.toString('base64url')},first.privateKeyJwk,meta),safeFailure);
  }
});

test('expired, excessive, malformed and unknown metadata authorizations reject before use',async()=>{
  const meta=metadata(first),envelope=await Crypto.encryptAuthorization(config,first.publicKeyJwk,meta);
  for(const patch of [{expiresAt:new Date(Date.now()-1000).toISOString()},{expiresAt:new Date(Date.now()+8*60*60*1000+60000).toISOString()},{expiresAt:Date.now()+1000},{expiresAt:'2026-02-30T00:00:00.000Z'},{protocol:'other/1'},{runId:'not-a-uuid'},{grantId:'not-a-uuid'},{fingerprint:first.fingerprint.toUpperCase()},{extra:'PRIVATE_INPUT_SECRET'}]){
    const changed={...meta,...patch};await assert.rejects(Crypto.encryptAuthorization(config,first.publicKeyJwk,changed),safeFailure);
    await assert.rejects(Crypto.decryptAuthorization({...envelope,metadata:changed},first.privateKeyJwk,changed),safeFailure);
  }
});

test('an authentic envelope expires while idle and cannot be revived by its old encrypted content',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.now()});
  const meta={...metadata(first),expiresAt:new Date(Date.now()+1000).toISOString()},envelope=await Crypto.encryptAuthorization(config,first.publicKeyJwk,meta);
  assert.deepEqual(await Crypto.decryptAuthorization(envelope,first.privateKeyJwk,meta),normalized);
  t.mock.timers.tick(1001);await assert.rejects(Crypto.decryptAuthorization(envelope,first.privateKeyJwk,meta),error=>error.code==='harness_crypto_expired');
});

test('invalid RSA algorithms, weak/modulus sizes, secret public fields and unsafe JWK descriptors are rejected',async()=>{
  for(const key of [{...first.publicKeyJwk,kty:'EC'},{...first.publicKeyJwk,alg:'RSA-OAEP'},{...first.publicKeyJwk,n:Buffer.alloc(256,255).toString('base64url')},{...first.publicKeyJwk,e:'AQAC'},{...first.publicKeyJwk,d:first.privateKeyJwk.d},{...first.publicKeyJwk,key_ops:['sign']},{...first.publicKeyJwk,key_ops:[]},{...first.publicKeyJwk,n:first.publicKeyJwk.n+'='},{...first.publicKeyJwk,unknown:'PRIVATE_INPUT_SECRET'}])await assert.rejects(Crypto.fingerprint(key),safeFailure);
  let invoked=false;const key={...first.publicKeyJwk};Object.defineProperty(key,'n',{get(){invoked=true;throw new Error('PRIVATE_THROWN_SECRET');},enumerable:true});await assert.rejects(Crypto.fingerprint(key),safeFailure);assert.equal(invoked,false);
  await assert.rejects(Crypto.fingerprint(first.privateKeyJwk),safeFailure,'private JWK material is never accepted as a device public key');
});

test('base64url fields and envelope lengths reject padding, noncanonical encodings and oversized ciphertext',async()=>{
  const meta=metadata(first),envelope=await Crypto.encryptAuthorization(config,first.publicKeyJwk,meta);
  for(const patch of [{algorithm:'RSA-OAEP+A256GCM'},{iv:envelope.iv+'='},{wrappedKey:envelope.wrappedKey.replace(/./,'+')},{ciphertext:envelope.ciphertext+'\n'},{iv:'AA'},{wrappedKey:'AA'},{ciphertext:'A'.repeat(50000)},{ciphertext:'A'},{extra:'PRIVATE_INPUT_SECRET'}])await assert.rejects(Crypto.decryptAuthorization({...envelope,...patch},first.privateKeyJwk,meta),safeFailure);
});

test('normalized configs allow HTTPS and localhost HTTP without sending credentials to URL queries or userinfo',async()=>{
  const meta=metadata(first);
  for(const baseUrl of ['http://localhost:8765/v1/','http://127.0.0.1:11434/v1','http://[::1]:11434/v1']){
    const value=await Crypto.decryptAuthorization(await Crypto.encryptAuthorization({baseUrl,model:'local-model',key:null},first.publicKeyJwk,meta),first.privateKeyJwk,meta);
    assert.equal(value.key,'');assert.equal(value.protocol,'openai-completions');
  }
  for(const patch of [{baseUrl:'http://example.org/v1'},{baseUrl:'https://user:PRIVATE_TEST_API_KEY@example.org/v1'},{baseUrl:'https://example.org/v1?key=PRIVATE_TEST_API_KEY'},{baseUrl:'https://example.org/v1?'},{baseUrl:'https://example.org/v1#PRIVATE_INPUT_SECRET'},{model:'x'.repeat(201)},{model:''},{key:'x'.repeat(4097)},{key:'PRIVATE_TEST_API_KEY\nother'},{protocol:'other-model-protocol'}])await assert.rejects(Crypto.encryptAuthorization({...config,...patch},first.publicKeyJwk,meta),safeFailure);
  const longKey='中'.repeat(4096),roundtrip=await Crypto.decryptAuthorization(await Crypto.encryptAuthorization({...config,key:longKey},first.publicKeyJwk,meta),first.privateKeyJwk,meta);assert.equal(roundtrip.key,longKey,'byte bounds account for Unicode credentials');
});

test('the browser UMD and Node24 APIs exchange real envelopes without logs, persistence or network access',async()=>{
  const forbidden=()=>{throw new Error('PRIVATE_THROWN_SECRET');},context={crypto:webcrypto,TextEncoder,TextDecoder,URL,atob,btoa,console:{log:forbidden,warn:forbidden,error:forbidden},fetch:forbidden,localStorage:{getItem:forbidden,setItem:forbidden}};
  vm.runInNewContext(fs.readFileSync(require.resolve('../harness-crypto.js'),'utf8'),context);
  const browser=context.AcademyHarnessCrypto,meta=metadata(first);
  assert.equal(await browser.fingerprint(first.publicKeyJwk),first.fingerprint);
  assert.deepEqual(await Crypto.decryptAuthorization(await browser.encryptAuthorization(config,first.publicKeyJwk,meta),first.privateKeyJwk,meta),normalized);
  assert.deepEqual(JSON.parse(JSON.stringify(await browser.decryptAuthorization(await Crypto.encryptAuthorization(config,first.publicKeyJwk,meta),first.privateKeyJwk,meta))),normalized);
  const malicious=new Proxy({}, {getPrototypeOf(){const error=new Error('PRIVATE_THROWN_SECRET');error.harnessCryptoSafe=true;throw error;}});
  await assert.rejects(Crypto.encryptAuthorization(malicious,first.publicKeyJwk,meta),safeFailure);
});
