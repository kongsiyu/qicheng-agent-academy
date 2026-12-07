'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const Photos=require('../harness-photos.js');

test('unsupported phone formats and oversized originals are rejected before any file is read',async()=>{
 let read=0;const file={name:'phone.heic',type:'image/heic',size:100,arrayBuffer:async()=>{read++;throw Error('must not read');}};
 await assert.rejects(Photos.prepare([file]),/HEIC/);await assert.rejects(Photos.prepare([{...file,name:'huge.jpg',type:'image/jpeg',size:31*1024*1024}]),/30MB/);await assert.rejects(Photos.prepare(Array(13).fill({...file,name:'one.jpg',type:'image/jpeg'})),/12/);assert.equal(read,0);
});
test('the photo selection budget rejects duplicate paths, incomplete bytes and a whole batch exceeding the transfer limit',()=>{
 const record={path:'photos/001.jpg',mime:'image/jpeg',sha256:'a'.repeat(64),width:1600,height:900,base64:Buffer.alloc(900*1024,1).toString('base64')};assert.equal(Photos.validate([record]).bytes,900*1024);
 assert.throws(()=>Photos.validate([record,{...record}]),/身份/);assert.throws(()=>Photos.validate([{...record,base64:'truncated'}]),/不完整/);assert.throws(()=>Photos.validate(Array.from({length:10},(_,i)=>({...record,path:'photos/'+String(i+1).padStart(3,'0')+'.jpg'}))),/8MB/);assert.throws(()=>Photos.validate([{...record,width:1601}]),/尺寸/);
});
