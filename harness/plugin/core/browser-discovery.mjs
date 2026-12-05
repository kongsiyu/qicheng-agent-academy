import fs from 'node:fs/promises';
import {constants} from 'node:fs';
import path from 'node:path';
import os from 'node:os';

export function browserCandidates({platform=process.platform,env=process.env,userDirectory=os.homedir()}={}){
  if(platform==='darwin')return ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge','/Applications/Chromium.app/Contents/MacOS/Chromium',path.join(userDirectory,'Applications/Google Chrome.app/Contents/MacOS/Google Chrome'),path.join(userDirectory,'Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'),path.join(userDirectory,'Applications/Chromium.app/Contents/MacOS/Chromium')];
  if(platform==='win32'){
    const roots=[env.PROGRAMFILES,env['PROGRAMFILES(X86)'],env.LOCALAPPDATA].filter(Boolean),targets=['Google/Chrome/Application/chrome.exe','Microsoft/Edge/Application/msedge.exe','Chromium/Application/chrome.exe'];return roots.flatMap(root=>targets.map(target=>path.win32.join(root,...target.split('/'))));
  }
  if(platform==='linux')return ['/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/opt/google/chrome/chrome','/usr/bin/microsoft-edge','/opt/microsoft/msedge/msedge','/usr/bin/chromium','/usr/bin/chromium-browser','/snap/bin/chromium'];
  return [];
}
async function executable(file){try{const stat=await fs.stat(file);if(!stat.isFile())return false;await fs.access(file,constants.X_OK);return true;}catch{return false;}}
export async function discoverBrowser({explicit,platform=process.platform,env=process.env,userDirectory=os.homedir(),isExecutable=executable}={}){
  if(explicit!==undefined&&explicit!==''){if(typeof explicit!=='string'||!(platform==='win32'?path.win32.isAbsolute(explicit):path.posix.isAbsolute(explicit))||!await isExecutable(explicit))throw Error('维护者指定的浏览器程序不可用，未切换到其它浏览器或现有浏览器会话。');return explicit;}
  for(const file of [...new Set(browserCandidates({platform,env,userDirectory}))])if(await isExecutable(file))return file;
  throw Error('这台电脑尚未找到可用的Chrome、Edge或Chromium。请安装其中一种受支持浏览器后重启Harness，或由维护者按官方Playwright安装说明准备浏览器；当前源码与文件保留，浏览器检查尚未执行。');
}
