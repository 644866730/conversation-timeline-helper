'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),I=require('../src/loaded-index.js'),C=require('../src/core.js');
function m(i,options={}){return {key:'m'+i,role:i%2?'assistant':'user',text:'message '+i,preview:'message '+i,native:true,orderHint:i,target:{isConnected:true},content:{},...options};}
const range=(a,b)=>Array.from({length:b-a+1},(_,i)=>m(i+a)),keys=a=>a.map(m=>m.key);
test('first scan contains only actually observed messages',()=>{const x=I.create();assert.deepEqual(keys(x.collect(range(80,89))),range(80,89).map(m=>m.key));});
test('overlapping prepend puts oldest first and latest last',()=>{const x=I.create();x.collect(range(80,99));assert.deepEqual(keys(x.collect(range(60,89))),keys(range(60,99)));});
test('append preserves observed history and adds newest at end',()=>{const x=I.create();x.collect(range(0,9));assert.deepEqual(keys(x.collect(range(6,13))),keys(range(0,13)));});
test('prepend and append in same scan retain full chronological order',()=>{const x=I.create();x.collect(range(10,15));assert.deepEqual(keys(x.collect(range(0,19))),keys(range(0,19)));});
test('empty virtualized DOM does not erase loaded nodes',()=>{const x=I.create();x.collect(range(0,9));const out=x.collect([]);assert.equal(out.length,10);assert.ok(out.every(m=>m.target===null&&m.content===null));});
test('only currently observed entries retain live DOM references',()=>{const x=I.create();x.collect(range(0,9));const d=range(6,9),o=x.collect(d);assert.ok(o.slice(0,6).every(m=>m.target===null));assert.strictEqual(o[8].target,d[2].target);});
test('returned DOM objects are not strongly retained as history',()=>{const x=I.create();const d=m(1);x.collect([d]);assert.equal(x.collect([])[0].target,null);});
test('remount deduplicates remembered stable identities',()=>{const x=I.create();x.collect(range(0,9));x.collect(range(8,15));assert.deepEqual(keys(x.collect(range(0,5))),keys(range(0,15)));});
test('disjoint older window uses positional hints',()=>{const x=I.create();x.collect(range(50,59));assert.deepEqual(keys(x.collect(range(20,29))),[...keys(range(20,29)),...keys(range(50,59))]);});
test('unloaded gaps are never fabricated',()=>{const x=I.create();x.collect(range(20,29));const out=x.collect(range(50,59));assert.equal(out.length,20);assert.ok(!out.some(m=>m.key==='m40'));});
test('no-ID/no-overlap uses explicit older scroll direction',()=>{const x=I.create();x.collect(range(20,29).map(m=>({...m,orderHint:null})));const out=x.collect(range(0,9).map(m=>({...m,orderHint:null})),{direction:'older'});assert.equal(out[0].key,'m0');assert.equal(out.at(-1).key,'m29');assert.equal(x.diagnostics().inferredOrderBatches,1);});
test('local positional renumbering cannot override shared anchors',()=>{const x=I.create();x.collect(range(10,19).map((m,i)=>({...m,orderHint:i})));const out=x.collect(range(5,14).map((m,i)=>({...m,orderHint:i})));assert.deepEqual(keys(out),keys(range(5,19)));});
test('streaming stable native ID updates one item',()=>{const x=I.create();x.collect([m(1)]);const out=x.collect([m(1,{text:'expanded reply',preview:'expanded'})]);assert.equal(out.length,1);assert.equal(out[0].text,'expanded reply');});
test('text-only streaming on same node keeps a single identity',()=>{const x=I.create(),target={isConnected:true};x.collect([m(1,{key:'text:a',native:false,target,text:'hello'})]);const out=x.collect([m(1,{key:'text:b',native:false,target,text:'hello world'})]);assert.equal(out.length,1);assert.equal(out[0].key,'text:a');assert.equal(out[0].text,'hello world');});
test('recycled node with new native ID is not a streaming continuation',()=>{const x=I.create(),target={isConnected:true};x.collect([m(1,{target})]);const out=x.collect([m(3,{target})]);assert.equal(out.length,2);assert.equal(out[0].target,null);assert.equal(out[1].target,target);});
test('identical content with different native IDs remains distinct',()=>{const x=I.create();assert.equal(x.collect([m(1,{text:'same'}),m(3,{text:'same'})]).length,2);});
test('duplicate stable input IDs are deduplicated',()=>{const x=I.create();assert.equal(x.collect([m(1),m(1)]).length,1);});
test('ordinals and role ordinals follow recomputed chronological order',()=>{const x=I.create();x.collect(range(4,9));const o=x.collect(range(0,5));assert.deepEqual(o.map(m=>m.ordinal),[1,2,3,4,5,6,7,8,9,10]);assert.deepEqual(o.filter(m=>m.role==='user').map(m=>m.roleOrdinal),[1,2,3,4,5]);});
test('route reset removes all previously seen messages',()=>{const x=I.create();x.collect(range(0,9));x.reset();assert.deepEqual(keys(x.collect(range(50,51))),['m50','m51']);});
test('legacy full-history preferences cannot re-enable removed behavior',()=>{const s=C.settingsFromStorage({'gtn:setting:autoLoadHistory':true,'gtn:setting:scrollFallback':true});assert.ok(!('autoLoadHistory'in s));assert.ok(!('scrollFallback'in s));});
test('memory budget retains all nodes but truncates overflow bodies explicitly',()=>{const x=I.create();const o=x.collect(Array.from({length:350},(_,i)=>m(i,{text:'a'.repeat(120000)})));assert.equal(o.length,350);assert.ok(o.some(m=>m.truncated));assert.ok(x.diagnostics().textTruncated>0);assert.ok(o.reduce((sum,m)=>sum+m.text.length,0)<33*1024*1024);});

test('the current branch merges mounted text and alternate IDs without moving chronological slots', () => {
  const thread = I.prepareThread(['a', 'b', 'c'].map(id => ({
    role: 'user', ids: [id, 'local-' + id], text: 'prompt ' + id, turnKey: 'turn-' + id
  })));
  const live = m(1, {role:'user', key:'message:local-b:user', messageIds:['local-b'], aliases:[], text:'visible prompt'});
  const replaced = m(3, {role:'user', key:'message:old:user', messageIds:['old'], target:null});
  const extra = m(5, {role:'user', key:'message:new:user', messageIds:['new']});
  const result = I.mergeThread(thread, [replaced, live, extra]);
  assert.deepEqual(keys(result), ['message:a:user', 'message:b:user', 'message:new:user', 'message:c:user']);
  assert.equal(result[1].target, live.target);
  assert.equal(result[1].text, 'visible prompt');
  assert.ok(result[1].aliases.includes(live.key));
});
