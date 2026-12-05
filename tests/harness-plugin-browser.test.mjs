import {test} from 'node:test';
import assert from 'node:assert/strict';
import {browserCandidates,discoverBrowser} from '../harness/plugin/core/browser-discovery.mjs';

test('automatically selects an installed macOS browser without launching or attaching to a profile',async()=>{
  const seen=[],selected=await discoverBrowser({platform:'darwin',env:{},userDirectory:'/Users/learner',isExecutable:async file=>{seen.push(file);return file==='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';}});assert.equal(selected,'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');assert.equal(seen.length,1);assert.equal(seen.some(p=>/User Data|Profile|Cookies|Application Support/.test(p)),false);
});
test('Windows and Linux candidates use explicit installed-program paths, never browser user data',async()=>{
  const candidates=browserCandidates({platform:'win32',env:{PROGRAMFILES:'C:\\Program Files',LOCALAPPDATA:'C:\\Users\\learner\\AppData\\Local'},userDirectory:'C:\\Users\\learner'});assert.ok(candidates.includes('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'));assert.ok(candidates.includes('C:\\Users\\learner\\AppData\\Local\\Microsoft\\Edge\\Application\\msedge.exe'));
  assert.equal(await discoverBrowser({platform:'linux',env:{},isExecutable:async p=>p==='/usr/bin/chromium'}),'/usr/bin/chromium');assert.equal(candidates.some(p=>/User Data|Cookies|Login Data/.test(p)),false);
});
test('an unavailable explicit executable and a computer without a supported browser report a concrete limitation',async()=>{
  await assert.rejects(discoverBrowser({platform:'darwin',explicit:'/missing/chrome',isExecutable:async()=>false}),/指定的浏览器程序不可用/);await assert.rejects(discoverBrowser({platform:'darwin',env:{},isExecutable:async()=>false}),/尚未找到.*Chrome/);await assert.rejects(discoverBrowser({platform:'darwin',explicit:'relative/chrome',isExecutable:async()=>true}),/指定的浏览器程序不可用/);
});
