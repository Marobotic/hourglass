import { h, $ } from '../dom.js';
// Icon.qml glyphs. The same Nerd Font supplies every icon on every page.
const glyphs = { now:'\uf017', week:'\uf073', courses:'\uf07b', time:'\uf252', plus:'\uf067', search:'\uf002', pin:'\uf08d', place:'\uf041', trash:'\uf1f8', edit:'\uf040', close:'\uf00d', check:'\uf00c', play:'\uf04b', pause:'\uf04c', stop:'\uf04d', left:'\uf053', right:'\uf054', note:'\uf249', bell:'\uf0f3', 'bell-off':'\uf1f6', sync:'\uf021', cloud:'\uf0c2', person:'\uf007', back:'\uf060', eye:'\uf06e', code:'\uf121', bolt:'\uf0e7', 'folder-open':'\uf07c', 'calendar-plus':'\uf271', list:'\uf03a', timer:'\uf254', down:'\uf078', gear:'\uf013', globe:'\uf0ac', bold:'\uf032', italic:'\uf033', underline:'\uf0cd', strike:'\uf0cc', 'list-ul':'\uf0ca', 'list-ol':'\uf0cb', heading:'\uf1dc', image:'\uf03e', clip:'\uf0c6', folder:'\uf07b', file:'\uf15b', upload:'\uf093', download:'\uf019', 'check-square':'\uf14a', chat:'\uf086', send:'\uf1d8', drive:'\uf0a0', 'user-check':'\uf4fc', link:'\uf0c1', share:'\uf1e0', move:'\uf047', font:'\uf031', 'text-size':'\uf034', volume:'\uf028', 'paper-plane':'\uf1d8' };
export const icon = name => h('span', { class:'icon', 'aria-hidden':'true' }, glyphs[name] || '');
export const button = (label, onClick, kind = '', props = {}) => h('button', { type:'button', class:`m-btn ${kind}`, onclick:onClick, ...props }, label);
export const field = (props = {}) => h('input', { class:'m-field', ...props });
export const chip = (text, tone = '') => h('span', { class:`m-chip ${tone}` }, text);
export const card = (...children) => h('div', { class:'m-card' }, ...children);
export const section = (title, detail = '') => h('h2', { class:'m-section' }, title, detail && h('small', {}, detail));
export function meter(value, label = 'Progress') {
  const fill = h('i');
  const el = h('div', { class:'m-meter', role:'progressbar', 'aria-label':label, 'aria-valuemin':0, 'aria-valuemax':100 }, fill);
  el.setValue = v => { const n = Math.max(0, Math.min(100, Number(v) || 0)); fill.style.width = `${n}%`; el.setAttribute('aria-valuenow', n); };
  el.setValue(value); return el;
}
export function segmented(options, value, onChange) {
  const el = h('div', { class:'m-segmented', role:'group' });
  const select = v => { value = v; [...el.children].forEach((b, i) => b.setAttribute('aria-pressed', String(options[i].value === value))); onChange?.(v); };
  options.forEach(o => el.append(button(o.label, () => select(o.value), '', { 'aria-pressed':String(o.value === value) })));
  el.addEventListener('keydown', e => { if (!['ArrowLeft','ArrowRight'].includes(e.key)) return; e.preventDefault(); const i = (options.findIndex(o => o.value === value) + (e.key === 'ArrowRight' ? 1 : options.length - 1)) % options.length; select(options[i].value); el.children[i].focus(); });
  return el;
}
export function toggle(label, checked, onChange) {
  const el = button('', () => { checked = !checked; el.setAttribute('aria-checked', String(checked)); onChange?.(checked); }, 'm-switch', { role:'switch', 'aria-label':label, 'aria-checked':String(checked) });
  el.append(h('i')); return el;
}
export function dayToggles(value = [], onChange) {
  const days = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
  return h('div', { class:'m-days', role:'group', 'aria-label':'Repeat days' }, days.map((name, i) => {
    const b = button(name[0], () => { value = value.includes(i+1) ? value.filter(d => d !== i+1) : [...value, i+1]; b.setAttribute('aria-pressed', String(value.includes(i+1))); onChange?.(value); }, '', { 'aria-label':name, 'aria-pressed':String(value.includes(i+1)) }); return b;
  }));
}
export const tip = (element, text) => { element.title = text; return element; };

