const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const W=require('../course-works.js');

function setup() {
  const events={},windowEvents={};let finishSave,savedRecord;
  const button={disabled:false,isConnected:true};
  const form={id:'course-work-form',dataset:{slug:'test'},elements:{title:{value:'我的作品'},text:{value:'保存前正文'},note:{value:''},file:{files:[]}},querySelector:()=>button};
  const main={innerHTML:'',querySelector:selector=>selector==='#course-work-form'?form:null,addEventListener:(name,handler)=>{events[name]=handler;}};
  const store={available:true,list:async()=>savedRecord?[savedRecord]:[],save:record=>{savedRecord=record;return new Promise(resolve=>{finishSave=resolve;});}};
  const sandbox={AcademyCourseWorks:W,location:{hash:'#/works/test'},crypto:require('node:crypto').webcrypto,Date,URL:{createObjectURL(){return 'blob:test';},revokeObjectURL(){}},document:{addEventListener(){}},addEventListener:(name,handler)=>{windowEvents[name]=handler;}};
  sandbox.window=sandbox;
  vm.createContext(sandbox);vm.runInContext(fs.readFileSync(path.join(__dirname,'..','course-works-ui.js'),'utf8'),sandbox);
  const api=sandbox.createCourseWorksUI({courses:[{slug:'test',title:'测试课',outcome:'一份作品'}],main,esc:value=>String(value).replace(/[<>]/g,char=>char==='<'?'&lt;':'&gt;'),icon:()=>'',toast(){},openDialog(){},closeDialog(){},download(){},store});
  return {main,form,button,events,api,location:sandbox.location,finish:()=>finishSave(),saved:()=>savedRecord};
}
test('editing during an asynchronous work save preserves the later draft',async()=>{
  const ui=setup();
  const pending=ui.events.submit({target:ui.form,preventDefault(){}});
  await new Promise(setImmediate);
  assert.equal(ui.button.disabled,true);
  ui.form.elements.text.value='保存等待期间新增的正文';
  ui.events.input({target:{closest:()=>ui.form}});
  ui.finish();await pending;
  assert.equal(ui.saved().text,'保存前正文');
  assert.match(ui.main.innerHTML,/保存等待期间新增的正文/);
});
test('a save finishing after navigation leaves the new page intact',async()=>{
  const ui=setup();
  const pending=ui.events.submit({target:ui.form,preventDefault(){}});
  await new Promise(setImmediate);
  ui.location.hash='#/route';ui.main.innerHTML='<h1>课程中心</h1>';
  ui.finish();await pending;
  assert.equal(ui.main.innerHTML,'<h1>课程中心</h1>');
  assert.equal(ui.saved().text,'保存前正文');
});
test('work text and titles render as text instead of executing HTML',async()=>{
  const ui=setup();
  ui.form.elements.text.value='<script>执行代码</script>';
  const pending=ui.events.submit({target:ui.form,preventDefault(){}});
  await new Promise(setImmediate);ui.finish();await pending;
  assert.match(ui.main.innerHTML,/&lt;script&gt;执行代码&lt;\/script&gt;/);
  assert.equal(ui.main.innerHTML.includes('<script>执行代码</script>'),false);
});
