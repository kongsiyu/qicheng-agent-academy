import fs from 'node:fs/promises';
import path from 'node:path';
import {DeviceState} from './state.mjs';

export const DEFAULT_WEB_ORIGINS=Object.freeze(['https://learn.weavcloud.com','http://127.0.0.1:8800','http://127.0.0.1:8765','http://127.0.0.1:8769','http://127.0.0.1:8820','http://127.0.0.1:8840','http://localhost:8800','http://localhost:8765','http://localhost:8769','http://localhost:8820','http://localhost:8840']);
export function exactOrigins(values){
  if(!Array.isArray(values)||!values.length||values.length>32)throw Error('请配置明确的学院网页来源。');
  return [...new Set(values.map(value=>{let url;try{url=new URL(value);}catch{throw Error('学院网页来源无效。');}if(!['http:','https:'].includes(url.protocol)||url.origin!==value||url.username||url.password||value.includes('*'))throw Error('学院网页来源须是精确Origin，不能使用通配符。');return value;}))];
}
export async function startLocalBridge({stateRoot,port=8830,origins=DEFAULT_WEB_ORIGINS,cryptoAPI,getCourse,listCourses,createServer,pluginVersion,harnessVersion,modelConfigVersion,updateService}){
  if(!Number.isInteger(port)||port<0||port>65535)throw Error('本机连接端口无效。');const allowed=exactOrigins(origins),directory=path.join(path.resolve(stateRoot),'local');
  await fs.mkdir(directory,{recursive:true,mode:0o700});if((await fs.lstat(directory)).isSymbolicLink())throw Error('本机连接目录不能是符号链接。');
  const identity=await new DeviceState(path.join(directory,'identity')).load(cryptoAPI),localBridge=await identity.ensureLocalIdentity();
  const server=createServer({dataDir:path.join(directory,'server'),origins:allowed,localBridge,getCourse,courseIds:listCourses().map(c=>c.id),pluginVersion,harnessVersion,modelConfigVersion,updateService});
  if(server.coordinator?.mode!=='local')throw Error('本机桥服务版本不匹配，未退回远程配对模式。');await server.coordinator.ready;
  try{await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',()=>{server.removeListener('error',reject);resolve();});});}
  catch(error){await server.coordinator?.idle?.();const safe=Object.assign(Error(error.code==='EADDRINUSE'?'本机'+port+'端口已被其它程序占用，学院没有连接或替换那个程序。请退出旧学院服务后重启Harness，或由维护者明确配置另一个端口。':'本机学院连接未能启动，请重启Harness或查看插件状态；已有作品保留。'),{code:error.code||'LOCAL_BRIDGE_START'});throw safe;}
  const address=server.address();if(!address||typeof address==='string'||address.address!=='127.0.0.1'||port!==0&&address.port!==port){await new Promise(r=>server.close(r));throw Error('本机学院服务没有绑定预期的127.0.0.1端口。');}
  return {server,identity,directory,baseURL:'http://127.0.0.1:'+address.port,origins:allowed,bridgeId:server.coordinator?.bridgeId,
    async close(){await new Promise(resolve=>server.close(resolve));await server.coordinator?.idle?.();}};
}
