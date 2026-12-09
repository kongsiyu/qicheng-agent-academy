import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {deflateSync} from 'node:zlib';
import {reviewRentalArtifacts,RENTAL_REVIEW_LIMITS} from '../harness/plugin/core/rental-review.mjs';

const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const artifact=(path,value,mime='application/json')=>{const bytes=Buffer.isBuffer(value)?value:Buffer.from(typeof value==='string'?value:JSON.stringify(value));return {path,mime,base64:bytes.toString('base64'),sha256:sha(bytes)};};
const source=(id,extra={})=>({id,platform:'公开房源页',sourceUrl:'https://housing.academy.cn/listing/'+id,listingId:'unit-'+id,availability:'unknown',duplicateOf:null,facts:[],...extra});
const visual=(listingRef,bytes,path,extra={})=>({id:'view-'+listingRef,listingRef,sourceType:'listing_photo',sourceUrl:'https://images.academy.cn/'+listingRef+'.png',pageUrl:'https://housing.academy.cn/listing/'+listingRef,localPath:path,sha256:sha(bytes),photoStatus:'available',source:'tool',...extra});
const fixtures={listings:items=>artifact('evidence/listing-sources.json',{schemaVersion:1,listings:items}),visuals:items=>artifact('evidence/visual-sources.json',{schemaVersion:1,visuals:items}),html:html=>artifact('project/index.html',html,'text/html'),md:text=>artifact('outputs/rental-comparison.md',text,'text/markdown'),notes:text=>artifact('outputs/project-notes.md',text,'text/markdown')};
function crc32(bytes){let crc=0xffffffff;for(const byte of bytes){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^0xffffffff)>>>0;}
// Real encoded image fixture bytes, not a claim that a house was photographed.
function png(seed=1,width=96,height=64){const chunk=(name,data)=>{const type=Buffer.from(name),head=Buffer.alloc(4),tail=Buffer.alloc(4);head.writeUInt32BE(data.length);tail.writeUInt32BE(crc32(Buffer.concat([type,data])));return Buffer.concat([head,type,data,tail]);},header=Buffer.alloc(13),raw=Buffer.alloc(height*(width*3+1));header.writeUInt32BE(width);header.writeUInt32BE(height,4);header[8]=8;header[9]=2;for(let y=0;y<height;y++)for(let x=0;x<width;x++){const at=y*(width*3+1)+1+x*3;raw[at]=(x*3+seed)%256;raw[at+1]=(y*7+seed)%256;raw[at+2]=(x*y+seed)%256;}return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);}
const codes=report=>new Set(report.findings.map(item=>item.code));

test('one source and one screenshot produce a factual inventory without judging the teaching stage or prescribing more sources',()=>{
  const bytes=png(),path='evidence/current-room-screen.png',report=reviewRentalArtifacts([fixtures.listings([source('A')]),fixtures.visuals([visual('A',bytes,path,{sourceType:'screenshot',sourceUrl:null})]),artifact(path,bytes,'image/png'),fixtures.notes('已查看公开页面。租金1500，押金与水电待核，下一步继续补图。')]);
  assert.equal(report.stage,'unassessed');assert.equal(report.observed.listingCount,1);assert.equal(report.observed.linkedPhotoCount,1);assert.equal(report.observed.listingPhotoCount,0);assert.equal(report.observed.screenshotCount,1);assert.deepEqual(report.observed.perListing,[{listing:1,linkedViews:1,listingPhotos:0,screenshots:1,unclassifiedViews:0}]);assert.equal(report.observed.files.html,'missing');assert.equal(report.observed.files.comparison,'missing');
  for(const code of ['coverage_inventory','comparison_html_missing','comparison_markdown_missing','screenshots_are_views','structure_only'])assert.ok(codes(report).has(code),code);
  for(const code of ['single_listing_sample','single_view_sample','limited_views_per_listing'])assert.equal(codes(report).has(code),false,code);
  assert.equal(report.nextActions.length,1);assert.doesNotMatch(report.nextActions.join(' '),/继续查找|更多房源|不同角度|补齐|制作.*页面/);
});

