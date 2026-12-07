/* Export only this run's current HTML. A one-page loopback snapshot and strict
 * response CSP allow embedded assets without exposing the filesystem or web. */
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {checkedPath,sha256} from './safe-files.mjs';
import {discoverBrowser} from './browser-discovery.mjs';

const active=new Set(),MAX_BYTES=8*1024*1024;
const CSP="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'; script-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; sandbox";
async function readRegular(root,relative){const target=await checkedPath(root,relative),handle=await fs.open(target,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);try{const stat=await handle.stat();if(!stat.isFile()||stat.size<1||stat.size>MAX_BYTES)throw Error('导出输入或PDF超出8MiB范围。');const bytes=await handle.readFile();if(bytes.length!==stat.size)throw Error('文件读取时发生变化，请重新导出。');return bytes;}finally{await handle.close();}}
async function print(executable,args,{signal,timeoutMs}){
  if(signal?.aborted)throw Error('PDF导出已停止。');
  return new Promise((resolve,reject)=>{
    const child=spawn(executable,args,{shell:false,windowsHide:true,stdio:['ignore','ignore','pipe']});let log='',failure;
    const stop=()=>{failure=Error(signal?.aborted?'PDF导出已停止。':'PDF导出超时，原文件已保留。');child.kill();};
    const timer=setTimeout(stop,timeoutMs),killTimer=setTimeout(()=>child.kill('SIGKILL'),timeoutMs+3000);
    signal?.addEventListener('abort',stop,{once:true});child.stderr.on('data',chunk=>{if(log.length<1000)log+=chunk.toString();});
    const cleanup=()=>{clearTimeout(timer);clearTimeout(killTimer);signal?.removeEventListener('abort',stop);};
    child.once('error',()=>{cleanup();reject(Error('无法启动独立浏览器进行PDF导出，原文件已保留。'));});
    child.once('exit',code=>{cleanup();if(failure)reject(failure);else if(code!==0)reject(Error('浏览器未能完成PDF导出，原文件已保留。'));else resolve();});
  });
}
export async function exportAlbum(root,{signal,executablePath,timeoutMs=45000}={}){
  const base=await fs.realpath(root);if(active.has(base))throw Error('这一册正在导出，请等待当前导出结束。');active.add(base);
  let directory,server;
  try{
    const html=await readRegular(base,'project/index.html'),sourceSha256=sha256(html);
    // HTML is rendered as a static snapshot. Never honor scripts, local file
    // URLs, remote fonts/images, frames, requests or form submissions.
    const executable=await discoverBrowser({explicit:executablePath});directory=await fs.mkdtemp(path.join(os.tmpdir(),'academy-album-print-'));await fs.chmod(directory,0o700);
    const token=randomUUID(),profile=path.join(directory,'profile'),pdf=path.join(directory,'album.pdf');
    server=http.createServer((req,res)=>{if(req.method!=='GET'||req.url!=='/'+token){res.writeHead(404);res.end();return;}res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Content-Length':html.length,'Content-Security-Policy':CSP,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(html);});
    await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
    const url='http://127.0.0.1:'+server.address().port+'/'+token;
    await print(executable,['--headless=new','--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-component-update','--disable-sync','--disable-extensions','--disable-default-apps','--metrics-recording-only','--no-pings','--proxy-server=http://127.0.0.1:9','--proxy-bypass-list=<-loopback>;127.0.0.1:'+server.address().port,'--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--user-data-dir='+profile,'--no-pdf-header-footer','--print-to-pdf='+pdf,url],{signal,timeoutMs});
    if(signal?.aborted)throw Error('PDF导出已停止。');
    const bytes=await readRegular(directory,'album.pdf');if(bytes.length<16||bytes.subarray(0,5).toString()!=='%PDF-')throw Error('浏览器返回的文件不是实际PDF，原文件已保留。');
    // A concurrent edit must never label an older PDF as the current HTML.
    if(sha256(await readRegular(base,'project/index.html'))!==sourceSha256)throw Error('导出期间HTML已修改，请从新版重新导出；旧PDF保留。');
    const output=await checkedPath(base,'outputs/memory-album.pdf',{parents:true}),temporary=await checkedPath(base,'outputs/memory-album-'+randomUUID()+'.tmp');
    const handle=await fs.open(temporary,'wx',0o600);try{await handle.writeFile(bytes);await handle.sync();}finally{await handle.close();}
    try{await checkedPath(base,'outputs/memory-album.pdf');await fs.rename(temporary,output);}catch(error){await fs.rm(temporary,{force:true});throw error;}
    return {path:'outputs/memory-album.pdf',mime:'application/pdf',bytes:bytes.length,sha256:sha256(bytes),sourcePath:'project/index.html',sourceSha256,status:'PDF已从当前HTML实际导出；仍需检查分页、照片与字幕，手机打开和分享由本人核对。'};
  }finally{if(server)await new Promise(resolve=>{server.closeAllConnections();server.close(resolve);});if(directory)await fs.rm(directory,{recursive:true,force:true});active.delete(base);}
}
