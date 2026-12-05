/* Optional explicit synthetic initialization of an already running real Native
 * Harness local bridge. No learner key/config is read. No deployment. Keep
 * this helper open until Web renews the same run with its own authorization. */
import http from 'node:http';
import {randomUUID} from 'node:crypto';
import Crypto from '../harness-crypto.js';
import Courses from '../harness-course.js';
const bridge=new URL(process.argv[2]||'http://127.0.0.1:8830'),frontend=process.argv[3]||'http://127.0.0.1:8769';
if(bridge.hostname!=='127.0.0.1'||bridge.protocol!=='http:'||bridge.username||bridge.password)throw Error('Seed helper only addresses the explicit 127.0.0.1 local bridge.');
const course=Courses.getCourse('personal-site-delivery'),key='synthetic-local-seed-'+randomUUID();let count=0;
const model=http.createServer(async(req,res)=>{
  try{
    const parts=[];for await(const data of req)parts.push(data);const body=JSON.parse(Buffer.concat(parts));if(req.headers.authorization!=='Bearer '+key||body.model!=='synthetic-local-seed')throw Error('Unexpected fixture request.');
    const system=body.messages.filter(m=>m.role==='system'||m.role==='developer').map(m=>typeof m.content==='string'?m.content:JSON.stringify(m.content)).join('\n');if(!system.includes(course.instructionHash))throw Error('Missing canonical teaching instruction.');count++;
    let name,args;
    if(count<=2){name='write';args=count===1?{file_path:'project/index.html',content:'<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>本机连接检查</title><style>body{font:18px/1.8 system-ui;margin:0;background:#f6f4ee;color:#20332b}main{max-width:680px;margin:70px auto;padding:30px}h1{font-size:40px}</style><main><h1>本机阅读角</h1><p>这是明确标注的合成初始化页面，供本人在真实对话中继续修改。尚未验收，也未发布。</p></main></html>\n'}:{file_path:'outputs/delivery.md',content:'# 合成初始化 · 本机连接检查\n\n已通过实际Harness文件工具创建本地HTML和本说明。模型回复为明确的合成fixture，不是实际教学质量或视觉验收。\n\n待本人从Web更新本次授权，再在同一Native会话提出一处真实修改；不对外发布。'};if(!body.tools?.some(t=>t.function.name===name))throw Error('The Native preset does not expose the official write tool.');}
    res.setHeader('Content-Type','text/event-stream');
    res.end('data: '+JSON.stringify({id:'explicit-local-seed-'+count,choices:[{index:0,delta:name?{tool_calls:[{index:0,id:'explicit-seed-call-'+count,type:'function',function:{name,arguments:JSON.stringify(args)}}]}:{content:'[明确合成初始化] 两份文件已交给真实Harness工具。现在请回Web更新同一实战授权，再在本对话提出你自己的小修改；尚未验收，也未发布。'},finish_reason:name?'tool_calls':'stop'}],...(!name?{usage:{prompt_tokens:100,completion_tokens:50,total_tokens:150}}:{})})+'\n\ndata: [DONE]\n\n');
  }catch{res.statusCode=500;res.end('Explicit synthetic seed rejected this request.');}
});
await new Promise(r=>model.listen(0,'127.0.0.1',r));
try{
  const bootstrapResponse=await fetch(new URL('/academy/v1/bootstrap',bridge),{headers:{Origin:frontend},redirect:'error'});const bootstrap=await bootstrapResponse.json();if(!bootstrapResponse.ok||bootstrap.mode!=='local'||bootstrap.devices?.length!==1)throw Error('The real Native local bridge is not ready.');const device=bootstrap.devices[0],runId=randomUUID();
  const envelope=await Crypto.encryptAuthorization({baseUrl:'http://127.0.0.1:'+model.address().port+'/v1',model:'synthetic-local-seed',key},device.publicKeyJwk,{protocol:'qicheng-harness/1',runId,courseId:course.id,courseVersion:course.version,deviceId:device.id,grantId:randomUUID(),expiresAt:new Date(Date.now()+3600000).toISOString(),fingerprint:device.fingerprint});
  const headers={Origin:frontend,'X-Academy-Bridge':bootstrap.bridgeToken,'Content-Type':'application/json'},started=await fetch(new URL('/academy/v1/runs',bridge),{method:'POST',headers,redirect:'error',body:JSON.stringify({requestId:randomUUID(),courseId:course.id,courseVersion:course.version,deviceId:device.id,goal:'明确的合成初始化：只创建project/index.html与outputs/delivery.md两份本地文件，供本人接着在Native对话修改。不启动服务、不做浏览器验收、不发布；不能把合成模型当实际教学结果。',materials:[],envelope})});const result=await started.json();if(!started.ok)throw Error('Native local bridge did not accept the seed run.');
  console.log(JSON.stringify({runId,mode:'local',syntheticModel:true,action:'Wait for real Native tools and archive, then renew this same run from Web; no pairing or second model setup.'}));
  for(let i=0;i<120;i++){
    const response=await fetch(new URL('/academy/v1/runs/'+runId,bridge),{headers,redirect:'error'}),value=await response.json();if(!response.ok)throw Error('Local run read failed.');
    if(value.result){console.log(JSON.stringify({runId,sessionId:value.run.sessionId,status:value.run.status,revision:value.result.revision,actualArtifacts:value.result.artifacts.map(a=>({path:a.path,size:a.size,sha256:a.sha256})),syntheticModelRequests:count,next:'In Web, select this run and update its authorization with your existing model config; keep using the same Native conversation.'}));break;}
    if(['blocked','failed','cancelled'].includes(value.run.status))throw Error('The real Native run is '+value.run.status+': '+value.run.message);await new Promise(r=>setTimeout(r,1000));
  }
  console.log('Synthetic endpoint remains available until you finish replacing this run grant in Web. Press Ctrl+C to close it.');
  await new Promise(resolve=>{process.once('SIGINT',resolve);process.once('SIGTERM',resolve);});
}finally{model.closeAllConnections();await new Promise(r=>model.close(r));}
