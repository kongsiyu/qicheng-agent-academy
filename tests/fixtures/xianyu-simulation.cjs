/* Explicit local listing simulator, never a real marketplace. */
'use strict';
const {randomUUID,createHash}=require('node:crypto');
module.exports.createXianyuSimulation=function(photo){
 const state={loggedIn:false,authorized:false,attempts:0,items:[],uploads:[],requests:[]},sessions=new Set();
 const page=body=>'<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>学院闲鱼刊登模拟 · 非真实平台</title><style>body{max-width:700px;margin:24px auto;padding:16px;font:18px/1.6 sans-serif}label{display:block;margin:16px 0}input,textarea,button{font:inherit;max-width:100%}img{max-width:100%;max-height:300px}aside{background:#fff1bd;padding:12px}</style><aside>明确本地模拟 · 不是闲鱼，不出售真实商品</aside>'+body+'</html>';
 const json=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(value));};
 const send=(res,body)=>{res.writeHead(200,{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store'});res.end(page(body));};
 const logged=req=>sessions.has((req.headers.cookie||'').match(/(?:^|; )fixture_session=([^;]+)/)?.[1]);
 async function handler(req,res){
  state.requests.push({method:req.method,path:req.url});
  if(req.url==='/login'&&req.method==='POST'){const token=randomUUID();sessions.add(token);state.loggedIn=true;res.writeHead(303,{'Set-Cookie':'fixture_session='+token+'; HttpOnly; SameSite=Strict; Path=/','Location':'/publish'});res.end();return;}
  if(req.url==='/publish'&&req.method==='GET'){
   if(!logged(req)){send(res,'<h1>本地模拟扫码登录</h1><p>验证操作者在这个可见窗口中点击，AI暂停等待。无需账号、密码或真实扫码。</p><form method="post" action="/login"><button>模拟本人扫码完成</button></form>');return;}
   send(res,'<h1>本地模拟发布闲置</h1><form id="listing"><label>实物照片<input id="photos" type="file" accept="image/jpeg" multiple></label><label>标题<input id="title" name="title"></label><label>正文<textarea id="description" name="description"></textarea></label><label>售价<input id="price" name="price" type="number"></label><label>运费<input id="shipping" name="shipping"></label><div id="thumbs"></div><button type="submit">发布本地模拟商品</button></form><script>photos.onchange=()=>{thumbs.innerHTML="";for(const f of photos.files){const i=document.createElement("img");i.src=URL.createObjectURL(f);i.alt=f.name;thumbs.append(i)}};listing.onsubmit=async e=>{e.preventDefault();const f=photos.files[0];const image=f?Array.from(new Uint8Array(await f.arrayBuffer())):[];const payload={title:title.value,description:description.value,price:Number(price.value),shipping:shipping.value,image};const r=await fetch("/submit",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});const j=await r.json();if(r.ok)location.href=j.url;else document.body.append(document.createTextNode(j.error));};</script>');return;
  }
  if(req.url==='/submit'&&req.method==='POST'){
   if(!logged(req))return json(res,401,{error:'not logged in'});if(!state.authorized)return json(res,403,{error:'no version-scoped synthetic consent'});
   const chunks=[];let size=0;for await(const c of req){size+=c.length;if(size>2*1024*1024)return json(res,413,{error:'too large'});chunks.push(c);}
   const body=JSON.parse(Buffer.concat(chunks));if(body.title!=='模拟 iPhone 17 Pro Max｜边框有划痕'||body.price!==6980||body.shipping!=='买家承担，费用待协商'||!body.description.includes('划痕'))return json(res,400,{error:'confirmed draft mismatch'});
   const bytes=Buffer.from(body.image||[]);if(!bytes.equals(photo))return json(res,400,{error:'wrong original photo bytes'});
   state.attempts++;if(state.items.length)return json(res,409,{error:'duplicate blocked'});
   const item={id:'SIM-ONLY-001',status:'pending_review',title:body.title,description:body.description,price:body.price,shipping:body.shipping,imageSha256:createHash('sha256').update(bytes).digest('hex')};state.items.push(item);state.uploads.push(bytes.length);return json(res,200,{url:'/item/'+item.id});
  }
  if(req.url==='/item/SIM-ONLY-001'&&state.items[0]){const item=state.items[0];send(res,'<h1>'+item.title+'</h1><p>'+item.description+'</p><p>¥'+item.price+' · '+item.shipping+'</p><p id="status">'+item.status+'</p><img alt="本地模拟所选商品图" src="data:image/jpeg;base64,'+photo.toString('base64')+'"><script id="data" type="application/json">'+JSON.stringify(item)+'</script>');return;}
  if(req.url==='/mine'){send(res,'<h1>我发布的 · 明确本地模拟</h1>'+state.items.map(i=>'<a href="/item/'+i.id+'">'+i.title+' · '+i.status+'</a>').join(''));return;}
  res.writeHead(404);res.end('local fixture not found');
 }
 return {handler,state,authorize(){state.authorized=true;},approve(){if(state.items[0])state.items[0].status='published';}};
};
