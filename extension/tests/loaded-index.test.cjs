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
test('empty virtual replies stay pending only until real text or known media mounts',()=>{
  const thread=I.prepareThread([{role:'assistant',ids:['unresolved'],text:''}]);
  assert.equal(thread[0].placeholder.pending,true);
  const row={...thread[0],target:{isConnected:true},content:{isConnected:true}};
  const answer=I.mergeThread(thread,[{...row,placeholder:null,text:'ready',markdown:'ready'}])[0];
  assert.equal(answer.placeholder,null);
  assert.equal(answer.markdown,'ready');
  const media=I.mergeThread(thread,[{...row,placeholder:{key:'[图片、音频或其他非文本消息]',detail:''}}])[0];
  assert.equal(media.placeholder.pending,undefined);
});
test('prepending identical text-only prompts keeps each mounted target and its existing key', () => {
  const index = I.create(), targets = Array.from({length:5},()=>({isConnected:true}));
  const prompts = order => order.map((n,i)=>m(2*n,{key:'text:user:same:'+(i+1),native:false,text:'继续',target:targets[n]}));
  const original = index.collect(prompts([1,3]));
  for (const order of [[0,1,3],[0,1,2,3,4],[0,1,2,3,4]]) {
    const rows = index.collect(prompts(order),{direction:'older'});
    assert.equal(new Set(keys(rows)).size,order.length);
    assert.deepEqual(rows.map(row=>targets.indexOf(row.target)),order);
    assert.equal(rows.find(row=>row.target===targets[1]).key,original[0].key);
    assert.equal(rows.find(row=>row.target===targets[3]).key,original[1].key);
  }
  const suffix = index.collect(prompts([3,4]));
  assert.deepEqual(suffix.map(row=>targets.indexOf(row.target)),[-1,-1,-1,3,4]);
});
test('a late native ID replaces an anonymous key in place while retaining bookmark lookup', () => {
  const index = I.create(), prompt=m(0,{key:'text:user:old:1',native:false}), reply=m(1);
  index.collect([prompt,reply]);
  const stable={...prompt,key:'message:first:user',native:true,messageIds:['first']};
  const promoted=new Map(), unchanged=new Map();
  for(const rows of [index.collect([stable,reply],{promoted}),index.collect([stable,reply],{promoted:unchanged}),index.collect([{...stable,target:{isConnected:true}},reply])]) {
    assert.deepEqual(keys(rows),[stable.key,reply.key]);
    assert.ok(rows[0].aliases.includes(prompt.key));
  }
  assert.deepEqual([...promoted],[[prompt.key,stable.key]]);
  assert.equal(unchanged.size,0);
});
test('a repeated prompt cannot steal a mounted message’s pre-ID bookmark or slot', () => {
  for (const prepend of [true,false]) for (const simultaneous of [true,false]) {
    const index=I.create(), first=m(0,{key:'text:user:go:1',native:false,text:'继续'});
    const stable={...first,key:'message:first:user',native:true,messageIds:['first']};
    const copy={...first,target:{isConnected:true}};
    index.collect([first]);
    if (!simultaneous) index.collect([stable]);
    const input=prepend ? [copy,stable] : [stable,copy];
    for (let i=0;i<3;i++) {
      const rows=index.collect(input);
      assert.deepEqual(rows.map(row=>row.target),input.map(row=>row.target));
      const original=rows[Number(prepend)], duplicate=rows[Number(!prepend)];
      assert.equal(original.target,first.target);
      assert.equal(original.key,stable.key);
      assert.ok(original.aliases.includes(first.key));
      assert.equal(duplicate.target,copy.target);
      assert.equal(duplicate.key,'text:user:go:2');
      assert.ok(!duplicate.aliases.includes(first.key));
    }
  }
});
test('hydrating a placeholder alongside an identical prompt retains both targets',()=>{
  const index=I.create(), row=m(2,{native:false,key:'text:user:go:1',text:'继续'});
  const pending=m(0,{native:false,key:'text:user:empty:1',text:'',placeholder:{key:'[非文本消息或内容尚未呈现]'}});
  index.collect([pending,row]);
  const next=[{...row,target:pending.target},{...row,key:'text:user:go:2'}];
  for (let i=0;i<2;i++) {
    const items=index.collect(next);
    assert.equal(items.length,2);
    assert.equal(items[0].target,pending.target);
    assert.equal(items[1].target,row.target);
    assert.equal(items[1].key,row.key);
  }
});
test('mixed insertions, placeholders and delayed IDs preserve chronological slots and earlier lookups',()=>{
  const {indexItems}=require('../src/navigation-core.js');
  let seed=39;
  const next=n=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed%n;};
  for(let round=0;round<100;round++) {
    const index=I.create(), rows=[], initial=new Map();
    for(let i=0;i<40;i++) {
      const pos=next(rows.length+1);
      rows.splice(pos,0,{id:i,text:['继续','好','好','继续','好'][next(5)],native:false,pending:next(4)===0});
      const occurrences=new Map();
      const input=rows.map(target=>{
        if(target.pending && next(4)===0) target.pending=false;
        if(!target.pending && !target.native && next(8)===0) target.native=true;
        const placeholder=target.pending ? {key:'[非文本消息或内容尚未呈现]'} : null;
        const text=placeholder?.key || target.text;
        const count=(occurrences.get(text)||0)+1;
        occurrences.set(text,count);
        const key=target.native ? 'message:'+target.id+':user' : 'text:user:'+text+':'+count;
        return {role:'user',key,text,native:target.native,target,placeholder};
      });
      const actual=index.collect(input), byKey=indexItems(actual);
      assert.equal(actual.length,rows.length);
      actual.forEach((row,j)=>{
        assert.equal(row.target,rows[j]);
        if(!initial.has(row.target)) initial.set(row.target,row.key);
        assert.equal(byKey.get(initial.get(row.target)),row);
      });
    }
  }
});
test('an exact native key still wins when a different mounted row previously exposed it as an alias',()=>{
  const index=I.create(), first=m(0,{aliases:['turn:shared:user']}), other=m(2,{key:'turn:shared:user'});
  index.collect([first]);
  const items=index.collect([other,first]);
  assert.deepEqual(keys(items),[other.key,first.key]);
  assert.equal(items[0].target,other.target);
  assert.equal(items[1].target,first.target);
});
test('a stable ID on a recycled anonymous wrapper with unrelated text starts a new message', () => {
  const index=I.create(), old=m(2,{key:'text:user:older:1',native:false,text:'older'});
  index.collect([old]);
  const next={...old,native:true,key:'message:next:user',text:'newer'};
  const out=index.collect([next]);
  assert.deepEqual(keys(out),[old.key,next.key]);
  assert.equal(out[0].target,null);
});
test('a shared alias cannot silently attach the next mount to the last matching row',()=>{
 const x=I.create();
 x.collect([m(0,{aliases:['shared']}),m(2,{aliases:['shared']})]);
 const row=m(4,{key:'shared'});
 const out=x.collect([row]);
 assert.deepEqual(keys(out),['m0','m2','shared']);
 assert.deepEqual(out.map(item=>!!item.target),[false,false,true]);
});
test('branch join uses the exact native ID before any conflicting secondary ID',()=>{
 const thread=I.prepareThread([{role:'user',ids:['a','b'],text:'A'},{role:'user',ids:['b'],text:'B'}]);
 const row=m(2,{key:'message:b:user',messageIds:['b','a'],text:'B (rendered)'});
 const out=I.mergeThread(thread,[row]);
 assert.equal(out[0].target,null);
 assert.equal(out[1].target,row.target);
 assert.equal(out[1].text,'B (rendered)');
});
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

