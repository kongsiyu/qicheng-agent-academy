'use strict';

const crypto=require('node:crypto');
const PROTOCOL='qicheng-harness/1';
const LIMITS=Object.freeze({artifactFiles:32,artifactBytes:8*1024*1024,artifactTotalBytes:24*1024*1024,materialFiles:32,materialBytes:128*1024,materialTotalBytes:1024*1024,materialImageFiles:12,materialImageBytes:1024*1024,materialImageTotalBytes:8*1024*1024,materialRequestBytes:12*1024*1024,envelopeBytes:32*1024+16,grantMs:8*60*60*1000});
class HttpError extends Error{constructor(status,code,message){super(message);this.status=status;this.code=code;}}
const fail=(status,code,message)=>{throw new HttpError(status,code,message);};
const own=(value,key)=>Object.prototype.hasOwnProperty.call(value,key);
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
function fields(value,allowed,required=allowed){if(!object(value)||Object.keys(value).some(key=>!allowed.includes(key))||required.some(key=>!own(value,key)))fail(400,'invalid_fields','请求字段不符合协调器协议。');}
function text(value,max,min=0){if(typeof value!=='string'||value.length>max||value.trim().length<min||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value))fail(400,'invalid_text','请求中的文字格式或长度无效。');return value;}
function identifier(value,max=100){if(typeof value!=='string'||value.length<1||value.length>max||!/^[a-zA-Z0-9][a-zA-Z0-9._:-]*$/.test(value))fail(400,'invalid_identifier','请求中的标识无效。');return value;}
function uuid(value){if(typeof value!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value))fail(400,'invalid_identifier','运行及授权编号必须是随机 UUID。');return value.toLowerCase();}
function safePath(value){
  if(typeof value!=='string'||!value||value.length>240||value!==value.normalize('NFC')||/^[\/]|[\\:?#%\u0000-\u001f\u007f]/.test(value)||value.split('/').some(part=>!part||part==='.'||part==='..'||part.startsWith('.')))
    fail(400,'invalid_path','文件路径必须是包内安全相对路径。');
  if(value.split('/').some(part=>/^(?:node_modules|credentials?|secrets?|sessions?|session[-_.]?state|model[-_.]?config|auth(?:entication)?)(?:\.[^/]*)?$/i.test(part))||/\.(?:pem|key|p12|pfx)$/i.test(value))
    fail(400,'private_path','凭据、会话状态或依赖目录不能作为课程文件上传。');
  return value;
}
function hash(value){return crypto.createHash('sha256').update(value).digest('hex');}
function canonical(value){if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';if(object(value))return '{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+canonical(value[key])).join(',')+'}';return JSON.stringify(value);}
function digest(value){return hash(canonical(value));}
function base64url(value,min,max){if(typeof value!=='string'||!value||!/^[A-Za-z0-9_-]+$/.test(value))fail(400,'invalid_envelope','加密信封编码无效。');const bytes=Buffer.from(value,'base64url');if(bytes.length<min||bytes.length>max||bytes.toString('base64url')!==value)fail(400,'invalid_envelope','加密信封字节长度无效。');return bytes;}
function publicKey(value,fingerprint){
  fields(value,['kty','n','e','alg','ext','key_ops'],['kty','n','e']);
  if(value.kty!=='RSA'||value.e!=='AQAB'||own(value,'alg')&&value.alg!=='RSA-OAEP-256'||own(value,'ext')&&typeof value.ext!=='boolean'||own(value,'key_ops')&&(!Array.isArray(value.key_ops)||value.key_ops.some(item=>!['encrypt','wrapKey'].includes(item))||new Set(value.key_ops).size!==value.key_ops.length))fail(400,'invalid_public_key','仅接受 RSA3072 OAEP-SHA256 公钥。');
  base64url(value.n,384,384);if(typeof fingerprint!=='string'||!/^[0-9a-f]{64}$/.test(fingerprint))fail(400,'invalid_fingerprint','设备公钥指纹无效。');
  let key;try{key=crypto.createPublicKey({key:value,format:'jwk'});}catch{fail(400,'invalid_public_key','无法读取设备公钥。');}
  if(key.asymmetricKeyType!=='rsa'||key.asymmetricKeyDetails?.modulusLength!==3072)fail(400,'invalid_public_key','设备必须使用 RSA3072 公钥。');
  const actual=hash(key.export({type:'spki',format:'der'}));if(actual!==fingerprint)fail(400,'fingerprint_mismatch','设备公钥与指纹不一致。');
  return JSON.parse(JSON.stringify(value));
}
function envelope(value,expected,now){
  fields(value,['algorithm','metadata','iv','wrappedKey','ciphertext']);if(value.algorithm!=='RSA-OAEP-256+A256GCM')fail(400,'invalid_envelope','加密算法不符合协议。');
  const metadata=value.metadata;fields(metadata,['protocol','runId','courseId','courseVersion','deviceId','grantId','expiresAt','fingerprint']);
  if(metadata.protocol!==PROTOCOL)fail(400,'invalid_envelope','加密信封协议不匹配。');uuid(metadata.runId);uuid(metadata.grantId);identifier(metadata.courseId);identifier(metadata.courseVersion);identifier(metadata.deviceId);
  if(typeof metadata.fingerprint!=='string'||!/^[0-9a-f]{64}$/.test(metadata.fingerprint))fail(400,'invalid_envelope','加密信封指纹无效。');
  if(typeof metadata.expiresAt!=='string'||!Number.isFinite(Date.parse(metadata.expiresAt))||new Date(metadata.expiresAt).toISOString()!==metadata.expiresAt)fail(400,'invalid_envelope','授权到期时间必须是规范 UTC 时间。');
  const expires=Date.parse(metadata.expiresAt);if(expires<=now||expires>now+LIMITS.grantMs)fail(400,'authorization_expired','授权已过期或超过八小时有效期。');
  for(const [key,item] of Object.entries(expected))if(metadata[key]!==item)fail(400,'envelope_mismatch','授权与当前运行、课程或设备不一致。');
  base64url(value.iv,12,12);base64url(value.wrappedKey,384,384);base64url(value.ciphertext,17,LIMITS.envelopeBytes);
  return JSON.parse(JSON.stringify(value));
}
const IMAGE_FORMATS={'.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.webp':'image/webp'};
function imageSignature(bytes,mime){return mime==='image/jpeg'?bytes.length>=4&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255&&bytes.at(-2)===255&&bytes.at(-1)===217:mime==='image/png'?bytes.length>=24&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))&&bytes.subarray(12,16).toString()==='IHDR':mime==='image/webp'?bytes.length>=16&&bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP'&&bytes.readUInt32LE(4)+8===bytes.length:false;}
function binaryMaterial(item,policy={}){
  fields(item,['path','base64','mime','sha256']);const path=safePath(item.path),extension='.'+path.split('.').at(-1).toLowerCase();
  if(!policy.imageExtensions?.includes(extension)||!policy.imageMimeTypes?.includes(item.mime)||IMAGE_FORMATS[extension]!==item.mime)fail(400,'material_policy','本课程不接受这种图片资料。');
  const limit=Math.min(policy.maxImageBytes||LIMITS.materialImageBytes,LIMITS.materialImageBytes);
  if(typeof item.sha256!=='string'||!/^[a-f0-9]{64}$/.test(item.sha256)||typeof item.base64!=='string'||!item.base64||item.base64.length%4!==0||item.base64.length>4*Math.ceil(limit/3)||!/^[A-Za-z0-9+/]*={0,2}$/.test(item.base64))fail(400,'invalid_materials','图片编码或哈希无效。');
  const bytes=Buffer.from(item.base64,'base64');if(bytes.length>limit||bytes.toString('base64')!==item.base64||hash(bytes)!==item.sha256||!imageSignature(bytes,item.mime))fail(400,'invalid_materials','图片字节、类型或哈希不一致。');return {path,base64:item.base64,mime:item.mime,sha256:item.sha256};
}
function materials(value,policy={}){
  if(!Array.isArray(value)||value.length>LIMITS.materialFiles)fail(400,'invalid_materials','初始资料文件数量超限。');let total=0,imageTotal=0,imageCount=0;const names=new Set();
  return value.map(item=>{
    if(!object(item))fail(400,'invalid_materials','初始资料格式无效。');let result;
    if(own(item,'base64')){result=binaryMaterial(item,policy);if(++imageCount>Math.min(policy.maxImageFiles||LIMITS.materialImageFiles,LIMITS.materialImageFiles)||(imageTotal+=Buffer.from(result.base64,'base64').length)>Math.min(policy.maxImageTotalBytes||LIMITS.materialImageTotalBytes,LIMITS.materialImageTotalBytes))fail(400,'invalid_materials','照片数量或总字节超过课程限制。');}
    else{fields(item,['path','content']);const path=safePath(item.path),content=text(item.content,LIMITS.materialBytes),size=Buffer.byteLength(content),extension='.'+path.split('.').at(-1).toLowerCase();if(size>LIMITS.materialBytes||(total+=size)>LIMITS.materialTotalBytes||policy.textExtensions&&!policy.textExtensions.includes(extension))fail(400,'invalid_materials','初始文字资料过大或类型不支持。');result={path,content};}
    if(names.has(result.path.toLowerCase()))fail(400,'invalid_materials','初始资料路径重复。');names.add(result.path.toLowerCase());return result;
  });
}
function submission(value,policy={},checkpoints=[]){
  fields(value,['leaseToken','submissionId','sessionId','courseVersion','status','summary','checks','artifacts']);identifier(value.submissionId);identifier(value.sessionId,200);identifier(value.courseVersion);text(value.leaseToken,200,1);text(value.summary,6000,1);
  if(value.status!=='awaiting_review'||!Array.isArray(value.checks)||value.checks.length>64||!Array.isArray(value.artifacts)||!value.artifacts.length||value.artifacts.length>LIMITS.artifactFiles)fail(400,'invalid_submission','结果只能提交为待学员检查，并须含实际文件。');
  const checkIds=new Set(),allowedChecks=new Set(checkpoints.map(item=>item.id));const checks=value.checks.map(item=>{fields(item,['id','status','source','detail']);identifier(item.id);if(!['passed','failed','not_run'].includes(item.status)||!['tool','learner','source'].includes(item.source)||checkIds.has(item.id)||allowedChecks.size&&!allowedChecks.has(item.id))fail(400,'invalid_checks','检查记录的课程编号、来源或状态无效。');checkIds.add(item.id);return {...item,detail:text(item.detail,3000)};});
  let total=0;const names=new Set();const artifacts=value.artifacts.map(item=>{
    fields(item,['path','mime','sha256','base64']);const path=safePath(item.path);if(names.has(path.toLowerCase()))fail(400,'invalid_artifacts','结果文件路径重复。');names.add(path.toLowerCase());
    const segments=path.split('/'),extensions=[...(policy.textExtensions||[]),...(policy.imageExtensions||[]),...(policy.binaryExtensions||[])],extension='.'+segments.at(-1).split('.').at(-1).toLowerCase();
    if(Array.isArray(policy.allowedRoots)&&!policy.allowedRoots.includes(segments[0])||Array.isArray(policy.blockedSegments)&&segments.some(segment=>policy.blockedSegments.some(blocked=>segment.toLowerCase()===blocked.toLowerCase()))||extensions.length&&!extensions.includes(extension))fail(400,'artifact_policy','结果文件不在本课程允许归档的目录或类型内。');
    if(typeof item.mime!=='string'||item.mime.length>120||!/^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+(?:;\s*charset=utf-8)?$/i.test(item.mime)||typeof item.sha256!=='string'||!/^[0-9a-f]{64}$/.test(item.sha256)||typeof item.base64!=='string'||item.base64.length%4!==0||item.base64.length>4*Math.ceil(LIMITS.artifactBytes/3)||!/^[A-Za-z0-9+/]*={0,2}$/.test(item.base64))fail(400,'invalid_artifacts','结果文件类型、哈希或编码无效。');
    const bytes=Buffer.from(item.base64,'base64');if(bytes.length>LIMITS.artifactBytes||bytes.toString('base64')!==item.base64||(total+=bytes.length)>LIMITS.artifactTotalBytes)fail(400,'artifact_limit','结果文件超过单文件或总量限制。');
    if(hash(bytes)!==item.sha256)fail(400,'artifact_hash_mismatch','结果文件与声明的 SHA-256 不一致。');if(extension==='.pdf'&&(item.mime!=='application/pdf'||bytes.length<16||bytes.subarray(0,5).toString()!=='%PDF-'))fail(400,'invalid_artifacts','PDF文件类型或字节签名无效。');return {path,mime:item.mime,sha256:item.sha256,bytes};
  });
  return {submissionId:value.submissionId,sessionId:value.sessionId,courseVersion:value.courseVersion,summary:value.summary,checks,artifacts};
}
module.exports={PROTOCOL,LIMITS,HttpError,fail,fields,text,identifier,uuid,safePath,hash,canonical,digest,publicKey,envelope,materials,binaryMaterial,submission};
