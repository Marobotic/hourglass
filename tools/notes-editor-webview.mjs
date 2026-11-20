// Run on marolaptop, against an isolated Hourglass WebView2 launched with
// WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9347.
// node tools/notes-editor-webview.mjs [port] [--keep]
// Uses the real editor module and stylesheet in the real Windows editing engine.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const port = Number(process.argv[2]) || 9347;
const pages = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
const target = pages.find(p => p.type === 'page' && p.url.includes('tauri.localhost'));
assert.ok(target, 'Run this in the Hourglass WebView2, not a browser tab');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise(r => ws.onopen = r);
let next = 0;
const pending = new Map();
ws.onmessage = e => {
  const msg = JSON.parse(e.data);
  if (!msg.id) return;
  const p = pending.get(msg.id); pending.delete(msg.id);
  msg.error ? p.reject(new Error(JSON.stringify(msg.error))) : p.resolve(msg.result);
};
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++next; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params }));
});
async function js(expression) {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
}
async function key(key, modifiers = 0) {
  const code = { Enter: 13, Backspace: 8, Delete: 46, Tab: 9, ArrowLeft: 37, ArrowRight: 39 }[key] || key.toUpperCase().charCodeAt(0);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key, windowsVirtualKeyCode: code, modifiers });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key, windowsVirtualKeyCode: code, modifiers });
}
const type = text => send('Input.insertText', { text });
const md = () => js('ed.markdown()');
async function waitFor(expression, expected, timeout = 5000) {
  const until = Date.now() + timeout;
  let value;
  do { value = await js(expression); if (value === expected) return; await new Promise(r => setTimeout(r,30)); } while (Date.now() < until);
  assert.equal(value, expected, expression);
}
const select = (line, offset, endLine = line, endOffset = offset) => js(`pick(${line},${offset},${endLine},${endOffset})`);
const fixture = text => js(`ed.load(${JSON.stringify(text)}); ed.focus(false); changes = 0; document.querySelector('.note-page').scrollTop=0`);
const paste = (text, html = '') => js(`(() => { const d=new DataTransfer(); d.setData('text/plain',${JSON.stringify(text)}); d.setData('text/html',${JSON.stringify(html)}); ed.el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:d,bubbles:true,cancelable:true})); })()`);
const moduleCache = new Map();
function moduleUrl(path) {
  path = resolve(path);
  if (moduleCache.has(path)) return moduleCache.get(path);
  const source = readFileSync(path, 'utf8').replace(/(from\s*|import\s*)['"](\.[^'"]+)['"]/g, (_, pre, dep) => `${pre}'${moduleUrl(resolve(dirname(path), dep))}'`);
  const url = `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
  moduleCache.set(path, url); return url;
}
let passes = 0, failures = 0;
async function test(name, fn) {
  try { await fn(); console.log(`PASS ${name}`); passes++; }
  catch (e) { console.error(`FAIL ${name}: ${e.stack}`); failures++; }
}
try {
  await send('Page.bringToFront');
  await js(`(async () => {
    if (!window.__TAURI__) throw new Error('Tauri required');
    const { createEditor } = await import(${JSON.stringify(moduleUrl(resolve(root, 'desktop/ui/editor.js')))});
    const style = document.createElement('style'); style.textContent=${JSON.stringify(readFileSync(resolve(root,'desktop/ui/css/notes.css'),'utf8'))}; document.head.append(style);
    window.changes=0;
    window.ed=createEditor({onChange:()=>changes++,onOpenFile:id=>window.lastOpened=id,fileUrl:id=>'http://127.0.0.1:1/'+id});
    document.querySelector('.note-body').replaceWith(ed.el);
    window.pick=(a,x,b=a,y=x)=>{
      const point=(i,off)=>{const l=ed.el.children[i];const w=document.createTreeWalker(l,NodeFilter.SHOW_TEXT);let n;while(n=w.nextNode()){if(off<=n.length)return[n,off];off-=n.length;}return[l,0];};
      ed.el.focus();getSelection().setBaseAndExtent(...point(a,x),...point(b,y));
    };
  })()`);
  await test('blank lines stay normal blocks; placeholder does not move the caret', async () => {
    await fixture('one\n\ntwo');
    assert.equal(await js("getComputedStyle(ed.el.children[1]).display"), 'block');
    assert.ok(await js('ed.el.children[1].getBoundingClientRect().height < 35'));
    await select(1,0); await type('middle'); assert.equal(await md(),'one\nmiddle\ntwo');
    await key('z',2); assert.equal(await md(),'one\n\ntwo');
    await key('y',2); assert.equal(await md(),'one\nmiddle\ntwo');
    await fixture(''); assert.equal(await js("getComputedStyle(ed.el.firstElementChild,'::after').position"),'absolute');
  });
  await test('Enter and Ctrl+Z/Y restore text, heading, and selection', async () => {
    await fixture('# Grading'); await select(0,4); await key('Enter');
    assert.equal(await md(),'# Grad\n# ing');
    await key('z',2); assert.equal(await md(),'# Grading');
    await key('y',2); assert.equal(await md(),'# Grad\n# ing');
    await type('X'); assert.equal(await md(),'# Grad\n# Xing');
  });
  await test('Enter replaces forward and backward multi-line selections', async () => {
    for (const backward of [false,true]) {
      await fixture('abcd\nefgh\nijkl');
      if(backward) await select(2,2,0,2); else await select(0,2,2,2);
      await key('Enter'); assert.equal(await md(),'ab\nkl');
      await key('z',2); assert.equal(await md(),'abcd\nefgh\nijkl');
    }
  });
  await test('list, indent, to-do tick, Backspace and typing share one undo history', async () => {
    await fixture('task'); await select(0,4);
    await js("ed.setList('todo')"); await key('Tab'); await key('Enter'); await type('next');
    assert.equal(await md(),'  - [ ] task\n  - [ ] next');
    await key('z',2); assert.equal(await md(),'  - [ ] task\n  - [ ] ');
    await key('z',2); assert.equal(await md(),'  - [ ] task');
    await key('z',2); assert.equal(await md(),'- [ ] task');
    await key('z',2); assert.equal(await md(),'task');
    await key('y',2); await select(0,0); await key('Backspace'); assert.equal(await md(),'task');
    await key('z',2); assert.equal(await md(),'- [ ] task');
    await js(`(() => { const r=ed.el.firstChild.getBoundingClientRect();ed.el.firstChild.dispatchEvent(new MouseEvent('mousedown',{bubbles:true,cancelable:true,clientX:r.left+5,clientY:r.top+10})); })()`);
    assert.equal(await md(),'- [x] task'); await key('z',2); assert.equal(await md(),'- [ ] task');
  });
  await test('selection ending at the next line start formats only the selected line', async () => {
    await fixture('one\ntwo'); await select(0,0,1,0); await js("ed.setList('ul')");
    assert.equal(await md(),'- one\ntwo');
  });
  await test('plain paste preserves literal Markdown, suffix, caret and undo', async () => {
    await fixture('abcd'); await select(0,2); await paste('X\n**Y**');
    assert.equal(await md(),'abX\n\\*\\*Y\\*\\*cd');
    await type('!'); assert.equal(await md(),'abX\n\\*\\*Y\\*\\*!cd');
    await key('z',2); await key('z',2); assert.equal(await md(),'abcd');
    await fixture('abcd\nefgh\nijkl'); await select(0,2,2,2); await paste('X\nY'); assert.equal(await md(),'abX\nYkl');
  });
  await test('rich paste keeps safe formatting, headings, lists, fonts and sizes', async () => {
    await fixture('');
    await paste('Bold italic\nHeading\nitem', '<p><b>Bold</b> <i>italic</i></p><h2>Heading</h2><ul><li><span style="font-family:Lora;font-size:24px">item</span></li></ul>');
    assert.equal(await md(),'**Bold** *italic*\n## Heading\n- <span style="font-family: Lora; font-size: 24px">item</span>');
    await key('z',2); assert.equal(await md(),'');
    await paste('safe','<p><a href="javascript:alert(1)">safe</a><script>bad()</script></p>'); assert.equal(await md(),'safe');
  });
  await test('font and size changes preserve selection and toolbar state through undo', async () => {
    await fixture('hello world'); await select(0,0,0,5); await js("ed.format({font:'Lora',size:24})");
    assert.equal(await md(),'<span style="font-family: Lora; font-size: 24px">hello</span> world');
    assert.equal(await js('getSelection().toString()'),'hello');
    assert.equal(await js('ed.here().size'),24);
    await key('z',2); assert.equal(await md(),'hello world');
    await key('y',2); assert.equal(await js('getSelection().toString()'),'hello');
    await js("ed.toggle('b')"); assert.ok((await md()).includes('**hello**'));
  });
  await test('typing format at an empty caret and select-all replacement preserve the caret', async () => {
    await fixture(''); await js("ed.format({font:'Lora',size:24})");
    assert.equal(await js('ed.here().font'),'Lora'); assert.equal(await js('ed.here().size'),24);
    await type('styled');
    assert.equal(await md(),'<span style="font-family: Lora; font-size: 24px">styled</span>');
    await fixture('old\ntext'); await key('a',2); await type('new'); await type('er');
    assert.equal(await md(),'newer');
    await key('z',2); assert.equal(await md(),'old\ntext');
  });
  await test('copy and paste through the real clipboard preserves inline formatting', async () => {
    await fixture('**bold** and *italic*'); await select(0,0,0,15);
    await key('c',2);
    await fixture(''); await js("ed.el.addEventListener('paste',e=>window.clipHtml=e.clipboardData.getData('text/html'),{once:true})"); await key('v',2);
    await new Promise(r=>setTimeout(r,100));
    assert.equal(await md(),'**bold** and *italic*',await js('window.clipHtml'));
  });
  await test('native clipboard round-trip preserves headings, lists and checked to-dos', async () => {
    const text='# Heading\n- bullet\n- [x] done';
    await fixture(text); await key('a',2); await key('c',2);
    await fixture(''); await key('v',2); await new Promise(r=>setTimeout(r,100));
    assert.equal(await md(),text);
  });
  await test('media insertion/removal and Enter at a media boundary are undoable', async () => {
    await fixture('before'); await select(0,6);
    await js("ed.insertFile({id:'11111111-2222-3333-4444-555555555555',name:'outline.pdf',mime:'application/pdf'})");
    assert.ok((await md()).includes('[outline.pdf](hgfile:'));
    await select(2,0); await key('Backspace'); assert.equal(await md(),'before\n');
    await key('z',2); assert.ok((await md()).includes('[outline.pdf](hgfile:'));
    await js("ed.el.querySelector('.file-chip').click()");
    assert.equal(await js('window.lastOpened'),'11111111-2222-3333-4444-555555555555');
    await js('ed.el.focus();getSelection().setBaseAndExtent(ed.el,1,ed.el,1)'); await key('Enter');
    assert.equal(await js('getSelection().anchorNode.closest?.(".media") || getSelection().anchorNode.parentElement?.closest(".media")'),null);
  });
  await test('IME stays intact until commit and commits as one undo entry', async () => {
    await fixture('');
    await send('Input.imeSetComposition',{text:'に',selectionStart:1,selectionEnd:1});
    assert.equal(await js('changes'),0);
    await send('Input.imeSetComposition',{text:'日本',selectionStart:2,selectionEnd:2});
    assert.equal(await js('changes'),0);
    await type('日本'); assert.equal(await md(),'日本');
    await key('z',2); assert.equal(await md(),'');
    await key('y',2); assert.equal(await md(),'日本');
  });
  await test('typing at the bottom follows the caret below the sticky toolbar', async () => {
    await fixture(Array.from({length:60},(_,i)=>'Line '+i).join('\n')); await select(59,7); await type(' bottom');
    await new Promise(r=>setTimeout(r,80));
    assert.ok(await js('document.querySelector(".note-page").scrollTop>500'));
    assert.ok(await js('getSelection().getRangeAt(0).getBoundingClientRect().bottom <= document.querySelector(".note-page").getBoundingClientRect().bottom'));
  });
  await test('late Drive info preserves selection/history; failed saves retry and writes stay ordered', async () => {
    await js(`(async()=>{
      ed.destroy();
      const page = (await import(${JSON.stringify(moduleUrl(resolve(root,'desktop/ui/pages/note.js')))})).default;
      const kit = await import(${JSON.stringify(moduleUrl(resolve(root,'desktop/ui/kit.js')))});
      const U = await import(${JSON.stringify(moduleUrl(resolve(root,'desktop/ui/util.js')))});
      const {h} = await import(${JSON.stringify(moduleUrl(resolve(root,'desktop/ui/dom.js')))});
      window.writes=[]; window.failNext=true; window.concurrent=0; window.maxConcurrent=0;
      const api={
        get:()=>new Promise(r=>window.driveReady=r),
        put:async(path,patch)=>{writes.push(patch);maxConcurrent=Math.max(maxConcurrent,++concurrent);await new Promise(r=>setTimeout(r,40));concurrent--;if(failNext){failNext=false;throw Error('offline');}return patch;},
      };
      const host=document.querySelector('.view'); host.replaceChildren();
      window.notePage=page.mount(host,{api,state:{clock:Date.now()},U,kit,courseById:()=>null,courseOptions:()=>[],head:args=>h('div',{class:'head'},args.acts),go:()=>{}},{id:'quality-note',title:'Review',body:'hello'});
      const body=host.querySelector('.note-body');body.focus();getSelection().setBaseAndExtent(body.firstChild.firstChild,5,body.firstChild.firstChild,5);
    })()`);
    await type('!');
    await js("driveReady({file_base:'http://127.0.0.1:1/files/',key:'isolated'})");
    await key('z',2); assert.equal(await js("document.querySelector('.note-body').textContent"),'hello');
    await key('y',2);
    await key('s',2); await waitFor("document.querySelector('.note-status').textContent",'Not saved');
    assert.equal(await js("document.querySelector('.note-status').textContent"),'Not saved');
    await key('s',2); await waitFor("document.querySelector('.note-status').textContent",'Saved');
    assert.equal(await js('writes.length'),2); assert.equal(await js('writes[1].body'),'hello!');
    assert.equal(await js("document.querySelector('.note-status').textContent"),'Saved');
    await type('a'); await key('s',2); await type('b'); await key('s',2);
    await waitFor('writes.at(-1).body','hello!ab'); await waitFor("document.querySelector('.note-status').textContent",'Saved');
    assert.equal(await js('maxConcurrent'),1); assert.equal(await js('writes.at(-1).body'),'hello!ab');
    await js('notePage.unmount()');
  });
} finally {
  if (!process.argv.includes('--keep')) await js('ed.destroy(); location.reload()').catch(()=>{});
  ws.close();
}
console.log(`${passes} passed, ${failures} failed`);
process.exitCode = failures ? 1 : 0;
