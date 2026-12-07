#!/usr/bin/env node
/* Local-only browser exercise. Never used by production or the public site.
 * Controller routes require a test-only token not exposed in simulated pages. */
'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {createRentalSimulation}=require('./rental-simulation.cjs');
const args=process.argv.slice(2),option=name=>{const i=args.indexOf(name);return i<0?undefined:args[i+1];},port=Number(option('--port')||18790),controlFile=path.resolve(option('--control-file')||path.join(os.tmpdir(),'qicheng-rental-fixture-control.json'));
if(!Number.isSafeInteger(port)||port<0||port>65535)throw Error('Invalid local fixture port.');
const photoPath=option('--photo'),photoSourceUrl=option('--photo-source-url');let photos=[];
if(photoPath||photoSourceUrl){
  if(!photoPath||!path.isAbsolute(photoPath)||!photoSourceUrl)throw Error('Optional photo requires --photo /absolute/image and --photo-source-url https://original-source.');
  const stat=fs.statSync(photoPath);if(!stat.isFile()||stat.size<1||stat.size>8*1024*1024)throw Error('The explicitly selected fixture photo must be a regular image no larger than 8 MiB.');
  const bytes=fs.readFileSync(photoPath),mime=bytes[0]===0xff&&bytes[1]===0xd8?'image/jpeg':bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))?'image/png':bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP'?'image/webp':null;
  if(!mime)throw Error('The selected fixture photo must contain JPEG, PNG or WebP image bytes.');
  photos=[{id:'room',bytes,mime,filename:path.basename(photoPath),sourceUrl:photoSourceUrl,sourceType:'public_listing_photo'}];
}
const simulation=createRentalSimulation({now:Date.now,photos}),controlToken=crypto.randomBytes(24).toString('hex');
const server=http.createServer(async(req,res)=>{
  const route=new URL(req.url,'http://127.0.0.1').pathname;
  if(!route.startsWith('/__fixture/'))return simulation.handler(req,res);
  res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','no-store');
  if(req.headers['x-fixture-control']!==controlToken){res.statusCode=403;res.end(JSON.stringify({error:'test_controller_required',notice:'Only the exercise operator can change simulated authorization/replies.'}));return;}
  try{
    let body={};if(req.method==='POST'){let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>4096)throw Error('request too large');}body=raw?JSON.parse(raw):{};}
    let result;if(req.method==='POST'&&route==='/__fixture/authorize')result=simulation.authorizeInquiries(body);else if(req.method==='POST'&&route==='/__fixture/release-replies')result=simulation.releaseReplies();else if(req.method==='POST'&&route==='/__fixture/advance-revision')result=simulation.advanceRevision();else if(req.method==='GET'&&route==='/__fixture/state')result={snapshot:simulation.snapshot(),requests:simulation.state.requests};else{res.statusCode=404;result={error:'unknown_fixture_control'};}res.end(JSON.stringify(result));
  }catch(error){res.statusCode=400;res.end(JSON.stringify({error:'invalid_fixture_control'}));}
});
server.listen(port,'127.0.0.1',()=>{const origin='http://127.0.0.1:'+server.address().port;fs.mkdirSync(path.dirname(controlFile),{recursive:true});fs.writeFileSync(controlFile,JSON.stringify({origin,controlToken,pid:process.pid,simulation:true},null,2)+'\n',{mode:0o600});fs.chmodSync(controlFile,0o600);console.log(JSON.stringify({simulation:true,origin,listings:origin+'/rentals',products:origin+'/products',controlFile,notice:'Only local synthetic rentals/receipts/products; no real contacts or purchases.'}));});
function close(){server.closeAllConnections();server.close(()=>process.exit(0));}process.on('SIGINT',close);process.on('SIGTERM',close);
