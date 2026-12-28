'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const C = require('../src/core.js');
const W = require('../src/workspace-core.js');
const I = require('../src/i18n.js');
require('../popup/i18n.js');
const site = 'https://chatgpt.com/c/item-7';
const keyFor = url => C.starKey(C.scopeFromURL(url),'message-1');
const key = keyFor(site);
const plain = {version:1,savedAt:4567};
const details = {title:'Experiment A',tags:['Model','模型'],pinned:true,url:site,excerpt:'Private excerpt\n  spacing'};
const rich = {version:2,savedAt:1234,details};
const record = d => W.record(key,{...rich,details:{...details,...d}});
const format = 'gpt-timeline-next-bookmarks';
const backup = (entry=rich,k=key) => ({format,version:2,entries:[[k,entry]]});
const rows = W.rows({[key]:rich,other:99,'gtn:reader:progress':false});

test('both site switches inherit the main default and a global off cannot be overridden',() => {
  for (const site of ['chatgpt','gemini']) {
    assert.equal(C.settingsForSite({},site).enabled,true);
    for (const enabled of [false,true]) for (const chatgptEnabled of [false,true]) for (const geminiEnabled of [false,true]) {
      const storage = C.settingsToStorage({enabled,chatgptEnabled,geminiEnabled});
      assert.equal(C.settingsForSite(storage,site).enabled,enabled && (site === 'chatgpt' ? chatgptEnabled : geminiEnabled));
    }
  }
});
test('unknown shortcut formats, invalid and duplicate combinations revert to stable controls',() => {
  for (const toggle of [null,1,false,'KeyF','Alt+Shift+F','Ctrl+K','Ctrl+Alt+Shift+T','Ctrl+Alt+↑','Alt+Shift+AA',{},[]]) {
    const hotkeys = {toggle,search:'Alt+Shift+F'};
    assert.equal(C.validHotkeys(hotkeys),false);
    assert.deepEqual(C.normalizeSettings({hotkeys}).hotkeys,C.DEFAULTS.hotkeys);
  }
  assert.equal(C.validHotkeys({toggle:'',search:''}),true);
});
test('custom shortcuts round-trip with unrelated settings and ignore unknown nested fields',() => {
  const hotkeys = {toggle:'Ctrl+Alt+K',search:'Ctrl+Shift+8'};
  const data = C.settingsToStorage({hotkeys:{...hotkeys,leak:'private'},theme:'dark',geminiEnabled:false});
  assert.deepEqual(C.settingsFromStorage(data).hotkeys,hotkeys);
  assert.equal(C.settingsFromStorage(data).theme,'dark');
  assert.equal(C.settingsFromStorage(data).geminiEnabled,false);
  assert.equal(JSON.stringify(data).includes('private'),false);
});
test('shortcut handling is exact, IME safe, and does not repeat or capture AltGraph',() => {
  const event = {code:'KeyT',altKey:true,shiftKey:true};
  assert.equal(C.shortcutAction(C.DEFAULTS,event),'toggle');
  for (const patch of [{isComposing:true},{keyCode:229},{repeat:true},{metaKey:true},{ctrlKey:true},
    {getModifierState:()=>true},{code:'KeyTT'},{code:'ArrowUp'},{altKey:false}])
    assert.equal(C.shortcutAction(C.DEFAULTS,{...event,...patch}),'');
  assert.equal(C.shortcutAction({...C.DEFAULTS,keyboard:false},event),'');
  assert.equal(C.shortcutAction({...C.DEFAULTS,enabled:false},event),'');
  assert.equal(C.shortcutAction(C.normalizeSettings({hotkeys:{toggle:'',search:'Ctrl+Shift+3'}}),{code:'Digit3',ctrlKey:true,shiftKey:true}),'search');
});
for (const url of [site,'https://chat.openai.com/c/abc','https://chatgpt.com/share/example',
  'https://chatgpt.com/g/g-example/c/item-7','https://gemini.google.com/app/a1',
  'https://gemini.google.com/u/2/app/abc','https://gemini.google.com/u/0/gem/lesson/abc',
  'https://gemini.google.com/share/abc']) test('canonical return link '+url,() => {
  const key = keyFor(url);
  assert.equal(W.address(key,url+'?session=ignored&utm_source=test#part'),url);
  assert.equal(W.address(key,url),url);
});
test('address validation rejects mismatched scope, temporary chats and unrelated routes',() => {
  for (const url of [site+'?temporary-chat=true',site+'/other','https://chatgpt.com/share/item-7',
    'https://chatgpt.com/c/other','https://chatgpt.com/app/c/item-7','https://gemini.google.com/app/item-7',
    'https://chatgpt.com.example.org/c/item-7','http://chatgpt.com/c/item-7','https://foo@chatgpt.com/c/item-7',
    'https://chatgpt.com:9999/c/item-7','javascript:alert(1)','about:blank','file:///c/item-7','',null,{},'/?c=item-7',
    'https://chatgpt.com/c/item-7?ref='+'a'.repeat(2100)]) assert.equal(W.address(key,url),'',String(url));
  assert.equal(W.address('other',site),'');
});
test('import requires exact normalized links and cannot retain query strings',() => {
  for (const url of [site+'?',site+'#secret',site+'?secret=1',site.replace('chatgpt','wrong'),'',new URL(site)]) {
    assert.throws(() => record({url}));
  }
});
test('ordinary stars and old v1 metadata remain minimal',() => {
  assert.deepEqual(W.record(key,{...plain,details,other:5}),plain);
  assert.deepEqual(W.readBackup({...backup(rich),version:1}),{[key]:{version:1,savedAt:rich.savedAt}});
});
test('only title, tags, pin state and explicitly saved fields survive a rich record',() => {
  const normalized = W.record(key,{...rich,extra:'x',details:{...details,supplement:'y',title:'  Title  \n Name ',tags:['A','a','B','B']}});
  assert.deepEqual(normalized,{...rich,details:{...details,title:'Title Name',tags:['A','B']}});
  assert.notEqual(normalized.details.tags,details.tags);
});
test('the content controller retains only minimal flags for an enriched bookmark',() => {
  assert.deepEqual(W.marker(key,rich),{version:2,savedAt:1234,details:{canReturn:true}});
  assert.equal(W.marker(key,record({url:undefined})).details.canReturn,false);
  assert.equal(W.marker('gtn:reader:selection',true),true);
  assert.deepEqual(W.marker(key,plain),plain);
  assert.equal(W.marker(key,undefined),undefined);
});
test('removing all rich fields returns a bare v1 star without changing its timestamp',() => {
  assert.deepEqual(record({title:' ',tags:[],pinned:false,url:undefined,excerpt:''}),{version:1,savedAt:1234});
});
test('tags deduplicate case-insensitively with Chinese and Latin separators',() => {
  assert.deepEqual(W.tags('  Model ,model， 训练 、回归\n部署 ,, 训练'),['Model','训练','回归','部署']);
  assert.deepEqual(W.tags(' ， ， '),[]);
  assert.deepEqual(W.tags('A  B, a b'),['A B']);
});
test('tag, title, excerpt and count limits fail closed without partial imports',() => {
  for (const d of [{title:'a'.repeat(101)},{title:99},{tags:['x'.repeat(25)]},{tags:['a,b']},
    {tags:Array.from({length:13},(_,i)=>'t'+i)},{tags:[true]},{tags:'a,b'},{pinned:0},
    {excerpt:'x'.repeat(4001)},{excerpt:['text']},{url:site+'#anchor'}]) assert.throws(() => record(d));
  assert.throws(() => W.tags(Array.from({length:13},(_,i)=>i).join(',')));
  assert.equal(record({title:'a'.repeat(100)}).details.title.length,100);
});
test('excerpt cuts avoid splitting surrogate pairs and keep code whitespace',() => {
  assert.equal(W.excerpt('a'.repeat(3999)+'🐱'), 'a'.repeat(3999));
  assert.equal(W.excerpt('a'.repeat(3998)+'🐱end').length,4000);
  assert.equal(W.excerpt('   hi \n   abc'), '   hi \n   abc');
});
test('v2 input rejects duplicate keys, invalid records, invented versions and oversized files by count',() => {
  for (const record of [null,1,{},[],{...backup(),entries:[] ,format:'other'},{...backup(),version:3},
    {...backup(),entries:[[key,rich],[key,plain]]},backup(plain,'__proto__'),backup(plain,'gtn:setting:language'),
    backup({...rich,version:1}),backup({...rich,version:undefined}),backup({...rich,version:3}),backup({...rich,details:[]}),
    ...[-1,0,Infinity,NaN,'123',9e15].map(savedAt => backup({...plain,savedAt})),
    {...backup(),entries:Array(20001).fill([key,plain])}]) assert.throws(() => W.readBackup(record));
});
test('default export omits both sensitive fields without changing the source record',() => {
  const data = W.backup(rows), d = data.entries[0][1].details;
  assert.equal(d.url,undefined); assert.equal(d.excerpt,undefined);
  assert.equal(rows[0].details.excerpt,details.excerpt);
  assert.equal(rows[0].details.url,site);
  assert.deepEqual(W.readBackup(data)[key].details,d);
});
test('the two backup opt-ins operate independently and do not accept truthy strings',() => {
  for (const links of [false,true]) for (const excerpts of [false,true]) {
    const saved = W.readBackup(W.backup(rows,{links,excerpts}))[key];
    assert.equal(!!saved.details.url,links);
    assert.equal(!!saved.details.excerpt,excerpts);
  }
  assert.equal(W.backup(rows,{links:'true',excerpts:1}).entries[0][1].details.url,undefined);
});
test('merging a v2 record fills a bare star, retaining its original date, and skips existing edits',() => {
  const result = W.merge({[key]:rich},{[key]:plain});
  assert.equal(result.enriched,1); assert.equal(result.added,0); assert.equal(result.skipped,0);
  assert.deepEqual(result.writes[key],{...rich,savedAt:plain.savedAt});
  assert.deepEqual(W.merge({[key]:rich},result.writes).writes,{});
  assert.deepEqual(W.merge({[key]:plain},{[key]:rich}).writes,{});
  assert.equal(W.merge({[key]:plain},{}).added,1);
});
test('library filters combine folded words, tags and saved fields without matching private URL parameters',() => {
  assert.equal(W.filter(rows,{query:'model private 模型',tag:'MODEL'}).length,1);
  assert.equal(W.filter(rows,{query:'experiment spacing'}).length,1);
  for (const opt of [{query:'item-7'},{tag:'other'},{category:'basic'},{scope:'absent'},{category:'gemini'}])
    assert.equal(W.filter(rows,opt).length,0);
  assert.equal(W.filter(rows,{category:'chatgpt'}).length,1);
});
test('library search ignores invisible record and conversation identifiers',() => {
  const anonymous = W.rows({[key]:plain});
  assert.equal(W.filter(anonymous,{query:key.slice(-6)}).length,0);
  assert.equal(W.filter(anonymous,{query:anonymous[0].scope.slice(0,6)}).length,0);
  assert.equal(W.filter(anonymous,{scope:anonymous[0].scope}).length,1);
});
test('newest and oldest ordering keep pinned items first and exclude unrelated records',() => {
  const a=keyFor('https://chatgpt.com/c/a'),b=keyFor('https://chatgpt.com/c/b');
  const list=W.rows({[a]:plain,[key]:rich,[b]:{...plain,savedAt:6789},noise:true,[keyFor('https://chatgpt.com/c/c')]:{savedAt:NaN}});
  assert.deepEqual(W.filter(list).map(r=>r.key),[key,b,a]);
  assert.deepEqual(W.filter(list,{sort:'oldest'}).map(r=>r.key),[key,a,b]);
  assert.equal(W.filter(list,{category:'basic'}).length,2);
  assert.equal(W.filter(list,{category:'pinned'}).length,1);
  assert.equal(W.filter(list,{category:'excerpt'}).length,1);
});
test('hand-off only includes non-empty fields and selected text, in order, and omits image payloads',() => {
  const input = W.contextText([{label:'Goal',value:'  My goal '},{label:'Missing',value:'\n'}],
    [{heading:'A',body:'![img](data:image/png;base64,abc)'},{heading:'B',body:'   code\nsecond'}]);
  assert.equal(input,'## Goal\n\nMy goal\n\n## A\n\n![img](…)\n\n## B\n\n   code\nsecond');
});
test('diff preserves final newline and normalizes platform line endings',() => {
  assert.equal(W.diff('a\r\nb','a\nb').removed,0);
  assert.equal(W.diff('a','a\n').added,1);
  assert.equal(W.diff('b\n','b').removed,1);
  assert.equal(W.diff('','').lines[0].text,'');
  assert.equal(W.diff('  code',' code').removed,1);
});
test('diff rejects excessive text, matrix size and line counts before allocating a large table',() => {
  assert.equal(W.diff('q'.repeat(240001),''),null);
  assert.equal(W.diff('a\n'.repeat(1100),'b\n'.repeat(1100)),null);
  assert.equal(W.diff('x\n'.repeat(6000),'y'),null);
  const common='same\n'.repeat(2400);
  assert.equal(W.diff(common+'before',common+'after').added,1);
});
test('two thousand generated cases reconstruct both inputs and preserve exact line numbers',() => {
  let seed = 1729;
  const rand = n => ((seed = (Math.imul(seed,1664525)+1013904223)>>>0)%n);
  const line = () => ['x','y','','    z','文本 🐱','x','<button>'][rand(7)];
  const text = () => Array.from({length:rand(22)},line).join('\n');
  for (let i=0;i<2000;i++) {
    const a=text(),b=text(),result=W.diff(a,b);
    let ai=0,bi=0;
    for (const l of result.lines) {
      if (l.op !== 'add') assert.equal(l.a,++ai);
      if (l.op !== 'remove') assert.equal(l.b,++bi);
    }
    assert.equal(result.lines.filter(l=>l.op!=='add').map(l=>l.text).join('\n'),a);
    assert.equal(result.lines.filter(l=>l.op!=='remove').map(l=>l.text).join('\n'),b);
    assert.equal(ai-bi,result.removed-result.added);
  }
});
test('library references only shipped local resources and has no inline script handlers',() => {
  const html=fs.readFileSync(path.join(__dirname,'../popup/library.html'),'utf8');
  for (const [,name] of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    if (name.startsWith('#')) continue;
    assert.ok(!name.includes('://') && !name.startsWith('/'));
    assert.ok(fs.statSync(path.join(__dirname,'../popup',name)).isFile());
  }
  assert.doesNotMatch(html,/<script[ >]*(?!src)[^>]*>\s*[^<\s]|\bon(?:click|load|input)=/i);
});
test('new library, shortcut, hand-off and comparison controls have non-fallback translations',() => {
  const files=['popup/library.html','popup/library.js','popup/options.html','popup/popup.js','src/workspace.js'];
  const keys=new Set();
  for (const file of files) {
    const text=fs.readFileSync(path.join(__dirname,'..',file),'utf8');
    for (const m of text.matchAll(/(?:'([\u4e00-\u9fff][^'\n]*)'|"([\u4e00-\u9fff][^"\n]*)")/gu)) {
      const key=m[1]||m[2];
      if (key.length<240 && !key.includes('>') && !key.includes('<')) keys.add(key);
    }
  }
  assert.ok(keys.size>100);
  for (const key of keys) for (const lang of ['en','ja','ko','es','fr','de']) {
    if (['ja','ko'].includes(lang)) continue;
    assert.doesNotMatch(I.t(key,{},lang),/[\u4e00-\u9fff]/u,key+' '+lang);
  }
});
