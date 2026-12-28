'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
const U = require('../src/update-core.js');
const CHROME = 'plbppogkpcaodclgpghpboiijpbihbkc', EDGE = 'likbkmdilpnhppmjepjglegnobahphme';
const NOW = 1797490800000, installed = '1.12.0';
const info = U.installation({id:CHROME,getManifest:()=>({version:installed})});
const offer = {id:CHROME,installed,version:'1.13.0',checkedAt:NOW};
const later = {id:CHROME,installed,version:'1.13',until:NOW+U.DAY};
const available = version => ({status:'update_available',version});
const absent = {status:'no_update'};
const tick = () => new Promise(resolve => setImmediate(resolve));

test('store versions use one to four numeric components, including patch and build', () => {
  for (const [a,b,expected] of [
    ['1.9.9','1.10.0',-1], ['1.2','1.2.0.0',0], ['1.2.0.1','1.2',1],
    ['2','1.65535.65535.65535',1], ['0.0.0.1','0.1',-1], ['65535','65535.0',0]
  ]) assert.equal(U.compare(a,b),expected,a+' / '+b);
  for (const bad of [null,undefined,[],12,'',' 1.3','1.3 ','1..3','01.9','1.02.3','1.-2','0',
    '0.0.0.0','1.4-beta','2.3.4.5.6','65536.1','1.100000','v3','NaN','1\n']) {
    assert.equal(U.compare(bad,'1'),null,String(bad));
    assert.equal(U.compare('1',bad),null,String(bad));
  }
});

test('the installed manifest and extension ID determine eligibility, independent of user agent', () => {
  assert.deepEqual(info,{id:CHROME,installed,store:'Chrome Web Store'});
  assert.equal(U.installation({id:EDGE,getManifest:()=>({version:'2'})}).store,'Microsoft Edge Add-ons');
  for (const id of ['unpacked','constructor','__proto__',undefined]) {
    assert.equal(U.installation({id,getManifest:()=>({version:installed})}),null);
  }
  assert.equal(U.installation({id:EDGE,getManifest:()=>({version:'invalid'})}),null);
  assert.equal(U.installation({id:CHROME,getManifest:()=>{throw Error('invalidated');}}),null);
});

test('a confirmed offer expires and never crosses installations, downgrades or future clocks', () => {
  assert.equal(U.visible(info,offer,null,NOW),true);
  assert.equal(U.visible(info,offer,null,NOW+U.DAY-1),true);
  assert.equal(U.visible(info,offer,null,NOW+U.DAY),false);
  for (const change of [{checkedAt:NOW+1},{checkedAt:'123'},{id:EDGE},{installed:'1.1'},
    {version:'1.12'},{version:'1.9'},{version:'2-alpha'}]) {
    assert.equal(U.visible(info,{...offer,...change},null,NOW),false);
  }
  assert.equal(U.visible(info,null,null,NOW),false);
});

test('later suppresses only this installation and target for 24 h, including equivalent versions', () => {
  assert.equal(U.DAY,86400000);
  assert.equal(U.visible(info,offer,later,NOW),false);
  assert.equal(U.visible(info,{...offer,checkedAt:NOW+1},later,NOW+U.DAY),true);
  assert.equal(U.visible(info,{...offer,version:'1.13.1'},later,NOW),true);
  for (const change of [{id:EDGE},{installed:'1.11'},{until:NOW},{until:NOW+U.DAY+1},{until:'never'}]) {
    assert.equal(U.visible(info,offer,{...later,...change},NOW),true);
  }
});

// Run the shipped worker, including its importScripts and PDF router, with
// isolated store responses and a controllable browser session clock.
function worker({id=CHROME,version=installed,result=absent,local={},session={},check=true}={}) {
  const state = {now:NOW,checks:0,result,local,session,tabs:[],failLocal:false,failSession:false};
  function area(data,kind) {
    return {
      async get(keys) {
        if (state.beforeGet) await state.beforeGet(kind);
        const names = Array.isArray(keys) ? keys : [keys];
        return structuredClone(Object.fromEntries(names.filter(k=>k in data).map(k=>[k,data[k]])));
      },
      async set(values) {
        if (state.beforeSet) await state.beforeSet(kind,values);
        if (state['fail'+kind]) throw Error('write failed');
        Object.assign(data,structuredClone(values));
      },
      async remove(keys) { for (const k of Array.isArray(keys)?keys:[keys]) delete data[k]; }
    };
  }
  function event() {
    const listeners = [];
    return {listeners,addListener:fn=>listeners.push(fn),fire:arg=>listeners.forEach(fn=>fn(arg))};
  }
  const runtime = state.runtime = {id, getManifest:()=>({version}), getURL:file=>'chrome-extension://'+id+'/'+file,
    onInstalled:event(),onMessage:event(),onUpdateAvailable:event()};
  if (check) runtime.requestUpdateCheck = async () => {
    state.checks++;
    return typeof state.result === 'function' ? state.result() : state.result;
  };
  const chrome = {runtime,storage:{session:area(session,'Session'),local:area(local,'Local')},
    tabs:{create:async tab=>state.tabs.push(structuredClone(tab))}};
  const context = vm.createContext({chrome,URL,Date:{now:()=>state.now},importScripts:(...files)=>files.forEach(run)});
  function run(file) {
    const name = path.resolve(__dirname,'../src',file);
    vm.runInContext(fs.readFileSync(name,'utf8'),context,{filename:name});
  }
  run(path.basename(require('../manifest.json').background.service_worker));
  state.message = (message,sender={id}) => new Promise(resolve => {
    let claimed = false;
    for (const fn of runtime.onMessage.listeners) {
      if (fn(message,sender,value=>resolve(structuredClone(value))) === true) claimed = true;
    }
    if (!claimed) resolve(undefined);
  });
  state.status = (open=true) => state.message({type:'GTN_UPDATE_STATUS',open});
  state.download = version => runtime.onUpdateAvailable.fire({version});
  return state;
}

