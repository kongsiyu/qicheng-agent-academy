/* Per-run model authorizations. No network, persistence, logging or global credentials. */
(function(root,factory){
  const api=factory(root);
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.AcademyHarnessCrypto=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(root){
  'use strict';
  const PROTOCOL='qicheng-harness/1',ALGORITHM='RSA-OAEP-256+A256GCM',MAX_TTL=8*60*60*1000,MAX_PLAINTEXT=32*1024;
  const META_FIELDS=['protocol','runId','courseId','courseVersion','deviceId','grantId','expiresAt','fingerprint'];
  const EXPECTED_FIELDS=['runId','courseId','courseVersion','deviceId','grantId','fingerprint'];
  const safeErrors=new WeakSet();
  const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const errors={unavailable:'此环境尚未提供安全加密能力。',config:'模型连接配置无效，请核对地址、模型和密钥格式。',metadata:'授权身份或有效期格式无效。',expired:'本次模型授权已过期，请重新授权。',ttl:'模型授权有效期不能超过八小时。',key:'设备加密密钥无效，需要 RSA3072 OAEP SHA-256 公钥或私钥。',envelope:'模型授权信封格式无效。',mismatch:'模型授权与当前实战、设备或授权身份不一致。',decrypt:'无法验证或解密本次模型授权。',encrypt:'无法生成本次模型授权。'};
  const own=(value,key)=>Object.prototype.hasOwnProperty.call(value,key);
  function fail(code){const error=Object.assign(new Error(errors[code]),{code:'harness_crypto_'+code});safeErrors.add(error);throw error;}
  async function protect(code,operation){try{return await operation();}catch(error){if(safeErrors.has(error))throw error;fail(code);}}
  function webCrypto(){const value=root.crypto;if(!value?.subtle||typeof value.getRandomValues!=='function'||typeof root.atob!=='function'||typeof root.btoa!=='function')fail('unavailable');return value;}
  function plain(value){if(!value||typeof value!=='object'||Array.isArray(value))return false;const prototype=Object.getPrototypeOf(value);return prototype===null||Object.getPrototypeOf(prototype)===null;}
  function fields(value,allowed,required=allowed,code='metadata'){
    if(!plain(value))fail(code);
    const keys=Reflect.ownKeys(value);if(keys.some(key=>typeof key!=='string'||!allowed.includes(key))||required.some(key=>!own(value,key)))fail(code);
    for(const key of keys){const descriptor=Object.getOwnPropertyDescriptor(value,key);if(descriptor.get||descriptor.set)fail(code);}
  }
  function property(value,key){const descriptor=Object.getOwnPropertyDescriptor(value,key);if(descriptor?.get||descriptor?.set)fail('config');return descriptor?.value;}
  function encode(bytes){
    let binary='';for(let index=0;index<bytes.length;index+=8192)binary+=String.fromCharCode(...bytes.subarray(index,index+8192));
    return root.btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  }
  function decode(value,min,max,code='envelope'){
    if(typeof value!=='string'||value.length<1||value.length>Math.ceil(max*4/3)+2||!/^[A-Za-z0-9_-]+$/.test(value)||value.length%4===1)fail(code);
    let binary;try{binary=root.atob(value.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-value.length%4)%4));}catch{fail(code);}
    if(binary.length<min||binary.length>max)fail(code);
    const bytes=Uint8Array.from(binary,char=>char.charCodeAt(0));if(encode(bytes)!==value)fail(code);return bytes;
  }
  function integer(value,min,max){const data=decode(value,min,max,'key');if(data[0]===0)fail('key');return data;}
  function jwk(raw,isPrivate=false){
    const publicFields=['kty','n','e','alg','ext','key_ops','use','kid'],privateFields=['d','p','q','dp','dq','qi'];
    fields(raw,isPrivate?publicFields.concat(privateFields):publicFields,['kty','n','e',...(isPrivate?privateFields:[])],'key');
    if(raw.kty!=='RSA'||own(raw,'alg')&&raw.alg!=='RSA-OAEP-256'||own(raw,'use')&&raw.use!=='enc'||own(raw,'ext')&&typeof raw.ext!=='boolean'||own(raw,'kid')&&(typeof raw.kid!=='string'||raw.kid.length>200))fail('key');
    const modulus=integer(raw.n,384,384),exponent=integer(raw.e,1,8);
    if(!(modulus[0]&128)||!(modulus.at(-1)&1))fail('key');
    let exponentNumber=0n;for(const byte of exponent)exponentNumber=(exponentNumber<<8n)|BigInt(byte);if(exponentNumber<3n||!(exponentNumber&1n))fail('key');
    if(own(raw,'key_ops')){
      const operations=raw.key_ops,allowed=isPrivate?['decrypt','unwrapKey']:['encrypt','wrapKey'];
      if(!Array.isArray(operations)||!operations.length||operations.length>allowed.length||Object.keys(operations).length!==operations.length)fail('key');
      for(let index=0;index<operations.length;index++){const descriptor=Object.getOwnPropertyDescriptor(operations,index);if(!descriptor||descriptor.get||descriptor.set||!allowed.includes(descriptor.value))fail('key');}
      if(new Set(operations).size!==operations.length)fail('key');
    }
    const clean={kty:'RSA',n:raw.n,e:raw.e,alg:'RSA-OAEP-256',ext:isPrivate?false:true};
    if(isPrivate)for(const name of privateFields){integer(raw[name],1,384);clean[name]=raw[name];}
    return clean;
  }
  async function importRSA(raw,isPrivate=false){
    const key=await webCrypto().subtle.importKey('jwk',jwk(raw,isPrivate),{name:'RSA-OAEP',hash:'SHA-256'},!isPrivate,isPrivate?['decrypt']:['encrypt']);
    if(key.algorithm.modulusLength!==3072||key.algorithm.hash?.name!=='SHA-256')fail('key');return key;
  }
  function identifier(value){return typeof value==='string'&&value.length>0&&value.length<=160&&/^[a-zA-Z0-9][a-zA-Z0-9._:-]*$/.test(value);}
  function normalizeMetadata(raw){
    fields(raw,META_FIELDS);
    if(raw.protocol!==PROTOCOL||typeof raw.runId!=='string'||!UUID.test(raw.runId)||typeof raw.grantId!=='string'||!UUID.test(raw.grantId)||!['courseId','courseVersion','deviceId'].every(key=>identifier(raw[key]))||typeof raw.fingerprint!=='string'||!/^[a-f0-9]{64}$/.test(raw.fingerprint)||typeof raw.expiresAt!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(raw.expiresAt))fail('metadata');
    const expiry=Date.parse(raw.expiresAt),now=Date.now();if(!Number.isFinite(expiry)||new Date(expiry).toISOString()!==raw.expiresAt)fail('metadata');if(expiry<=now)fail('expired');if(expiry-now>MAX_TTL)fail('ttl');
    return Object.fromEntries(META_FIELDS.slice().sort().map(key=>[key,raw[key]]));
  }
  function expectedMetadata(raw,metadata){
    fields(raw,META_FIELDS,EXPECTED_FIELDS);
    for(const key of Reflect.ownKeys(raw))if(typeof raw[key]!=='string'||raw[key]!==metadata[key])fail('mismatch');
  }
  function normalizeConfig(raw,strict=false){
    if(!plain(raw))fail('config');if(strict)fields(raw,['baseUrl','model','key','protocol','contextWindow','maxTokens','vision','reasoningEffort','models','routingMode','executionModel'],['baseUrl','model','key','protocol'],'config');
    const address=property(raw,'baseUrl'),modelValue=property(raw,'model'),keyValue=property(raw,'key'),protocol=property(raw,'protocol');
    if(typeof address!=='string'||address.length>2048||typeof modelValue!=='string'||keyValue!=null&&typeof keyValue!=='string'||protocol!==undefined&&protocol!=='openai-completions')fail('config');
    const model=modelValue.trim(),key=(keyValue||'').trim();
    if(!model||model.length>200||key.length>4096||/[\u0000-\u001f\u007f]/.test(model+key)||/[\u0000-\u001f\u007f?#]/.test(address))fail('config');
    let url;try{url=new URL(address.trim());}catch{fail('config');}
    const loopback=url.hostname==='localhost'||url.hostname==='[::1]'||/^127\.(?:\d{1,3}\.){2}\d{1,3}$/.test(url.hostname);
    if(!(url.protocol==='https:'||url.protocol==='http:'&&loopback)||url.username||url.password||url.search||url.hash)fail('config');
    const path=url.pathname.replace(/\/+$/,'').replace(/\/chat\/completions$/,'').replace(/\/+$/,'');
    const settings={baseUrl:url.origin+path,model,key,protocol:'openai-completions'};
    function profile(value,execution=false){
      if(execution)fields(value,['model','contextWindow','maxTokens','vision','reasoningEffort'],['model'],'config');
      const result={};
      if(execution){const id=property(value,'model');if(typeof id!=='string'||!id.trim()||id.trim().length>200||/[\u0000-\u001f\u007f]/.test(id))fail('config');result.model=id.trim();}
      for(const [name,min,max]of [['contextWindow',262144,2097152],['maxTokens',1024,32768]]){const v=property(value,name);if(v!==undefined){if(!Number.isSafeInteger(v)||v<min||v>max)fail('config');result[name]=v;}}
      const vision=property(value,'vision');if(vision!==undefined){if(typeof vision!=='boolean')fail('config');result.vision=vision;}
      const effort=property(value,'reasoningEffort');if(effort!==undefined){if(!['default','low','medium','high'].includes(effort))fail('config');result.reasoningEffort=effort;}
      if(result.contextWindow!==undefined&&result.maxTokens!==undefined&&result.maxTokens>=result.contextWindow)fail('config');return result;
    }
    Object.assign(settings,profile(raw));const execution=property(raw,'executionModel');if(execution!==undefined)settings.executionModel=profile(execution,true);
    const routingMode=property(raw,'routingMode');if(routingMode!==undefined){if(!['auto','mentor','execution'].includes(routingMode)||routingMode==='execution'&&!settings.executionModel)fail('config');settings.routingMode=routingMode;}
    const models=property(raw,'models');if(models!==undefined){
      if(execution!==undefined||routingMode!==undefined||!Array.isArray(models)||models.length<1||models.length>8||Reflect.ownKeys(models).length!==models.length+1)fail('config');
      const seen=new Set(),profiles=[];
      for(let index=0;index<models.length;index++){const descriptor=Object.getOwnPropertyDescriptor(models,index);if(!descriptor||descriptor.get||descriptor.set)fail('config');const value=profile(descriptor.value,true);if(seen.has(value.model))fail('config');seen.add(value.model);profiles.push({model:value.model,reasoningEffort:value.reasoningEffort??'high',contextWindow:value.contextWindow??262144,maxTokens:value.maxTokens??8192,...(value.vision===undefined?{}:{vision:value.vision})});}
      const primary=profiles.find(value=>value.model===model);if(!primary)fail('config');
      for(const name of ['reasoningEffort','contextWindow','maxTokens','vision']){const top=property(raw,name);if(top!==undefined&&top!==primary[name])fail('config');if(primary[name]!==undefined)settings[name]=primary[name];}
      settings.models=profiles;
    }
    return settings;
  }
  const aad=metadata=>new TextEncoder().encode(JSON.stringify(metadata));
  async function fingerprint(publicKeyJwk){return protect('key',async()=>{
    const crypto=webCrypto(),key=await importRSA(publicKeyJwk),spki=await crypto.subtle.exportKey('spki',key),digest=await crypto.subtle.digest('SHA-256',spki);
    return [...new Uint8Array(digest)].map(byte=>byte.toString(16).padStart(2,'0')).join('');
  });}
  async function generateDeviceKeyPair(){return protect('key',async()=>{
    const crypto=webCrypto(),pair=await crypto.subtle.generateKey({name:'RSA-OAEP',modulusLength:3072,publicExponent:Uint8Array.of(1,0,1),hash:'SHA-256'},true,['encrypt','decrypt']);
    const [publicKeyJwk,privateKeyJwk]=await Promise.all([crypto.subtle.exportKey('jwk',pair.publicKey),crypto.subtle.exportKey('jwk',pair.privateKey)]);
    return {publicKeyJwk,privateKeyJwk,fingerprint:await fingerprint(publicKeyJwk)};
  });}
  async function encryptAuthorization(config,publicKeyJwk,rawMetadata){return protect('encrypt',async()=>{
    const crypto=webCrypto(),metadata=normalizeMetadata(rawMetadata),settings=normalizeConfig(config),deviceFingerprint=await fingerprint(publicKeyJwk);
    if(deviceFingerprint!==metadata.fingerprint)fail('mismatch');
    const recipient=await importRSA(publicKeyJwk),rawKey=crypto.getRandomValues(new Uint8Array(32)),iv=crypto.getRandomValues(new Uint8Array(12)),plaintext=new TextEncoder().encode(JSON.stringify(settings));
    try{
      if(plaintext.byteLength>MAX_PLAINTEXT)fail('config');normalizeMetadata(metadata);
      const aes=await crypto.subtle.importKey('raw',rawKey,{name:'AES-GCM'},false,['encrypt']);
      const [wrappedKey,ciphertext]=await Promise.all([crypto.subtle.encrypt({name:'RSA-OAEP'},recipient,rawKey),crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(metadata),tagLength:128},aes,plaintext)]);
      normalizeMetadata(metadata);
      return {algorithm:ALGORITHM,metadata,iv:encode(iv),wrappedKey:encode(new Uint8Array(wrappedKey)),ciphertext:encode(new Uint8Array(ciphertext))};
    }finally{rawKey.fill(0);plaintext.fill(0);}
  });}
  async function decryptAuthorization(envelope,privateKeyJwk,expected){return protect('decrypt',async()=>{
    fields(envelope,['algorithm','metadata','iv','wrappedKey','ciphertext'],undefined,'envelope');if(envelope.algorithm!==ALGORITHM)fail('envelope');
    const metadata=normalizeMetadata(envelope.metadata);expectedMetadata(expected,metadata);
    const privateJwk=jwk(privateKeyJwk,true),deviceFingerprint=await fingerprint({kty:'RSA',n:privateJwk.n,e:privateJwk.e,alg:'RSA-OAEP-256'});if(deviceFingerprint!==metadata.fingerprint)fail('mismatch');
    const iv=decode(envelope.iv,12,12),wrapped=decode(envelope.wrappedKey,384,384),ciphertext=decode(envelope.ciphertext,17,MAX_PLAINTEXT+16),crypto=webCrypto(),recipient=await importRSA(privateKeyJwk,true);
    let rawKey,plaintext;
    try{
      rawKey=new Uint8Array(await crypto.subtle.decrypt({name:'RSA-OAEP'},recipient,wrapped));if(rawKey.byteLength!==32)fail('envelope');
      const aes=await crypto.subtle.importKey('raw',rawKey,{name:'AES-GCM'},false,['decrypt']);
      plaintext=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:aad(metadata),tagLength:128},aes,ciphertext));
      normalizeMetadata(metadata);
      let decoded;try{decoded=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(plaintext));}catch{fail('decrypt');}
      return normalizeConfig(decoded,true);
    }finally{rawKey?.fill(0);plaintext?.fill(0);}
  });}
  return {generateDeviceKeyPair,fingerprint,encryptAuthorization,decryptAuthorization};
});