test('anonymous empty bubbles hydrate in place even when two have identical placeholder text', () => {
  const index = I.create(), placeholder = {key:'[非文本消息或内容尚未呈现]', detail:''};
  const a = m(0,{key:'empty:1',native:false,text:placeholder.key,placeholder});
  const b = m(2,{key:'empty:2',native:false,text:placeholder.key,placeholder});
  index.collect([a,b]);
  const first = {...a,key:'message:first:user',native:true,text:'第一问',placeholder:null};
  const second = {...b,key:'text:second',text:'第二问',placeholder:null};
  assert.deepEqual(index.collect([first,{...b,key:'empty:1'}]).map(x=>x.text), ['第一问',placeholder.key]);
  assert.deepEqual(keys(index.collect([first,second])),[first.key,second.key]);
  assert.deepEqual(keys(index.collect([])),[first.key,second.key]);
});

test('a replaced anonymous skeleton does not leave a phantom non-text turn', () => {
  const index = I.create(), placeholder = {key:'[非文本消息或内容尚未呈现]'};
  index.collect([m(0,{native:false,text:placeholder.key,placeholder})]);
  assert.deepEqual(keys(index.collect([m(2,{native:false,text:'已呈现正文'})])),['m2']);
});

test('a remounted shell retains known text until its real body is available for export', () => {
  const index = I.create(), reply = m(1), shell = {...reply,text:'',preview:'',placeholder:{key:'[非文本消息或内容尚未呈现]'}};
  index.collect([reply]);
  const retained = index.collect([shell])[0];
  assert.equal(retained.text,reply.text);
  assert.equal(retained.placeholder,null);
  assert.equal(retained.content,null);
  assert.equal(retained.target,shell.target);
  const branch = I.prepareThread([{role:'assistant',ids:['reply'],text:'分支中的完整回答'}]);
  const merged = I.mergeThread(branch,[{...shell,messageIds:['reply']}]);
  assert.equal(merged[0].text,'分支中的完整回答');
  assert.equal(merged[0].content,null);
});

