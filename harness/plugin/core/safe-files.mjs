import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import Validation from '../vendor/server/validation.cjs';

const DENIED=new Set(['.git','.dsh','.agents','node_modules','.env','credentials','sessions','session-state','device.json']);
export const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
export function relativePath(value){
  if(typeof value!=='string'||!value||value.length>240||/^[\/]|[\\:\u0000-\u001f\u007f]/.test(value)||value.split('/').some(p=>!p||p==='.'||p==='..'||DENIED.has(p.toLowerCase())||/^\.env(?:\.|$)/i.test(p)))throw Error('文件路径不在允许的项目范围。');
  return value.normalize('NFC');
}
export async function checkedPath(root,relative,{parents=false}={}){
  const clean=relativePath(relative),base=await fs.realpath(root),parts=clean.split('/');let current=base;
  for(let i=0;i<parts.length;i++){
    current=path.join(current,parts[i]);let stat;
    try{stat=await fs.lstat(current);}catch(error){if(error.code!=='ENOENT')throw error;if(parents&&i<parts.length-1){await fs.mkdir(current,{mode:0o700});stat=await fs.lstat(current);}else if(i===parts.length-1)return current;else throw Error('项目目录不存在。');}
    if(stat.isSymbolicLink()||i<parts.length-1&&!stat.isDirectory())throw Error('项目文件不能通过符号链接或特殊目录越界。');
    if(i===parts.length-1&&!stat.isFile())throw Error('只允许项目中的普通文件。');
  }
  return current;
}
export async function putMaterial(root,relative,content,{policy={},secrets=[]}={}){
  const item=typeof relative==='object'?relative:{path:relative,content},checked=Validation.materials([item],policy)[0];
  const bytes=typeof checked.content==='string'?Buffer.from(checked.content):Buffer.from(checked.base64,'base64');
  if(typeof checked.content==='string'&&secrets.some(key=>key&&checked.content.includes(key)))throw Error('输入资料含模型凭据，已阻止写入。');
  const file=await checkedPath(root,'materials/'+relativePath(checked.path),{parents:true});
  const handle=await fs.open(file,'wx',0o600);try{await handle.writeFile(bytes);await handle.sync();}finally{await handle.close();}
}
const MIMES={html:'text/html',css:'text/css',js:'text/javascript',json:'application/json',md:'text/markdown',txt:'text/plain',csv:'text/csv',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif',svg:'image/svg+xml',xml:'application/xml',webmanifest:'application/manifest+json',pdf:'application/pdf',zip:'application/zip',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'};
export async function collectArtifacts(root,declared,policy,secrets=[]){
  if(!Array.isArray(declared)||!declared.length||declared.length>Math.min(policy.maxFiles||32,32))throw Error('请明确声明本次提交的作品文件（最多32个）。');
  const result=[],seen=new Set();let total=0;
  for(const value of declared){
    const relative=relativePath(typeof value==='string'?value:value?.path),segments=relative.split('/');
    if(!policy.allowedRoots?.includes(segments[0])||seen.has(relative.toLowerCase())||segments.some(p=>(policy.blockedSegments||[]).includes(p)))throw Error('作品路径不在课程白名单中。');seen.add(relative.toLowerCase());
    const target=await checkedPath(root,relative),handle=await fs.open(target,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);
    let bytes;try{const stat=await handle.stat();if(!stat.isFile()||stat.size>Math.min(policy.maxFileBytes||8*1024*1024,8*1024*1024))throw Error('作品文件过大或类型不支持。');bytes=await handle.readFile();if(bytes.length!==stat.size)throw Error('作品在读取时变化，请重新提交。');}finally{await handle.close();}
    total+=bytes.length;if(total>Math.min(policy.maxTotalBytes||24*1024*1024,24*1024*1024))throw Error('作品总计超过24MiB。');
    if(secrets.some(secret=>typeof secret==='string'&&secret.length>0&&bytes.includes(Buffer.from(secret))))throw Error('作品包含本次模型凭据，已阻止上传。');
    const extension=segments.at(-1).split('.').at(-1).toLowerCase(),mime=MIMES[extension],extensions=[...(policy.textExtensions||[]),...(policy.imageExtensions||[]),...(policy.binaryExtensions||[])];if(!mime||extensions.length&&!extensions.includes('.'+extension))throw Error('当前课程不支持这种作品文件。');
    if(extension==='pdf'&&(bytes.length<16||bytes.subarray(0,5).toString()!=='%PDF-'))throw Error('PDF字节签名无效，已保留原文件。');
    result.push({path:relative,mime,sha256:sha256(bytes),base64:bytes.toString('base64')});
  }
  return result;
}
