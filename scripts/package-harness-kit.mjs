/* Repack the audited offline plugin with only the public installers. The
 * launchers' original bytes are validated, never silently transcoded. */
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';

const ROOT=path.resolve(import.meta.dirname,'..');
const KIT_ROOT='qicheng-academy-offline';
const INSTALLERS=Object.freeze(['Install.cmd','Install.command','install.cjs','README.zh-CN.md']);
const MAX_PLUGIN_BYTES=512*1024*1024;
const sha256=value=>createHash('sha256').update(value).digest('hex');
const within=(parent,child)=>child===parent||child.startsWith(parent+path.sep);

async function regularFile(filename,maxBytes){
  const absolute=path.resolve(filename),stat=await fs.lstat(absolute);
  if(!stat.isFile()||stat.isSymbolicLink()||stat.size<1||stat.size>maxBytes||await fs.realpath(absolute)!==absolute)throw Error('Kit input must be a bounded regular file without symbolic links: '+path.basename(filename));
  const bytes=await fs.readFile(absolute);
  if(bytes.length!==stat.size)throw Error('Kit input changed while reading: '+path.basename(filename));
  return bytes;
}

export function validateLauncher(name,bytes){
  if(!Buffer.isBuffer(bytes))throw Error('Launcher input must be file bytes.');
  if(name==='Install.cmd'){
    if(bytes.subarray(0,3).equals(Buffer.from([0xef,0xbb,0xbf]))||bytes.some(value=>value>0x7f||value===0))throw Error('Install.cmd must be ASCII without a BOM.');
    const text=bytes.toString('ascii');
    if(!text.endsWith('\r\n')||/(?:^|[^\r])\n|\r(?!\n)/.test(text))throw Error('Install.cmd must use CRLF for every line, including its final line.');
  }else if(name==='Install.command'){
    let text;try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{throw Error('Install.command must be valid UTF-8.');}
    if(bytes.subarray(0,3).equals(Buffer.from([0xef,0xbb,0xbf]))||bytes.includes(0)||bytes.includes(13)||!text.startsWith('#!/bin/sh\n')||!text.endsWith('\n'))throw Error('Install.command must keep its LF shebang and final newline, without a BOM or CR.');
  }
}

function validateManifest(value){
  const allowed=['schemaVersion','runtime','packageName','packageVersion','pluginFile','sha256','offline','bytes','testedPlatform','browserPrerequisite'];
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(key=>!allowed.includes(key))||value.schemaVersion!==1||value.runtime!=='0.2.2-rc.5'||value.packageName!=='@qicheng/dsh-academy'||!/^\d+\.\d+\.\d+$/.test(value.packageVersion||'')||value.offline!==true||typeof value.pluginFile!=='string'||!new RegExp('^qicheng-dsh-academy-'+value.packageVersion.replaceAll('.','\\.')+'-dsh-0\\.2\\.2-rc\\.5-offline-[a-f0-9]{12}\\.tgz$').test(value.pluginFile)||typeof value.sha256!=='string'||!/^[a-f0-9]{64}$/.test(value.sha256)||!value.pluginFile.endsWith('-'+value.sha256.slice(0,12)+'.tgz')||!Number.isSafeInteger(value.bytes)||value.bytes<1||value.bytes>MAX_PLUGIN_BYTES||value.testedPlatform!=='darwin-arm64'||value.browserPrerequisite!==undefined&&(typeof value.browserPrerequisite!=='string'||value.browserPrerequisite.length>1000))throw Error('Offline plugin release manifest identity, size or filename is invalid.');
  return value;
}

const ZIP_PROGRAM=String.raw`
import hashlib,json,os,stat,sys,zipfile
spec=json.load(sys.stdin)
with zipfile.ZipFile(spec['output'],'x',compression=zipfile.ZIP_STORED,allowZip64=True) as archive:
  for entry in spec['entries']:
    with open(entry['source'],'rb') as source:
      data=source.read()
    if len(data)!=entry['size'] or hashlib.sha256(data).hexdigest()!=entry['sha256']:
      raise RuntimeError('Staged kit file changed before packaging')
    info=zipfile.ZipInfo(spec['root']+'/'+entry['name'],date_time=(2020,1,1,0,0,0))
    info.create_system=3
    info.external_attr=(stat.S_IFREG|entry['mode'])<<16
    info.compress_type=zipfile.ZIP_STORED
    info.extra=b''
    info.comment=b''
    archive.writestr(info,data,compress_type=zipfile.ZIP_STORED)
with zipfile.ZipFile(spec['output'],'r') as archive:
  if archive.testzip() is not None:
    raise RuntimeError('Kit ZIP failed CRC verification')
`;

