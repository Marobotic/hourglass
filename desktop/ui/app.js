import { h, $ } from './dom.js';
import { Api } from './api.js';
import { ui, icon, closeTop } from './kit/index.js';
import * as now from './pages/now.js';
import * as schedule from './pages/schedule.js';
import * as attendance from './pages/attendance.js';
import * as notes from './pages/notes.js';
import * as drive from './pages/drive.js';
import * as alarms from './pages/alarms.js';
import * as timers from './pages/timers.js';
import * as world from './pages/world.js';
import * as assistant from './pages/assistant.js';
import * as settings from './pages/settings.js';
import * as noteEditor from './pages/note-editor.js';
import * as login from './pages/login.js';

const routes = [
  { id:'now', title:'Now', icon:'now', key:'1', group:'Today', module:now },
  { id:'schedule', title:'Schedule', icon:'week', key:'2', module:schedule },
  { id:'attendance', title:'Attendance', icon:'user-check', key:'3', module:attendance },
  { id:'notes', title:'Notes', icon:'note', key:'4', group:'Write', module:notes },
  { id:'drive', title:'Drive', icon:'drive', key:'5', module:drive },
  { id:'alarms', title:'Alarms', icon:'bell', key:'6', group:'Time', module:alarms },
  { id:'timers', title:'Timers', icon:'timer', key:'7', module:timers },
  { id:'world', title:'World clock', icon:'globe', key:'8', module:world },
  { id:'assistant', title:'Assistant', icon:'chat', key:'9', group:'Ask', module:assistant },
  { id:'settings', title:'Settings', icon:'gear', key:'0', module:settings },
  { id:'note-editor', title:'Note', module:noteEditor }, { id:'login', title:'Sign in', module:login }
];
const state = { now:null, app:{}, courses:[], settings:{} };
let api, mounted, current, previous = 'now', ctx, refreshRunning = false;
const page = h('div', { class:'page', id:'page', tabindex:-1 });
const heading = h('h1'), context = h('span', { class:'page-context' }), actions = h('div', { class:'page-actions' });
const back = ui.button('← Back', () => go(previous), 'subtle back');
const header = h('header', { class:'page-header' }, heading, context, actions);
const navs = new Map();
const indicator = h('div', { class:'nav-indicator' });
const mini = h('div');
const sync = h('div', { class:'sync' }, h('i'), h('span', {}, 'Local'));
const sidebar = h('aside', { class:'sidebar', 'aria-label':'Main navigation' });
function newMenu(anchor) {
  ui.menu([
    { label:'Note', icon:'note', run:() => go('note-editor', { create:true }) },
    ...['Event','Course','Alarm','Timer'].map(name => ({ label:name, icon:{ Event:'week', Course:'courses', Alarm:'bell', Timer:'timer' }[name], run:() => go({ Event:'schedule', Course:'schedule', Alarm:'alarms', Timer:'timers' }[name], { create:name.toLowerCase() }) }))
  ], anchor, { title:'New' });
}
const newButton = ui.button([h('span', {}, icon('plus'), h('span', { class:'new-label' }, 'New')), h('kbd', {}, 'Ctrl N')], () => newMenu(newButton), 'primary new', { title:'New (Ctrl+N)', 'aria-label':'New', 'aria-haspopup':'menu' });
function shell() {
  sidebar.append(h('div', { class:'brand' }, h('img', { src:'./assets/hourglass.png', alt:'' }), h('b', {}, 'Hourglass'), h('span', { class:'version' }, globalThis.HOURGLASS_VERSION || '0.3.0')), newButton);
  const nav = h('nav');
  for (const r of routes.filter(r => r.key && r.id !== 'settings')) {
    if (r.group) nav.append(h('div', { class:'nav-group' }, r.group.toUpperCase()));
    nav.append(navRow(r));
  }
  sidebar.append(nav, h('div', { class:'side-bottom' }, mini, navRow(routes.find(r => r.id === 'settings')), sync), indicator);
  $('#app').replaceChildren(h('div', { class:'shell' }, sidebar, h('main', { class:'main' }, header, page)));
  new ResizeObserver(positionIndicator).observe(sidebar);
}
function navRow(r) {
  const row = h('button', { type:'button', class:'nav', title:`${r.title} (${r.key})`, onclick:() => go(r.id), 'data-page':r.id }, icon(r.icon), h('span', { class:'nav-label' }, r.title), h('kbd', {}, r.key));
  row.addEventListener('contextmenu', e => { e.preventDefault(); ui.menu([{ label:`Open ${r.title}`, run:() => go(r.id) }], e, { title:r.title }); });
  navs.set(r.id, row); return row;
}
function positionIndicator() {
  const row = navs.get(current);
  indicator.hidden = !row;
  if (row) indicator.style.top = `${row.offsetTop + 9}px`;
}
function go(id, arg, { history = true } = {}) {
  const route = routes.find(r => r.id === id) || routes[0];
  if (route.id === 'settings' && current !== 'settings') previous = current || 'now';
  mounted?.unmount?.(); current = route.id;
  page.replaceChildren(); page.classList.remove('view-enter'); void page.offsetWidth; page.classList.add('view-enter'); page.scrollTop = 0;
  navs.forEach((row, key) => { if (key === current) row.setAttribute('aria-current','page'); else row.removeAttribute('aria-current'); });
  header.replaceChildren(...(['settings','note-editor','login'].includes(current) ? [back] : []), heading, context, actions);
  heading.textContent = route.title;
  context.textContent = current === 'now' ? new Intl.DateTimeFormat(undefined, { weekday:'short', month:'short', day:'numeric' }).format(new Date()) : '';
  actions.replaceChildren(ui.button(icon('search'), palette, 'subtle square', { title:'Command palette (Ctrl+K)', 'aria-label':'Command palette' }));
  if (current === 'now') actions.prepend(ui.button([icon('plus'), 'Note'], () => go('note-editor', { create:true })));
  mounted = route.module.mount(page, { ...ctx, arg });
  positionIndicator();
  if (history) window.history.pushState({ page:current }, '', `#${current}`);
  document.title = `${route.title} · Hourglass`;
}
function palette() {
  const input = ui.field({ placeholder:'Jump to a page, course or note…', 'aria-label':'Search Hourglass', autofocus:true });
  const list = h('div', { class:'palette-list' });
  let seq = 0, handle;
  const option = (label, run, key) => ui.button([label, key && h('kbd', {}, key)], () => { handle.close(); run(); });
  async function search() {
    const generation = ++seq, query = input.value.trim();
    const matches = routes.filter(r => r.key && r.title.toLowerCase().includes(query.toLowerCase()));
    list.replaceChildren(...matches.map(r => option(r.title, () => go(r.id), r.key)));
    if (!query) return;
    const found = await api.action('search_notes', { query }).catch(() => []);
    if (generation !== seq) return;
    for (const c of state.courses.filter(c => c.name.toLowerCase().includes(query.toLowerCase()))) list.append(option(c.name, () => go('schedule', { course:c })));
    for (const n of (Array.isArray(found) ? found : found?.notes || []).slice(0,8)) list.append(option(n.title || 'Untitled note', () => go('note-editor', { note:n })));
    list.append(option(`Ask Hourglass: ${query}`, () => go('assistant', { prompt:query })));
  }
  input.addEventListener('input', search);
  input.addEventListener('keydown', e => { if (e.key === 'ArrowDown') { e.preventDefault(); list.querySelector('button')?.focus(); } if (e.key === 'Enter') list.querySelector('button')?.click(); });
  handle = ui.sheet('Go to…', h('div', {}, input, list)); search();
}
async function refresh() {
  if (refreshRunning) return; refreshRunning = true;
  try {
    const [nowData, app, courses] = await Promise.all([api.get('/api/now'), api.get('/api/app'), api.get('/api/courses/summary')]);
    Object.assign(state, { now:nowData, app, courses, settings:app.settings || {} });
    // System theme may change the base ink; Hourglass's production accent stays red.
    if (app.theme?.bg) document.documentElement.style.setProperty('--bg', app.theme.bg);
    if (app.theme?.fg) document.documentElement.style.setProperty('--fg', app.theme.fg);
    sync.dataset.status = app.sync?.state || 'local';
    sync.lastChild.textContent = [app.sync?.state === 'synced' ? 'Synced' : app.sync?.state === 'offline' || app.sync?.state === 'error' ? 'Offline' : 'Local', app.account?.email].filter(Boolean).join(' · ');
    sync.title = sync.lastChild.textContent;
    mini.replaceChildren();
    if (nowData?.active) {
      const a = nowData.active;
      mini.append(h('button', { class:'m-card mini', onclick:() => go('now') }, ui.chip('Live', 'live'), h('b', {}, a.title || a.course_name), h('small', {}, `${Math.max(0, Math.ceil((a.end_ms-Date.now())/60000))} min left`), ui.meter((Date.now()-a.start_ms)/(a.end_ms-a.start_ms)*100)));
    }
    mounted?.update?.(['now','app','courses','settings']); positionIndicator();
  } catch { sync.dataset.status = 'offline'; sync.lastChild.textContent = 'Offline'; }
  finally { refreshRunning = false; }
}
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { if (!closeTop() && ['settings','note-editor','login'].includes(current)) go(previous); e.preventDefault(); return; }
  const typing = e.target.closest('input,textarea,select,[contenteditable="true"]');
  if ((e.ctrlKey || e.metaKey) && ['k','n'].includes(e.key.toLowerCase())) { e.preventDefault(); if (e.key.toLowerCase() === 'k') palette(); else newMenu(newButton); return; }
  if (typing || e.ctrlKey || e.altKey || e.metaKey || $('#overlays').children.length) return;
  const route = routes.find(r => r.key === e.key);
  if (route) { e.preventDefault(); go(route.id); }
  if (e.key === 'n') go('note-editor', { create:true, session:state.now?.focus });
});
addEventListener('popstate', () => go(location.hash.slice(1), undefined, { history:false }));
function pause(paused) { document.documentElement.classList.toggle('motion-paused', paused); if (!paused && api) refresh(); }
document.addEventListener('visibilitychange', () => pause(document.hidden));
async function boot() {
  try {
    const connection = window.__TAURI__ ? await window.__TAURI__.core.invoke('connect') : await fetch('/dev/connection').then(r => { if (!r.ok) throw Error('Use the fixture preview server for browser testing.'); return r.json(); });
    api = new Api(connection); api.addEventListener('error', e => ui.toast(e.detail, 'error')); api.addEventListener('changed', refresh);
    ctx = { api, state, ui, go };
    shell(); go(location.hash.slice(1) || 'now', undefined, { history:false }); await refresh();
    if (window.__TAURI__) await window.__TAURI__.event.listen('window-visible', event => pause(!event.payload));
    setInterval(() => { if (!document.hidden) refresh(); }, 15000);
  } catch (error) {
    $('#app').replaceChildren(h('div', { class:'starting' }, h('img', { src:'./assets/hourglass.png', width:48, height:48, alt:'' }), h('p', {}, error.message), ui.button('Try again', () => location.reload(), 'primary')));
  }
}
boot();
