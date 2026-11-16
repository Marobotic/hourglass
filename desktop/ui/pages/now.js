import { h } from '../dom.js';
import { chip, button, meter } from '../kit/index.js';
export function mount(root, ctx) {
  const content = h('div', { class:'content' }); root.append(content);
  const time = h('div', { class:'clock' });
  const date = h('div', { class:'date' });
  const session = h('div');
  content.append(h('section', {}, date, time), session);
  let timer;
  function tick() {
    const tz = ctx.state.now?.now?.tz;
    date.textContent = new Intl.DateTimeFormat(undefined, { weekday:'long', day:'numeric', month:'long', timeZone:tz }).format(new Date());
    time.textContent = new Intl.DateTimeFormat(undefined, { hour:'2-digit', minute:'2-digit', hour12:ctx.state.settings.time_format !== '24h', timeZone:tz }).format(new Date());
    clearTimeout(timer);
    if (!document.hidden) timer = setTimeout(tick, 60000 - Date.now() % 60000);
  }
  function render() {
    tick(); session.replaceChildren();
    const now = ctx.state.now;
    const active = now?.active, focus = active || now?.next;
    if (!focus) { session.append(h('p', { class:'date' }, 'Nothing else today')); return; }
    const left = Math.max(0, Math.ceil(((active ? focus.end_ms : focus.start_ms) - Date.now()) / 60000));
    const box = h('section', { class:'m-card session' }, chip(active ? 'Live · Session' : 'Up next', active ? 'live' : ''),
      h('h2', {}, focus.title || focus.course_name || 'Session'), h('div', { class:'session-meta' },
        h('p', {}, [focus.start_time && `${focus.start_time} – ${focus.end_time}`, focus.location, focus.teacher].filter(Boolean).join(' · ')),
        h('span', {}, active ? `${left} min left` : `in ${left} min`)),
      h('div', { class:'session-actions' }, button('Notes for this class', () => ctx.go('notes', { session:focus }), 'primary'), button('Open schedule', () => ctx.go('schedule'))));
    if (active) box.append(meter((Date.now() - focus.start_ms) / (focus.end_ms - focus.start_ms) * 100));
    session.append(box);
  }
  const visibility = () => { if (document.hidden) clearTimeout(timer); else tick(); };
  document.addEventListener('visibilitychange', visibility); render();
  return { update:render, unmount() { clearTimeout(timer); document.removeEventListener('visibilitychange', visibility); } };
}