async function zip(spec,python){
  await new Promise((resolve,reject)=>{
    const child=spawn(python,['-c',ZIP_PROGRAM],{stdio:['pipe','ignore','pipe'],shell:false});let diagnostic='',settled=false;
    const timer=setTimeout(()=>{child.kill();finish(Error('Kit ZIP creation timed out.'));},60000);
    function finish(error){if(settled)return;settled=true;clearTimeout(timer);if(error)reject(error);else resolve();}
    child.stderr.on('data',chunk=>{if(diagnostic.length<3000)diagnostic+=chunk.toString('utf8');});
    child.once('error',()=>finish(Error('Python 3 is required to create the offline kit ZIP.')));
    child.once('exit',code=>finish(code===0?undefined:Error('Kit ZIP creation failed: '+diagnostic.slice(-2000))));
    child.stdin.on('error',()=>{});child.stdin.end(JSON.stringify(spec));
  });
}

export async function packageHarnessKit({root=ROOT,source,manifest,output,python='python3'}={}){
  if(!path.isAbsolute(root)||typeof manifest!=='string'||!path.isAbsolute(manifest)||typeof output!=='string'||!path.isAbsolute(output)||path.extname(output)!=='.zip')throw Error('Provide absolute --root, --manifest and --output ZIP paths.');
  const realRoot=await fs.realpath(root),sourcePath=source||path.join(realRoot,'harness','distribution');
  if(!path.isAbsolute(sourcePath)||path.resolve(sourcePath)!==await fs.realpath(sourcePath))throw Error('Installer source must be an absolute directory without symbolic links.');
  const sourceStat=await fs.lstat(sourcePath);if(!sourceStat.isDirectory()||sourceStat.isSymbolicLink())throw Error('Installer source must be a regular directory.');
  if(within(realRoot,path.resolve(output)))throw Error('Keep the generated offline ZIP outside the source repository.');
  try{await fs.lstat(output);throw Error('Kit output already exists; existing bytes were preserved.');}catch(error){if(error.code!=='ENOENT')throw error;}
  const sourceEntries=await fs.readdir(sourcePath,{withFileTypes:true});
  if(sourceEntries.length!==INSTALLERS.length||sourceEntries.some(entry=>!INSTALLERS.includes(entry.name)||!entry.isFile()||entry.isSymbolicLink()))throw Error('Installer source must contain only the four public installer files; no tests, state or extra paths are allowed.');
  const manifestBytes=await regularFile(manifest,16*1024);let release;try{release=validateManifest(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(manifestBytes)));}catch{throw Error('Offline plugin release manifest is invalid.');}
  const pluginBytes=await regularFile(path.join(path.dirname(manifest),release.pluginFile),MAX_PLUGIN_BYTES);
  if(pluginBytes.length!==release.bytes||sha256(pluginBytes)!==release.sha256)throw Error('Offline plugin bytes failed release-manifest SHA256/size verification.');
  const payload=[];
  for(const name of INSTALLERS){const bytes=await regularFile(path.join(sourcePath,name),2*1024*1024);validateLauncher(name,bytes);payload.push({name,bytes,mode:name==='Install.command'?0o755:0o644});}
  payload.push({name:'release-manifest.json',bytes:manifestBytes,mode:0o644},{name:release.pluginFile,bytes:pluginBytes,mode:0o644});
  payload.sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0);
  const checksums=payload.map(item=>sha256(item.bytes)+'  '+item.name+'\n').join('');payload.push({name:'SHA256SUMS',bytes:Buffer.from(checksums,'utf8'),mode:0o644});payload.sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0);
  const staging=await fs.mkdtemp(path.join(os.tmpdir(),'qicheng-kit-stage-')),parent=path.dirname(output),temporary=path.join(parent,'.qicheng-kit-'+randomUUID()+'.zip');
  try{
    const entries=[];for(const item of payload){const filename=path.join(staging,item.name);await fs.writeFile(filename,item.bytes,{flag:'wx',mode:item.mode});entries.push({name:item.name,source:filename,size:item.bytes.length,sha256:sha256(item.bytes),mode:item.mode});}
    await fs.mkdir(parent,{recursive:true});if(await fs.realpath(parent)!==path.resolve(parent))throw Error('Kit output directory must not traverse symbolic links.');
    await zip({root:KIT_ROOT,output:temporary,entries},python);
    const bytes=await fs.readFile(temporary);await fs.link(temporary,output);await fs.rm(temporary);
    return {output,file:path.basename(output),root:KIT_ROOT,sha256:sha256(bytes),size:bytes.length,pluginFile:release.pluginFile,pluginSHA256:release.sha256,pluginBytes:pluginBytes.length,files:entries.map(({source,...entry})=>entry)};
  }finally{await fs.rm(staging,{recursive:true,force:true});await fs.rm(temporary,{force:true});}
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{const options={};for(const arg of process.argv.slice(2)){const match=/^--(root|source|manifest|output|python)=(.+)$/.exec(arg);if(!match||Object.hasOwn(options,match[1]))throw Error('Usage: node scripts/package-harness-kit.mjs --root=/repository --source=/public/installers --manifest=/artifact/release-manifest.json --output=/artifact/offline.zip');options[match[1]]=match[2];}console.log(JSON.stringify(await packageHarnessKit(options),null,2));}
  catch(error){console.error(error.message);process.exitCode=1;}
}