test('staggered rollout in either direction only prompts the browser with an actual offer', async () => {
  for (const [first,second] of [[CHROME,EDGE],[EDGE,CHROME]]) {
    const ready = worker({id:first,result:available('1.13.0')}), waiting = worker({id:second,result:absent});
    assert.equal((await ready.status()).id,first);
    assert.equal(await waiting.status(),null);
    assert.equal(waiting.local[U.AVAILABLE],undefined);
    assert.equal((await ready.status(false)).version,'1.13.0');
    assert.equal(ready.checks,1);
    waiting.download('1.14');
    assert.equal((await waiting.status(false)).version,'1.14');
    assert.equal(waiting.checks,1);
  }
});

test('unknown and unpacked installations never request an update or register a reminder listener', async () => {
  const w = worker({id:'dev-id',result:available('9')});
  w.download('9');
  assert.equal(await w.status(),undefined);
  assert.equal(w.checks,0);
  assert.equal(w.runtime.onMessage.listeners.length,2); // PDF and the bookmark library only.
  assert.equal(w.runtime.onUpdateAvailable.listeners.length,0);
  assert.deepEqual(w.local,{});
});

test('only an own-extension status request can initiate a check', async () => {
  const w = worker({result:available('2')});
  assert.equal(await w.message({type:'GTN_UPDATE_STATUS',open:true},{id:EDGE}),undefined);
  assert.equal(await w.message({type:'other',open:true}),undefined);
  assert.equal(await w.message({type:'GTN_UPDATE_STATUS',open:'true'}),null);
  assert.equal(await w.status(false),null);
  assert.equal(w.checks,0);
});

test('no update, throttling, offline, invalid and non-newer responses stay silent', async () => {
  for (const result of [absent,{status:'throttled',version:'5'},undefined,null,available('bad'),
    available('1.9.9'),available('1.12'),{version:'9'},()=>Promise.reject(Error('offline'))]) {
    const w = worker({result});
    assert.equal(await w.status(),null);
    assert.equal(await w.status(),null);
    assert.equal(w.checks,1);
    assert.equal(w.local[U.AVAILABLE],undefined);
  }
});

test('native download works with no request API, and rejects malformed/old events', async () => {
  const w = worker({check:false});
  for (const v of ['1.9',installed,'bad',null]) w.download(v);
  assert.equal(await w.status(),null);
  w.download('1.13.0');
  assert.deepEqual(await w.status(false),offer);
  assert.deepEqual(w.local[U.AVAILABLE],offer);
  assert.equal(w.checks,0);
});

test('concurrent views coalesce, worker restarts use session results and expiry triggers recheck', async () => {
  const w = worker({result:{status:'update_available',details:{version:'1.13.0'}}});
  assert.deepEqual(await Promise.all(Array.from({length:20},()=>w.status())),Array(20).fill(offer));
  assert.equal(w.checks,1);
  const next = worker({local:w.local,session:w.session});
  next.now += U.DAY-1;
  assert.deepEqual(await next.status(),offer);
  assert.equal(next.checks,0);
  next.now++;
  assert.equal(await next.status(false),null);
  assert.equal(await next.status(),null);
  assert.equal(next.checks,1);
  assert.equal(next.local[U.AVAILABLE],undefined);
});

test('a fresh browser session cannot resurrect an offer from disk or from another store', async () => {
  const chrome = worker({result:available('1.13.0')});
  await chrome.status();
  const next = worker({local:structuredClone(chrome.local)});
  assert.equal(await next.status(false),null);
  assert.equal(next.checks,0);
  assert.equal(await next.status(),null);
  const edge = worker({id:EDGE,session:chrome.session,local:chrome.local});
  assert.equal(await edge.status(false),null);
  assert.equal(await edge.status(),null);
  assert.equal(edge.checks,1);
});

