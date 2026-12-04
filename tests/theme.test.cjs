const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'..','themes.js'),'utf8');
const css=fs.readFileSync(path.join(__dirname,'..','themes.css'),'utf8');
let JSDOM;
try { ({JSDOM}=require('jsdom')); }
catch { if(process.env.QICHENG_TEST_DEPS_ROOT)({JSDOM}=require(path.join(process.env.QICHENG_TEST_DEPS_ROOT,'node_modules/jsdom'))); }
const browserTest=(name,fn)=>test(name,{skip:!JSDOM},fn);
function boot({saved,blocked=false,htmlTheme='night-indigo'}={}) {
  const dom=new JSDOM('<!doctype html><html data-theme="'+htmlTheme+'"><head><meta name="theme-color" content="#171b24"><meta name="color-scheme" content="dark"></head><body></body></html>',{url:'https://academy-theme.test',runScripts:'outside-only'});
  const {window:w}=dom;
  if(saved!==undefined)w.localStorage.setItem('qicheng.theme.v1',saved);
  if(blocked)Object.defineProperty(w,'localStorage',{configurable:true,get(){throw Error('storage unavailable');}});
  w.eval(source);
  return {dom,w,d:w.document,api:w.AcademyTheme,close:()=>w.close()};
}
browserTest('synchronous bootstrap defaults to the new light design before any controls render',()=>{
  const b=boot();try {
    assert.equal(b.api.get(),'light');
    assert.equal(b.d.documentElement.dataset.theme,'light','the retired HTML theme cannot lock the page to dark');
    assert.equal(b.d.documentElement.style.colorScheme,'light');
    assert.equal(b.d.querySelector('meta[name="theme-color"]').content,'#FAFAFB');
    assert.equal(b.d.querySelector('meta[name="color-scheme"]').content,'light');
    assert.deepEqual(Array.from(b.api.choices,x=>x.id),['light','dark','mint','lavender']);
    assert.equal(b.d.body.children.length,0,'bootstrapping needs no body or rendered screen');
  }finally{b.close();}
});
browserTest('saved choices survive reload, malformed values cannot become CSS selectors or UI markup',()=>{
  for(const saved of ['mint','lavender','dark','light','night-indigo','<img src=x onerror=alert(1)>','{"theme":"dark"}']) {
    const b=boot({saved});try {
      const expected=['mint','lavender','dark','light'].includes(saved)?saved:saved==='night-indigo'?'dark':'light';
      assert.equal(b.api.get(),expected);
      assert.equal(b.api.set('"><script>bad</script>'),false);
      assert.equal(b.d.documentElement.dataset.theme,expected);
      assert.equal(b.d.querySelectorAll('script,img').length,0);
      assert.equal(b.api.selectorMarkup().includes(saved),['mint','lavender','dark','light'].includes(saved));
    }finally{b.close();}
  }
  const first=boot();let persisted;
  try { first.api.set('lavender');persisted=first.w.localStorage.getItem(first.api.storageKey); }
  finally { first.close(); }
  const reload=boot({saved:persisted});try { assert.equal(reload.api.get(),'lavender'); }finally { reload.close(); }
});
browserTest('theme selection changes palette, metadata and all rendered selector states without altering learning data',()=>{
  const b=boot();try {
    const learning='{"actualSavedLesson":"keep exact bytes"}';b.w.localStorage.setItem('qicheng.learning.fixture',learning);
    b.d.body.innerHTML=b.api.selectorMarkup()+b.api.selectorMarkup({variant:'cards'});
    const events=[];b.d.addEventListener('academy:theme-change',event=>events.push(event.detail.theme));
    b.d.querySelector('[data-theme-menu]').click();
    assert.equal(b.d.querySelector('[role="menu"]').hidden,false);
    assert.equal(b.d.querySelector('[data-theme-menu]').getAttribute('aria-expanded'),'true');
    b.d.querySelector('[role="menu"] [data-theme-choice="dark"]').click();
    assert.equal(b.api.get(),'dark');assert.equal(b.d.documentElement.classList.contains('dark'),true);
    assert.equal(b.d.querySelector('meta[name="theme-color"]').content,'#09090B');
    assert.equal(b.d.querySelector('meta[name="color-scheme"]').content,'dark');
    assert.equal(b.d.querySelector('[role="menu"]').hidden,true);
    assert.equal(b.d.querySelector('[data-theme-label]').textContent,'夜间');
    assert.equal(b.d.querySelectorAll('[data-theme-choice="dark"][aria-checked="true"]').length,2);
    assert.equal(b.d.querySelectorAll('[aria-checked="true"]').length,2);
    assert.equal(b.w.localStorage.getItem('qicheng.learning.fixture'),learning);
    assert.deepEqual(events,['dark']);
    b.api.set('dark');assert.deepEqual(events,['dark'],'selecting the same palette does not emit a spurious change');
  }finally{b.close();}
});
browserTest('storage failures still allow all four themes and complete selector interaction',()=>{
  const b=boot({blocked:true});try {
    assert.equal(b.api.get(),'light');
    b.d.body.innerHTML=b.api.selectorMarkup({variant:'cards'});
    for(const theme of ['dark','mint','lavender','light']) {
      b.d.querySelector('[data-theme-choice="'+theme+'"]').click();
      assert.equal(b.api.get(),theme);assert.equal(b.d.documentElement.dataset.theme,theme);
    }
  }finally{b.close();}
});
browserTest('another tab changes theme without writing a feedback loop; removed or invalid values reset light',()=>{
  const b=boot();try {
    b.api.set('mint');
    b.d.body.innerHTML=b.api.selectorMarkup();
    b.w.dispatchEvent(new b.w.StorageEvent('storage',{key:b.api.storageKey,newValue:'dark'}));
    assert.equal(b.api.get(),'dark');assert.equal(b.w.localStorage.getItem(b.api.storageKey),'mint','remote event is not echoed to storage');
    b.w.dispatchEvent(new b.w.StorageEvent('storage',{key:'qicheng.tutor.model.v1',newValue:'unrelated'}));
    assert.equal(b.api.get(),'dark');
    b.w.dispatchEvent(new b.w.StorageEvent('storage',{key:b.api.storageKey,newValue:'invalid'}));assert.equal(b.api.get(),'light');
    b.w.dispatchEvent(new b.w.StorageEvent('storage',{key:b.api.storageKey,newValue:'lavender'}));assert.equal(b.api.get(),'lavender');
    b.w.dispatchEvent(new b.w.StorageEvent('storage',{key:null,newValue:null}));assert.equal(b.api.get(),'light');
  }finally{b.close();}
});
browserTest('menu supports keyboard navigation, Escape and outside clicks; rerendered controls keep the current choice',()=>{
  const b=boot({saved:'mint'});try {
    b.d.body.innerHTML=b.api.selectorMarkup()+'<button id="outside">Outside</button>';
    const trigger=b.d.querySelector('[data-theme-menu]');trigger.click();
    assert.equal(b.d.activeElement.dataset.themeChoice,'mint');
    b.d.activeElement.dispatchEvent(new b.w.KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}));
    assert.equal(b.d.activeElement.dataset.themeChoice,'lavender');
    b.d.activeElement.dispatchEvent(new b.w.KeyboardEvent('keydown',{key:'Home',bubbles:true,cancelable:true}));
    assert.equal(b.d.activeElement.dataset.themeChoice,'light');
    b.d.activeElement.dispatchEvent(new b.w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
    assert.equal(b.d.querySelector('[role="menu"]').hidden,true);assert.equal(b.d.activeElement,trigger);
    trigger.click();b.d.querySelector('#outside').click();assert.equal(b.d.querySelector('[role="menu"]').hidden,true);
    b.api.set('lavender');b.d.body.innerHTML=b.api.selectorMarkup({variant:'cards'});
    assert.equal(b.d.querySelector('[aria-checked="true"]').dataset.themeChoice,'lavender');
  }finally{b.close();}
});
test('all four theme foundations contain the actual Stitch colors and shared semantic slots',()=>{
  const shared=['page','paper','sidebar','surface-alt','surface-hover','input','ink','body','muted','subtle','accent','accent-hover','accent-soft','on-accent','line','line-strong','warning','danger','success','focus','design-header','design-hero-gradient','design-coach-gradient','design-action-gradient'];
  const tokens={light:['#FAFAFB','#FFFFFF','#18181B','#6D28D9'],dark:['#09090B','#18181B','#F4F4F5','#C4B5FD'],mint:['#E1F3E2','#C8E6C9','#B5DCB7','#F5FBF5','#132E17','#1B5E20'],lavender:['#F7EEF8','#EEDCF0','#E2C3E7','#FDF9FE','#2B132E','#93268F']};
  for(const [theme,values]of Object.entries(tokens)) {
    const block=css.match(new RegExp(':root\\[data-theme="'+theme+'"\\] \\{([\\s\\S]*?)\\n\\}'))?.[1];assert.ok(block,theme);
    for(const token of shared)assert.ok(block.includes('--'+token+':'),theme+' '+token);
    for(const value of values)assert.ok(block.includes(value),theme+' exact reference value '+value);
  }
  assert.doesNotMatch(source+css,/https?:\/\//,'themes do not depend on a CDN');
});
