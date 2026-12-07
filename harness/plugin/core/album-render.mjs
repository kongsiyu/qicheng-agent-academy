/* True PDF pages, rendered by the installed official Host's existing Office
 * service. No converter/native engine is bundled or installed by Academy. */
import fs from 'node:fs/promises';
import {checkedPath,sha256} from './safe-files.mjs';
export const ALBUM_RENDER_LIMITS=Object.freeze({maxPages:3,minDpi:72,maxDpi:144,defaultDpi:120,maxPdfBytes:8*1024*1024,maxPixels:4*1024*1024,maxDimension:2400,maxImageBytes:2*1024*1024,maxTotalBytes:6*1024*1024});
const active=new Set(),PNG=Buffer.from([137,80,78,71,13,10,26,10]);
export function renderSelection(args={}){
  if(!args||typeof args!=='object'||Array.isArray(args)||Object.keys(args).some(key=>!['pages','dpi'].includes(key)))throw Error('PDF检查只接受pages和dpi，文件固定为本册PDF。');
  const pages=args.pages??[1],dpi=args.dpi??ALBUM_RENDER_LIMITS.defaultDpi;
  if(!Array.isArray(pages)||pages.length<1||pages.length>ALBUM_RENDER_LIMITS.maxPages||pages.some(page=>!Number.isSafeInteger(page)||page<1||page>1000)||new Set(pages).size!==pages.length)throw Error('每次请选择1至3个不重复的PDF页码，从1开始。');
  if(!Number.isInteger(dpi)||dpi<ALBUM_RENDER_LIMITS.minDpi||dpi>ALBUM_RENDER_LIMITS.maxDpi)throw Error('PDF检查dpi须在72至144之间；图片过大可用96。');
  return {pages:[...pages],dpi};
}
async function pdfBytes(root,signal){
  signal?.throwIfAborted();const target=await checkedPath(root,'outputs/memory-album.pdf'),handle=await fs.open(target,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);
  try{const stat=await handle.stat();if(!stat.isFile()||stat.size<16||stat.size>ALBUM_RENDER_LIMITS.maxPdfBytes)throw Error('当前PDF须为不超过8MiB的普通文件。');const bytes=await handle.readFile();if(bytes.length!==stat.size||bytes.subarray(0,5).toString()!=='%PDF-')throw Error('当前文件不是完整可读取的PDF。');signal?.throwIfAborted();return bytes;}finally{await handle.close();}
}
export async function renderAlbum(root,{runId,sessionId,kit,attachments,args={},signal}={}){
  const {pages,dpi}=renderSelection(args);signal?.throwIfAborted();
  if(!runId||!sessionId)throw Error('本册运行与会话身份未就绪。');
  if(typeof kit?.renderImages!=='function')throw Error('当前官方客户端没有可用PDF页渲染服务；PDF文件已保留，画面尚未检查。');
  if(typeof attachments?.saveImages!=='function'||!attachments.imageLimits)throw Error('当前客户端没有可用图像附件服务，PDF画面尚未检查。');
  const base=await fs.realpath(root),key=JSON.stringify(['qicheng-academy-album',runId,sessionId,base]);if(active.has(key))throw Error('本册已有PDF检查进行中，请等待完成。');active.add(key);
  try{
    const bytes=await pdfBytes(base,signal),version=sha256(bytes),limits=attachments.imageLimits;
    const bounded=(name,ceiling)=>Number.isSafeInteger(limits[name])&&limits[name]>0?Math.min(limits[name],ceiling):ceiling;
    if(pages.length>bounded('maxImagesPerMessage',ALBUM_RENDER_LIMITS.maxPages))throw Error('本次图像消息容量较小，请减少检查页数。');
    const ensureCurrent=async checkSignal=>{checkSignal?.throwIfAborted();if(sha256(await pdfBytes(base,checkSignal))!==version)throw Error('PDF在检查期间已更新，请对新版重新渲染；旧页图不作新版证据。');};
    const source={key,version,bytes:bytes.length,async read(readSignal,maxBytes){await ensureCurrent(readSignal);if(bytes.length>maxBytes)throw Error('当前PDF超过Host已分配容量。');return {bytes:Buffer.from(bytes),version};}};
    let result;try{result=await kit.renderImages({extension:'pdf',source,pages,dpi,maxImages:bounded('maxImagesPerMessage',ALBUM_RENDER_LIMITS.maxPages),maxPixels:bounded('maxImagePixels',ALBUM_RENDER_LIMITS.maxPixels),maxDimension:bounded('maxImageDimension',ALBUM_RENDER_LIMITS.maxDimension),maxBytes:bounded('maxMessageImageBytes',ALBUM_RENDER_LIMITS.maxTotalBytes)},signal);}catch(error){
      if(signal?.aborted)throw signal.reason;
      if(error?.code==='unavailable')throw Error('官方客户端PDF渲染引擎当前不可用，PDF已保留；不代表画面检查完成，也无需自行安装未知库。');
      if(error?.code==='output-too-large'||error?.code==='input-too-large')throw Error('PDF页图超过检查容量，请减少页数或用dpi:96重试，PDF原件保留。');
      throw error;
    }
    await ensureCurrent(signal);
    if(!Number.isSafeInteger(result.pageCount)||result.pageCount<1||!Array.isArray(result.images)||result.images.length!==pages.length||pages.some(page=>page>result.pageCount))throw Error('官方渲染未返回所选PDF页，画面检查尚未完成。');
    const seen=new Set();let total=0;const ordered=result.images.slice().sort((a,b)=>pages.indexOf(a.page)-pages.indexOf(b.page));
    for(const image of ordered){const png=Buffer.from(image.png||[]);if(!pages.includes(image.page)||seen.has(image.page)||!png.subarray(0,8).equals(PNG)||png.length>bounded('maxImageBytes',ALBUM_RENDER_LIMITS.maxImageBytes)||(total+=png.length)>bounded('maxMessageImageBytes',ALBUM_RENDER_LIMITS.maxTotalBytes)||!Number.isSafeInteger(image.width)||!Number.isSafeInteger(image.height)||image.width<1||image.height<1||image.width*image.height>bounded('maxImagePixels',ALBUM_RENDER_LIMITS.maxPixels)||Math.max(image.width,image.height)>bounded('maxImageDimension',ALBUM_RENDER_LIMITS.maxDimension))throw Error('PDF页图超过图像限制或页码不一致，请减少页数或dpi后重试。');seen.add(image.page);}
    const refs=await attachments.saveImages(ordered.map(image=>({data:image.png,mediaType:'image/png',name:'memory-album-page-'+image.page+'.png'})));await ensureCurrent(signal);
    if(!Array.isArray(refs)||refs.length!==ordered.length)throw Error('PDF图像附件没有完整保存，画面检查尚未完成。');
    return {path:'outputs/memory-album.pdf',sha256:version,pageCount:result.pageCount,selectedPages:pages,dpi:result.dpi,missingFonts:Array.isArray(result.missingFonts)?result.missingFonts:[],images:ordered.map((image,index)=>{const ref=refs[index];if(!['image/png','image/jpeg','image/webp'].includes(ref.mediaType))throw Error('PDF页图未保存为受支持图像。');return {page:image.page,attachmentId:ref.attachmentId,mediaType:ref.mediaType,bytes:ref.bytes,width:ref.width,height:ref.height,...(ref.originalDimensions?{originalDimensions:{...ref.originalDimensions}}:{})};}),status:'已从该SHA256的真实PDF渲染所选页并返回图像；请据实际页图指出照片、字幕、分页问题。手机打开、分享与本人验收仍待本人核对。'};
  }finally{active.delete(key);}
}
export function renderAlbumContent(value){
  const {images,...metadata}=value,content=[{type:'text',text:JSON.stringify(metadata,null,2)}];
  for(const image of images)content.push({type:'text',text:'实际PDF第'+image.page+'页：'+image.width+'×'+image.height+'px'},{type:'image',attachment:{attachmentId:image.attachmentId,mediaType:image.mediaType,bytes:image.bytes,width:image.width,height:image.height,...(image.originalDimensions?{originalDimensions:image.originalDimensions}:{})}});
  return content;
}