const stack = [];
const motionOff = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('motion-paused');
export function closeTop() { if (!stack.length) return false; stack.at(-1).close(); return true; }
function overlay(node, onClose, modal = true) {
  const previous = document.activeElement;
  const host = h('div', { class:`overlay ${modal ? '' : 'menu-overlay'}` }, node);
  let closed = false;
  const item = { close() {
    if (closed) return; closed = true;
    stack.splice(stack.indexOf(item), 1); host.classList.add('leaving');
    setTimeout(() => host.remove(), motionOff() ? 0 : 120);
    previous?.focus(); onClose?.();
  } };
  stack.push(item); $('#overlays').append(host);
  host.addEventListener('click', e => { if (e.target === host) item.close(); });
  host.addEventListener('keydown', e => {
    if (e.key !== 'Tab') return;
    const focusable = [...node.querySelectorAll('button:not(:disabled),input,textarea,[tabindex="0"]')];
    if (!focusable.length) { e.preventDefault(); return; }
    const first = focusable[0], last = focusable.at(-1);
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  queueMicrotask(() => (node.querySelector('[autofocus], input, button') || node).focus());
  return item;
}
export function sheet(title, body, { footer = [], onClose, confirm = false } = {}) {
  let handle;
  const node = h('section', { class:`sheet ${confirm ? 'confirm' : ''}`, role:'dialog', 'aria-modal':'true', 'aria-label':title, tabindex:-1 },
    h('header', {}, h('h2', {}, title), button(icon('close'), () => handle.close(), 'subtle square', { 'aria-label':'Close' })),
    h('div', { class:'sheet-body' }, body), footer.length && h('footer', {}, footer));
  handle = overlay(node, onClose); return handle;
}
export const modal = sheet;
export function confirm(title, message, confirmText = 'Confirm') {
  return new Promise(resolve => {
    let accepted = false;
    const handle = sheet(title, h('p', { class:'prose' }, message), { confirm:true, onClose:() => resolve(accepted), footer:[button('Cancel', () => handle.close()), button(confirmText, () => { accepted = true; handle.close(); }, 'danger')] });
  });
}
export function menu(items, anchor, { title = '' } = {}) {
  let handle;
  const node = h('div', { class:'m-menu', role:'menu', 'aria-label':title || 'Actions', tabindex:-1 }, title && h('div', { class:'menu-title' }, title));
  for (const item of items) node.append(button([item.icon && icon(item.icon), item.label, item.checked && icon('check')], () => { handle.close(); item.run?.(); }, item.danger ? 'danger' : '', { role:'menuitem', disabled:item.disabled }));
  handle = overlay(node, null, false);
  const rect = anchor?.getBoundingClientRect?.();
  const x = rect?.left ?? anchor?.clientX ?? 16, y = rect?.bottom ?? anchor?.clientY ?? 16;
  node.style.left = `${Math.max(8, Math.min(x, innerWidth - node.offsetWidth - 8))}px`;
  node.style.top = `${Math.max(8, Math.min(y + 4, innerHeight - node.offsetHeight - 8))}px`;
  node.addEventListener('keydown', e => { if (!['ArrowDown','ArrowUp','Home','End'].includes(e.key)) return; e.preventDefault(); const buttons = [...node.querySelectorAll('button:not(:disabled)')]; const i = buttons.indexOf(document.activeElement); const next = e.key === 'Home' ? 0 : e.key === 'End' ? buttons.length-1 : (i + (e.key === 'ArrowDown' ? 1 : buttons.length-1)) % buttons.length; buttons[next]?.focus(); });
  return handle;
}
export function picker(options, value, onChange, label = 'Choose') {
  const el = button([h('span', {}, options.find(o => o.value === value)?.label || label), icon('down')], () => menu(options.map(o => ({ label:o.label, checked:o.value === value, run:() => { value = o.value; el.firstChild.textContent = o.label; onChange?.(value); } })), el, { title:label }), 'm-picker', { 'aria-label':label, 'aria-haspopup':'menu' }); return el;
}
const toasts = new Map();
export function toast(message, kind = '') {
  if (toasts.has(message)) { toasts.get(message).reset(); return; }
  if (toasts.size >= 3) toasts.values().next().value.dismiss();
  const node = h('div', { class:`toast ${kind}`, role:'status' }, message); $('#toasts').append(node);
  let timer;
  const item = { reset() { clearTimeout(timer); timer = setTimeout(item.dismiss, 3500); }, dismiss() { clearTimeout(timer); toasts.delete(message); node.classList.add('leaving'); setTimeout(() => node.remove(), motionOff() ? 0 : 160); } };
  toasts.set(message, item); item.reset();
}
export const ui = { button, field, chip, card, section, meter, segmented, toggle, dayToggles, tip, sheet, modal, confirm, menu, picker, toast };
