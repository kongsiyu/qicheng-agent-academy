const {test}=require('node:test');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'..','typography.js'),'utf8');
let JSDOM;
try{({JSDOM}=require('jsdom'));}
catch{if(process.env.QICHENG_TEST_DEPS_ROOT)({JSDOM}=require(path.join(process.env.QICHENG_TEST_DEPS_ROOT,'node_modules/jsdom')));}
const browserTest=(name,run)=>test(name,{skip:!JSDOM},run);
function boot({saved,blocked=false}={}){
  const dom=new JSDOM('<!doctype html><html><head></head><body></body></html>',{url:'https://typography-fixture.test',runScripts:'outside-only'});
  const w=dom.window;
  if(saved!==undefined)w.localStorage.setItem('qicheng.font-size.v1',saved);
  if(blocked)Object.defineProperty(w,'localStorage',{configurable:true,get(){throw Error('Storage is blocked');}});
  w.eval(source);
  return {w,d:w.document,api:w.AcademyTypography,close:()=>w.close()};
}
browserTest('synchronous head bootstrap applies the default and each persisted size before settings exist',()=>{
  for(const [saved,id,scale]of [[undefined,'standard','1'],['comfortable','comfortable','1.15'],['large','large','1.3'],['extra-large','extra-large','1.5']]){
    const b=boot({saved});try{
      assert.equal(b.api.get(),id);
      assert.equal(b.d.documentElement.dataset.fontSize,id);
      assert.equal(b.d.documentElement.style.getPropertyValue('--academy-font-scale'),scale);
      assert.equal(b.d.body.children.length,0,'font bootstrap has no settings or rendered content dependency');
    }finally{b.close();}
  }
});
browserTest('native radio interactions update all live selectors, current example labels and only their preference key',()=>{
  const b=boot();try{
    const preserved={'qicheng.tutor.model.v1':'{"model":"private fixture","key":"unchanged"}','qicheng.agent-academy.v1':'original learning bytes','qicheng.workshop.personal-site.v1':'original workshop bytes','qicheng.theme.v1':'mint'};
    for(const [key,value]of Object.entries(preserved))b.w.localStorage.setItem(key,value);
    b.d.body.innerHTML=b.api.selectorMarkup()+b.api.selectorMarkup();
    const groups=b.d.querySelectorAll('.academy-typography-selector');assert.equal(groups.length,2);
    for(const group of groups){
      const radios=[...group.querySelectorAll('input[type="radio"]')];assert.equal(radios.length,4);assert.equal(new Set(radios.map(r=>r.name)).size,1);assert.equal(group.querySelectorAll('input:checked').length,1);
      assert.ok(group.querySelector('legend').textContent.includes('字号'));
    }
    assert.notEqual(groups[0].querySelector('input').name,groups[1].querySelector('input').name,'two simultaneous pickers do not uncheck each other through native radio naming');
    const events=[];b.d.addEventListener('academy:font-size-change',event=>events.push(event.detail.fontSize));
    groups[0].querySelector('[data-font-size-choice="large"]').click();
    assert.equal(b.api.get(),'large');assert.equal(b.w.localStorage.getItem(b.api.storageKey),'large');assert.equal(b.d.documentElement.style.getPropertyValue('--academy-font-scale'),'1.3');
    for(const group of groups){assert.equal(group.querySelector('input:checked').value,'large');assert.equal(group.querySelector('output').textContent,'大号 · 130%');assert.equal(group.querySelector('.academy-typography-preview > p').textContent,'这段文字会跟随字号设置变化。');}
    groups[1].querySelector('[data-font-size-choice="comfortable"]').click();assert.equal(b.api.get(),'comfortable');assert.equal(groups[0].querySelector('input:checked').value,'comfortable');assert.deepEqual(events,['large','comfortable']);
    b.api.set('comfortable');assert.deepEqual(events,['large','comfortable'],'unchanged value creates no false notification');
    for(const [key,value]of Object.entries(preserved))assert.equal(b.w.localStorage.getItem(key),value,key+' is never overwritten');
    assert.equal(b.d.querySelectorAll('[style]').length,1,'selector markup has no inline font sizes; the root holds only the scale preference');
  }finally{b.close();}
});
browserTest('a saved choice survives refresh and new settings markup starts at that choice',()=>{
  const first=boot();let saved;try{first.api.set('extra-large');saved=first.w.localStorage.getItem(first.api.storageKey);}finally{first.close();}
  const second=boot({saved});try{second.d.body.innerHTML=second.api.selectorMarkup();assert.equal(second.api.get(),'extra-large');assert.equal(second.d.querySelector('input:checked').value,'extra-large');assert.equal(second.d.querySelector('output').textContent,'特大 · 150%');}finally{second.close();}
});
browserTest('malformed stored and requested values cannot enter styles, attributes or page markup',()=>{
  for(const saved of ['150','{"id":"large"}','<img src=x onerror=bad()>','javascript:bad()',null]){
    const b=boot({saved});try{
      assert.equal(b.api.get(),'standard');b.d.body.innerHTML=b.api.selectorMarkup();
      assert.equal(b.api.set(saved),false);assert.equal(b.api.get(),'standard');assert.equal(b.d.documentElement.style.getPropertyValue('--academy-font-scale'),'1');assert.equal(b.d.querySelectorAll('img,script').length,0);
    }finally{b.close();}
  }
});
browserTest('cross-tab changes update rendered radios without echoing writes or touching unrelated storage events',()=>{
  const b=boot({saved:'comfortable'});try{
    b.d.body.innerHTML=b.api.selectorMarkup();
    b.w.dispatchEvent(new b.w.StorageEvent('storage',{key:b.api.storageKey,newValue:'extra-large'}));assert.equal(b.api.get(),'extra-large');assert.equal(b.d.querySelector('input:checked').value,'extra-large');assert.equal(b.w.localStorage.getItem(b.api.storageKey),'comfortable','a remote change is not written back in a feedback loop');
    b.w.dispatchEvent(new b.w.StorageEvent('storage',{key:'qicheng.tutor.model.v1',newValue:null}));assert.equal(b.api.get(),'extra-large');
    b.w.dispatchEvent(new b.w.StorageEvent('storage',{key:b.api.storageKey,newValue:'bad'}));assert.equal(b.api.get(),'standard');
    b.w.dispatchEvent(new b.w.StorageEvent('storage',{key:b.api.storageKey,newValue:'large'}));assert.equal(b.api.get(),'large');
    b.w.dispatchEvent(new b.w.StorageEvent('storage',{key:null,newValue:null}));assert.equal(b.api.get(),'standard');assert.equal(b.d.querySelector('input:checked').value,'standard');
  }finally{b.close();}
});
browserTest('blocked storage still permits selecting every size with a native radio',()=>{
  const b=boot({blocked:true});try{
    b.d.body.innerHTML=b.api.selectorMarkup();
    for(const [id,scale]of [['comfortable','1.15'],['large','1.3'],['extra-large','1.5'],['standard','1']]){
      b.d.querySelector('[data-font-size-choice="'+id+'"]').click();assert.equal(b.api.get(),id);assert.equal(b.d.documentElement.style.getPropertyValue('--academy-font-scale'),scale);assert.equal(b.d.querySelector('input:checked').value,id);
    }
  }finally{b.close();}
});
