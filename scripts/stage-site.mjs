/* Produce the public Pages tree and pin the offline download to its released
 * bytes. No developer runtime, state directory or source-control metadata is
 * included in the website artifact. */
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';

const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const PUBLIC_EXTENSIONS=new Set(['.html','.js','.css','.svg','.webmanifest']);
const MAX_DOWNLOAD=100*1024*1024;
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
const cleanName=value=>typeof value==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]*\.zip$/.test(value)&&!value.includes('..');

export function validateRelease(manifest,source,checksums){
  if(manifest?.schemaVersion!==1||manifest.pluginVersion!=='0.10.0'||manifest.harnessVersion!=='0.2.2-rc.5'||!cleanName(manifest.file)||manifest.file!=='qicheng-harness-academy-'+manifest.pluginVersion+'-dsh-'+manifest.harnessVersion+'-offline.zip'||!/^[a-f0-9]{64}$/.test(manifest.sha256||'')||!Number.isSafeInteger(manifest.size)||manifest.size<1||manifest.size>MAX_DOWNLOAD||!Number.isFinite(Date.parse(manifest.publishedAt))||!Array.isArray(manifest.verifiedPlatforms)||!manifest.verifiedPlatforms.includes('darwin-arm64'))throw Error('Download manifest is invalid or unverified.');
  if(source?.repository!=='kongsiyu/qicheng-agent-academy'||typeof source.releaseTag!=='string'||!/^harness-academy-v[0-9][A-Za-z0-9._-]*$/.test(source.releaseTag))throw Error('Download release source is invalid.');
  const matching=String(checksums).split(/\r?\n/).filter(line=>line===manifest.sha256+'  '+manifest.file);
  if(matching.length!==1)throw Error('Download checksum list differs from its manifest.');
  return 'https://github.com/'+source.repository+'/releases/download/'+source.releaseTag+'/'+manifest.file;
}

async function copyPublicDirectory(from,to){
  await fs.mkdir(to,{recursive:true});
  for(const entry of await fs.readdir(from,{withFileTypes:true})){
    if(entry.name.startsWith('.')||entry.name==='node_modules')continue;
    const source=path.join(from,entry.name),target=path.join(to,entry.name);
    if(entry.isSymbolicLink())throw Error('Public assets must not contain symbolic links.');
    if(entry.isDirectory())await copyPublicDirectory(source,target);
    else if(entry.isFile())await fs.copyFile(source,target);
  }
}

export async function stageSite({root=ROOT,output,artifact,fetchImpl=fetch}={}){
  if(typeof output!=='string'||!path.isAbsolute(output)||path.resolve(output)===path.resolve(root)||path.resolve(output).startsWith(path.resolve(root)+path.sep))throw Error('Provide a separate absolute output directory outside the source repository.');
  await fs.mkdir(output,{recursive:true});
  if((await fs.readdir(output)).length)throw Error('Site output directory must be empty; existing files were preserved.');
  const downloads=path.join(root,'downloads');
  const [manifestText,sourceText,checksums]=await Promise.all(['manifest.json','release-source.json','SHA256SUMS'].map(name=>fs.readFile(path.join(downloads,name),'utf8')));
  const manifest=JSON.parse(manifestText),source=JSON.parse(sourceText),url=validateRelease(manifest,source,checksums);
  let bytes;
  if(artifact)bytes=await fs.readFile(artifact);
  else{
    const response=await fetchImpl(url,{headers:{Accept:'application/octet-stream'},signal:AbortSignal.timeout(180000)});
    if(!response.ok)throw Error('Released download is unavailable: HTTP '+response.status);
    const length=Number(response.headers.get('content-length'));
    if(length>MAX_DOWNLOAD||length>0&&length!==manifest.size)throw Error('Released download length differs from its manifest.');
    bytes=Buffer.from(await response.arrayBuffer());
  }
  if(bytes.length!==manifest.size||bytes.length>MAX_DOWNLOAD||sha256(bytes)!==manifest.sha256)throw Error('Released download bytes failed SHA256/size verification.');
  for(const entry of await fs.readdir(root,{withFileTypes:true})){
    if(!entry.isFile()||entry.name.startsWith('.'))continue;
    if(PUBLIC_EXTENSIONS.has(path.extname(entry.name))||entry.name==='CNAME')await fs.copyFile(path.join(root,entry.name),path.join(output,entry.name));
  }
  for(const directory of ['assets','docs']){
    try{await copyPublicDirectory(path.join(root,directory),path.join(output,directory));}catch(error){if(error.code!=='ENOENT')throw error;}
  }
  await fs.mkdir(path.join(output,'downloads'),{recursive:true});
  for(const entry of await fs.readdir(downloads,{withFileTypes:true}))if(entry.isFile()&&!entry.name.startsWith('.')&&entry.name!=='release-source.json'&&['.html','.js','.css','.json'].includes(path.extname(entry.name)))await fs.copyFile(path.join(downloads,entry.name),path.join(output,'downloads',entry.name));
  await fs.writeFile(path.join(output,'downloads','SHA256SUMS'),checksums);
  await fs.writeFile(path.join(output,'downloads',manifest.file),bytes);
  await fs.writeFile(path.join(output,'.nojekyll'),'');
  return {output,file:manifest.file,sha256:manifest.sha256,size:bytes.length,release:url};
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const args=process.argv.slice(2),output=args[0],artifact=args[1];
  console.log(JSON.stringify(await stageSite({output,artifact})));
}
