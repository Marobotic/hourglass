// The transfer panel, bottom right (UploadPanel.qml): each file going up to the Drive or coming down from it
// (Download…), with its progress and speed; cancel one; close the panel when they're done. Polls the service's
// /api/uploads (uploads and downloads, each with dir "up" or "down") while anything is in flight.
import { h, icon, swap } from './dom.js';
import { api } from './api.js';
import * as U from './util.js';

export function startUploadPanel() {
  let items = [];
  let open = false;
  let timer = 0;
  const el = h('div', { class: 'uploads', hidden: true });
  document.body.append(el);
  const inFlight = () => api.uploading + (api.downloading || 0);
  const down = (u) => u.dir === 'down';

  async function poll() {
    const d = await api.get('/api/uploads', { quiet: true }).catch(() => null);
    if (d) items = d;
    const going = items.some((u) => u.state === 'sending' || u.state === 'waiting');
    if (going || inFlight() > 0) open = true;
    render();
    clearTimeout(timer);
    if (going || inFlight() > 0) timer = setTimeout(poll, 700);
  }
  async function close() {
    await api.del('/api/uploads', { readOnly: true, quiet: true }).catch(() => {});
    items = [];
    open = false;
    render();
  }

  function title() {
    const sending = items.filter((u) => u.state === 'sending');
    if (sending.length) {
      let a = 0, b = 0;
      for (const u of sending) { a += u.sent; b += u.size; }
      const ups = sending.filter((u) => !down(u)).length, downs = sending.length - ups;
      const what = !downs ? `Uploading ${U.plural(ups, 'file')}` : !ups ? `Downloading ${U.plural(downs, 'file')}` : `${ups} up · ${downs} down`;
      return `${what} · ${b ? Math.round(a * 100 / b) : 0}%`;
    }
    const n = (fn) => items.filter(fn).length;
    const upDone = n((u) => u.state === 'done' && !down(u)), downDone = n((u) => u.state === 'done' && down(u));
    const bad = n((u) => u.state === 'failed' || u.state === 'cancelled');
    return [upDone ? `${U.plural(upDone, 'upload')} complete` : '', downDone ? `${U.plural(downDone, 'download')} complete` : '', bad ? `${bad} not finished` : '']
      .filter(Boolean).join(' · ') || 'Transfers';
  }

  function render() {
    el.hidden = !open || (!items.length && inFlight() === 0);
    if (el.hidden) return;
    const waiting = Math.max(0, inFlight() - items.filter((u) => u.state === 'sending').length);
    swap(el,
      h('div', { class: 'up-head' }, h('b', { class: 'grow', text: title() }),
        h('button', { class: 'btn subtle compact sq', title: 'Close', onclick: close }, icon('close'))),
      waiting > 0 ? h('div', { class: 'up-wait faint', text: waiting === 1 ? '1 file getting ready…' : `${waiting} files getting ready…` }) : null,
      h('div', { class: 'up-list' }, items.slice(-30).reverse().map((u) => {
        const going = u.state === 'sending';
        const frac = u.state === 'done' ? 1 : u.size ? u.sent / u.size : 0;
        const line = going && u.size && u.sent >= u.size ? `${U.bytes(u.size)}  ·  finishing…`
          : going ? (u.size ? `${U.bytes(u.sent)} of ${U.bytes(u.size)}` : U.bytes(u.sent)) + (u.speed > 0 ? `  ·  ${U.bytes(u.speed)}/s` : '')
            : u.state === 'done' ? `${U.bytes(u.size || u.sent)}  ·  ${down(u) ? 'downloaded' : 'uploaded'}`
              : u.state === 'cancelled' ? 'Cancelled' : u.error || (down(u) ? 'Not downloaded' : 'Not uploaded');
        return h('div', { class: 'up-row' },
          icon(down(u) ? 'download' : 'upload', 'muted'),
          h('div', { class: 'col grow' }, h('span', { class: 'ellipsis', text: u.name }),
            h('div', { class: 'meter thin', style: { '--c': u.state === 'done' ? 'var(--teal)' : going ? 'var(--accent)' : 'var(--faint)' } }, h('i', { style: { width: `${frac * 100}%` } })),
            h('small', { class: u.state === 'failed' ? 'overdue' : 'muted', text: line })),
          going ? h('button', { class: 'btn subtle compact sq', title: down(u) ? 'Cancel this download' : 'Cancel this upload', onclick: () => api.post(`/api/uploads/${u.id}/cancel`, {}, { readOnly: true }).then(poll) }, icon('close'))
            : u.state === 'done' ? icon('check', 'ok-ink') : h('span'));
      })));
  }

  // Any upload or download opens the panel, even one done before a poll could see it in flight (a Download… of a
  // file this PC already has is a copy, over in milliseconds); its end reads the list once more for the last state.
  api.on('transfer', () => { open = true; poll(); });
  return { poll };
}
