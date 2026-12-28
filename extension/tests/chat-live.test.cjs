'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const runtime = name => fs.readFileSync(path.join(__dirname, '../src', name), 'utf8');
const owner = 'local-chatgpt:01234567-89ab-4cde-8fab-0123456789ab';
const route = 'saved-thread';

function row(id = owner, key = 'painted') {
  return {
    conversationId:id, id:'internal-row-' + key, turnKey:key,
    turn:{firstServerMessageId:'setup-' + key, messageIds:['u-' + key,'a-' + key],items:[
      {type:'user-message',serverMessageId:'u-' + key,initialEditMessage:'问题 ' + key},
      {type:'assistant-message',messageId:'reasoning',phase:'analysis',content:'excluded'},
      {type:'assistant-message',messageId:'a-' + key,phase:'final_answer',content:'回答 ' + key}
    ]}
  };
}
const bound = (entries = [row()]) => ({conversationId:owner,scrollStateConversationId:route,entries});

function surface(props, {hidden = false, turn = 'painted', selection = '', contents = false} = {}) {
  const root = {
    closest:()=>null, checkVisibility:()=>!hidden, querySelectorAll:()=>[node]
  };
  const node = {
    parentElement:root, display:contents ? 'contents' : 'block',
    closest:()=>null, checkVisibility:()=>!contents && !hidden,
    getAttribute:key=>key === 'data-turn-key' ? turn : null,
    querySelectorAll:()=>selection ? [{getAttribute:key=>key === 'data-chatgpt-selection-message-id' ? selection : null}] : [],
    __reactFiber$test:props.reduceRight((parent, memoizedProps)=>({return:parent,memoizedProps}), null)
  };
  return root;
}
function read(roots, requestRoute = '/c/' + route) {
  const posts = [], listeners = new Set();
  const window = {postMessage:message=>posts.push(message),addEventListener:(_,cb)=>listeners.add(cb),
    removeEventListener:(_,cb)=>listeners.delete(cb)};
  window.top = window;
  const location = {origin:'https://chatgpt.com',pathname:'/c/' + route};
  const context = vm.createContext({window,location,document:{
    getElementById:()=>({}),querySelectorAll:selector=>selector.startsWith('main') ? [] : roots
  },getComputedStyle:node=>({display:node.display || 'block'})});
  for (const file of ['page-public-content.js','page-thread.js']) vm.runInContext(runtime(file),context);
  for (const listener of listeners) listener({source:window,origin:location.origin,data:{
    bus:'gtn-chat-thread-v1',type:'read',route:requestRoute,id:'a'.repeat(32),deadline:Date.now()+2000
  }});
  assert.ok(posts.length <= 1);
  return posts.length ? JSON.parse(JSON.stringify(posts[0].messages)) : [];
}

test('new ChatGPT chat binds local rows to the server route on one committed owner',()=>{
  const entries = [row(owner,'first'),row()];
  const path = [{rows:entries,getRowKey(){throw Error('must not be called');}},
    {conversationId:owner,entries},...Array(34).fill({}),bound(entries)];
  const messages = read([surface(path)]);
  assert.deepEqual(messages.map(m=>m.text),['问题 first','回答 first','问题 painted','回答 painted']);
  assert.deepEqual(messages.map(m=>m.turnKey),['first','first','painted','painted']);
  assert.deepEqual(messages[3].ids,['a-painted']);
});

test('a cached main or display:none subtree cannot win over the active main',()=>{
  const stale = surface([{conversationId:route,entries:[row(route,'old')]}],{hidden:true,turn:'old'});
  assert.deepEqual(read([stale]),[]);
  const active = surface([bound()],{contents:true});
  assert.deepEqual(read([stale,active]).map(m=>m.text),['问题 painted','回答 painted']);
});

test('no local binding when URL, row owner, session, or mounted identity is inconsistent',()=>{
  for (const props of [
    [{...bound(),scrollStateConversationId:'other'}],
    [{...bound(),scrollStateConversationId:undefined},{conversationId:owner,scrollStateConversationId:route}],
    [bound([row(owner),row('other','stale')])], [bound([row(null)])],
    [bound([row(owner,'unrelated')])],
    [{...bound([row('other')]),conversationId:'other'}],
    [{...bound([row('local-chatgpt:other')]),conversationId:'local-chatgpt:other'}],
    [{rows:[row()],getRowKey:()=>0,scrollStateConversationId:route}]
  ]) assert.deepEqual(read([surface(props)]),[]);
  assert.deepEqual(read([surface([bound()])],'/c/other'),[]);
});

