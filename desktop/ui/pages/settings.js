import { h } from '../dom.js';
export function mount(root, ctx) {
  const { section, button, field, picker, segmented, toggle, dayToggles, meter } = ctx.ui;
  const row = (label, ...controls) => h('div', { class:'kit-row' }, h('label', {}, label), controls);
  root.append(h('div', { class:'content' },
    h('div', {}, h('div', { class:'page-kicker' }, 'Desktop shell'), section('Shared UI kit'), h('p', { class:'prose date' }, 'The controls used by every Hourglass desktop page. Settings features will mount here.')),
    h('section', {},
      row('Appearance', picker([{ label:'Dark', value:'dark' }, { label:'Light', value:'light' }], document.documentElement.dataset.theme || 'dark', value => document.documentElement.dataset.theme = value, 'Appearance')),
      row('Field', field({ placeholder:'Label', 'aria-label':'Example label' })),
      row('View', segmented(['Day','Week','Month'].map(v => ({ label:v, value:v })), 'Week')),
      row('Switch', toggle('Example switch', true)), row('Repeat', dayToggles([1,2,3,4,5])),
      row('Actions', button('Primary', () => ctx.ui.toast('Ready'), 'primary'), button('Ghost', () => ctx.ui.toast('Ready'))),
      row('Overlays', button('Sheet', () => ctx.ui.sheet('Shared sheet', h('p', { class:'prose' }, 'One modal surface for forms and details. Escape or click outside to return.'))),
        button('Confirm', async () => { if (await ctx.ui.confirm('Reset preview?', 'Reset the UI kit preview. Your Hourglass data will stay as it is.', 'Reset preview')) ctx.ui.toast('Preview reset'); }),
        button('Toast', () => ctx.ui.toast('Everything is up to date'))),
      row('Progress', h('div', { style:{ width:'240px' } }, meter(64))))));
  return { update() {}, unmount() {} };
}
