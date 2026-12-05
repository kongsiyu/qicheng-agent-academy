/* Official plugin installation plus explicit profile enablement. Some released
 * DSH carriers install a local tarball without appending its bundle selection. */
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
const args=process.argv.slice(2),packageFile=args[0],profile=args[1]||'desktop',command=process.env.QICHENG_DSH_COMMAND||'dsh';
if(!packageFile||!/^[a-zA-Z0-9_-]+$/.test(profile))throw Error('Usage: node install.mjs /absolute/package.tgz [desktop|web]');
const home=path.resolve(process.env.DSH_HOME||path.join(os.homedir(),'.dsh'));
await new Promise((resolve,reject)=>{const child=spawn(command,['plugin','--profile',profile,'add',path.resolve(packageFile),'--offline','--ignore-scripts','--config.auto-install-peers=false','--registry=http://127.0.0.1:9'],{stdio:'inherit'});child.on('error',reject);child.on('exit',code=>code===0?resolve():reject(Error('Official offline plugin installation failed; profile enablement unchanged.')));});
const target=path.join(home,'profiles',profile,'package.json'),stat=await fs.lstat(target);if(!stat.isFile()||stat.isSymbolicLink())throw Error('Profile manifest is not a regular file.');const before=await fs.readFile(target,'utf8'),manifest=JSON.parse(before),bundles=manifest.dsh?.profile?.bundles;
if(!Array.isArray(bundles)||!bundles.includes('@deepseek-ai/dsh-base'))throw Error('Unexpected official profile shape; enable the Academy bundle in Plugins instead.');
if(!bundles.includes('@qicheng/dsh-academy')){await fs.writeFile(target+'.academy-before',before,{mode:0o600,flag:'wx'}).catch(e=>{if(e.code!=='EEXIST')throw e;});bundles.push('@qicheng/dsh-academy');const temporary=target+'.academy.tmp';await fs.writeFile(temporary,JSON.stringify(manifest,null,2)+'\n',{mode:0o600,flag:'wx'});await fs.rename(temporary,target);}
console.log('Academy bundle installed and enabled. Restart Harness, then connect this computer from Academy Web. No server address, pairing code or second model key is needed. Settings → 启程学院 shows the local connection status. No model key was written.');
