'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const C = require('../src/core.js');
test('long reply results include and highlight a keyword after the opening excerpt', () => {
  const item = {text:'消息开头。'.repeat(80) + '不要上传到服务器。' + '后续内容。'.repeat(50)};
  const segments = C.queryPreview(item,'服务器');
  assert.ok(segments.map(s=>s.text).join('').startsWith('…'));
  assert.deepEqual(segments.filter(s=>s.match).map(s=>s.text),['服务器']);
  assert.ok(segments.map(s=>s.text).join('').length < 180);
});
test('multiple literal keywords are highlighted case-insensitively', () => {
  const segments = C.queryPreview({text:'ChatGPT 的本地 SEARCH 与收藏'},'chatgpt search');
  assert.deepEqual(segments.filter(s=>s.match).map(s=>s.text),['ChatGPT','SEARCH']);
});
test('query punctuation is literal and markup remains inert text', () => {
  const segments = C.queryPreview({text:'a+b [foo] <img src=x>'},'a+b [foo]');
  assert.deepEqual(segments.filter(s=>s.match).map(s=>s.text),['a+b','[foo]']);
  assert.ok(segments.map(s=>s.text).join('').includes('<img src=x>'));
});
test('snippets preserve emoji and fall back when only metadata matched', () => {
  const segments=C.queryPreview({text:'🙂'.repeat(200)+'准确命中'},'准确');
  assert.equal(segments.map(s=>s.text).join('').includes('\ufffd'),false);
  assert.deepEqual(C.queryPreview({text:'普通消息'},'42'),[{text:'普通消息',match:false}]);
});

test('tail text beyond the search cache remains searchable and highlighted for filtered export', () => {
  const item = {role:'assistant',ordinal:2,truncated:true,text:'开头',markdown:'开头\n\n🙂'.repeat(500)+'正文末尾'};
  assert.ok(C.matchesQuery(item,'2 开头 末尾'));
  assert.ok(C.queryPreview(item,'末尾').some(s => s.match && s.text === '末尾'));
});
test('localized image labels and the displayed ordinal are searchable without modifying the stored text',()=>{
  const item={role:'assistant',ordinal:12,text:'[图片] Sample'};
  assert.ok(C.matchesQuery(item,'[Image] Sample #12','Reply 6 [Image] Sample'));
  assert.ok(C.matchesQuery(item,'Antwort 6 Bild','Antwort 6 [Bild] Sample'));
  assert.ok(!C.matchesQuery(item,'[Image] Missing','Reply 6 [Image] Sample'));
  assert.equal(item.text,'[图片] Sample');
});
test('numbered directory searches do not select the prefix of a different ordinal',()=>{
  const rows=Array.from({length:120},(_,i)=>({ordinal:i+1,role:'user',text:'测试'}));
  for(const n of [1,12,20,120]) {
    assert.deepEqual(rows.filter(row=>C.matchesQuery(row,'#'+n+' 测试')).map(row=>row.ordinal),[n]);
  }
  assert.ok(C.matchesQuery({...rows[1],text:'跟进 #45'},'#45'));
});