test('different units and explicit duplicate records are counted by actual source identity, not by card or picture count',()=>{
  const a=png(1),b=png(2),listings=[source('A'),source('A-ad',{listingId:'unit-A',duplicateOf:'A',sourceUrl:'https://housing.academy.cn/ad/A'}),source('B')],report=reviewRentalArtifacts([fixtures.listings(listings),fixtures.visuals([visual('A',a,'materials/photos/001.png'),visual('B',b,'evidence/B.png',{sourceType:'screenshot'})]),fixtures.html('<!doctype html><h1>两处待核候选</h1><img src="data:image/png;base64,'+a.toString('base64')+'">'),artifact('evidence/B.png',b,'image/png'),fixtures.md('每月总费用与押金、首期现金分开。通勤按高峰估计。A适合重预算，B空间更大但有噪声未知，现场待核。')]);
  assert.equal(report.stage,'unassessed');assert.equal(report.observed.listingCount,2);assert.equal(report.observed.listingRecords,3);assert.equal(report.observed.duplicateRecords,1);assert.equal(report.observed.linkedPhotoCount,2);assert.equal(report.observed.screenshotCount,1);assert.equal(report.observed.listingPhotoCount,1);assert.equal(codes(report).has('limited_views_per_listing'),false);assert.equal(report.observed.photoAssociationStatus,'observed');assert.ok(Object.values(report.observed.analysisHints).every(hint=>hint.status==='present'));
  assert.equal('passed' in report,false);assert.equal('score' in report,false);assert.ok(codes(report).has('structure_only'));assert.equal(report.nextActions.length,1,'the only reminder conditions evidence review on the learner’s current decision');
});

test('common evidence variants associate through exact IDs, nested assets and source page without guessing textual titles',()=>{
  const a=png(3),b=png(4),report=reviewRentalArtifacts([artifact('evidence/listing-sources.json',{candidates:[{ref:'alpha',site:'S',url:'https://housing.academy.cn/detail/101',houseId:'101'},{ref:'beta',site:'S',url:'https://housing.academy.cn/detail/102',houseId:'102'}]}),artifact('evidence/visual-sources.json',{images:[{listingId:'101',source_type:'listing_photo',status:'loaded',asset:{path:'outputs/alpha.png',sha256:sha(a)}},{pageUrl:'https://housing.academy.cn/detail/102',type:'page_screenshot',localPath:'evidence/beta.png',hash:'sha256:'+sha(b),status:'available'}]}),artifact('outputs/alpha.png',a,'image/png'),artifact('evidence/beta.png',b,'image/png')]);
  assert.equal(report.observed.listingCount,2);assert.equal(report.observed.linkedPhotoCount,2);assert.equal(report.observed.perListing[0].listingPhotos,1);assert.equal(report.observed.perListing[1].screenshots,1);assert.equal(report.observed.photoAssociationStatus,'observed');assert.equal(report.stage,'unassessed');
});

test('one actual image reused across distinct listings cannot inflate independent photo coverage',()=>{
  const bytes=png(5),report=reviewRentalArtifacts([fixtures.listings([source('A'),source('B')]),fixtures.visuals([visual('A',bytes,'evidence/shared.png'),visual('B',bytes,'evidence/shared.png')]),artifact('evidence/shared.png',bytes,'image/png')]);
  assert.equal(report.observed.listingCount,2);assert.equal(report.observed.sharedImageAssets,1);assert.equal(report.observed.linkedPhotoCount,0);assert.equal(report.observed.photoAssociationStatus,'unknown');assert.ok(codes(report).has('photo_links_unknown'));assert.ok(report.observed.perListing.every(item=>item.linkedViews===0));
});

