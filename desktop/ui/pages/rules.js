// Skip rules and "until" on alarms and reminders (patch 0.5 §2): the short line under a row, with each skip
// removable, and the alarm editor's "Skip dates" / "Ends on" section.
import { h, icon } from '../dom.js';

export const skipsOf = (row) => (Array.isArray(row?.skips) ? row.skips : []).filter((s) => s && s.from);
const endOf = (s) => s.to || s.from;
export const skipsToday = (row, today) => skipsOf(row).some((s) => s.from <= today && today <= endOf(s));

// "today", "Mon 14 Dec", "14–20 Dec", "28 Dec – 3 Jan"
export function rangeText(U, s, today) {
  const to = endOf(s);
  if (s.from === to) return s.from === today ? 'today' : U.shortDate(s.from);
  const day = (d) => Number(d.slice(8, 10)), mon = (d) => U.monthName(d).slice(0, 3);
  return s.from.slice(0, 7) === to.slice(0, 7) ? `${day(s.from)}–${day(to)} ${mon(to)}` : `${day(s.from)} ${mon(s.from)} – ${day(to)} ${mon(to)}`;
}
export const untilText = (U, until) => `${Number(until.slice(8, 10))} ${U.monthName(until).slice(0, 3)}`;

// The rules line: "Skips today ×", "Skips 14–20 Dec ×", "Until 31 Jan". remove(range) is called for a skip's ×.
// Skips already over are left out. null when the row has no rules.
export function rulesLine(U, row, today, remove) {
  const skips = skipsOf(row).filter((s) => endOf(s) >= today).sort((a, b) => a.from.localeCompare(b.from));
  if (!skips.length && !row?.until) return null;
  return h('div', { class: 'rules-line' }, icon('skip'),
    skips.map((s) => h('span', { class: 'rule-chip' }, h('span', { text: 'Skips ' + rangeText(U, s, today) }),
      remove ? h('button', { class: 'rule-x', title: 'Remove this skip', 'aria-label': 'Remove this skip', onclick: (e) => { e.stopPropagation(); remove(s); } }, '×') : null)),
    row.until ? h('span', { class: 'rule-chip until', text: 'Until ' + untilText(U, row.until) }) : null);
}

// The editor section: a list of skip ranges with remove, from/to fields to add one, and "Ends on".
// Returns { el, value() -> { skips, until }, valid() }.
export function rulesEditor(ctx, row, onChange = () => {}) {
  const { U, kit } = ctx;
  let skips = skipsOf(row).map((s) => ({ from: s.from, to: endOf(s) }));
  const fromF = kit.field({ placeholder: 'From YYYY-MM-DD', oninput: () => check() });
  const toF = kit.field({ placeholder: 'To (optional)', oninput: () => check() });
  const untilF = kit.field({ placeholder: 'YYYY-MM-DD', value: row?.until || '', oninput: () => check() });
  const list = h('div', { class: 'stack8' });
  const addBtn = kit.btn('Add', () => {
    skips.push({ from: fromF.value.trim(), to: toF.value.trim() || fromF.value.trim() });
    fromF.value = ''; toF.value = '';
    draw(); check();
  }, { compact: true, icon: 'plus' });
  const today = U.dayOf(ctx.state.clock);
  function draw() {
    list.replaceChildren(...skips.map((s, i) => h('div', { class: 'row' }, h('span', { class: 'grow tnum', text: rangeText(U, s, today) }),
      kit.btn('', () => { skips.splice(i, 1); draw(); onChange(); }, { kind: 'subtle', compact: true, icon: 'close', title: 'Remove' }))));
    onChange();
  }
  function check() {
    const f = fromF.value.trim(), t = toF.value.trim();
    fromF.classList.toggle('invalid', f !== '' && !U.isDate(f));
    toF.classList.toggle('invalid', t !== '' && (!U.isDate(t) || (U.isDate(f) && t < f)));
    untilF.classList.toggle('invalid', untilF.value.trim() !== '' && !U.isDate(untilF.value.trim()));
    addBtn.disabled = !(U.isDate(f) && (t === '' || (U.isDate(t) && t >= f)));
    onChange();
  }
  draw(); check();
  const el = h('div', { class: 'stack12' },
    kit.labeled('Skip dates', h('div', { class: 'stack8' }, list, h('div', { class: 'row wrap' }, fromF, toF, addBtn))),
    kit.labeled('Ends on', untilF),
    h('small', { class: 'faint', text: 'It does not ring on the skipped dates, and not after the end date. Leave "Ends on" empty to go on forever.' }));
  return {
    el,
    valid: () => untilF.value.trim() === '' || U.isDate(untilF.value.trim()),
    value: () => ({ skips, until: untilF.value.trim() || null }),
  };
}
