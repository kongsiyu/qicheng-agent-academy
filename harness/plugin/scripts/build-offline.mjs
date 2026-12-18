/* Build the rc.4 Academy release without runtime npm dependencies. The Host
 * supplies its own shared services; only private protocol/browser code is
 * bundled. Run with audited installed dependencies, never an implicit install. */
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';

const options=Object.fromEntries(process.argv.slice(2).map(arg=>{const at=arg.indexOf('=');if(!arg.startsWith('--')||at<0)throw Error('Use --output=/absolute/path --deps-root=/absolute/node_modules --build-tools=/absolute/node_modules');return [arg.slice(2,at),arg.slice(at+1)];}));
for(const key of ['output','deps-root','build-tools'])if(!path.isAbsolute(options[key]||''))throw Error('Missing absolute --'+key);
const source=path.resolve(import.meta.dirname,'..'),destination=options.output,deps=await fs.realpath(options['deps-root']);
const esbuild=await import(pathToFileURL(path.join(options['build-tools'],'esbuild/lib/main.js')));
if(esbuild.version!=='0.27.3')throw Error('Audited build tool must be esbuild 0.27.3');
const original=JSON.parse(await fs.readFile(path.join(source,'package.json'),'utf8'));
const runtime='0.3.0-rc.4',version=original.version;
if(!/^\d+\.\d+\.\d+$/.test(version)||original.engines.dsh!==runtime)throw Error('Offline release needs a stable package version and the audited rc.4 Host');
const stage=await fs.mkdtemp(path.join(os.tmpdir(),'qicheng-offline-'));
const sha=value=>createHash('sha256').update(value).digest('hex');
const privateDsh=new Set(['@deepseek-ai/dsh-browser-use','@deepseek-ai/dsh-experimental-browser-use-playwright-mcp','@deepseek-ai/dsh-experimental-browser-use-runtime']);
const sourceHashes={},packages=new Map(),externals=new Set(),relocations=[];
const packageName=id=>id.startsWith('@')?id.split('/').slice(0,2).join('/'):id.split('/')[0];
async function addPackage(directory){const manifest=JSON.parse(await fs.readFile(path.join(directory,'package.json'),'utf8'));const key=manifest.name+'@'+manifest.version;if(!packages.has(key))packages.set(key,{directory,manifest,files:new Set(),bundledBytes:0});return packages.get(key);}
async function owner(file){let directory=path.dirname(file);while(directory!==path.dirname(directory)){try{await fs.access(path.join(directory,'package.json'));return addPackage(directory);}catch{directory=path.dirname(directory);}}throw Error('No owning package for '+file);}
async function files(directory){const result=[];for(const entry of await fs.readdir(directory,{withFileTypes:true})){const file=path.join(directory,entry.name);if(entry.isDirectory())result.push(...await files(file));else if(entry.isFile())result.push(file);else throw Error('Release cannot contain symlinks: '+file);}return result;}
async function run(command,args,cwd){await new Promise((resolve,reject)=>{const child=spawn(command,args,{cwd,stdio:'inherit'});child.once('error',reject);child.once('exit',code=>code===0?resolve():reject(Error(command+' failed '+code)));});}
try{
  await run(process.execPath,[path.join(source,'scripts/build.mjs')],source);
  for(const item of original.files){const input=path.join(source,item);try{await fs.cp(input,path.join(stage,item),{recursive:true});}catch(error){if(error.code!=='ENOENT')throw error;}}
  for(const name of privateDsh){const manifest=JSON.parse(await fs.readFile(path.join(deps,name,'package.json'),'utf8'));if(manifest.version!==runtime)throw Error('Wrong private runtime '+name+' '+manifest.version);}
  const plugin={name:'official-host-and-runtime',setup(build){
    build.onResolve({filter:/^@deepseek-ai\//},args=>{const name=packageName(args.path);if(!privateDsh.has(name)){externals.add(name);return {path:args.path,external:true};}});
    build.onLoad({filter:/dsh-experimental-browser-use-playwright-mcp[\/]lib[\/]index\.js$/},async args=>{
      let contents=await fs.readFile(args.path,'utf8');const before='import.meta.resolve("@playwright/mcp/package.json")',after='new URL("./runtime/node_modules/@playwright/mcp/package.json", import.meta.url).href';
      if(!contents.includes(before))throw Error('Official provider resolver changed');sourceHashes['@deepseek-ai/dsh-experimental-browser-use-playwright-mcp/lib/index.js']=sha(contents);contents=contents.replace(before,after);relocations.push({file:'browser-provider.mjs',source:'@deepseek-ai/dsh-experimental-browser-use-playwright-mcp/lib/index.js',from:before,to:after});return {contents,loader:'js'};
    });
  }};
  const builds=[['official-adapter.mjs',path.join(source,'official-adapter.mjs')],['browser-provider.mjs',path.join(source,'browser-provider.mjs')],['browser-registry.mjs',path.join(deps,'@deepseek-ai/dsh-browser-use/lib/index.js')]];
  for(const [output,entry]of builds){
    const result=await esbuild.build({entryPoints:[entry],outfile:path.join(stage,output),bundle:true,format:'esm',platform:'node',target:'node24',nodePaths:[deps],plugins:[plugin],metafile:true,minify:false,legalComments:'eof',banner:{js:'import { createRequire as __academyCreateRequire } from "node:module";\nconst require = __academyCreateRequire(import.meta.url);'},logLevel:'warning'});
    for(const [file,input]of Object.entries(result.metafile.inputs)){
      const absolute=path.resolve(file);if(absolute.startsWith(source+path.sep))continue;const p=await owner(absolute);p.files.add(path.relative(p.directory,absolute));
      for(const out of Object.values(result.metafile.outputs))p.bundledBytes+=out.inputs[file]?.bytesInOutput||0;
    }
    for(const output of Object.values(result.metafile.outputs))for(const imported of output.imports)if(imported.external&&!imported.path.startsWith('node:')&&!imported.path.startsWith('.')){
      if(!imported.path.startsWith('@deepseek-ai/'))throw Error('Unbundled private import '+imported.path);externals.add(packageName(imported.path));
    }
  }
  const copied=['@playwright/mcp','playwright','playwright-core'];
  for(const name of copied){const input=await fs.realpath(path.join(deps,name)),p=await addPackage(input),out=path.join(stage,'runtime/node_modules',name);await fs.mkdir(path.dirname(out),{recursive:true});await fs.cp(input,out,{recursive:true,filter:file=>!path.relative(input,file).split(path.sep).includes('node_modules')});for(const file of await files(out))p.files.add(path.relative(out,file));}
  const expectedPlaywright='1.63.0-alpha-2026-08-31';for(const name of ['playwright','playwright-core']){const p=await addPackage(path.join(deps,name));if(p.manifest.version!==expectedPlaywright)throw Error('Wrong '+name+' version');}
  if((await addPackage(path.join(deps,'@playwright/mcp'))).manifest.version!=='0.0.80')throw Error('Wrong Playwright MCP version');
  let yaml=await fs.readFile(path.join(stage,'cordis.patch.yml'),'utf8');yaml=yaml.replaceAll("name: '@deepseek-ai/dsh-browser-use'","name: '@qicheng/dsh-academy/browser-registry'");await fs.writeFile(path.join(stage,'cordis.patch.yml'),yaml);
  // Source-only welcome adaptation is deliberately excluded from a stock
  // Desktop distribution. The release never modifies the signed application.
  const releaseFiles=original.files.filter(file=>file!=='patches'&&file!=='scripts/apply-welcome-patch.mjs');
  await fs.rm(path.join(stage,'patches'),{recursive:true,force:true});await fs.rm(path.join(stage,'scripts/apply-welcome-patch.mjs'),{force:true});
  const manifest={...original,version,exports:{...original.exports,'./browser-registry':'./browser-registry.mjs'},files:[...releaseFiles,'browser-registry.mjs','runtime','licenses','THIRD_PARTY_NOTICES.md','offline-build.json'],engines:{...original.engines,dsh:runtime},dependencies:{},peerDependencies:{}};
  for(const name of new Set([...Object.keys(original.peerDependencies),...externals])){manifest.peerDependencies[name]=name==='@deepseek-ai/cordis'?'~4.2.1':name==='@deepseek-ai/schemastery'?'~3.20.1':runtime;}
  // Peers belong to the Host registry. Never download or duplicate them into a
  // profile, including pnpm's automatic peer installation default.
  manifest.peerDependenciesMeta=Object.fromEntries(Object.keys(manifest.peerDependencies).map(name=>[name,{optional:true}]));
  manifest.scripts={};await fs.writeFile(path.join(stage,'package.json'),JSON.stringify(manifest,null,2)+'\n');
  const licenses=path.join(stage,'licenses');await fs.mkdir(licenses,{recursive:true});const inventory=[];
  for(const [key,p]of [...packages].sort(([a],[b])=>a.localeCompare(b))){
    const folder=key.replaceAll('/','__'),licenseDir=path.join(licenses,folder);await fs.mkdir(licenseDir,{recursive:true});const evidence=[];
    // Retain the actual legal files distributed with each used package,
    // including nested bundled vendor notices, without its dependency tree.
    for(const file of await files(p.directory)){const relative=path.relative(p.directory,file);if(relative.split(path.sep).includes('node_modules'))continue;if(!/(^|\/)(?:license[^/]*|notice[^/]*|copying[^/]*|third[_-]?party[_-]?notices[^/]*(?:\/.*)?)$/i.test(relative)&&!/[.]LICENSE$/i.test(relative))continue;await fs.mkdir(path.dirname(path.join(licenseDir,relative)),{recursive:true});await fs.copyFile(file,path.join(licenseDir,relative));evidence.push({file:'licenses/'+folder+'/'+relative,sha256:sha(await fs.readFile(file))});}
    let sourceURL;
    if(key.startsWith('@deepseek-ai/'))sourceURL='https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.3.0-rc.4/LICENSE';
    else if(key.startsWith('@earendil-works/'))sourceURL='https://github.com/earendil-works/pi/blob/v1.9.0/LICENSE';
    if(sourceURL){const file=key.startsWith('@deepseek-ai/')?'deepseek-LICENSE':'pi-LICENSE',bytes=await fs.readFile(path.join(source,'scripts/licenses',file));await fs.writeFile(path.join(licenseDir,'UPSTREAM-LICENSE'),bytes);evidence.push({file:'licenses/'+folder+'/UPSTREAM-LICENSE',sha256:sha(bytes),sourceURL});}
    if(!evidence.length)throw Error('Missing actual license evidence '+key);
    await fs.copyFile(path.join(p.directory,'package.json'),path.join(licenseDir,'package.json'));
    inventory.push({name:p.manifest.name,version:p.manifest.version,license:p.manifest.license,repository:p.manifest.repository,mode:copied.includes(p.manifest.name)?'runtime tree':'bundled JavaScript',bundledBytes:p.bundledBytes,files:[...p.files].sort(),legalFiles:evidence});
  }
  const audit={osNativeFiles:[],portableWasm:[],files:0,bytes:0};
  for(const file of await files(stage)){const relative=path.relative(stage,file),bytes=await fs.readFile(file);audit.files++;audit.bytes+=bytes.length;const magic=bytes.subarray(0,4).toString('hex');if(/\.(node|exe|dll|dylib|so)$/i.test(relative)||magic==='7f454c46'||magic.startsWith('4d5a')||['feedface','feedfacf','cefaedfe','cffaedfe','cafebabe','bebafeca'].includes(magic))audit.osNativeFiles.push(relative);if(magic==='0061736d')audit.portableWasm.push({path:relative,bytes:bytes.length,sha256:sha(bytes)});}
  if(audit.osNativeFiles.length)throw Error('Native code requires platform split: '+audit.osNativeFiles.join(', '));
  const opc=JSON.parse(await fs.readFile(path.join(stage,'skills/opc-methodology/upstream-manifest.json'),'utf8'));
  const skillNotice='\n## Original OPC skills\n\nAuthor: Easy. Source: '+opc.upstream.repository+' at '+opc.upstream.commit+'. Nine original skills and their references are separately licensed CC BY-NC-SA 4.0 (attribution, noncommercial, share-alike). Original files are unchanged. See skills/opc-methodology/LICENSE, README.md and upstream-manifest.json for the full license, attribution and exact file hashes. This bundled content is not covered by the Academy code MIT license.\n';
  const notice='# Third-party software\n\nThis offline bundle targets DeepSeek Harness '+runtime+'. Shared Host services are not copied. The installed browser is supplied by the user; no browser download/cache is bundled.\n\n'+inventory.map(p=>'- **'+p.name+'@'+p.version+'** ('+p.license+'): '+p.mode+'. Legal files: '+p.legalFiles.map(x=>x.file).join(', ')).join('\n')+'\n'+skillNotice;
  await fs.writeFile(path.join(stage,'THIRD_PARTY_NOTICES.md'),notice);
  // pnpm normalizes root manifest formatting/key order while packing. Verify
  // that manifest structurally; every other installed payload uses exact bytes.
  const payloadFiles=[];for(const file of await files(stage)){const relative=path.relative(stage,file);if(relative==='package.json')continue;const bytes=await fs.readFile(file);payloadFiles.push({path:relative,bytes:bytes.length,sha256:sha(bytes)});}
  const build={schemaVersion:1,packageName:manifest.name,packageVersion:version,runtime,offline:true,builder:{name:'esbuild',version:esbuild.version,minify:false,legalComments:'eof'},sharedHostPeers:manifest.peerDependencies,relocations,sourceHashes,packages:inventory,audit,payloadFiles,packageManifest:manifest,browserPrerequisite:'An existing supported Chrome, Edge or Chromium installation; browser binaries are not included.',testedPlatform:'darwin-arm64',platformBoundary:'No OS-native code is included. This release is verified with the isolated official CLI/web Host on macOS ARM. Native Windows historical regression tests separately exercise installer discovery and local bridge startup/restart, not the current official GUI or complete course flow. Linux is not claimed as tested.'};
  await fs.writeFile(path.join(stage,'offline-build.json'),JSON.stringify(build,null,2)+'\n');
  await fs.mkdir(destination,{recursive:true});await run('pnpm',['pack','--pack-destination',destination],stage);
  const tarball=path.join(destination,'qicheng-dsh-academy-'+version+'.tgz'),bytes=await fs.readFile(tarball),hash=sha(bytes),pluginFile='qicheng-dsh-academy-'+version+'-dsh-'+runtime+'-offline-'+hash.slice(0,12)+'.tgz';await fs.rename(tarball,path.join(destination,pluginFile));
  const release={schemaVersion:1,runtime,packageName:manifest.name,packageVersion:version,pluginFile,sha256:hash,offline:true,bytes:bytes.length,testedPlatform:'darwin-arm64',browserPrerequisite:build.browserPrerequisite};await fs.writeFile(path.join(destination,'release-manifest.json'),JSON.stringify(release,null,2)+'\n');await fs.writeFile(path.join(destination,'offline-build.json'),JSON.stringify(build,null,2)+'\n');
  console.log(JSON.stringify({...release,path:path.join(destination,pluginFile)}));
}finally{await fs.rm(stage,{recursive:true,force:true});}