test('empty URLs, explicit synthetic evidence and tiny placeholders do not become real candidates or views',()=>{
  const bytes=png(),tiny=png(1,1,1),report=reviewRentalArtifacts([fixtures.listings([source('A'),source('fake',{sourceType:'synthetic'}),{id:'empty',sourceUrl:''}]),fixtures.visuals([visual('A',bytes,'evidence/fake.png',{sourceType:'synthetic'}),visual('A',tiny,'evidence/icon.png'),visual('A',bytes,'evidence/missing.png')]),artifact('evidence/fake.png',bytes,'image/png'),artifact('evidence/icon.png',tiny,'image/png')]);
  assert.equal(report.observed.observedListingCount,1);assert.equal(report.observed.listingCount,null,'partially unparseable source set is not an exact known total');assert.equal(report.observed.excludedSyntheticListings,1);assert.equal(report.observed.linkedPhotoCount,0);assert.ok(codes(report).has('non_evidence_excluded'));assert.ok(codes(report).has('photo_links_unknown'));assert.equal(report.stage,'unassessed');
  const demo=reviewRentalArtifacts([fixtures.listings([source('S',{platform:'LOCAL_SYNTHETIC_ONLY'})])]);assert.equal(demo.observed.observedListingCount,0);assert.equal(demo.stage,'unassessed');
});

test('wrong byte hashes, invalid encodings and malformed image signatures yield diagnostics without executing or guessing',()=>{
  const bytes=png(),corrupt=artifact('evidence/view.png',bytes,'image/png');corrupt.base64=Buffer.from('different actual bytes').toString('base64');const report=reviewRentalArtifacts([fixtures.listings([source('A')]),fixtures.visuals([visual('A',bytes,corrupt.path)]),corrupt]);assert.equal(report.observed.linkedPhotoCount,0);assert.ok(codes(report).has('photo_links_unknown'));
  for(const malformed of [Buffer.from([255,216,255,255,255,255,255]),Buffer.from('not a supported image')])assert.doesNotThrow(()=>reviewRentalArtifacts([fixtures.listings([source('A')]),fixtures.visuals([visual('A',malformed,'evidence/broken.jpg')]),artifact('evidence/broken.jpg',malformed,'image/jpeg')]));
  const bad=reviewRentalArtifacts([{...fixtures.listings([source('A')]),base64:'=AAA'},fixtures.visuals([])]);assert.equal(bad.stage,'unassessed');assert.equal(bad.observed.files.listings,'unreadable');assert.equal(bad.observed.listingCount,null);
});

test('unrecognized JSON structure and ambiguous photo references are unknown instead of recursively counting arbitrary private objects',()=>{
  const bytes=png(),report=reviewRentalArtifacts([artifact('evidence/listing-sources.json',{private:{candidates:[source('hidden')]}}),fixtures.visuals([visual('hidden',bytes,'evidence/p.png')]),artifact('evidence/p.png',bytes,'image/png')]);assert.equal(report.observed.listingCount,null);assert.equal(report.observed.observedListingCount,0);assert.equal(report.observed.linkedPhotoCount,0);assert.ok(codes(report).has('listing_evidence_unknown'));
  const vague=reviewRentalArtifacts([fixtures.listings([source('A'),source('B')]),fixtures.visuals([{title:'looks like room A',localPath:'evidence/p.png',sha256:sha(bytes),sourceType:'listing_photo'}]),artifact('evidence/p.png',bytes,'image/png')]);assert.equal(vague.observed.linkedPhotoCount,0);assert.equal(vague.observed.photoAssociationStatus,'unknown');
});

test('structure keywords and model completion claims cannot assess the teaching stage or leak source fields',()=>{
  const secret='PRIVATE_UNRELATED_FIELD_NEVER_ECHO',bytes=png(),report=reviewRentalArtifacts([fixtures.listings([source('A',{privateKey:secret,phone:secret})]),fixtures.visuals([visual('A',bytes,'evidence/A.png',{detail:secret})]),artifact('evidence/A.png',bytes,'image/png'),fixtures.html('<!doctype html><h1>已完成</h1><p>每月租金、押金首期现金、通勤、优缺点、风险待核</p>'),fixtures.md('每月总开支；首笔现金；通勤；空间利弊；未知风险。全部通过只是模型声明。')],{goal:'只看这一套。'+secret});
  assert.equal(report.stage,'unassessed');assert.equal('scopeOverride' in report.observed,false);assert.equal(codes(report).has('scope_override_unconfirmed'),false);assert.ok(Object.values(report.observed.analysisHints).every(item=>item.status==='present'));assert.equal(JSON.stringify(report).includes(secret),false);assert.equal(JSON.stringify(report).includes('https://'),false);assert.equal('completed' in report,false);assert.equal('quality' in report,false);assert.equal(report.nextActions.length,1);
});

