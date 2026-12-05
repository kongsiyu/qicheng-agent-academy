/* Build a standalone, content-addressed pilot package for an actually checked
 * official API version. Never expands compatibility by ignoring peer checks. */
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
const versions={'0.2.3-alpha.3':{cordis:'4.2.0-alpha.2',schema:'3.20.0-alpha.2'},'0.2.2-rc.5':{cordis:'~4.1.0',schema:'~3.19.0'}},version=process.argv[2],destination=process.argv[3];if(!versions[version]||!destination)throw Error('Usage: node package-for-runtime.mjs <0.2.3-alpha.3|0.2.2-rc.5> /absolute/artifact/output');
const source=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),directory=await fs.mkdtemp(path.join(os.tmpdir(),'qicheng-dsh-package-'));await fs.cp(source,directory,{recursive:true,filter:p=>!p.split(path.sep).includes('node_modules')&&!p.endsWith('.tgz')});
try{
  const manifest=JSON.parse(await fs.readFile(path.join(directory,'package.json'),'utf8'));manifest.engines.dsh=version;manifest.peerDependencies['@deepseek-ai/cordis']=versions[version].cordis;manifest.peerDependencies['@deepseek-ai/schemastery']=versions[version].schema;
  for(const key of Object.keys(manifest.peerDependencies))if(key.startsWith('@deepseek-ai/dsh-'))manifest.peerDependencies[key]=version;
  for(const key of Object.keys(manifest.dependencies))if(key.startsWith('@deepseek-ai/dsh-'))manifest.dependencies[key]=version;
  await fs.writeFile(path.join(directory,'package.json'),JSON.stringify(manifest,null,2)+'\n');await fs.mkdir(destination,{recursive:true});
  await new Promise((resolve,reject)=>{const child=spawn('pnpm',['pack','--pack-destination',destination],{cwd:directory,stdio:'inherit'});child.on('error',reject);child.on('exit',code=>code===0?resolve():reject(Error('package build failed')));});
  const tarball=path.join(destination,'qicheng-dsh-academy-'+manifest.version+'.tgz'),bytes=await fs.readFile(tarball),hash=createHash('sha256').update(bytes).digest('hex'),output=path.join(destination,'qicheng-dsh-academy-'+manifest.version+'-dsh-'+version+'-'+hash.slice(0,12)+'.tgz');await fs.rename(tarball,output);console.log(JSON.stringify({runtime:version,path:output,bytes:bytes.length,sha256:hash}));
}finally{await fs.rm(directory,{recursive:true,force:true});}
