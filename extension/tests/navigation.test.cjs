'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const path=require('node:path');
const sourceRoot=process.env.GTN_NAV_SOURCE_ROOT||path.join(__dirname,'..','src');
const source=name=>fs.readFileSync(path.join(sourceRoot,name),'utf8');
const P=require('../src/navigation-core.js');
const vm=require('node:vm');
function pageHelper({cancelable=true,offset=null}={}) {
 let now=10,cancels=0,callbackCalls=0;const calls=[],writes=[],replies=[],windowListeners=new Map(),documentListeners=new Map();
 class Node {};
 class Element extends Node {
  constructor(){super();this.parentElement=null;this.scrollTop=100;this.scrollHeight=4000;this.clientHeight=600;this.clientWidth=800;}
  contains(n){return n===main||messages.includes(n);}
  closest(){return null;}
  checkVisibility(){return true;}
  hasAttribute(){return false;}
  getBoundingClientRect(){return {width:800,height:600,top:0,bottom:600,left:0};}
  querySelectorAll(){return messages;}
  scrollTo(options){writes.push(options);}
 }
 const main=new Element(),scroller=new Element(),host=new Element(),messages=[new Element(),new Element()];
 main.parentElement=scroller;for(const n of messages)n.parentElement=main;
 const virtualizer={scrollElement:scroller,options:{count:120,getItemKey(i){callbackCalls++;return'm-'+i;}},getVirtualItems:()=>[],scrollToIndex(...args){calls.push(args);}};
 if(cancelable)virtualizer.cancelScroll=()=>cancels++;
 if(offset!==null){virtualizer.measurementsCache=[{key:'m-24',index:24,start:offset}];virtualizer.getOffsetForIndex=()=>{callbackCalls++;return[offset,'start'];};}
 main.__reactFiber$fixture={memoizedState:{current:virtualizer}};
 const add=(map,type,fn)=>{if(!map.has(type))map.set(type,new Set());map.get(type).add(fn);};
 const remove=(map,type,fn)=>map.get(type)?.delete(fn);
 const cached=new Element();cached.checkVisibility=()=>false;
 const document={hidden:false,fullscreenElement:null,querySelector:()=>cached,querySelectorAll:s=>s.startsWith('main')?[cached,main]:[],getElementById:()=>host,
  addEventListener:(t,fn)=>add(documentListeners,t,fn),removeEventListener:(t,fn)=>remove(documentListeners,t,fn)};
 const window={postMessage:m=>replies.push(m),addEventListener:(t,fn)=>add(windowListeners,t,fn),removeEventListener:(t,fn)=>remove(windowListeners,t,fn)};
 window.top=window;
 const sandbox={window,document,Node,Element,location:{origin:'https://chatgpt.com',pathname:'/c/test'},performance:{now:()=>now},Date:{now:()=>1000},getComputedStyle:()=>({})};
 vm.runInNewContext(source('page-navigation.js'),sandbox);
 function send(type='measure',id='a'.repeat(32),extra={}) {
  const data={bus:'gtn-navigation-v2',from:'content',type,requestId:id,route:'https://chatgpt.com/c/test',deadline:1700,keys:['m-24'],...extra};
  for(const fn of windowListeners.get('message')||[])fn({source:window,origin:'https://chatgpt.com',data});
 }
 return {send,calls,writes,replies,windowListeners,virtualizer,gesture(type='wheel'){now++;for(const fn of windowListeners.get(type)||[])fn({type,key:'PageDown',buttons:1});},
  advance(){now++;},get cancels(){return cancels;},get callbackCalls(){return callbackCalls;},destroy(){sandbox.__GTNextPageNavigation.destroy();}};
}
test('only observed explicit identities, no fabricated ordinal keys',()=>{assert.deepEqual(P.identities({messageIds:['m1','m1'],navigationKeys:['turn-1','m1'],ordinal:20}),['m1','turn-1']);});
test('key matching is exact, never substring',()=>{assert.equal(P.exactKey('m11',['m1']),false);assert.equal(P.exactKey('m1',['m1']),true);});
test('ambiguous aliases are not valid targets for jumps or preview restoration',()=>{
 const a={key:'a',aliases:['old','shared']},b={key:'b',aliases:['shared','a']};
 assert.equal(P.resolveItem([b,a],'a'),a);
 assert.equal(P.resolveItem([a,b],'old'),a);
 assert.equal(P.resolveItem([a,b],'shared'),undefined);
});
test('navigation direction goes backward for old target',()=>assert.equal(P.direction({ordinal:4},[{ordinal:20},{ordinal:24}]),-1));
test('navigation direction goes forward for later target',()=>assert.equal(P.direction({ordinal:80},[{ordinal:20},{ordinal:24}]),1));
test('empty native window waits, not false success',()=>assert.equal(P.direction({ordinal:4},[]),null));
test('inner mounted-window gap chooses chronological neighbour',()=>assert.equal(P.direction({ordinal:12},[{ordinal:10},{ordinal:15}]),1));
test('normal scroll bounds are respected',()=>assert.equal(P.stepPosition(20,{min:0,max:1000},500,-1),0));
test('reverse negative scroll bounds are respected',()=>assert.equal(P.stepPosition(-20,{min:-1000,max:0},500,1),0));
test('ordinary step covers less than one viewport',()=>{const v=P.stepPosition(0,{min:0,max:5000},800,1);assert(v>100 && v<800);});
test('overshoot shrinks seek steps',()=>assert(P.stepPosition(0,{min:0,max:5000},800,1,.5)<P.stepPosition(0,{min:0,max:5000},800,1)));
test('layout shift requires two coherent witnesses',()=>{assert.equal(P.stableShift([1400,1401,1402]),1401);assert.equal(P.stableShift([400]),null);assert.equal(P.stableShift([1,55,128]),null);});
test('all seek loops have finite time and step limits',()=>{assert(P.LIMITS.timeout<=60000);assert(P.LIMITS.steps<=320);assert(P.LIMITS.stalled<=10000);});
test('cached reader creation and fallback are gone',()=>{const s=source('content.js');assert.doesNotMatch(s,/presentReader|readerText|已打开本页缓存|不会自动翻页/);});
test('MAIN helper is dormant, no timers, periodic discovery or inline injection',()=>{const s=source('page-navigation.js');assert.doesNotMatch(s,/setInterval|setTimeout|createElement\(['"]script|document\.cookie/);});
test('helper offset is not treated as verified navigation',()=>{const s=source('navigation.js');assert.match(s,/!result.accepted/);assert.match(s,/getItem\(t.key\)\?\.target\?\.isConnected/);assert.match(s,/await align\(t\)/);});
test('seeks abort on manual gesture and route lifecycle',()=>{const s=source('content.js');assert.match(s,/cancelNavigation\('user'\)/);assert.match(s,/navigator\.cancel\(reason\)/);assert.match(s,/navigator\.reset\(\)/);assert.match(s,/navigator\.destroy\(\)/);});
test('even cancellable virtualizers never start a persistent native index target',()=>{
 const h=pageHelper();h.send();assert.equal(h.calls.length,0);assert.equal(h.callbackCalls,0);
 assert.equal(h.cancels,0);assert.equal(h.writes.length,0);assert.equal(h.replies.at(-1).accepted,false);
});
test('MAIN ignores the legacy request that could perform an in-page write',()=>{
 const h=pageHelper({offset:1234});h.send('seek','a'.repeat(32),{bus:'gtn-navigation-v1'});
 assert.equal(h.replies.length,0);assert.equal(h.calls.length,0);assert.equal(h.writes.length,0);
});
test('MAIN exposes an exact-key measurement without writing scroll or running virtualizer callbacks',()=>{
 const h=pageHelper({offset:1234});h.send();const reply=h.replies.at(-1);
 assert.equal(reply.accepted,true);assert.equal(reply.offset,1234);
 assert.deepEqual(Array.from(reply.frame),[100,4000,600,800,0,0]);
 assert.equal(h.cancels,0);assert.equal(h.callbackCalls,0);assert.equal(h.writes.length,0);
});
test('an uncancellable index virtualizer falls back without starting persistent work',()=>{
 const h=pageHelper({cancelable:false});h.send();assert.equal(h.calls.length,0);assert.equal(h.replies.at(-1).accepted,false);
});
test('helper teardown removes its single read-request handler',()=>{
 const h=pageHelper({offset:1234});h.send();h.destroy();h.send();
 assert.equal(h.replies.length,1);assert.equal(h.windowListeners.get('message').size,0);
});
test('MAIN measurement discovery never invokes website getters or callbacks',()=>{
 const h=pageHelper();let getterCalls=0;
 Object.defineProperty(h.virtualizer,'measurementsCache',{get(){getterCalls++;return[{key:'m-24',start:1234}];}});
 h.send();assert.equal(getterCalls,0);assert.equal(h.callbackCalls,0);assert.equal(h.calls.length,0);assert.equal(h.writes.length,0);
});
function measurementNavigation({moveWhileWaiting=false,cancelAfterRequest=false,windowShift=0,virtual=false,afterGesture=false}={}) {
 let y=100,mounted=false;const writes=[],listeners=new Map();
 const bounds={min:0,max:3400};
 const root={isConnected:true,clientHeight:600,clientWidth:800,scrollHeight:4000,
  getBoundingClientRect:()=>({top:0,left:0}),
  matches:s=>virtual&&s==='.thread-scroll-container',querySelector:s=>virtual&&s==='[data-virtualized-turn]'?{}:null,
  contains:n=>n===target,
  scrollTo(options){
   y=options.top;mounted=true;writes.push(options);
   if(windowShift&&writes.length===1)setTimeout(()=>{
    if(afterGesture)for(const fn of listeners.get('wheel')||[])fn({type:'wheel'});
    y+=windowShift;
   },10);
  }};
 const target={isConnected:true,getBoundingClientRect:()=>({top:1234-y,bottom:1434-y})};
 const items=()=>[{key:'m-24',messageIds:['m-24'],ordinal:24,target:mounted?target:null}];
 const origin='https://chatgpt.com',route='/c/test';
 const window={addEventListener(type,fn){if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(fn);},
  removeEventListener(type,fn){listeners.get(type)?.delete(fn);},
  postMessage(m){if(m.type!=='measure')return;
   setTimeout(()=>{if(moveWhileWaiting)y=300;
    if(cancelAfterRequest)for(const fn of listeners.get('wheel')||[])fn({type:'wheel'});
    for(const fn of listeners.get('message')||[])fn({source:window,origin,data:{...m,from:'page',accepted:true,offset:1234,frame:[y,4000,600,800,0,0]}});
   },10);
  }};
 const sandbox={window,GTNextNavigationCore:P,
  GTNextAdapter:{scrollBounds:()=>bounds,scrollTop:()=>y,viewportTop:()=>0,isDocumentScroller:()=>false,
   findScrollParent:()=>root,findConversationScroller:()=>root},
  location:{origin,pathname:route},document:{hidden:false},crypto:require('node:crypto').webcrypto,
  requestAnimationFrame:fn=>setTimeout(()=>fn(Date.now()),16),cancelAnimationFrame:clearTimeout,
  AbortController,performance:{now:()=>Date.now()},setTimeout,clearTimeout};
 vm.runInNewContext(source('navigation.js'),sandbox);
 const navigator=sandbox.GTNextNavigation.create({items,enabled:()=>true,route:()=>route,platform:()=> 'chatgpt',scan(){}});
 return {navigator,writes,get y(){return y;}};
}
test('a delayed measurement cannot overwrite movement that happened while its request was pending',async()=>{
 const h=measurementNavigation({moveWhileWaiting:true});const r=await h.navigator.jump('m-24');
 assert.equal(r.reason,'cancelled');assert.equal(h.navigator.status().reason,'scroll-changed');
 assert.equal(h.writes.length,0);assert.equal(h.y,300);h.navigator.destroy();
});
test('a measurement arriving after an observed gesture never writes scroll',async()=>{
 const h=measurementNavigation({cancelAfterRequest:true});const r=await h.navigator.jump('m-24');
 assert.equal(r.reason,'cancelled');assert.equal(h.writes.length,0);h.navigator.destroy();
});
test('a current validated measurement can mount an unmounted target and align it',async()=>{
 const h=measurementNavigation();const r=await h.navigator.jump('m-24');
 assert.equal(r.ok,true);assert.equal(h.navigator.status().method,'native');
 assert.deepEqual(h.writes.map(x=>x.top),[1150]);h.navigator.destroy();
});
test('ChatGPT remount can change scrollTop with unchanged final height',async()=>{
 const h=measurementNavigation({virtual:true,windowShift:-52});
 const r=await h.navigator.jump('m-24');
 assert.equal(r.ok,true);assert.equal(h.y,1150);
 assert.deepEqual(h.writes.map(x=>x.top),[1150,1150]);h.navigator.destroy();
});
test('an observed gesture or a still offscreen target never authorizes a second move',async()=>{
 for(const config of [{windowShift:-52},{virtual:true,windowShift:-52,afterGesture:true},{virtual:true,windowShift:740}]){
  const h=measurementNavigation(config);const r=await h.navigator.jump('m-24');
  assert.equal(r.reason,'cancelled');assert.equal(h.writes.length,1);h.navigator.destroy();
 }
});
function mountedNavigation({smooth=false,afterWrite=()=>{},top=1000,max=10000,alias=false,paged=false,snap=false,motion=snap,virtual=false}={}) {
 let y=0,navigator;const writes=[],listeners=new Map();
 const root={isConnected:true,clientHeight:800,scrollHeight:max+800,contains:n=>n===item.target,
  matches:s=>virtual&&s==='.thread-scroll-container',querySelector:s=>virtual&&s==='[data-virtualized-turn]'?{}:null,scrollTo(value){
  y=value.top;writes.push({...value});afterWrite({move:delta=>y+=delta,gesture,root,shift:delta=>{top+=delta;root.scrollHeight+=delta;}});
 }};
 const item={key:'m-1',target:{isConnected:true,getBoundingClientRect:()=>({top:top-y,bottom:top+350-y})}};
 const other={key:'m-2',aliases:['m-1'],target:{isConnected:true,getBoundingClientRect:()=>({top:350-y,bottom:550-y})}};
 const sandbox={GTNextNavigationCore:P,GTNextAdapter:{scrollBounds:()=>({min:0,max:root.scrollHeight-root.clientHeight}),scrollTop:()=>y,viewportTop:()=>0,isDocumentScroller:()=>snap,findScrollParent:()=>root},
  innerHeight:root.clientHeight,getComputedStyle:()=>({scrollSnapType:snap?'x mandatory':'none'}),
  requestAnimationFrame:fn=>setTimeout(()=>fn(Date.now()),16),cancelAnimationFrame:clearTimeout,
  location:{origin:'https://chatgpt.com',pathname:'/c/test'},document:{hidden:false},AbortController,performance:{now:()=>Date.now()},setTimeout,clearTimeout,
  window:{addEventListener(type,fn){if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(fn);},removeEventListener(type,fn){listeners.get(type)?.delete(fn);},postMessage(){}}};
 vm.runInNewContext(source('navigation.js'),sandbox);
 const items=paged?[{key:'older'},item,{key:'newer'}]:alias?[other,item]:[item];
 sandbox.window.scrollTo=root.scrollTo;
 navigator=sandbox.GTNextNavigation.create({items:()=>items,enabled:()=>true,route:()=>'/c/test',smooth:()=>smooth,motion:()=>motion,scan(){}});
 function gesture(type='wheel'){for(const fn of listeners.get(type)||[])fn({type,key:'PageDown',buttons:1});}
 return{navigator,writes,gesture,get y(){return y;}};
}
test('a mounted jump has one instant landing even when the old smooth preference is enabled',async()=>{
 const h=mountedNavigation({smooth:true});const r=await h.navigator.jump('m-1');assert.equal(r.ok,true);
 assert.equal(h.writes.length,1);assert.equal(h.writes[0].behavior,'instant');h.navigator.destroy();
});
test('a ChatGPT chapter near a virtual boundary lands without intermediate animation frames',async()=>{
 const h=mountedNavigation({motion:true,top:430,max:723});
 const heading={isConnected:true,getBoundingClientRect:()=>({top:879-h.y,bottom:905-h.y})};
 const r=await h.navigator.jump('m-1',{anchor:()=>heading});
 assert.equal(r.ok,true);
 assert.equal(r.sectionLocated,true);
 assert.deepEqual(h.writes,[{top:723,behavior:'instant'}]);
 h.navigator.destroy();
});
test('motion cannot stall a mounted ChatGPT target when more virtual turns lie ahead',async()=>{
 const h=mountedNavigation({motion:true,virtual:true,paged:true,top:940,max:1295});
 const r=await h.navigator.jump('m-1');
 assert.equal(r.ok,true);assert.deepEqual(h.writes,[{top:856,behavior:'instant'}]);
 h.navigator.destroy();
});
test('a short jump in a fully mounted ChatGPT thread still animates and yields to the reader',async()=>{
 const h=mountedNavigation({motion:true,virtual:true,top:430});
 const r=await h.navigator.jump('m-1');
 assert.equal(r.ok,true);assert.ok(h.writes.length>1);assert.equal(h.y,346);
 h.navigator.destroy();
 const other=mountedNavigation({motion:true,virtual:true,top:430,afterWrite:({gesture,move})=>{
  setTimeout(()=>{gesture('wheel');move(75);},1);
 }});
 const interrupted=await other.navigator.jump('m-1');
 assert.equal(interrupted.reason,'cancelled');assert.equal(other.writes.length,1);
 assert.equal(other.y,other.writes[0].top+75);other.navigator.destroy();
});
test('a chapter still yields to a wheel while verifying its final position',async()=>{
 const h=mountedNavigation({motion:true,afterWrite:({gesture,move})=>setTimeout(()=>{gesture();move(-120);},10)});
 const r=await h.navigator.jump('m-1',{anchor:item=>item.target});
 assert.equal(r.ok,false);assert.equal(r.reason,'cancelled');
 assert.equal(h.writes.length,1);assert.equal(h.y,796);h.navigator.destroy();
});
test('an exact message key takes priority over an earlier row sharing its alias',async()=>{
 const h=mountedNavigation({alias:true});const r=await h.navigator.jump('m-1');
 assert.equal(r.item.key,'m-1');assert.equal(h.y,916);h.navigator.destroy();
});
test('bookmark identities resolve only unique aliases and always prefer a primary key',()=>{
 const a={key:'a',aliases:['a-alias','b','ambiguous']},b={key:'b',aliases:['ambiguous','b','b']};
 for(const items of [[a,b],[b,a]]){
  const lookup=P.indexItems(items);
  assert.equal(lookup.get('a'),a);
  assert.equal(lookup.get('b'),b);
  assert.equal(lookup.get('a-alias'),a);
  assert.equal(lookup.get('ambiguous'),undefined);
  assert.equal(lookup.get('absent'),undefined);
 }
});
test('first and last destinations use the actual scroll boundaries',async()=>{
 for(const [top,max,y] of [[35,2000,0],[2490,2000,2000]]){
  const h=mountedNavigation({top,max});const r=await h.navigator.jump('m-1');
  assert.equal(r.ok,true);assert.equal(h.y,y);h.navigator.destroy();
 }
});
test('intermediate page edges do not trigger a second native page swap',async()=>{
 for(const [top,y] of [[35,6],[2490,1994]]){
  const h=mountedNavigation({top,max:2000,paged:true});const r=await h.navigator.jump('m-1');
  assert.equal(r.ok,true);assert.equal(h.y,y);h.navigator.destroy();
 }
});
test('document snap layout yields to the event loop and performs only the latest write',async()=>{
 const h=mountedNavigation({snap:true,top:420});
 const first=h.navigator.jump('m-1');
 const second=h.navigator.jump('m-1');
 assert.equal(h.writes.length,0);
 assert.equal((await first).reason,'cancelled');
 assert.equal((await second).ok,true);
 assert.deepEqual(h.writes,[{top:336,behavior:'instant'}]);h.navigator.destroy();
});
test('user input cancels a queued document snap jump before any write',async()=>{
 const h=mountedNavigation({snap:true,top:420});
 const pending=h.navigator.jump('m-1');h.gesture('wheel');
 assert.equal((await pending).reason,'cancelled');assert.deepEqual(h.writes,[]);
 h.navigator.destroy();
});
test('native history prepend preserving the landing is verified without a second scroll',async()=>{
 let once=true;
 const h=mountedNavigation({afterWrite:({move,shift})=>{if(once){once=false;setTimeout(()=>{shift(950);move(950);},10);}}});
 const r=await h.navigator.jump('m-1');assert.equal(r.ok,true);
 assert.equal(h.y,1866);assert.equal(h.writes.length,1);h.navigator.destroy();
});
test('lazy content resizing above the target gets a bounded correction before success',async()=>{
 let once=true;
 const h=mountedNavigation({afterWrite:({shift})=>{if(once){once=false;setTimeout(()=>shift(320),10);}}});
 const r=await h.navigator.jump('m-1');assert.equal(r.ok,true);
 assert.equal(h.y,1236);assert.equal(h.writes.length,2);h.navigator.destroy();
});
// Observed in a real ChatGPT thread. A 320 px collapse clamps the viewport
// by 268 px, then anchoring restores only 216 px when the rows expand.
function clampedHistory({virtual=true,interrupt='',regrowAt=40,nearMiss=0}={}) {
 let first=true;
 return mountedNavigation({virtual,max:1345,top:1305,afterWrite:({root,move,shift,gesture})=>{
  if(!first)return;
  first=false;
  setTimeout(()=>{
   shift(-216);root.scrollHeight-=104;move(-268+nearMiss);
  },5);
  setTimeout(()=>{
   shift(216);root.scrollHeight+=104;move(216);
   if(interrupt==='external')move(-121);
   else if(interrupt)gesture(interrupt);
  },regrowAt);
 }});
}
test('virtual history restores the exact offset after a short-lived native clamp',async()=>{
 for(const regrowAt of [48,115]){
  const h=clampedHistory({regrowAt});
  const result=await h.navigator.jump('m-1',{offset:12});
  assert.equal(result.ok,true);
  assert.equal(h.y,1293);
  assert.deepEqual(h.writes.map(w=>w.top),[1293,1293]);
  h.navigator.destroy();
 }
});
test('a viewport shift without proof of a native virtual clamp is never overwritten',async()=>{
 for(const config of [{virtual:false},{nearMiss:-12},{interrupt:'external'}]){
  const h=clampedHistory(config);
  const result=await h.navigator.jump('m-1',{offset:12});
  assert.equal(result.reason,'cancelled');
  assert.equal(h.writes.length,1);
  h.navigator.destroy();
 }
});
test('wheel, pointer and reading keys can interrupt a pending virtual clamp correction',async()=>{
 for(const interrupt of ['wheel','pointerdown','keydown','touchmove']){
  const h=clampedHistory({interrupt,regrowAt:105});
  const result=await h.navigator.jump('m-1',{offset:12});
  assert.equal(result.reason,'cancelled',interrupt);
  assert.equal(h.writes.length,1);
  assert.equal(h.y,1241);
  h.navigator.destroy();
 }
});
test('layout churn cannot report a neighbouring viewport as a successful jump',async()=>{
 const h=mountedNavigation({afterWrite:({shift})=>setTimeout(()=>shift(160),10)});
 const r=await h.navigator.jump('m-1');assert.equal(r.ok,false);assert.equal(r.reason,'target-moved');
 assert.ok(h.writes.length<=3);h.navigator.destroy();
});
test('reader movement during a layout shift wins over realignment',async()=>{
 const h=mountedNavigation({afterWrite:({move,shift})=>setTimeout(()=>{shift(350);move(90);},10)});
 const r=await h.navigator.jump('m-1');assert.equal(r.reason,'cancelled');
 assert.equal(h.writes.length,1);assert.equal(h.y,1006);h.navigator.destroy();
});
test('inertial/external movement after landing is not repeatedly realigned to the clicked target',async()=>{
 const h=mountedNavigation({afterWrite:({move})=>setTimeout(()=>move(200),20)});const r=await h.navigator.jump('m-1');
 assert.equal(r.reason,'cancelled');assert.equal(h.writes.length,1);assert.equal(h.y,1116);h.navigator.destroy();
});
test('navigator window capture yields even when document never receives the gesture',async()=>{
 for(const type of ['wheel','touchmove','pointermove','keydown']) {
  const h=mountedNavigation({afterWrite:({gesture,move})=>setTimeout(()=>{gesture(type);move(200);},20)});
  const r=await h.navigator.jump('m-1');assert.equal(r.ok,false,type);assert.equal(r.reason,'cancelled',type);
  assert.equal(h.writes.length,1,type);assert.equal(h.y,1116,type);h.navigator.destroy();
 }
});
test('scan-triggered preview cancellation cannot perform one final alignment scroll',async()=>{
 let scans=0,navigator;const writes=[];
 const root={isConnected:true,scrollTo:value=>writes.push(value),clientHeight:800};
 const item={key:'m-1',target:{isConnected:true,getBoundingClientRect:()=>({top:500,bottom:650})}};
 const sandbox={GTNextNavigationCore:P,GTNextAdapter:{scrollBounds:()=>({min:0,max:10000}),scrollTop:()=>0,
  viewportTop:()=>0,isDocumentScroller:()=>false,findScrollParent:()=>root},
  location:{origin:'https://chatgpt.com',pathname:'/c/test'},document:{hidden:false},AbortController,
  performance:{now:()=>Date.now()},setTimeout,clearTimeout,
  window:{addEventListener(){},removeEventListener(){},postMessage(){}}};
 vm.runInNewContext(source('navigation.js'),sandbox);
 navigator=sandbox.GTNextNavigation.create({items:()=>[item],enabled:()=>true,route:()=>'/c/test',smooth:()=>false,
  scan(){if(++scans===3)navigator.cancel('preview');}});
 const result=await navigator.jump('m-1');
 assert.equal(result.ok,false);assert.equal(result.reason,'cancelled');assert.equal(writes.length,0);
 assert.equal(navigator.status().stage,'cancelled');navigator.destroy();
});
