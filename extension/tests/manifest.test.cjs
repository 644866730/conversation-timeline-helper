'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..'),manifest=JSON.parse(fs.readFileSync(path.join(root,'manifest.json'),'utf8'));
const scripts=manifest.content_scripts.flatMap(e=>e.js);
const executableScripts=[...scripts,manifest.background.service_worker,'src/background.js','print/open.js','popup/i18n.js','popup/popup.js','popup/library.js'];
test('MV3: storage only; no cookies, tabs, debugger, webRequest, broad hosts or remote resources',()=>{assert.equal(manifest.manifest_version,3);assert.deepEqual(manifest.permissions,['storage']);assert.equal(manifest.host_permissions,undefined);assert.equal(manifest.web_accessible_resources,undefined);});
test('site-limited scripts: early reload guard is isolated, and React MAIN helper remains ChatGPT-only',()=>{
 assert.equal(manifest.content_scripts.length,3);
 for(const e of manifest.content_scripts){assert.equal(e.all_frames,false);assert.ok(['MAIN','ISOLATED'].includes(e.world));}
 const main=manifest.content_scripts.find(e=>e.world==='MAIN'),isolated=manifest.content_scripts.find(e=>e.world==='ISOLATED'&&e.run_at==='document_idle');
 const early=manifest.content_scripts.find(e=>e.run_at==='document_start');
 assert.ok(main&&isolated);assert.deepEqual(main.matches,['https://chatgpt.com/*','https://chat.openai.com/*']);
 assert.equal(main.run_at,'document_idle');
 assert.deepEqual(isolated.matches,['https://chatgpt.com/*','https://chat.openai.com/*','https://gemini.google.com/*']);
 assert.equal(early.world,'ISOLATED');assert.deepEqual(early.matches,isolated.matches);assert.deepEqual(early.js,['src/refresh-position.js']);
 assert.deepEqual(main.js,['src/page-navigation.js','src/page-public-content.js','src/page-thread.js']);assert.ok(isolated.js.includes('src/content.js'));
 assert.ok(isolated.js.indexOf('src/public-content.js')<isolated.js.indexOf('src/chat-history.js'));
 assert.deepEqual(fs.readFileSync(path.join(root,'src/page-public-content.js')),fs.readFileSync(path.join(root,'src/public-content.js')));
});
test('all declared extension assets exist',()=>{for(const asset of [...scripts,manifest.action.default_popup,manifest.options_ui.page,...Object.values(manifest.icons)])assert.ok(fs.statSync(path.join(root,asset)).size>0,asset);});
test('offline translations load before controllers on both platforms and settings pages',()=>{
 const isolated=manifest.content_scripts.find(e=>e.world==='ISOLATED'&&e.run_at==='document_idle');
 assert.ok(isolated.js.indexOf('src/i18n.js')>=0);
 assert.ok(isolated.js.indexOf('src/i18n.js')<isolated.js.indexOf('src/core.js'));
 assert.ok(isolated.js.includes('src/update-core.js'));
 assert.ok(isolated.js.indexOf('src/update-core.js')<isolated.js.indexOf('src/update-notice.js'));
 assert.ok(isolated.js.indexOf('src/update-notice.js')<isolated.js.indexOf('src/content.js'));
 for(const f of [manifest.action.default_popup,manifest.options_ui.page]){
  const html=fs.readFileSync(path.join(root,f),'utf8');
  const resources=[...html.matchAll(/<script[^>]*src=["']([^"']+)["']/g)].map(m=>m[1]);
  for(const required of ['../src/i18n.js','i18n.js','popup.js'])assert.ok(resources.includes(required),f+': '+required);
  assert.ok(resources.indexOf('../src/i18n.js')<resources.indexOf('i18n.js'));
  assert.ok(resources.indexOf('i18n.js')<resources.indexOf('popup.js'));
  assert.ok(resources.includes('../src/update-core.js'));
  assert.ok(resources.indexOf('../src/update-core.js')<resources.indexOf('../src/update-notice.js'));
  assert.ok(resources.indexOf('../src/update-notice.js')<resources.indexOf('popup.js'));
  for(const resource of resources)assert.ok(fs.statSync(path.resolve(root,path.dirname(f),resource)).size>0);
 }
});
test('versions agree',()=>{
 assert.equal(require('../src/core.js').VERSION,manifest.version);
 assert.equal(require('../package.json').version,manifest.version);
});
test('print preview, worker and licensed parser are packaged locally',()=>{
 const html=fs.readFileSync(path.join(root,'print/index.html'),'utf8');
 for(const ref of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
  assert.doesNotMatch(ref[1],/^[a-z]+:|^\/\//i);
  assert.ok(fs.statSync(path.resolve(root,'print',ref[1])).size>0);
 }
 assert.equal(manifest.background.service_worker,'src/worker-v2.js');
 const entry=fs.readFileSync(path.join(root,manifest.background.service_worker),'utf8');
 assert.match(entry,/importScripts\('background\.js'\)/);
 assert.match(entry,/importScripts\('core\.js', 'workspace-core\.js'\)/);
 assert.match(fs.readFileSync(path.join(root,'src/background.js'),'utf8'),/importScripts\('\.\.\/print\/open\.js', 'update-core\.js'\)/);
 assert.ok(fs.statSync(path.join(root,'print/open.js')).size>0);
 assert.ok(fs.statSync(path.join(root,manifest.background.service_worker)).size>0);
 assert.ok(fs.statSync(path.join(root,'vendor/marked/LICENSE.md')).size>0);
});
test('embedded CSS equals maintained source',()=>{const vm=require('node:vm'),ctx={};vm.runInNewContext(fs.readFileSync(path.join(root,'src/styles.js'),'utf8'),ctx);assert.equal(ctx.GTNextCSS,fs.readFileSync(path.join(root,'src/timeline.css'),'utf8'));});
test('no eval, executable HTML sinks, external sockets or third-party runtime dependencies',()=>{for(const file of executableScripts){const text=fs.readFileSync(path.join(root,file),'utf8');for(const pattern of [/\beval\s*\(/,/new\s+Function\s*\(/,/\.innerHTML\s*=/,/insertAdjacentHTML\s*\(/,/\bWebSocket\b/,/\bXMLHttpRequest\b/])assert.doesNotMatch(text,pattern,file);}});
test('only the isolated current-chat document reader can fetch, with same-origin credentials and no redirects',()=>{
 const reader='src/chat-history.js';
 assert.ok(manifest.content_scripts.some(s=>s.world==='ISOLATED'&&s.js.includes(reader)));
 for(const file of executableScripts){
  const source=fs.readFileSync(path.join(root,file),'utf8');
  assert.doesNotMatch(source,/XMLHttpRequest|WebSocket|sendBeacon|backend-api|accessToken|document\.cookie/);
  if(file!==reader) assert.doesNotMatch(source,/\bfetch\s*\(/);
  else {
   assert.equal([...source.matchAll(/\bfetch\s*\(/g)].length,1);
   for(const option of ["mode:'same-origin'","credentials:'same-origin'","redirect:'error'","cache:'no-store'"])assert.ok(source.includes(option));
   assert.doesNotMatch(source,/\b(?:DOMParser|scrollTo|scrollBy|scrollIntoView|click|focus)\b|\.scrollTop\s*=|chrome\.storage/);
  }
 }
});
test('transcript reader has no scroll, click, focus or authentication access',()=>{
 const s=fs.readFileSync(path.join(root,'src/page-thread.js'),'utf8');
 assert.doesNotMatch(s,/\b(?:scrollTo|scrollBy|scrollIntoView|click|focus)\s*\(|\bscrollTop\s*=|document\.cookie|chrome\.storage|setInterval|setTimeout/);
});
test('background document URL only targets normal chats on their original ChatGPT origin',()=>{
 const {messageURL}=require('../src/chat-history.js');
 for(const url of ['https://chatgpt.com/c/abc?q=old#end','https://chat.openai.com/g/g-demo/c/abc','https://chatgpt.com/g/g-%E7%A4%BA%E4%BE%8B/c/abc/']){
  const actual=messageURL(url,'real-msg');
  assert.equal(actual.origin,new URL(url).origin);assert.equal(actual.pathname,new URL(url).pathname);
  assert.equal(actual.search,'?messageId=real-msg');assert.equal(actual.hash,'');
 }
 for(const url of ['https://chatgpt.com/c/a?temporary-chat=true','https://gemini.google.com/c/a','https://chatgpt.com/share/a',
   'https://chatgpt.com.evil.test/c/a','http://chatgpt.com/c/a','https://chatgpt.com:456/c/a','https://chatgpt.com/g/x%2Fy/c/a'])
  assert.equal(messageURL(url,'real-msg'),null,url);
 assert.equal(messageURL('https://chatgpt.com/c/a','../../b'),null);
});
test('popups have only bundled script sources and no inline handlers',()=>{for(const f of [manifest.action.default_popup,manifest.options_ui.page]){const html=fs.readFileSync(path.join(root,f),'utf8');assert.doesNotMatch(html,/<script(?![^>]*\bsrc=)[^>]*>/i);assert.doesNotMatch(html,/<script[^>]*src=["']https?:/i);assert.doesNotMatch(html,/\bon(click|change|load)=/i);}});
test('test/demo shims are not shipped as injected code',()=>{for(const file of scripts)assert.doesNotMatch(file,/demo|mock|tests/);});
test('popup intrinsic width explicit on both html/body; no max-width:100vw shrink loop',()=>{const css=fs.readFileSync(path.join(root,'popup/popup.css'),'utf8');assert.match(css,/html\{width:400px;min-width:400px/);assert.match(css,/body\{width:400px;min-width:400px/);assert.doesNotMatch(css,/max-width:100vw/);});
