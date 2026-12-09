/* Bounded, offline structure diagnostics over collected archive bytes.
 * This is not a visual/semantic review, a score, acceptance or a sync gate. */
import {createHash} from 'node:crypto';

const MiB=1024*1024;
export const RENTAL_REVIEW_LIMITS=Object.freeze({files:32,fileBytes:8*MiB,totalBytes:24*MiB,textBytes:MiB,records:64,images:128,findings:16,actions:8});
const paths={html:'project/index.html',listings:'evidence/listing-sources.json',visuals:'evidence/visual-sources.json',comparison:'outputs/rental-comparison.md',notes:'outputs/project-notes.md'};
const imageMimes=new Set(['image/jpeg','image/png','image/webp','image/gif']);
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const record=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const string=value=>typeof value==='string'&&value.trim().length>0&&value.length<=2048?value.trim():null;
const pick=(value,keys)=>{for(const key of keys){const item=string(value?.[key]);if(item)return item;}return null;};
const idValue=value=>{const result=typeof value==='number'&&Number.isSafeInteger(value)?String(value):string(value);return result&&!/^(?:null|none|unknown|missing|n\/?a|tbd|待核|未知)$/i.test(result)?result:null;};
const digest=value=>{const raw=string(value)?.replace(/^sha256:/,'');return /^[a-f0-9]{64}$/i.test(raw||'')?raw.toLowerCase():null;};
function safePath(value){return typeof value==='string'&&value.length>0&&value.length<=240&&value===value.normalize('NFC')&&!/^[\/]|[\\:%?#\u0000-\u001f\u007f]/.test(value)&&value.split('/').every(part=>part&&part!=='.'&&part!=='..'&&!part.startsWith('.'));}
function pageURL(value){try{if(typeof value!=='string'||value.length>2048)return null;const url=new URL(value);if(!['http:','https:'].includes(url.protocol)||url.username||url.password)return null;url.hash='';return url.href.replace(/\/$/,'');}catch{return null;}}
function artificialURL(value){const url=pageURL(value);if(!url)return false;const host=new URL(url).hostname.toLowerCase();return host==='localhost'||host==='[::1]'||/^127\./.test(host)||/(?:^|\.)(?:invalid|test|example)$/.test(host)||/^(?:www\.)?example\.(?:com|org|net)$/.test(host);}
function markedNonEvidence(value){
  if(!record(value))return false;
  if(['synthetic','simulation','isSynthetic','isDemo','placeholder','isPlaceholder'].some(key=>value[key]===true))return true;
  return ['sourceType','sourceKind','platform','photoStatus','status','kind','type'].some(key=>typeof value[key]==='string'&&/(?:synthetic|fixture|placeholder|mock|dummy|占位|合成|示意)/i.test(value[key]));
}
function collection(value,keys){
  if(Array.isArray(value))return {items:value.slice(0,RENTAL_REVIEW_LIMITS.records),known:value.length<=RENTAL_REVIEW_LIMITS.records};
  if(record(value))for(const key of keys)if(Array.isArray(value[key]))return {items:value[key].slice(0,RENTAL_REVIEW_LIMITS.records),known:value[key].length<=RENTAL_REVIEW_LIMITS.records};
  return {items:[],known:false};
}
function decodeBase64(value,limit){
  if(typeof value!=='string'||value.length%4!==0||value.length>4*Math.ceil(limit/3)||!/^[A-Za-z0-9+/]*={0,2}$/.test(value))return null;
  const bytes=Buffer.from(value,'base64');return bytes.length<=limit&&bytes.toString('base64')===value?bytes:null;
}
function imageHeader(bytes){
  let mime,width,height;
  if(bytes.length>=24&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))&&bytes.subarray(12,16).toString()==='IHDR'){mime='image/png';width=bytes.readUInt32BE(16);height=bytes.readUInt32BE(20);}
  else if(bytes.length>=10&&/^GIF8[79]a$/.test(bytes.subarray(0,6).toString())){mime='image/gif';width=bytes.readUInt16LE(6);height=bytes.readUInt16LE(8);}
  else if(bytes.length>=4&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255){mime='image/jpeg';let offset=2;while(offset+4<=bytes.length){if(bytes[offset++]!==255)break;while(bytes[offset]===255)offset++;const marker=bytes[offset++];if(marker===217||marker===218)break;if(marker===1||marker>=208&&marker<=215)continue;if(offset+2>bytes.length)break;const length=bytes.readUInt16BE(offset);if(length<2||offset+length>bytes.length)break;if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker)&&length>=7){height=bytes.readUInt16BE(offset+3);width=bytes.readUInt16BE(offset+5);break;}offset+=length;}}
  else if(bytes.length>=30&&bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP'&&bytes.readUInt32LE(4)+8===bytes.length){mime='image/webp';const kind=bytes.subarray(12,16).toString();if(kind==='VP8X'){width=1+bytes.readUIntLE(24,3);height=1+bytes.readUIntLE(27,3);}else if(kind==='VP8 '&&bytes.subarray(23,26).equals(Buffer.from([157,1,42]))){width=bytes.readUInt16LE(26)&16383;height=bytes.readUInt16LE(28)&16383;}else if(kind==='VP8L'&&bytes[20]===47){width=1+(bytes[21]|(bytes[22]&63)<<8);height=1+((bytes[22]>>6)|bytes[23]<<2|(bytes[24]&15)<<10);}}
  return Number.isSafeInteger(width)&&Number.isSafeInteger(height)&&width>0&&height>0&&Math.max(width,height)<=65535&&width*height<=64e6?{mime,width,height,tiny:width<=16||height<=16||bytes.length<128}:null;
}
function attributeText(value){return value.replace(/&(?:amp|quot|apos|lt|gt|#(?:x[\da-f]+|\d+));/gi,entity=>{const known={'&amp;':'&','&quot;':'"','&apos;':"'",'&lt;':'<','&gt;':'>'};if(known[entity.toLowerCase()])return known[entity.toLowerCase()];const number=entity[2]?.toLowerCase()==='x'?parseInt(entity.slice(3,-1),16):parseInt(entity.slice(2,-1),10);return Number.isSafeInteger(number)&&number>=0&&number<=0x10ffff?String.fromCodePoint(number):'';});}
function imageTags(html){
  const result=[];const regex=/<img\b(?:[^"'<>]|"[^"]*"|'[^']*')*>/gi;let match;
  while((match=regex.exec(html))&&result.length<RENTAL_REVIEW_LIMITS.images){const attrs={};const attributes=/([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;let item;while((item=attributes.exec(match[0].slice(4,-1))))attrs[item[1].toLowerCase()]=attributeText(item[2]??item[3]??item[4]??'');result.push(attrs);}return result;
}
function relativeImagePath(reference){if(typeof reference!=='string'||/^[\/]|^[a-z][a-z0-9+.-]*:|[\\%?#\u0000-\u001f]/i.test(reference))return null;const parts=['project'];for(const part of reference.split('/')){if(!part||part==='.')continue;if(part==='..'){if(!parts.length)return null;parts.pop();}else parts.push(part);}const result=parts.join('/');return safePath(result)?result:null;}
function visibleText(html){return html.replace(/<!--[\s\S]*?-->|<(?:script|style)\b[^>]*>[\s\S]*?<\/(?:script|style)\s*>/gi,' ').replace(/<[^>]*>/g,' ').replace(/data:image\/[^\s"'<>]+/gi,' ').slice(0,MiB);}

/** Return diagnostics without echoing source text, URLs, IDs, goals or fields. */
export function reviewRentalArtifacts(artifacts,{goal}={}){
  const findings=[],nextActions=[],add=(code,detail,action)=>{if(!findings.some(item=>item.code===code)&&findings.length<RENTAL_REVIEW_LIMITS.findings)findings.push({code,detail});if(action&&!nextActions.includes(action)&&nextActions.length<RENTAL_REVIEW_LIMITS.actions)nextActions.push(action);};
  const files={},index=new Map(),decoded=new Map();let archiveValid=true,total=0;
  for(const key of Object.keys(paths))files[key]='missing';
  const unknown=()=>({stage:'unknown',findings:[{code:'structure_only',detail:'这是有界的归档结构诊断，不是看图、内容质量检查或交付确认。'},...findings].slice(0,RENTAL_REVIEW_LIMITS.findings),observed:{diagnostic:'structure_only',files,listingCount:null,listingRecords:0,linkedPhotoCount:0,scopeOverride:'unknown'},nextActions:nextActions.length?nextActions:['导师先核对本次实际归档文件，再继续补充可读的房源比较。']});
  if(!Array.isArray(artifacts)||artifacts.length>RENTAL_REVIEW_LIMITS.files){add('archive_input_unknown','归档输入格式或数量超出结构诊断范围。');return unknown();}
  for(const item of artifacts){
    if(!record(item)||!safePath(item.path)||index.has(item.path.toLowerCase())){archiveValid=false;continue;}
    const expected=digest(item.sha256),size=typeof item.base64==='string'?Math.floor(item.base64.length/4)*3-(item.base64.endsWith('==')?2:item.base64.endsWith('=')?1:0):Infinity;
    if(!expected||size<0||size>RENTAL_REVIEW_LIMITS.fileBytes||(total+=size)>RENTAL_REVIEW_LIMITS.totalBytes){archiveValid=false;continue;}
    index.set(item.path.toLowerCase(),{...item,expected,size});
  }
  function bytesFor(item){if(!item)return null;if(decoded.has(item.path))return decoded.get(item.path);const bytes=decodeBase64(item.base64,RENTAL_REVIEW_LIMITS.fileBytes);const value=bytes&&hash(bytes)===item.expected?bytes:null;decoded.set(item.path,value);return value;}
  const texts={};for(const [key,path]of Object.entries(paths)){const item=index.get(path);if(!item)continue;if(item.size>(key==='html'?RENTAL_REVIEW_LIMITS.fileBytes:RENTAL_REVIEW_LIMITS.textBytes)){files[key]='too_large';continue;}const bytes=bytesFor(item);if(!bytes){files[key]='unreadable';continue;}try{texts[key]=new TextDecoder('utf-8',{fatal:true}).decode(bytes);files[key]=texts[key].trim()?'present':'empty';}catch{files[key]='unreadable';}}
  if(!archiveValid)add('archive_input_unknown','部分归档描述无效或超限；未据此补算候选或图像。');
  let listingsValue,visualsValue;for(const key of ['listings','visuals'])if(files[key]==='present')try{const value=JSON.parse(texts[key]);if(key==='listings')listingsValue=value;else visualsValue=value;}catch{files[key]='unreadable';}
  const listingRows=collection(listingsValue,['listings','candidates','properties','homes']),visualRows=collection(visualsValue,['visuals','images','photos','items']);
  let listingUnknown=!listingRows.known,excludedListings=0,unavailable=0;const entries=[];
  for(const value of listingRows.items){
    if(!record(value)){listingUnknown=true;continue;}
    const source=pageURL(pick(value,['sourceUrl','sourceURL','pageUrl','url','listingUrl','link']));
    if(markedNonEvidence(value)||markedNonEvidence(listingsValue)||source&&artificialURL(source)){excludedListings++;continue;}
    if(!source){listingUnknown=true;continue;}
    const platform=pick(value,['platform','site','source'])||new URL(source).hostname,external=idValue(value.listingId??value.listingID??value.houseId??value.propertyId),id=idValue(value.id??value.ref??value.key),unit=idValue(value.unitId),duplicate=idValue(value.duplicateOf??value.duplicate_of);
    if(['unavailable','rented','closed','已出租'].includes(value.availability??value.status)||value.available===false)unavailable++;
    entries.push({raw:value,source,platform,external,id,unit,duplicate,parent:entries.length});
  }
  const root=i=>{let n=i;for(let depth=0;depth<entries.length&&entries[n].parent!==n;depth++)n=entries[n].parent;return n;},join=(a,b)=>{entries[root(b)].parent=root(a);};
  const identities=new Map(),aliases=new Map(),pages=new Map();
  entries.forEach((entry,i)=>{
    for(const key of ['page:'+entry.source,...(entry.external?['external:'+entry.platform.toLowerCase()+':'+entry.external]:[]),...(entry.unit?['unit:'+entry.platform.toLowerCase()+':'+entry.unit]:[])]){if(identities.has(key))join(identities.get(key),i);else identities.set(key,i);}
    for(const alias of [entry.id,entry.external].filter(Boolean)){if(!aliases.has(alias))aliases.set(alias,new Set());aliases.get(alias).add(i);}
    if(!pages.has(entry.source))pages.set(entry.source,new Set());pages.get(entry.source).add(i);
  });
  entries.forEach((entry,i)=>{if(!entry.duplicate)return;const matches=aliases.get(entry.duplicate);if(matches?.size===1)join(i,[...matches][0]);else listingUnknown=true;});
  const groups=[...new Set(entries.map((_e,i)=>root(i)))],groupIndex=new Map(groups.map((value,i)=>[value,i+1]));
  function associated(value,inherited){
    if(inherited!==undefined)return root(inherited);const ref=idValue(value.listingRef??value.listing_ref??value.listingId??value.houseId??value.propertyId),explicit=ref?aliases.get(ref):null;
    if(explicit?.size){const resolved=new Set([...explicit].map(root));if(resolved.size===1)return [...resolved][0];return null;}
    const page=pageURL(pick(value,['pageUrl','pageURL','listingUrl','sourcePage'])),found=page?pages.get(page):null;if(found){const resolved=new Set([...found].map(root));if(resolved.size===1)return [...resolved][0];}return null;
  }
  const assets=new Map(),htmlAssets=new Set();let tinyAssets=0,unreadableImages=0;
  function admitImage(bytes,declared){const info=bytes&&imageHeader(bytes);if(!info||declared&&!imageMimes.has(declared)||declared&&info.mime!==declared){unreadableImages++;return null;}if(info.tiny){tinyAssets++;return null;}const sha=hash(bytes);assets.set(sha,info);return sha;}
  for(const item of index.values())if(imageMimes.has(item.mime)){const bytes=bytesFor(item);if(bytes)admitImage(bytes,item.mime);else unreadableImages++;}
  const htmlRefs=[];for(const attrs of imageTags(texts.html||'')){
    if(attrs['data-synthetic']==='true'||attrs['data-placeholder']==='true'||/(?:placeholder|占位图|合成示例)/i.test(attrs.alt||''))continue;
    let imageHash=null;const reference=attrs.src||'',inline=/^data:(image\/(?:jpeg|png|webp|gif));base64,([a-z0-9+/=\s]+)$/i.exec(reference);
    if(inline){const bytes=decodeBase64(inline[2].replace(/\s/g,''),RENTAL_REVIEW_LIMITS.fileBytes);imageHash=admitImage(bytes,inline[1].toLowerCase());}
    else{const rel=relativeImagePath(reference),file=rel?index.get(rel.toLowerCase()):null;if(file&&imageMimes.has(file.mime))imageHash=admitImage(bytesFor(file),file.mime);}
    if(imageHash){htmlAssets.add(imageHash);const listingRef=attrs['data-listing-ref']||attrs['data-listing-id']||attrs['data-property-id'];if(listingRef)htmlRefs.push({value:{listingRef,sourceType:attrs['data-source-type']||'unknown',sha256:imageHash,photoStatus:'available'},fromHTML:true});}
  }
  const sources=visualRows.items.map(value=>({value,fromHTML:false}));entries.forEach((entry,i)=>{for(const key of ['photos','images','visuals'])if(Array.isArray(entry.raw[key]))for(const value of entry.raw[key].slice(0,RENTAL_REVIEW_LIMITS.records))sources.push({value,inherited:i});});sources.push(...htmlRefs);
  let visualUnknown=!visualRows.known&&sources.length===0,excludedVisuals=0,unmatchedVisuals=0,unboundVisuals=0;const linked=new Map();
  for(const {value,inherited,fromHTML}of sources.slice(0,RENTAL_REVIEW_LIMITS.images)){
    if(!record(value)){visualUnknown=true;continue;}if(markedNonEvidence(value)||markedNonEvidence(visualsValue)||artificialURL(pick(value,['sourceUrl','sourceURL','imageUrl'])||'')){excludedVisuals++;continue;}
    const status=pick(value,['photoStatus','status']);if(['missing','unavailable','unknown','placeholder','error'].includes(status?.toLowerCase())||value.available===false)continue;
    const type=(pick(value,['sourceType','source_type','type','kind'])||'unknown').toLowerCase(),kind=['screenshot','page_screenshot','page-screenshot','页面截图'].includes(type)?'screenshot':['listing_photo','listing-photo','learner_photo','public_listing_photo','photo','房源照片'].includes(type)?'photo':'unknown';
    if(/annotat|collage|product|floor.?plan|标注|商品|平面图/.test(type)){excludedVisuals++;continue;}
    const hashValue=digest(value.sha256??value.hash??value.fileSha256??value.imageHash??value.asset?.sha256),local=pick(value,['localPath','artifactPath','filePath','path'])||pick(value.asset,['path','localPath']);let matched=hashValue&&assets.has(hashValue);
    if(matched&&local&&!fromHTML){const file=safePath(local)?index.get(local.toLowerCase()):null;matched=safePath(local)&&(file?file.expected===hashValue&&!!bytesFor(file):htmlAssets.has(hashValue));}
    if(!matched){unmatchedVisuals++;continue;}const listing=associated(value,inherited);if(listing===null){unboundVisuals++;continue;}if(kind==='unknown')visualUnknown=true;
    if(!linked.has(hashValue))linked.set(hashValue,{groups:new Set(),kinds:new Set()});linked.get(hashValue).groups.add(listing);linked.get(hashValue).kinds.add(kind);
  }
  if(sources.length>RENTAL_REVIEW_LIMITS.images)visualUnknown=true;
  const counts=new Map(groups.map(group=>[group,{listing:groupIndex.get(group),linkedViews:0,listingPhotos:0,screenshots:0,unclassifiedViews:0}]));let shared=0,linkedViews=0,photoCount=0,screenshotCount=0;
  for(const asset of linked.values()){if(asset.groups.size!==1){shared++;visualUnknown=true;continue;}const value=counts.get([...asset.groups][0]);value.linkedViews++;linkedViews++;if(asset.kinds.size!==1){value.unclassifiedViews++;visualUnknown=true;}else if(asset.kinds.has('photo')){value.listingPhotos++;photoCount++;}else if(asset.kinds.has('screenshot')){value.screenshots++;screenshotCount++;}else value.unclassifiedViews++;}
  const textsForHints=[visibleText(texts.html||''),texts.comparison||'',texts.notes||''],hintEvidence=Object.entries({html:textsForHints[0],comparison:textsForHints[1],notes:textsForHints[2]}),patterns={monthlyCost:/月租|租金|月(?:度|费|支出)|每月|monthly|recurring|rentMonthly/i,upfrontCash:/首(?:笔|期)|初期现金|押金|押[一二三\d]付|中介费|upfront|deposit|initial.?cash|cash at move/i,commute:/通勤|到站|步行|地铁|commute|transit|door.to.door/i,scenarioTradeoffs:/利弊|取舍|优点|缺点|优势|劣势|适合|不适合|可优先|生活需要|居住|户型|空间|宠物|trade.?off|pros|cons|scenario|conditional|suitab/i,risks:/风险|未知|待核|待确认|未核|核实|噪声|潮湿|漏水|unknown|risk|unverified|needs.?confirm/i};
  const analysisHints=Object.fromEntries(Object.entries(patterns).map(([key,pattern])=>{const evidence=hintEvidence.filter(([_name,value])=>pattern.test(value)).map(([name])=>paths[name]);return [key,{status:evidence.length?'present':hintEvidence.some(([_name,value])=>value.trim())?'not_observed':'unknown',evidencePaths:evidence}];}));
  const scopeOverride=typeof goal==='string'&&goal.length<=4000&&/(?:只(?:看|要|找|比较|选)(?:这|一|1|一个|一套)|仅(?:看|要|找)(?:这|一|1)|only (?:one|1)|single (?:listing|candidate))/i.test(goal)?'possible':'unknown';
  add('structure_only','这是归档结构诊断；候选、图像字节关联和文字线索均不表示画面已审、美观、推荐质量或交付已通过。');
  if(files.html!=='present')add('comparison_html_missing','尚无可读取的当前房源图文对比页面。','导师继续制作或补齐当前房源图文对比页面，再实际打开检查。');
  if(files.comparison!=='present')add('comparison_markdown_missing','尚无可读取的选房依据与待核Markdown。','导师补充可读的比较依据、未知和下一项核实。');
  if(listingUnknown)add('listing_evidence_unknown','房源证据缺失、部分格式无法确定或重复关系不明确，未把不确定记录算成已核对候选。','导师整理实际房源来源和重复关系，补充可追溯的候选。');
  if(groups.length===1)add('single_listing_sample','当前可关联证据只显示1个不同房源，属于阶段性样本，不能据此完成候选对比。','导师在约定范围内继续查找可比较的不同房源；如本人只看这一套，明确该范围和仍待核项。');
  else if(groups.length===0)add('no_observed_listing','尚未从这次归档中确定真实来源的不同房源候选。','导师补实际来源记录，合成或占位资料单独标明。');
  if(linkedViews===1)add('single_view_sample','当前仅1个可核字节并关联房源的图像视图，无法据此判断重要空间、不同角度或房屋现状。','导师继续取得可用的不同角度照片或页面视图，实际看图后补具体观察。');
  else if(linkedViews===0)add('no_linked_photo','尚无图像字节与房源可靠对应的已归档视图；文字记录或图片地址不等于已取得图像。','导师补齐实际图像、来源页及路径/hash关联，再实际看图。');
  if(groups.length>1&&[...counts.values()].some(item=>item.linkedViews<=1))add('limited_views_per_listing','部分候选至多1个可关联视图，重要空间与角度覆盖仍待导师实际检查。','导师继续取得能访问的重要空间或不同角度图，逐图记录实际所见；无法取得的如实保留缺口。');
  if(unmatchedVisuals||unboundVisuals||shared||visualUnknown||unreadableImages)add('photo_links_unknown','部分图像的格式、字节、房源归属或共享关系无法可靠确定，未当作独立实拍覆盖。','导师核对图像归属与原件hash，不能以同图或未关联图补足多个房源。');
  if(screenshotCount)add('screenshots_are_views','页面截图只计已取得视图，不当作房源原照、全景或实际看房。');
  if(tinyAssets||excludedVisuals||excludedListings)add('non_evidence_excluded','明确合成、占位或极小图片未计作真实房源及照片覆盖。');
  const lacking=Object.entries(analysisHints).filter(([_key,value])=>value.status!=='present').map(([key])=>({monthlyCost:'持续月开支',upfrontCash:'首笔现金',commute:'通勤口径',scenarioTradeoffs:'生活场景利弊',risks:'风险与待核'}[key]));
  if(lacking.length)add('analysis_structure_not_observed','尚未观察到完整的'+lacking.join('、')+'文字结构线索；关键词出现也只代表线索，不是分析质量已通过。','导师围绕本人预算、通勤与居住需要补有依据的取舍和最重要风险，再自审当前结果。');
  if(scopeOverride==='possible')add('scope_override_unconfirmed','目标可能限定只看单个样本；程序未替本人确认范围，也未据此把缺口改成通过。');
  const stage=groups.length===1||groups.length>0&&linkedViews===1?'initial_sample':groups.length>=2&&files.html==='present'&&files.comparison==='present'?'comparison_draft':groups.length>0||files.html==='present'||files.comparison==='present'?'needs_review':'unknown';
  if(!nextActions.length)nextActions.push('导师实际审看当前照片与页面，指出具体可补问题并继续优化；结构线索齐全不表示本人已验收。');
  return {stage,findings,observed:{diagnostic:'structure_only',files,listingCount:listingUnknown?null:groups.length,observedListingCount:groups.length,listingEvidenceStatus:listingUnknown?'unknown':'observed',listingRecords:listingRows.items.length,duplicateRecords:entries.length-groups.length,excludedSyntheticListings:excludedListings,unavailableListingRecords:unavailable,sourceCount:new Set(entries.map(item=>new URL(item.source).hostname)).size,linkedPhotoCount:linkedViews,listingPhotoCount:photoCount,screenshotCount,perListing:[...counts.values()],htmlImageAssets:htmlAssets.size,unlinkedVisualRecords:unmatchedVisuals+unboundVisuals,sharedImageAssets:shared,photoAssociationStatus:visualUnknown||unmatchedVisuals||unboundVisuals||shared||unreadableImages?'unknown':'observed',analysisHints,scopeOverride},nextActions};
}