test('search limits leave DOM and model export bodies intact after unmount, including the final paragraph', () => {
  const index = I.create(), body = '# 开头\n\n' + 'x'.repeat(122000) + '\n\n**结尾**';
  const rows = Array.from({length:300},(_,i) => m(i,{text:body.slice(0,120000),markdown:body}));
  index.collect(rows);
  const detached = index.collect([]).at(-1);
  assert.ok(detached.truncated && detached.text.length < 120000);
  assert.equal(detached.markdown,body);
  const model = I.prepareThread(rows.map((_,i) => ({role:'assistant',ids:['r'+i],text:body}))).at(-1);
  assert.ok(model.truncated);
  assert.equal(model.markdown,body);
});

test('one model reply retains mounted siblings and unmounted public parts in conversation order', () => {
  const parts = ['first','middle','last'].map(id => ({ids:[id],text:id}));
  const branch = I.prepareThread([{role:'assistant',ids:['first','last'],parts}]);
  function fragment(id,markdown) {
    return m(1,{key:id,role:'assistant',content:{isConnected:true},messageIds:[id],markdown,text:markdown});
  }
  const merged = I.mergeThread(branch,[fragment('first','**first**'),fragment('last','last\n\n[来源](<https://example.org/>)')]);
  assert.equal(merged.length,1);
  assert.equal(merged[0].markdown,'**first**\n\nmiddle\n\nlast\n\n[来源](<https://example.org/>)');
  const complete = fragment('first','first\n\nmiddle\n\nlast');
  complete.messageIds = parts.flatMap(p => p.ids);
  assert.equal(I.mergeThread(branch,[{...fragment('last','old last'),target:null,content:null},complete])[0].markdown,complete.markdown);
});

test('a partially mounted reply retains both the model tail and a rendered citation', () => {
  const branch = I.prepareThread([{role:'assistant',ids:['answer'],text:'首段\n\n中段\n\n末段'}]);
  const live = m(1,{role:'assistant',messageIds:['answer'],markdown:'**首段**\n\n引用链接\n\n中段'});
  assert.equal(I.mergeThread(branch,[live])[0].markdown,'**首段**\n\n引用链接\n\n中段\n\n末段');
});

test('partial remounts retain a formatted answer until the site supplies a replacement', () => {
  const index = I.create(), full = m(1,{markdown:'**intro**\n\nfinal line'});
  index.collect([full]); index.collect([]);
  const short = {...full,target:{isConnected:true},markdown:'**intro**'};
  assert.equal(index.collect([short])[0].markdown,full.markdown);
  assert.equal(index.collect([short])[0].markdown,full.markdown);
  assert.equal(index.collect([{...short,markdown:'new answer'}])[0].markdown,'new answer');
});
