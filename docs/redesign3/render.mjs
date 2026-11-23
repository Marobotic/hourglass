// No dependencies. Run only on MaroLaptop. Uses an isolated headless Edge profile.
import { spawn } from 'node:child_process';
import { readFile, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root=path.dirname(fileURLToPath(import.meta.url));
const profile=path.join(root,'.edge-profile');
const browser=spawn('C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--hide-scrollbars','--remote-debugging-port=9338',`--user-data-dir=${profile}`,'about:blank'],{windowsHide:true,stdio:'ignore'});
const delay=ms=>new Promise(r=>setTimeout(r,ms));
let socket,id=0;const pending=new Map();
async function cdp(method,params={}){return new Promise((resolve,reject)=>{const n=++id;pending.set(n,{resolve,reject});socket.send(JSON.stringify({id:n,method,params}));});}
async function evaluate(expression){const r=await cdp('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;}
try{
  let target;
  for(let n=0;n<80;n++){try{const tabs=await(await fetch('http://127.0.0.1:9338/json')).json();target=tabs.find(t=>t.type==='page');if(target)break;}catch{}await delay(100);}
  if(!target)throw Error('Headless Edge did not start');
  socket=new WebSocket(target.webSocketDebuggerUrl);await new Promise((r,j)=>{socket.onopen=r;socket.onerror=j;});
  socket.onmessage=e=>{const msg=JSON.parse(e.data);if(msg.id){const p=pending.get(msg.id);pending.delete(msg.id);if(msg.error)p.reject(Error(JSON.stringify(msg.error)));else p.resolve(msg.result);}};
  await cdp('Page.enable');
  const manifest=JSON.parse(await readFile(path.join(root,'manifest.json'),'utf8'));
  const wanted=process.argv.slice(2);
  const selected=wanted.length?manifest.filter(x=>wanted.some(p=>x.file.includes(p))):manifest;
  const audit=[];
  async function shot(file,w,h){await cdp('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:false});await cdp('Page.navigate',{url:pathToFileURL(path.join(root,`${file}.html`)).href});await delay(120);await evaluate("Promise.all([document.fonts.load('14px Mono'),document.fonts.load('700 14px Mono'),document.fonts.load('14px Noto'),document.fonts.load('700 14px Noto')])" );await evaluate('document.fonts.ready');await evaluate('Promise.all([...document.images].map(i=>i.complete?Promise.resolve():new Promise(r=>{i.onload=r;i.onerror=r})))');await delay(60);const checks=await evaluate(`(()=>{const b=document.body;return {title:document.title,fontMono:document.fonts.check('14px Mono'),fontProse:document.fonts.check('14px Noto'),width:innerWidth,height:innerHeight,bodyWidth:b.scrollWidth,bodyHeight:b.scrollHeight,overflow:[...document.querySelectorAll('.desktop-main,.event-conversation,.still-transcript,.control-transcript,.c-phone-day,.c-phone-chat,.s-phone-now,.s-phone-assistant,.x-phone-main,.x-phone-chat,.format-bar,.gantt-event,.control-event,.note-content')].filter(e=>e.scrollHeight>e.clientHeight+2||e.scrollWidth>e.clientWidth+2).map(e=>({class:e.className,w:e.clientWidth,sw:e.scrollWidth,h:e.clientHeight,sh:e.scrollHeight})),appTimeMarkers:document.querySelectorAll('.app-time').length,brokenImages:[...document.images].filter(i=>!i.naturalWidth).length}})()`);const pic=await cdp('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});await writeFile(path.join(root,`${file}.png`),Buffer.from(pic.data,'base64'));audit.push({file,...checks});}
  for(const x of selected){await shot(x.file,x.w,x.h);console.log(x.file);}
  if(!wanted.length||wanted.includes('sheets')) await shot('overview',2448,1780);
  await writeFile(path.join(root,'render-audit.json'),JSON.stringify(audit,null,2));
  console.log('Audit:',JSON.stringify(audit.filter(x=>x.overflow.length||x.brokenImages||!x.fontMono||!x.fontProse)));
}finally{try{await cdp('Browser.close');}catch{}socket?.close();await delay(400);browser.kill();for(let n=0;n<10;n++){try{await rm(profile,{recursive:true,force:true});break;}catch{await delay(200);}}}