test('a native event wins over a slow stale request, including a no-update response', async () => {
  for (const stale of [absent,available('1.13')]) {
    let answer;
    const w = worker({result:()=>new Promise(resolve=>{answer=resolve;})});
    const pending = w.status();
    await tick();
    w.download('1.14');
    answer(stale);
    assert.equal((await pending).version,'1.14');
    assert.equal(w.local[U.AVAILABLE].version,'1.14');
    assert.equal(w.checks,1);
  }
});

test('slow storage writes cannot replace a newer download or race with install cleanup', async () => {
  const w = worker({local:{[U.AVAILABLE]:{...offer,installed:'1.11'},[U.LATER]:{...later,installed:'1.11'}}});
  let release;
  w.beforeSet = async (kind,values) => {
    if (kind==='Local' && values[U.AVAILABLE]?.version==='1.13') await new Promise(resolve=>{release=resolve;});
  };
  w.runtime.onInstalled.fire({reason:'update'});
  w.download('1.13');
  await tick();
  w.download('1.14');
  release();
  assert.equal((await w.status(false)).version,'1.14');
  assert.equal(w.local[U.AVAILABLE].version,'1.14');
  assert.equal(w.local[U.LATER],undefined);
});

test('old reminders disappear on upgrade while current-version preferences and bookmarks survive', async () => {
  const local = {[U.AVAILABLE]:offer,[U.LATER]:later,'gtn:star:demo':true};
  const current = worker({local});
  current.runtime.onInstalled.fire({reason:'chrome_update'});
  await current.status(false);
  assert.deepEqual(local[U.LATER],later);
  const updated = worker({version:'1.13.0',local});
  updated.runtime.onInstalled.fire({reason:'update'});
  await updated.status(false);
  assert.deepEqual(local,{'gtn:star:demo':true});
});

test('failed session writes fail closed; local quota failure preserves a valid session response', async () => {
  const w = worker({result:available('1.13.0')});
  w.failSession=true;
  assert.equal(await w.status(),null);
  assert.equal(w.local[U.AVAILABLE],undefined);
  w.failSession=false; w.failLocal=true;
  assert.deepEqual(await w.status(),offer);
  assert.equal(w.local[U.AVAILABLE],undefined);
  assert.deepEqual(await w.status(false),offer);
});

test('PDF routing still validates the tab, origin and ticket alongside the update listener', async () => {
  const w = worker(), ticket='12345678-1234-1234-1234-123456789abc';
  const message = {type:'GTN_OPEN_PDF',ticket};
  const sender = {id:CHROME,frameId:0,tab:{id:12,windowId:3},url:'https://gemini.google.com/app/test'};
  assert.equal(await w.message(message,{...sender,frameId:1}),undefined);
  assert.equal(await w.message(message,{...sender,url:'https://example.org/'}),undefined);
  assert.deepEqual(await w.message(message,sender),{ok:true});
  assert.deepEqual(w.tabs,[{url:'chrome-extension://'+CHROME+'/print/index.html#12/'+ticket,openerTabId:12,windowId:3}]);
  assert.equal(w.checks,0);
});

test('bookmark library routing is scoped to the top frame of supported conversations', async () => {
  const w = worker({id:'dev-id'}), C = require('../src/core.js');
  const url = 'https://chatgpt.com/c/abc?secret=hidden#test';
  const sender = {id:'dev-id',tab:{id:17,windowId:7},url,frameId:0};
  const key = C.starKey(C.scopeFromURL(url),'item'), stamp = C.hash('v1');
  const msg = {type:'GTN_OPEN_LIBRARY',key,stamp};
  for (const change of [{id:EDGE},{frameId:1},{tab:{}},{tab:{id:17,incognito:true}},{url:'https://chatgpt.com/c/other'},{url:'https://unsupported.test'}]) {
    assert.equal(await w.message(msg,{...sender,...change}),undefined);
  }
  assert.equal(await w.message({...msg,stamp:'arbitrary'},sender),undefined);
  assert.equal(await w.message({...msg,key:key+'?bad'},sender),undefined);
  assert.equal(w.tabs.length,0);
  assert.equal((await w.message(msg,sender)).ok,true);
  assert.deepEqual(w.tabs[0],{url:'chrome-extension://dev-id/popup/library.html#edit/17/'+key+'/'+stamp,openerTabId:17,windowId:7});
  assert.equal((await w.message({type:msg.type},sender)).ok,true);
  assert.deepEqual(w.tabs[1],{url:'chrome-extension://dev-id/popup/library.html',openerTabId:17,windowId:7});
  assert.equal((await w.message({type:msg.type},{...sender,tab:{id:20}})).ok,true);
  assert.deepEqual(w.tabs[2],{url:'chrome-extension://dev-id/popup/library.html',openerTabId:20});
  assert.equal(w.checks,0);
});
