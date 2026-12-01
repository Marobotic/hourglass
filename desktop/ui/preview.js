// What Hourglass opens itself, and the preview that shows it: pictures, videos, audio, text and (on Windows) PDFs.
// Nothing opens in another app: any other file is only downloaded. Used by the Drive and by a note's attachments.
import { h, icon, swap } from './dom.js';
import { btn } from './kit.js';

const name = (f) => f.name || '';
export const isImage = (f) => (/^image\//.test(f.mime || '') && !/svg/.test(f.mime)) || (!f.mime && /\.(png|jpe?g|gif|webp|bmp|avif)$/i.test(name(f)));
export const isVideo = (f) => /^video\//.test(f.mime || '') || /\.(mp4|mov|mkv|webm|avi|m4v)$/i.test(name(f));
export const isAudio = (f) => /^audio\//.test(f.mime || '') || /\.(mp3|m4a|wav|ogg|oga|flac|aac|opus)$/i.test(name(f));
// WebView2 (Windows) shows PDFs itself; WebKitGTK (Linux) does not.
export const isPdf = (f) => /Windows/.test(navigator.userAgent) && (/pdf/.test(f.mime || '') || /\.pdf$/i.test(name(f)));
export const isText = (f) => (/^text\//.test(f.mime || '') || /\.(txt|md|csv|log)$/i.test(name(f))) && (f.size || 0) <= 2 * 1048576;
export const viewable = (f) => isImage(f) || isVideo(f) || isAudio(f) || isPdf(f) || isText(f);

// One unit family everywhere: bytes as they are, KB to GB with one decimal, TB and up with two.
export function size(n) {
  if (n == null) return '';
  n = Number(n);
  if (!isFinite(n) || n < 0) return '';
  if (n < 1024) return Math.round(n) + ' B';
  const u = ['KB', 'MB', 'GB', 'TB', 'PB'];
  let i = -1;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return n.toFixed(i >= 3 ? 2 : 1) + ' ' + u[i];
}

// The preview over the window, with ← → through the viewable files of `files` (the others are left out).
// src(f): the file's bytes URL; download(f): Download… of the one on screen.
export function openPreview(files, f, { src, download }) {
  const media = files.filter(viewable);
  let at = Math.max(0, media.findIndex((x) => x.id === f.id));
  if (!media.length) return;
  const stage = h('div', { class: 'pv-stage' });
  const caption = h('div', { class: 'pv-cap' });
  const body = (cur) => {
    if (isImage(cur)) return h('img', { src: src(cur), alt: name(cur) });
    if (isVideo(cur)) return h('video', { src: src(cur), controls: true, autoplay: true });
    if (isAudio(cur)) return h('div', { class: 'pv-audio' }, icon('music', 'muted'), h('audio', { src: src(cur), controls: true, autoplay: true }));
    if (isPdf(cur)) return h('iframe', { class: 'pv-doc', src: src(cur), title: name(cur) });
    const pre = h('pre', { class: 'pv-text selectable', text: 'Reading…' });
    fetch(src(cur)).then((r) => (r.ok ? r.text() : Promise.reject(new Error(`Could not read it (${r.status}).`))))
      .then((t) => { pre.textContent = t; }, (e) => { pre.textContent = e.message; });
    return pre;
  };
  const show = () => {
    const cur = media[at];
    swap(stage, body(cur));
    const meta = [size(cur.size), media.length > 1 ? `${at + 1} of ${media.length}` : ''].filter(Boolean).join(' · ');
    swap(caption, h('b', { class: 'ellipsis', text: name(cur) }), h('span', { class: 'muted', text: meta }), h('span', { class: 'grow' }),
      download ? btn('Download…', () => { close(); download(cur); }, { icon: 'download' }) : null, btn('Close', () => close(), { icon: 'close' }));
  };
  const step = (by) => { if (media.length > 1) { at = (at + by + media.length) % media.length; show(); } };
  const ov = h('div', { class: 'preview', onclick: (e) => { if (e.target === ov || e.target === stage) close(); } },
    media.length > 1 ? h('button', { class: 'pv-nav left', onclick: () => step(-1) }, icon('left')) : null, stage,
    media.length > 1 ? h('button', { class: 'pv-nav right', onclick: () => step(1) }, icon('right')) : null, caption);
  const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } else if (e.key === 'ArrowLeft') step(-1); else if (e.key === 'ArrowRight') step(1); };
  function close() { document.removeEventListener('keydown', onKey, true); ov.remove(); }
  document.addEventListener('keydown', onKey, true);
  document.body.append(ov);
  show();
}
