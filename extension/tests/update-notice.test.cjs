'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const U = require('../src/update-core.js'), I = require('../src/i18n.js');
const source = fs.readFileSync(path.join(__dirname,'../src/update-notice.js'),'utf8');
const id = 'plbppogkpcaodclgpghpboiijpbihbkc', installed = '1.12.0';
const tick = () => new Promise(resolve=>setImmediate(resolve));

// The clock, document visibility and native messages are independent of wall
// time. Browser rendering and keyboard interaction are checked separately.
function view(userAgent='Chrome/146.0') {
  const v = {now:1797490800000, messages:[], timers:new Set(), data:{}, language:'zh-CN'};
  v.offer = {id,installed,version:'1.13',checkedAt:v.now};
  v.answer = async () => v.offer;
  const doc = v.document = new EventTarget();
  const nodes = new Map();
  class Element extends EventTarget {
    constructor() { super(); this.attrs=new Map(); this.children=[]; }
    set className(name) { nodes.set(name,this); }
    append(...children) { this.children.push(...children); }
    setAttribute(k,val) { this.attrs.set(k,val); }
    removeAttribute(k) { this.attrs.delete(k); }
    toggleAttribute(k,on) { if(on)this.attrs.set(k,''); else this.attrs.delete(k); }
    getRootNode() { return doc; }
    contains(e) { return this===e || this.children.some(n=>n.contains(e)); }
    focus() { doc.activeElement=this; }
    remove() { this.removed=true; }
    click() { this.focus(); this.dispatchEvent(new Event('click')); }
  }
  doc.createElement=()=>new Element();
  v.launcher=new Element(); v.after=new Element();
  const chrome = {runtime:{id,getManifest:()=>({version:installed}),
    sendMessage(msg){v.messages.push(structuredClone(msg));return v.answer();}},
    storage:{local:{async set(obj){ if(v.fail)throw Error('quota');Object.assign(v.data,structuredClone(obj)); }}}};
  const ctx = {chrome,document:doc,navigator:{userAgent},GTNextUpdates:U,Date:{now:()=>v.now},
    setTimeout(fn,delay){const timer={fn,at:v.now+delay};v.timers.add(timer);return timer;},
    clearTimeout(timer){v.timers.delete(timer);}};
  vm.runInNewContext(source,ctx);
  v.controller=ctx.GTNextUpdateNotice.mount({before:{before:el=>{v.card=el;}},launcher:v.launcher,
    t:(key,values)=>I.t(key,values,v.language),focusAfter:()=>v.after});
  v.node=name=>nodes.get('update-'+name);
  v.sync=(enabled=true,signal=false)=>v.controller.sync(v.data,enabled,signal);
  v.advance=async amount=>{
    v.now+=amount;
    for(const timer of [...v.timers])if(timer.at<=v.now){v.timers.delete(timer);timer.fn();}
    await tick();
  };
  v.visibility=hidden=>{doc.hidden=hidden;doc.dispatchEvent(new Event('visibilitychange'));};
  v.sync();
  return v;
}

test('the directory starts silent and only a verified session offer can enable the marker',async()=>{
  const v=view();
  assert.equal(v.card.hidden,true);assert.equal(v.messages.length,0);
  v.data[U.AVAILABLE]=v.offer;v.answer=async()=>null;
  v.sync(true,true);await tick();
  assert.equal(v.messages[0].open,false);assert.equal(v.card.hidden,true);
  v.answer=async()=>v.offer;await v.controller.refresh(true);
  assert.equal(v.card.hidden,false);
  assert.equal(v.launcher.attrs.has('data-update'),true);
  assert.equal(v.node('bell').textContent,'🔔');
  assert.equal(v.node('message').textContent,'有新版本可用，建议更新以获得更好的使用体验。');
  assert.equal(v.node('how').textContent,'查看更新方法');
  assert.equal(v.node('later').textContent,'稍后提醒');
  assert.equal(v.node('how').attrs.get('aria-expanded'),'false');
  await v.advance(U.DAY+1);
  assert.equal(v.card.hidden,true);
  assert.equal(v.launcher.attrs.has('data-update'),false);
  assert.equal(v.messages.length,2); // No recurring store polling.
});

test('an Edge browser with the Chrome store edition gets Edge steps and the correct version pair',async()=>{
  const v=view('Chrome/146.0 Edg/146.0');
  await v.controller.refresh(true);v.node('how').click();
  assert.equal(v.node('guide').hidden,false);
  assert.equal(v.node('versions').textContent,'Chrome Web Store · v1.12.0 → v1.13');
  for (const {value} of I.LANGUAGES) {
    v.language=value;v.sync();
    assert.match(v.node('manual').textContent,/edge:\/\/extensions\//);
    assert.equal(v.node('later').textContent,I.t('稍后提醒',{},value));
    assert.equal(v.node('how').attrs.get('aria-expanded'),'true');
  }
  v.node('how').click();
  assert.equal(v.node('guide').hidden,true);
  assert.equal(v.messages.length,1);
});

test('failed snooze is retryable; success hides all views, restores focus and spares newer versions',async()=>{
  const a=view(),b=view();
  await Promise.all([a.controller.refresh(true),b.controller.refresh(true)]);
  a.fail=true;a.node('later').click();await tick();
  assert.equal(a.node('error').hidden,false);
  assert.equal(a.node('later').disabled,false);assert.equal(a.card.hidden,false);
  a.fail=false;a.node('later').click();await tick();
  assert.deepEqual(a.data[U.LATER],{id,installed,version:'1.13',until:a.now+U.DAY});
  assert.equal(a.document.activeElement,a.after);
  b.data=structuredClone(a.data);b.sync();
  for (const v of [a,b]) {
    assert.equal(v.card.hidden,true);
    assert.equal(v.launcher.attrs.has('data-update'),false);
    v.offer={...v.offer,version:'1.13.1'};v.sync(true,true);await tick();
    assert.equal(v.card.hidden,false);
    assert.match(v.node('versions').textContent,/1\.13\.1$/);
  }
});

test('a snooze that expires in a hidden tab is checked once on return and never shown from stale data',async()=>{
  for (const eligible of [true,false]) {
    const v=view();await v.controller.refresh(true);
    v.node('later').click();await tick();v.visibility(true);
    await v.advance(U.DAY+1);
    assert.equal(v.card.hidden,true);assert.equal(v.messages.length,1);
    v.answer=async()=>eligible?{...v.offer,checkedAt:v.now}:null;
    v.visibility(false);await tick();v.visibility(false);await tick();
    assert.equal(v.card.hidden,!eligible);
    assert.deepEqual(v.messages.map(m=>m.open),[true,true]);
  }
});

test('a newer reply, disabling or destruction invalidates delayed async UI results and timers',async()=>{
  for(const action of ['newer','disable','destroy']){
    const v=view();
    let finish;v.answer=()=>new Promise(resolve=>{finish=resolve;});
    const old=v.controller.refresh(true);
    if(action==='newer'){v.answer=async()=>({...v.offer,version:'1.14'});await v.controller.refresh();}
    if(action==='disable')v.sync(false);
    if(action==='destroy')v.controller.destroy();
    finish(v.offer);await old;
    if(action==='newer')assert.match(v.node('versions').textContent,/1\.14$/);
    else assert.equal(v.card.hidden,true);
    v.controller.destroy();v.visibility(false);await v.advance(U.DAY*2);
    assert.equal(v.timers.size,0);assert.equal(v.card.removed,true);
    assert.equal(v.launcher.attrs.has('data-update'),false);
  }
});
