'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const C = require('../src/core.js'), R = require('../src/reading-core.js');
const marked = require('../vendor/marked/marked.umd.js');
const I = require('../src/i18n.js');
const user = (key,text='repeat') => ({key,role:'user',text});
const answer = (key,text='same answer') => ({key,role:'assistant',text});
const sample = () => [user('u1'),answer('a1'),user('u2'),answer('a2'),user('u3'),answer('a3')];
function selection(before,after,numbers,only=false) {
  const prior = R.turns(before), now = R.turns(after);
  const picks = new Map(numbers.map(n => [n,R.pick(prior.numbered[n-1])]));
  return R.resolvePicks(picks,now,key => after.find(m => m.key === key || m.aliases?.includes(key)),only);
}
test('non-contiguous turn ranges support punctuation, sorting and deduplication',() => {
  assert.deepEqual(R.parseRanges(' 7-9， 2、7, 11 至 12, 4–5 ',12),[2,4,5,7,8,9,11,12]);
  assert.deepEqual(R.parseRanges('1,1',1),[1]);
});
test('invalid ranges fail atomically without unbounded expansion',() => {
  for (const bad of ['',',1','2,','0','0-1','1,12','7-6','2--3','1.2','2 3','1-9999999999','2,3foo',null,'1,'.repeat(600)+'1']) {
    assert.equal(R.parseRanges(bad,10),null,String(bad));
  }
  assert.equal(R.parseRanges('1',0),null);
});
test('three identical turns keep separate identities and original order',() => {
  const rows = sample(), result = selection(rows,rows,[3,1,1]);
  assert.deepEqual(result.messages.map(m => m.key),['u1','a1','u3','a3']);
  assert.equal(result.changedKeys.size,0);
});
test('replies only and history prepend retain the original native message',() => {
  const rows = sample(), next = [user('earlier'),answer('old'),...rows];
  assert.deepEqual(selection(rows,next,[3,1],true).messages.map(m => m.key),['a1','a3']);
});
test('a live anonymous turn promoted to its real ID can keep a selection via an alias',() => {
  const rows = sample(), next = [{...rows[0],key:'native',aliases:['u1']},...rows.slice(1)];
  assert.deepEqual(selection(rows,next,[1]).messages.map(m => m.key),['native','a1']);
});
test('branch change and regenerated replies require reselection, including a changed URL',() => {
  const rows = sample();
  for (const next of [
    [rows[0],answer('a1','regenerated')],[rows[0],answer('a9')],[rows[0]],
    [rows[0],{...rows[1],markdown:'[same answer](https://new.example)'}],[]
  ]) {
    const result = selection(rows,next,[1]);
    assert.equal(result.messages.length,0); assert.equal(result.changedKeys.size,1);
  }
});
test('partial, consecutive and orphan messages never form invented pairs',() => {
  const rows = [answer('orphan'),user('first'),user('second'),answer('second-answer'),answer('unknown')];
  const index = R.turns(rows);
  assert.deepEqual(index.groups.map(g => g.items.map(i => i.key)),[['orphan'],['first'],['second','second-answer'],['unknown']]);
  assert.equal(index.numbered.length,2);
  assert.equal(selection(rows,rows,[1]).incomplete,1);
  assert.equal(selection(rows,rows,[1],true).messages.length,0);
});
test('Gemini turn identities override adjacency',() => {
  const a = user('gemini-turn:A:user'), b = answer('gemini-turn:B:assistant'), c = answer('gemini-turn:A:assistant');
  assert.equal(R.turns([a,b]).groups.length,2); assert.equal(R.turns([a,c]).groups.length,1);
});
test('known branch turn ownership and gaps override chronological fallback',() => {
  const u = {...user('a'),branchTurn:'A'}, v = {...answer('b'),branchTurn:'B'};
  assert.equal(R.turns([u,v]).groups.length,2);
  assert.equal(R.turns([u,{...v,branchTurn:'A'},{...v,key:'c',branchTurn:'A'}]).groups.length,1);
  assert.equal(R.turns([{...u,orderHint:3000},{...answer('c'),orderHint:8000}]).groups.length,2);
});
test('an unfinished placeholder cannot be silently replaced by completed content',() => {
  const rows = [user('u1'),{...answer('a1',''),placeholder:{pending:true}}];
  assert.equal(selection(rows,rows,[1]).incomplete,1);
  assert.equal(selection(rows,[rows[0],answer('a1','done')],[1]).changedKeys.size,1);
});
test('search navigation counts occurrences, wraps outside the core and uses UTF-16 offsets',() => {
  const text = '😀中文 🧭 中文中文', rx = R.pattern('中文');
  assert.equal(R.countHits(text,rx),3);
  assert.deepEqual(R.hitAt(text,rx,0),{start:2,end:4});
  assert.equal(R.hitAt(text,rx,2).start,text.lastIndexOf('中文'));
  assert.equal(R.hitAt(text,rx,3),null);
  const group = R.searchIndex([user('a',text),answer('b','中文')],'中文');
  assert.equal(group.count,4);
  assert.deepEqual(group.rows.get('b'),{start:3,hits:1});
});
test('all regex metacharacters, file names and case-insensitive hits are literal',() => {
  for (const symbol of '.*+?^$(){}[]|\\') {
    assert.equal(R.countHits('text '+symbol+' test',R.pattern(symbol)),1,symbol);
  }
  assert.equal(R.countHits('file.js fileXjs FILE.JS',R.pattern('file.js')),2);
});
test('number-only and role-only matches navigate without false text highlights',() => {
  assert.equal(R.pattern(' #12 '),null);
  const row = R.searchIndex([answer('a','12 12 12')],'#12');
  assert.equal(row.count,1); assert.equal(row.rows.get('a').hits,0);
  assert.equal(R.searchIndex([answer('b','hello')],'assistant').rows.get('b').hits,0);
  assert.equal(R.searchIndex([answer('c')],'   ').count,0);
});
test('the untruncated Markdown tail remains searchable without matching inline image data',() => {
  const row = {...answer('x','prefix'),truncated:true,markdown:'prefix ![chart](<data:image/png;base64,needle>) needle needle'};
  assert.equal(R.searchIndex([row],'needle').count,2);
});
test('fenced code preserves indentation, excludes code-looking links and ignores inline code',() => {
  const body = '`z`\n\n````python\n    x = "```"\nprint("[not a link](https://test.example)")\n````\n\n~~~sh\nls /tmp\n~~~';
  const assets = R.resources(body,marked);
  assert.deepEqual(assets.map(a => [a.kind,a.index,a.language]),[['code',0,'python'],['code',1,'sh']]);
  assert.ok(assets[0].value.startsWith('    x = "```"\n'));
});
test('table copy emits TSV with readable links, pipe escapes and spreadsheet-safe text',() => {
  const table = '| Name | Value |\n| --- | --- |\n| [site](https://site.test/a) | =SUM(A1) |\n| **a** \\| b | +100 |\n| 中 | @test |';
  const result = R.resources(table,marked);
  assert.equal(result[0].kind,'table');
  assert.equal(result[0].value,"Name\tValue\nsite\t'=SUM(A1)\na | b\t'+100\n中\t'@test");
  assert.equal(result[0].rows,4); assert.equal(result[0].cols,2);
  assert.equal(result[1].domain,'site.test');
});
test('source links retain their suffixes without admitting credentials or executable schemes',() => {
  const values = ['https://example.test/a?x=1&b=2#p','https://example.test/a?x=1&b=3#p'];
  const actual = R.resources(values.map(v => '[Source](<'+v+'>)').join('\n'),marked);
  assert.deepEqual(actual.map(a => a.value),values);
  for (const s of ['javascript:alert(1)','data:text/html,test','file:///c:/foo','//example.org','/local',
    'https://guest:pass@host.test/log','not a URL']) assert.equal(R.safeLink(s),'');
});
test('formulas, remote images and embedded graphics are identified without copying pixel URLs',() => {
  const assets = R.resources('前 $x_{i} + y$ 后\n\n$$\nx^2+y^2\n$$\n\n![cat](<https://image.test/1>)\n\n![chart](<data:image/png;base64,long-secret>)',marked);
  assert.deepEqual(assets.map(a => a.kind),['math','math','image','image']);
  assert.equal(assets.at(-1).value,'chart');
  assert.ok(!JSON.stringify(assets).includes('long-secret'));
});
test('math delimiters protect operator expressions and ignore unrelated prices and code',() => {
  const values = R.resources('price $50 and $30.\n\n$a*b*c$ and `$code$`',marked);
  assert.deepEqual(values.map(v => v.value),['a*b*c']);
  assert.ok(!JSON.stringify(marked.lexer('$a*b*c$')).includes('gtnMath'));
});
test('missing or malformed tokenizer gracefully leaves the rest of the interface usable',() => {
  assert.deepEqual(R.resources('```',null),[]);
  assert.deepEqual(R.resources('broken',{lexer(){throw Error('invalid')}}),[]);
});
test('annotation validation rejects corrupt ranges, arbitrary colors and oversize notes',() => {
  const row = {v:1,item:C.hash('a'),text:C.hash('b'),start:12,end:27,color:'gold',time:100,note:'my note'};
  assert.ok(R.validMark(row));
  for (const patch of [{v:3},{item:'id'},{start:-1},{start:12.5},{end:12},{end:13000},{color:'url(a)'},{time:'bad'},{note:'X'.repeat(1001)}]) {
    assert.equal(R.validMark({...row,...patch}),false);
  }
});
test('one manual reading position expires exactly after its retention interval',() => {
  const row = {v:1,item:C.hash('m'),offset:-1000,time:1000};
  assert.ok(R.validProgress(row,1001));
  assert.equal(R.validProgress(row,1000+90*86400000+1),false);
  assert.equal(R.validProgress({...row,offset:Infinity},1001),false);
  assert.equal(R.validProgress({...row,item:'message:user:private'},1001),false);
  assert.equal(R.validProgress({...row,time:2000},1001),false);
});
test('manual marks cannot masquerade as v1 favorites',() => {
  for (const prefix of [R.PROGRESS,R.MARK]) assert.equal(C.isStarKey(prefix+C.hash('scope')+':'+C.hash('m')),false);
});
test('the mounted isolated reader includes all local assets in dependency order',() => {
  const m = require('../manifest.json'), entry = m.content_scripts.find(x => x.js.includes('src/content.js'));
  assert.equal(entry.world,'ISOLATED');
  const order = ['vendor/marked/marked.umd.js','src/reading-core.js','src/reading-dom.js','src/annotations.js','src/reading-tools.js','src/content.js'];
  assert.deepEqual(entry.js.filter(f => order.includes(f)),order);
  assert.deepEqual(entry.css,['src/highlights.css']);
  for (const file of entry.css) assert.ok(fs.statSync(path.join(__dirname,'..',file)).size > 0);
});
test('new reading controls have translations for each supported interface language',() => {
  const keys=['读到这里','多选','已选问答','内容','仅回复','搜索内容或语言…','预览','复制 TSV','标注与续读','标注选中文本','继续阅读','另有 {count} 条'];
  for (const key of keys) {
    for (const language of I.LANGUAGES) assert.ok(I.t(key,{count:3},language.value).length>0);
    assert.notEqual(I.t(key,{},'en'),key);
  }
});