test('same-route server rows and virtual rows still work with a selection ID as witness',()=>{
  for(const props of [{conversationId:route,entries:[row(route)]},{rows:[row(route)],getRowKey:()=>0}]) {
    const messages=read([surface([props],{turn:'not-the-row-id',selection:'a-painted'})]);
    assert.equal(messages.length,2);
    assert.equal(messages[1].text,'回答 painted');
  }
});

test('identity checks skip getters and other unrelated fields',()=>{
  const props = bound();
  Object.defineProperty(props,'scrollStateConversationId',{get(){throw Error('not a plain value');}});
  assert.deepEqual(read([surface([props])]),[]);
  const normal = bound();
  Object.defineProperty(normal.entries[0],'attachments',{get(){throw Error('not message content');}});
  assert.equal(read([surface([normal])]).length,2);
});

function referenceRow(key='painted',index=1,markdown='final text') {
  const entry=row(route,key), answer=entry.turn.items.at(-1), id=answer.messageId;
  const model={fallbackMarkdownVersion:1,fallbackMarkdown:markdown};
  const ref={type:'dil',source_message_status:'finished_successfully',source_message_id:id,model_dil_v2:model};
  answer.content='::chatgpt-content-reference{index="'+index+'" source_message_id="'+id+'"}';
  answer.contentReferences=Array.from({length:index},()=>({type:'code',text:'not the rendered reply'})).concat(ref);
  return {entry,answer,model,ref};
}
test('offscreen final answers keep their own Markdown, code, table and repeated text',()=>{
  const body='| Fruit | Colour |\n|---|---|\n| Apple | Red |\n\n```python\nprint(7)\n```';
  const rows=[referenceRow('painted',0),referenceRow('offscreen',1,body),
    referenceRow('same-1',0,'same answer'),referenceRow('same-2',0,'same answer')].map(x=>x.entry);
  const messages=read([surface([{rows,getRowKey:()=>0}])]).filter(x=>x.role==='assistant');
  assert.deepEqual(messages.map(x=>x.text),['final text',body,'same answer','same answer']);
  assert.equal(new Set(messages.map(x=>x.ids[0])).size,4);
});
test('do not follow a reference to a different message, non-final, incomplete or unsupported content',()=>{
  for(const change of [
    ({ref})=>ref.source_message_id='other',({answer})=>answer.messageId='other',
    ({answer})=>delete answer.phase,({answer})=>answer.phase='analysis',
    ({answer})=>answer.channel='analysis',({answer})=>answer.isToolOutput=true,
    ({answer})=>answer.isVisuallyHiddenFromConversation=true,
    ({answer})=>answer.content=answer.content.replace('index="1"','index="2"'),
    ({ref})=>ref.type='unknown',({ref})=>ref.source_message_status='in_progress',
    ({model})=>model.fallbackMarkdownVersion=2,({model})=>model.fallbackMarkdown={text:'private'},
    ({answer})=>answer.contentReferences.reverse()
  ]){
    const fixture=referenceRow();change(fixture);
    const projection=read([surface([{entries:[fixture.entry],conversationId:route}])]);
    assert.ok(!JSON.stringify(projection).includes('final text'),String(change));
    assert.ok(!JSON.stringify(projection).includes('chatgpt-content-reference'),String(change));
  }
});
test('structured answers ignore render code, getters and data behind ordinary message bodies',()=>{
  const f=referenceRow(), snapshot=()=>read([surface([{entries:[f.entry],conversationId:route}])])[1]?.text;
  let called=0;
  for(const field of ['code','constants','appData'])Object.defineProperty(f.model,field,{get(){called++;}});
  assert.equal(snapshot(),'final text');
  Object.defineProperty(f.model,'fallbackMarkdown',{get(){called++;}});
  assert.equal(snapshot(),'');
  f.answer.content='ordinary answer';
  assert.equal(snapshot(),'ordinary answer');
  assert.equal(called,0);
});
