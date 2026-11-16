import { h } from '../dom.js';
// Pages land independently. Keep one scaffold and one lifecycle contract for all of them.
export function placeholder(title, description) {
  return function mount(root, ctx) {
    root.append(h('div', { class:'content' }, h('section', { class:'scaffold' },
      h('div', { class:'page-kicker' }, 'Desktop shell · page scaffold'), h('h2', {}, title),
      h('p', { class:'prose' }, description))));
    return { update() {}, unmount() {} };
  };
}
