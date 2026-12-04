/* Run synchronously in <head>. Font preferences never touch learning records. */
(function(root,factory){
  const api=factory(root);
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.AcademyTypography=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(root){
  'use strict';
  const storageKey='qicheng.font-size.v1';
  const choices=Object.freeze([
    Object.freeze({id:'standard',label:'标准',percent:100,scale:1}),
    Object.freeze({id:'comfortable',label:'较大',percent:115,scale:1.15}),
    Object.freeze({id:'large',label:'大号',percent:130,scale:1.3}),
    Object.freeze({id:'extra-large',label:'特大',percent:150,scale:1.5})
  ]);
  const valid=value=>typeof value==='string'&&choices.some(choice=>choice.id===value);
  const normalize=value=>valid(value)?value:'standard';
  let current='standard',selectorId=0;
  try{current=normalize(root.localStorage?.getItem(storageKey));}catch{}
  const selected=()=>choices.find(choice=>choice.id===current);
  function synchronizeControls(){
    if(!root.document?.querySelectorAll)return;
    for(const input of root.document.querySelectorAll('input[data-font-size-choice]')){
      input.checked=input.getAttribute('data-font-size-choice')===current;
    }
    for(const state of root.document.querySelectorAll('[data-font-size-current]')){
      state.textContent=selected().label+' · '+selected().percent+'%';
    }
  }
  function apply(){
    const element=root.document?.documentElement;
    if(!element)return;
    element.setAttribute('data-font-size',current);
    element.style.setProperty('--academy-font-scale',String(selected().scale));
    synchronizeControls();
  }
  function set(value,options){
    if(!valid(value))return false;
    const changed=current!==value;
    current=value;
    if(!options||options.persist!==false){try{root.localStorage?.setItem(storageKey,current);}catch{}}
    apply();
    if(changed&&root.document?.dispatchEvent&&typeof root.CustomEvent==='function'){
      root.document.dispatchEvent(new root.CustomEvent('academy:font-size-change',{detail:{fontSize:current,scale:selected().scale}}));
    }
    return current;
  }
  function selectorMarkup(){
    // Native radios share a name inside one picker. Distinct names across
    // simultaneous pickers let each render its selected state independently.
    const group='academy-font-size-'+(++selectorId);
    return '<fieldset class="academy-typography-selector"><legend class="sr-only">界面字号</legend><div class="academy-typography-options">'+choices.map(choice=>'<label class="academy-typography-option"><input type="radio" name="'+group+'" value="'+choice.id+'" data-font-size-choice="'+choice.id+'"'+(choice.id===current?' checked':'')+'><span><strong>'+choice.label+'</strong><small>'+choice.percent+'%</small></span></label>').join('')+'</div><div class="academy-typography-preview"><div><span>实时示例</span><output data-font-size-current aria-live="polite">'+selected().label+' · '+selected().percent+'%</output></div><p>这段文字会跟随字号设置变化。</p></div></fieldset>';
  }
  apply();
  if(root.document?.addEventListener){
    root.document.addEventListener('change',event=>{
      const input=event.target;
      if(input?.matches?.('input[type="radio"][data-font-size-choice]')&&input.checked)set(input.getAttribute('data-font-size-choice'));
    });
    root.document.addEventListener('DOMContentLoaded',apply,{once:true});
  }
  root.addEventListener?.('storage',event=>{
    if(event.key===storageKey||event.key===null)set(normalize(event.newValue),{persist:false});
  });
  return Object.freeze({storageKey,choices,get:()=>current,set,selectorMarkup});
});
