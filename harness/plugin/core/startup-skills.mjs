/* Original OPC assets are separately licensed CC BY-NC-SA-4.0. Load them only
 * for the Academy startup session, through the official scoped skill service. */
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {checkedPath,sha256} from './safe-files.mjs';

export const STARTUP_SKILL_COMMIT='b3d0503a52298a2fbe4751231f3119d6a015eab5';
export const STARTUP_SKILL_PROVIDER='qicheng-opc-original';
export const STARTUP_SKILL_NAMES=Object.freeze(['opc-asset-ops','opc-business-model-design','opc-conversion-loop','opc-dashboard-review','opc-mvp-designer','opc-niche-positioning','opc-orchestrator','opc-resource-audit','opc-value-proposition']);
const DEFAULT_ROOT=fileURLToPath(new URL('../skills/opc-methodology/',import.meta.url));
const MAX_ASSET_BYTES=64*1024,MAX_MANIFEST_BYTES=128*1024,MAX_BUNDLE_BYTES=256*1024;
const assetPath=value=>typeof value==='string'&&(value==='LICENSE'||/^skills\/opc-[a-z0-9-]+\/(?:SKILL\.md|agents\/openai\.yaml|references\/[a-z0-9-]+\.md)$/.test(value));
const object=value=>value&&typeof value==='object'&&!Array.isArray(value);
const decode=bytes=>new TextDecoder('utf-8',{fatal:true}).decode(bytes);
const freeze=value=>{if(object(value)||Array.isArray(value)){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};

async function readBounded(root,relative,maximum,signal){
  signal?.throwIfAborted();const target=await checkedPath(root,relative),handle=await fs.open(target,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);
  try{
    const before=await handle.stat();if(!before.isFile()||before.size<1||before.size>maximum)throw Error('创业技能资产大小或文件类型无效。');
    const buffer=Buffer.alloc(before.size+1);let length=0;
    while(length<buffer.length){signal?.throwIfAborted();const part=await handle.read(buffer,length,buffer.length-length,length);if(!part.bytesRead)break;length+=part.bytesRead;}
    const after=await handle.stat();if(length!==before.size||after.size!==before.size||after.mtimeMs!==before.mtimeMs||after.ctimeMs!==before.ctimeMs)throw Error('创业技能资产在读取时发生变化。');
    signal?.throwIfAborted();return buffer.subarray(0,length);
  }finally{await handle.close();}
}

function parseEntry(text,catalog){
  const frontmatter=/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
  if(!frontmatter)throw Error('创业技能缺少原版目录信息。');
  const name=/^name:\s*([^\r\n]+)$/m.exec(frontmatter[1])?.[1].trim(),description=/^description:\s*([^\r\n]+)$/m.exec(frontmatter[1])?.[1].trim();
  if(name!==catalog.name||description!==catalog.description)throw Error('创业技能正文与原版目录不一致。');
  const content=text.slice(frontmatter[0].length);if(!content.trim())throw Error('创业技能正文为空。');return content;
}

/** Verify every bundled original byte before making this catalog available.
 * The returned reader rechecks the actual file on each native skill/reference load. */
export async function loadStartupSkillBundle({directory=DEFAULT_ROOT,signal}={}){
  if(typeof directory!=='string'||!path.isAbsolute(directory))throw Error('创业技能目录必须是插件内的绝对路径。');
  const root=await fs.realpath(directory),manifest=JSON.parse(decode(await readBounded(root,'upstream-manifest.json',MAX_MANIFEST_BYTES,signal)));
  if(!object(manifest)||manifest.schemaVersion!==1||manifest.upstream?.repository!=='https://github.com/easychen/opc-methodology'||manifest.upstream?.commit!==STARTUP_SKILL_COMMIT||manifest.upstream?.license!=='CC-BY-NC-SA-4.0'||manifest.upstream?.licensePath!=='LICENSE'||manifest.distribution?.originalFilesUnmodified!==true||!Array.isArray(manifest.files)||manifest.files.length!==41||!Array.isArray(manifest.catalog)||manifest.catalog.length!==STARTUP_SKILL_NAMES.length)throw Error('创业技能的固定上游版本或许可清单无效。');
  const records=new Map();let total=0;
  for(const item of manifest.files){
    if(!object(item)||!assetPath(item.path)||records.has(item.path)||!Number.isSafeInteger(item.bytes)||item.bytes<1||item.bytes>MAX_ASSET_BYTES||!/^[a-f0-9]{64}$/.test(item.sha256||''))throw Error('创业技能文件清单无效。');
    const bytes=await readBounded(root,item.path,MAX_ASSET_BYTES,signal);if(bytes.length!==item.bytes||sha256(bytes)!==item.sha256||(total+=bytes.length)>MAX_BUNDLE_BYTES)throw Error('创业技能资产校验失败，请更新或重新安装学院插件。');decode(bytes);records.set(item.path,freeze({...item}));
  }
  if(!records.has('LICENSE')||total!==manifest.distribution.upstreamBytes)throw Error('创业技能许可或总字节数与清单不一致。');
  const catalog=new Map();
  for(const item of manifest.catalog){
    if(!object(item)||!STARTUP_SKILL_NAMES.includes(item.name)||catalog.has(item.name)||item.path!=='skills/'+item.name+'/SKILL.md'||item.resourceDirectory!=='skills/'+item.name||typeof item.description!=='string'||!item.description.trim()||item.description.length>2000||!records.has(item.path)||item.originalInstructionsUnmodified!==true)throw Error('创业技能目录含无效名称或资源路径。');
    const entry=freeze({name:item.name,description:item.description,path:item.path,resourceDirectory:item.resourceDirectory});parseEntry(decode(await readBounded(root,item.path,MAX_ASSET_BYTES,signal)),entry);catalog.set(item.name,entry);
  }
  async function asset(relative,options={}){
    const expected=records.get(relative);if(!expected)throw Error('只能读取已校验清单中的原版技能文件。');
    const bytes=await readBounded(root,relative,MAX_ASSET_BYTES,options.signal);if(bytes.length!==expected.bytes||sha256(bytes)!==expected.sha256)throw Error('创业技能资产校验失败，原文件已变化，请重新安装。');
    return {text:decode(bytes),path:relative,sha256:expected.sha256,bytes:bytes.length};
  }
  async function readSkill(name,options={}){
    const entry=catalog.get(name);if(!entry)throw Error('本次创业实战没有这个原版技能。');const value=await asset(entry.path,options),content=parseEntry(value.text,entry);
    return {...value,content,instructionSha256:sha256(Buffer.from(content)),name,resourceDirectory:path.join(root,entry.resourceDirectory)};
  }
  async function readReference(name,relative,options={}){
    const entry=catalog.get(name);if(!entry||typeof relative!=='string'||!/^references\/[a-z0-9-]+\.md$/.test(relative))throw Error('请选择本技能references目录内已收录的参考文件。');
    const value=await asset(entry.resourceDirectory+'/'+relative,options);return {name,path:relative,sha256:value.sha256,bytes:value.bytes,content:value.text,upstreamCommit:STARTUP_SKILL_COMMIT};
  }
  return Object.freeze({directory:root,catalog:freeze([...catalog.values()]),upstream:freeze({...manifest.upstream}),readSkill,readReference});
}

/** Mount both provider and native loader on the calling Agent context, never
 * on the global preset or user skill folders. The Host owns catalog rendering. */
export async function registerStartupSkills(context,{bundle,applySkillTool,assertAuthorized=()=>{},onRead=()=>{}}={}){
  const skills=context.get('skills');if(!skills||typeof skills.registerProvider!=='function'||typeof context.plugin!=='function'||!bundle||typeof applySkillTool!=='function')throw Error('当前客户端缺少原生技能加载能力，请更新学院插件后重试。');
  const candidates=bundle.catalog.map(entry=>freeze({name:entry.name,description:entry.description,provider:STARTUP_SKILL_PROVIDER,source:'bundled',rank:600,locator:entry.name,path:path.join(bundle.directory,entry.path),resourceBase:{kind:'directory',path:path.join(bundle.directory,entry.resourceDirectory)},invocation:{modelInvocable:true,userInvocable:true}}));
  const byName=new Map(candidates.map(item=>[item.name,item]));
  const dispose=skills.registerProvider(control=>({
    name:STARTUP_SKILL_PROVIDER,
    async list(options={}){control.signal.throwIfAborted();options.signal?.throwIfAborted();return candidates.slice();},
    async get(candidate,options={}){
      const expected=byName.get(candidate?.name);if(!expected||candidate.locator!==expected.locator)return undefined;
      control.signal.throwIfAborted();options.signal?.throwIfAborted();assertAuthorized();const signal=options.signal?AbortSignal.any([control.signal,options.signal]):control.signal,value=await bundle.readSkill(expected.name,{signal});assertAuthorized();signal.throwIfAborted();
      await onRead({kind:'skill',name:value.name,path:value.path,sha256:value.sha256,instructionSha256:value.instructionSha256,bytes:value.bytes,upstreamCommit:STARTUP_SKILL_COMMIT});
      const {rank,locator,...summary}=expected;return {...summary,content:value.content};
    }
  }));
  try{
    // The native loader uses injected ctx.skills/ctx.tools. Mount its apply
    // through Cordis so those declarations are honored on this Agent scope.
    await context.plugin({name:'qicheng-opc-native-loader',inject:['agents','tools','skills','workingDirectory'],apply:applySkillTool},{catalogDescriptionMaxLength:320});
    context.tools.register({name:'academy_skill_reference',description:'读取已收录的原版OPC技能参考文件。先用原生skill工具加载技能，再按其相对路径读取references/*.md；返回真实文件SHA256与原文。不联网、不安装、不接受URL或工作区路径。',parameters:{type:'object',properties:{name:{type:'string',enum:STARTUP_SKILL_NAMES.slice()},path:{type:'string'}},required:['name','path'],additionalProperties:false},output:{schema:{type:'object',properties:{name:{type:'string'},path:{type:'string'},sha256:{type:'string'},bytes:{type:'integer'},content:{type:'string'},upstreamCommit:{type:'string'}},required:['name','path','sha256','bytes','content','upstreamCommit'],additionalProperties:false},render:(_args,value)=>[{type:'text',text:JSON.stringify(value,null,2)}]},async execute(args,exec){
      if(!object(args)||Object.keys(args).length!==2||!Object.hasOwn(args,'name')||!Object.hasOwn(args,'path'))throw Error('技能参考参数只能包含name和path。');exec.signal?.throwIfAborted();assertAuthorized(exec);
      const value=await bundle.readReference(args.name,args.path,{signal:exec.signal});assertAuthorized(exec);exec.signal?.throwIfAborted();await onRead({kind:'reference',name:value.name,path:'skills/'+value.name+'/'+value.path,sha256:value.sha256,bytes:value.bytes,upstreamCommit:value.upstreamCommit});return value;
    }});
  }catch(error){dispose();throw error;}
  return Object.freeze({provider:STARTUP_SKILL_PROVIDER,names:freeze([...byName.keys()]),dispose});
}