test('only data bytes or explicitly linked archived images support HTML views; inaccessible src and image-looking names are not evidence',()=>{
  const bytes=png(7),report=reviewRentalArtifacts([fixtures.listings([source('A')]),fixtures.html('<!doctype html><img data-listing-ref="A" data-source-type="listing_photo" src="../outputs/A.png"><img src="https://images.academy.cn/not-fetched.png">'),artifact('outputs/A.png',bytes,'image/png')]);
  assert.equal(report.observed.linkedPhotoCount,1);assert.equal(report.observed.listingPhotoCount,1);assert.equal(report.observed.htmlImageAssets,1);assert.equal(report.observed.observedListingCount,1);assert.equal(report.stage,'unassessed');
});

test('diagnostics stay bounded when archives, JSON text or record arrays exceed the review budget',()=>{
  const oversized=reviewRentalArtifacts(Array.from({length:33},(_,i)=>artifact('outputs/'+i+'.txt','x','text/plain')));assert.equal(oversized.stage,'unassessed');
  const json=artifact('evidence/listing-sources.json',' '.repeat(RENTAL_REVIEW_LIMITS.textBytes+1)),large=reviewRentalArtifacts([json]);assert.equal(large.observed.files.listings,'too_large');assert.equal(large.observed.listingCount,null);
  const many=reviewRentalArtifacts([fixtures.listings(Array.from({length:70},(_,i)=>source('record-'+i))),fixtures.visuals([])]);assert.equal(many.observed.listingCount,null);assert.equal(many.observed.observedListingCount,64);assert.ok(many.findings.length<=RENTAL_REVIEW_LIMITS.findings);assert.ok(many.nextActions.length<=RENTAL_REVIEW_LIMITS.actions);assert.ok(JSON.stringify(many).length<16000);
});

test('the same one-home evidence stays identical across selection, furnishing, narrow-check, pause and broad-search goals',()=>{
  const bytes=png(9),files=[fixtures.listings([source('A')]),fixtures.visuals([visual('A',bytes,'evidence/A.png')]),artifact('evidence/A.png',bytes,'image/png'),fixtures.notes('当前处理本人指定房源。')],baseline=reviewRentalArtifacts(files);
  for(const goal of ['我已经选好这套房，现在只做软装。','只核这套押一付一怎么算。','先暂停，之后再说。','不要只看这一套，想比较整个区域。','之前想广搜，现在已经选定A，不再比较房源。']){
    const report=reviewRentalArtifacts(files,{goal});assert.deepEqual(report,baseline,'initial goal text cannot become a teaching-stage or task classifier');assert.equal(report.stage,'unassessed');assert.equal('scopeOverride' in report.observed,false);
  }
});

test('missing comparison files or analysis words stay observations without assigning out-of-stage work',()=>{
  const files=[fixtures.notes('请先解释押二付一这一项。')],report=reviewRentalArtifacts(files),empty=reviewRentalArtifacts([]);
  assert.equal(report.stage,'unassessed');assert.equal(report.observed.files.html,'missing');assert.equal(report.observed.files.comparison,'missing');assert.equal(report.observed.analysisHints.commute.status,'not_observed');assert.ok(codes(report).has('analysis_structure_not_observed'));
  assert.equal(empty.stage,'unassessed');assert.equal(empty.observed.observedListingCount,0);assert.equal(empty.observed.linkedPhotoCount,0);assert.deepEqual(report.nextActions,empty.nextActions,'missing materials and fields do not prescribe creating every expected artifact');
  for(const result of [report,empty]){assert.equal(result.nextActions.length,1);assert.doesNotMatch(result.nextActions.join(' '),/查找|补齐|更多|角度|HTML|Markdown|制作|完整/);assert.equal('failed' in result,false);assert.equal('completed' in result,false);}
});
