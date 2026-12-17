'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Index=require('../src/loaded-index.js'), {indexItems}=require('../src/navigation-core.js');
const row=(id,role='user',text='继续')=>({
  key:id?'gemini-turn:'+id+':'+role:'text:'+role+':same:1', source:'gemini-'+role,
  role,text,preview:text,markdown:text,native:!!id,target:{isConnected:true},aliases:[]
});
const pair=(id,text)=>[row(id,'user',text),row(id,'assistant','回复 '+id)];
const waiting=()=>({...row(null,'assistant','[非文本消息或内容尚未呈现]'),
  source:'gemini-assistant-fallback',markdown:'',placeholder:{key:'[非文本消息或内容尚未呈现]',pending:true}});

test('Gemini live send replaces the pending query plus empty response-container in one render',()=>{
  const index=Index.create(),done=pair('a'),keys=[];
  for(let i=0;i<30;i++){
    const prompt=row(null),shell=waiting(),before=index.collect([...done,prompt,shell]);
    keys.push(...before.slice(-2).map(n=>n.key));
    assert.equal(before.length,done.length+2);
    const promoted=new Map(),turn=pair('turn-'+i);
    prompt.target.isConnected=shell.target.isConnected=false;
    done.push(...turn);
    const next=index.collect(done,{promoted}),lookup=indexItems(next);
    assert.equal(next.length,done.length);
    assert.deepEqual([...promoted.values()],turn.map(n=>n.key));
    assert.deepEqual(next.map(n=>n.key),done.map(n=>n.key));
    for(const [j,key] of keys.entries())assert.equal(lookup.get(key).target,done[j+2].target);
  }
});

test('Gemini shell can vanish or be replaced a frame after the prompt',()=>{
  for(const mode of ['vanish','delay','unchanged','first']){
    const index=Index.create(),base=mode==='first'?[]:pair('a'),q=row(null),shell=waiting();
    const temp=index.collect([...base,q,shell]).slice(-2),turn=pair('new');
    if(mode==='vanish')index.collect(base);
    if(mode==='delay')index.collect([...base,turn[0],shell]);
    if(mode==='unchanged')turn[0].target=q.target;
    const result=index.collect([...base,...turn]),lookup=indexItems(result);
    assert.equal(result.length,base.length+2,mode);
    assert.equal(lookup.get(temp[0].key).target,turn[0].target,mode);
    if(mode!=='vanish')assert.equal(lookup.get(temp[1].key).target,turn[1].target,mode);
  }
});

test('a real reply, attachment, or unrelated placeholder cannot authorize an optimistic pair replacement',()=>{
  for(const mode of ['body','media','other-site']){
    const index=Index.create(),base=pair('a'),shell=waiting(),q=row(null);
    if(mode==='body')Object.assign(shell,{text:'完成',markdown:'完成',placeholder:null});
    if(mode==='media')shell.placeholder.pending=false;
    if(mode==='other-site')shell.source='chat-work-assistant';
    index.collect([...base,q,shell]);
    const promoted=new Map();
    index.collect([...base,...pair('b')],{promoted});
    assert.equal(promoted.has(q.key),false,mode);
  }
});

test('Gemini replacing an optimistic query and its wrapper promotes the slot and original bookmark',()=>{
  const index=Index.create(),before=pair('a','第一条'),temp=row(null),after=pair('b');
  index.collect([...before,temp]);temp.target.isConnected=false;
  const promoted=new Map(),resolved=index.collect([...before,...after],{promoted});
  assert.equal(resolved.length,4);
  assert.deepEqual(resolved.map(x=>x.key),[...before,...after].map(x=>x.key));
  assert.equal(indexItems(resolved).get(temp.key).target,after[0].target);
  assert.deepEqual([...promoted],[[temp.key,after[0].key]]);
  assert.equal(index.collect([...before,...after]).length,4);
});

test('Gemini repeated identical prompts stay separate across 30 optimistic replacements and remounts',()=>{
  const index=Index.create(),done=[],aliases=[];
  for(let i=0;i<30;i++){
    const temp=row(null);
    const pending=index.collect([...done,temp]);aliases.push(pending.at(-1).key);
    assert.equal(pending.length,2*i+1);
    assert.equal(new Set(aliases).size,i+1);
    temp.target.isConnected=false;
    if(i%2)index.collect(done);
    done.push(...pair('turn'+i));
    const next=index.collect(done),byKey=indexItems(next);
    assert.equal(next.length,done.length);
    for (const [j,key] of aliases.entries()) assert.equal(byKey.get(key).target,done[2*j].target);
  }
  assert.equal(index.collect([]).length,60);
});

test('Gemini unmatched text, another anchor, a still mounted query and other sites cannot be merged',()=>{
  for(const mode of ['text','anchor','both','site','partial','media']){
    const index=Index.create(),before=pair('a','earlier'),temp=row(null),confirmed=pair('b');
    if(mode==='site')temp.source='chat-work-user';
    if(mode==='partial')temp.truncated=true;
    if(mode==='media')temp.placeholder={key:'[图片]'};
    if(mode==='text')confirmed[0].text='另一条';
    index.collect([...before,temp]);
    const promoted=new Map(),now=[...before,...(mode==='anchor'?pair('x','different'):[]),...confirmed];
    if(mode==='both')now.push(temp);
    const next=index.collect(now,{promoted});
    assert.equal(promoted.size,0,mode);
    assert.ok(next.some(r=>r.key===temp.key),mode);
    assert.ok(next.some(r=>r.key===confirmed[0].key),mode);
  }
});

test('two equal native Gemini prompts after one pending send remain two turns with the first bookmark',()=>{
  const index=Index.create(),pending=row(null),first=pair('a'),second=pair('b');
  index.collect([pending]);pending.target.isConnected=false;
  const next=index.collect([...first,...second]);
  assert.equal(next.length,4);
  assert.equal(indexItems(next).get(pending.key).target,first[0].target);
  assert.ok(!next[2].aliases.includes(pending.key));
});
