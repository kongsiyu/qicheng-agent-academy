/* Local image copies for the memory-album course. No upload, storage or EXIF
 * forwarding: the browser paints oriented pixels into a fresh JPEG. */
(function(root,factory){const api=factory(root);if(typeof module==='object'&&module.exports)module.exports=api;else root.AcademyHarnessPhotos=api;})(typeof globalThis!=='undefined'?globalThis:this,function(root){
  'use strict';
  const maxFiles=12,maxImageBytes=1048576,maxTotalBytes=8388608,maxOriginalBytes=30*1024*1024,maxEdge=1600;
  const accepted=new Set(['image/jpeg','image/png','image/webp']);
  function fail(message){throw Error(message);}
  function fileType(file){
    if(!file||typeof file.arrayBuffer!=='function'||!Number.isSafeInteger(file.size)||file.size<1||file.size>maxOriginalBytes)fail('请选择不超过30MB的照片；原图不会被修改。');
    const mime=String(file.type||'').toLowerCase(),name=String(file.name||'');
    if(/\.(?:heic|heif)$/i.test(name)||/^image\/hei[cf]$/i.test(mime))fail('这张照片是HEIC格式，请先在相册中导出JPEG副本后选择，原图可以继续保留。');
    if(!accepted.has(mime)||!/^.{1,240}$/u.test(name)||/[\u0000-\u001f\u007f]/.test(name))fail('请选择JPEG、PNG或WebP照片；暂不支持视频、GIF或其它文件。');
    return mime;
  }
  const sha=async bytes=>[...new Uint8Array(await root.crypto.subtle.digest('SHA-256',bytes))].map(value=>value.toString(16).padStart(2,'0')).join('');
  function encode(bytes){let text='';for(let i=0;i<bytes.length;i+=8192)text+=String.fromCharCode(...bytes.subarray(i,i+8192));return root.btoa(text);}
  function byteCount(base64){if(typeof base64!=='string'||!base64||base64.length%4||!/^[A-Za-z0-9+/]+={0,2}$/.test(base64))fail('照片副本不完整，请重新选择。');return base64.length/4*3-(base64.endsWith('==')?2:base64.endsWith('=')?1:0);}
  function validate(entries){
    if(!Array.isArray(entries)||!entries.length||entries.length>maxFiles)fail('一次可以选择1至12张照片，先做一本小回忆册。');
    let total=0;const seen=new Set();
    for(const entry of entries){
      if(!entry||entry.mime!=='image/jpeg'||typeof entry.sha256!=='string'||!/^[a-f0-9]{64}$/.test(entry.sha256)||!Number.isSafeInteger(entry.width)||!Number.isSafeInteger(entry.height)||entry.width<1||entry.height<1||Math.max(entry.width,entry.height)>maxEdge||typeof entry.path!=='string'||!/^photos\/\d{3}\.jpg$/.test(entry.path)||seen.has(entry.path))fail('照片副本的身份或尺寸无效，请重新选择。');
      seen.add(entry.path);const size=byteCount(entry.base64);if(size>maxImageBytes||(total+=size)>maxTotalBytes)fail('照片副本总计超过8MB，请减少几张照片后重试。');
    }
    return {count:entries.length,bytes:total};
  }
  async function pixels(blob){
    if(typeof root.createImageBitmap==='function')try{const bitmap=await root.createImageBitmap(blob,{imageOrientation:'from-image'});return {source:bitmap,width:bitmap.width,height:bitmap.height,close:()=>bitmap.close()};}catch{}
    const url=root.URL.createObjectURL(blob),image=new root.Image();
    try{await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(Error('有一张照片无法读取，请先确认它能在相册中打开，或导出JPEG副本再试。'));image.src=url;});return {source:image,width:image.naturalWidth,height:image.naturalHeight,close:()=>root.URL.revokeObjectURL(url)};}catch(error){root.URL.revokeObjectURL(url);throw error;}
  }
  const jpeg=(canvas,quality)=>new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('照片副本没有生成，请换一张或导出JPEG后重试。')),'image/jpeg',quality));
  async function prepare(files,{onProgress=()=>{}}={}){
    const list=Array.from(files||[]);if(!list.length||list.length>maxFiles)fail('一次可以选择1至12张照片，先做一本小回忆册。');list.forEach(fileType);
    if(list.reduce((sum,file)=>sum+file.size,0)>120*1024*1024)fail('这批原图较大，请分成较小的一组再选择。');
    if(!root.document||!root.crypto?.subtle||typeof root.btoa!=='function')fail('当前浏览器无法准备照片，请使用更新的Chrome、Edge或Safari。');
    const entries=[];
    for(let index=0;index<list.length;index++){
      const file=list[index],originalBytes=await file.arrayBuffer(),originalHash=await sha(originalBytes),image=await pixels(new root.Blob([originalBytes],{type:fileType(file)}));
      try{
        if(!image.width||!image.height||image.width*image.height>80000000)fail('这张照片的像素尺寸过大，请先导出较小的JPEG副本。');
        const canvas=root.document.createElement('canvas'),context=canvas.getContext('2d',{alpha:false});if(!context)fail('当前浏览器无法生成照片副本。');
        let output,width,height;
        for(const edge of [1600,1280,1024]){
          const ratio=Math.min(1,edge/Math.max(image.width,image.height));width=Math.max(1,Math.round(image.width*ratio));height=Math.max(1,Math.round(image.height*ratio));canvas.width=width;canvas.height=height;
          context.fillStyle='#ffffff';context.fillRect(0,0,width,height);context.drawImage(image.source,0,0,width,height);
          for(const quality of [0.84,0.70,0.55]){const blob=await jpeg(canvas,quality);if(blob.size<=maxImageBytes){output=new Uint8Array(await blob.arrayBuffer());break;}}
          if(output)break;
        }
        if(!output)fail('照片副本仍大于1MB，请先导出较小的JPEG副本。');
        entries.push({path:'photos/'+String(index+1).padStart(3,'0')+'.jpg',mime:'image/jpeg',base64:encode(output),sha256:await sha(output),original:{name:file.name,sha256:originalHash,size:file.size},width,height});
        validate(entries);onProgress({completed:index+1,total:list.length});canvas.width=canvas.height=1;
      }finally{image.close();}
    }
    return entries;
  }
  return Object.freeze({prepare,validate,fileType,maxFiles,maxImageBytes,maxTotalBytes,maxOriginalBytes,maxEdge});
});
