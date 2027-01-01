// SPDX-License-Identifier: AGPL-3.0-or-later
// help.js: the help window above the grid, which follows the cursor, and the suggestions that open at the cursor while typing.
//   In the list: Ctrl+n and Ctrl+p or the arrows move, Enter or Tab takes one, Esc closes it. Ctrl+Space, Alt+/ or, with vim keys, Ctrl+n while typing opens it.
//   With vim keys n in normal mode opens it too, behind the letter the cursor is on, and goes on in insert mode (so n no longer repeats a search; N still does).
//   While it is open the window shows the choice under the bar, so the list can be read through.
// What they say comes from knows.js.
import { acceptCompletion, autocompletion, closeCompletion, completionStatus, moveCompletionSelection, selectedCompletion, startCompletion } from '@codemirror/autocomplete';
import { Prec } from '@codemirror/state';
import { EditorView, tooltips } from '@codemirror/view';
import { getCM, Vim } from '@replit/codemirror-vim';
import { locate } from './context.js';
import { about, choices } from './knows.js';

const KEY = 'strudel-music.suggest', MANY = 40;
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const short = (s, n = 90) => (!s ? '' : s.length > n ? s.slice(0, n).replace(/\s\S*$/, '') + '…' : s);
const vimOf = (view) => getCM(view)?.state.vim;

// ---- what a choice writes, and where the cursor goes: .pedal("|"), { mix: | }, { model: '|' }
const ASKS = /^(pedal|amp|rig|drawbars|leslie|percussion|s|sound|bank|scale|vowel|ambient|groove|part|note|n|deg|chord|struct|mask)$/; // these begin with something in quotation marks
function write(x, called) {
  if (x.fn && !called) { const q = /^ambient$/.test(x.v) ? "''" : ASKS.test(x.v) ? '""' : ''; return x.v === 'abc' ? ['abc``', 4] : [`${x.v}(${q})`, x.v.length + 1 + (q ? 1 : 0)]; }
  if (x.key && !called) return [`${x.v}: ${x.quoted ? (x.v === 'press' ? '""' : "''") : ''}`, x.v.length + 2 + (x.quoted ? 1 : 0)];
  return [x.v, x.v.length];
}
function put(view, x, from, to, called) {
  const [text, cursor] = write(x, called), q = view.state.sliceDoc(from - 1, from); view.dispatch({ changes: { from, to, insert: q === "'" ? text.replace(/'/g, "\\'") : text }, selection: { anchor: from + cursor }, userEvent: 'input.complete', scrollIntoView: true });
  if (cursor < text.length || (x.key && !called)) setTimeout(() => startCompletion(view)); // the next list, when there is one
}

// ---- the list
let on = true; try { on = localStorage.getItem(KEY) !== '0'; } catch { /* private window */ }
function source(ctx) {
  const view = ctx.view, vim = view && vimOf(view); if (!ctx.explicit && (!on || (vim && !vim.insertMode))) return null;
  const code = ctx.state.doc.toString(), c = choices(locate(code, ctx.pos)); if (!c?.list.length) return null;
  const typed = code.slice(c.from, ctx.pos); if (!ctx.explicit && ((c.many && !/[a-z]/i.test(typed)) || /^\d/.test(typed))) return null;
  if (!ctx.explicit && c.list.some((x) => x.v === typed) && !c.list.some((x) => x.v !== typed && x.v.toLowerCase().startsWith(typed.toLowerCase()))) return null; // it is written out already
  return { from: c.from, to: c.to, filter: true, options: c.list.map((x, i) => ({ label: x.v, detail: short(x.detail), sortText: String(i).padStart(5, '0'), boost: x.ours ? 3 : 0, choice: x, apply: (v, _o, from, to) => put(v, x, from, Math.max(to, c.to), c.called) })) };
}
function keys(view, e) { // before vim sees them
  if (e.isComposing) return false; const open = completionStatus(view.state) === 'active', ctrl = e.ctrlKey && !e.metaKey && !e.altKey, vim = vimOf(view), typing = !vim || vim.insertMode;
  if ((ctrl && e.code === 'Space') || (e.altKey && !e.ctrlKey && e.code === 'Slash')) return typing && (startCompletion(view) || true);
  if (e.key === 'n' && vim && !vim.insertMode && !vim.visualMode && !ctrl && !e.metaKey && !e.altKey && !vim.inputState.keyBuffer?.length && !vim.inputState.operator) { // not the n of fn, rn or dn
    const { state } = view, head = state.selection.main.head; if (!choices(locate(state.doc.toString(), Math.min(head + 1, state.doc.lineAt(head).to)))?.list.length) return true; // nothing goes here: stay in normal mode
    Vim.handleKey(getCM(view), 'a', 'user'); return startCompletion(view) || true;
  }
  if (!open) return !!(vim?.insertMode && ctrl && e.key === 'n') && (startCompletion(view) || true);
  if ((ctrl && e.key === 'n') || e.key === 'ArrowDown') return moveCompletionSelection(true)(view) || true; if ((ctrl && e.key === 'p') || e.key === 'ArrowUp') return moveCompletionSelection(false)(view) || true;
  if ((e.key === 'Enter' || e.key === 'Tab') && !e.shiftKey && !ctrl && !e.metaKey && !e.altKey) {
    const o = selectedCompletion(view.state), head = view.state.selection.main.head; if (!o || (e.key === 'Enter' && !o.choice.fn && !o.choice.key && view.state.sliceDoc(head - o.label.length, head) === o.label)) { closeCompletion(view); return false; } // it is written out already: the key does its own work
    return acceptCompletion(view); // false in the first moment after the list opens: then the key does its own work too
  }
  if (e.key === 'Escape') { closeCompletion(view); return !vim; } // with vim keys Esc also leaves insert mode
  return false;
}

// ---- the window
export function createHelp({ box, view, toggle, onHear }) {
  let shown = '', timer = null; box.tabIndex = 0;
  const chip = (text, title, fn) => { const b = el(fn ? 'button' : 'span', 'h-chip', text); if (title) b.title = title; if (fn) { b.type = 'button'; b.onmousedown = (e) => e.preventDefault(); b.onclick = fn; } return b; };
  function draw() {
    timer = null; const { state } = view, code = state.doc.toString(), head = state.selection.main.head, o = completionStatus(state) === 'active' ? selectedCompletion(state) : null;
    let at = locate(code, head); const vim = vimOf(view); if (at.kind !== 'string' && !(vim && !vim.insertMode) && !at.word && head && code[head - 1] === ')') at = { ...at, ...locate(code, head - 1) }; // just after a call: still about it
    let d, c = null;
    if (o) { // the choice under the bar, as if it were written
      const x = o.choice, cut = choices(at); if (cut) { const now = code.slice(0, cut.from) + x.v + code.slice(cut.to); d = about(locate(now, cut.from + (x.v.length ? 1 : 0))); } if (!d || (!x.fn && !x.key && x.detail && d.name === at.fn)) d = { name: x.v, form: '', text: x.text || x.detail || '' };
    } else {
      d = about(at); c = choices(at);
      if (at.kind === 'name') { c = null; const open = at.called != null && /^\(\s*["']/.exec(code.slice(at.called)); if (open && d?.name === at.word) c = choices(locate(code, at.called + open[0].length)); } // on the name: what its first argument can be
    }
    if (c?.many) c = c.near ? { ...c, ...c.near } : null; // of a very long list only what is like the one there
    const sign = JSON.stringify([d && { ...d, hear: d.hear?.name }, c && [c.title, c.from, c.to, c.list.length], o?.label]); if (sign === shown) return; shown = sign; box.replaceChildren(); box.scrollTop = 0;
    if (!d) { box.append(el('p', 'h-text h-dim', 'Put the cursor on a word in the code to read about it. Ctrl+Space lists what can go there.')); return; }
    const top = el('p', 'h-top'); top.append(el('strong', null, d.name)); if (d.form) top.append(el('code', null, d.form)); if (d.hear && !o) top.append(chip('▶ Hear', '', () => onHear(d.hear))); if (d.ref) { const a = el('a', null, 'Reference'); a.href = '/reference.html#' + d.ref; a.target = '_blank'; a.rel = 'noopener'; top.append(a); } box.append(top);
    if (d.text) box.append(el('p', 'h-text', d.text)); if (d.more) box.append(el('p', 'h-text h-dim', d.more));
    if (c?.list.length) { const row = el('p', 'h-chips'); row.append(el('span', 'h-dim', c.title)); const now = code.slice(c.from, c.to); for (const x of c.list.slice(0, MANY)) { const b = chip(x.v, x.detail, () => { put(view, x, c.from, c.to, c.called); view.focus(); }); if (x.v === now) b.setAttribute('aria-current', 'true'); row.append(b); } if (c.list.length > MANY) row.append(el('span', 'h-dim', `and ${c.list.length - MANY} more`)); box.append(row); }
    if (d.ideas?.length) { const row = el('p', 'h-chips'); row.append(el('span', 'h-dim', 'For example')); for (const [name, code1, text] of d.ideas) row.append(chip(`${name}  ${short(code1.replace(/\s+/g, ' '), 44)}`, text)); box.append(row); }
    if (d.facts?.length) { const t = el('table', 'h-facts'); for (const [a, b, e, here] of d.facts) { const r = el('tr', here ? 'h-here' : ''); r.append(el('td', null, a), el('td', null, b), el('td', 'h-dim', e)); t.append(r); } box.append(t); const r = t.querySelector('.h-here'); if (r) { t.prepend(r); } }
    if (d.example) box.append(el('pre', null, d.example)); if (d.aka) box.append(el('p', 'h-text h-dim', 'Also written ' + d.aka));
  }
  const later = () => { timer ??= setTimeout(draw, 30); };
  toggle.checked = on; toggle.onchange = () => { on = toggle.checked; try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* private window */ } if (!on) closeCompletion(view); view.focus(); };
  view.dom.addEventListener('keydown', (e) => { if (view.contentDOM.contains(e.target) && keys(view, e)) { e.preventDefault(); e.stopPropagation(); } }, true);
  new ResizeObserver(() => view.dom.style.setProperty('--code-wide', view.dom.clientWidth + 'px')).observe(view.dom);
  setTimeout(draw); return { draw: later, get text() { return box.textContent; } };
}
export const helping = (help) => [
  tooltips({ tooltipSpace: (v) => ({ top: 0, left: 0, bottom: innerHeight, right: v.dom.getBoundingClientRect().right }) }), // the list stays over the code, not over the window
  autocompletion({ override: [source], icons: false, defaultKeymap: false, activateOnTypingDelay: 120, interactionDelay: 75, maxRenderedOptions: 200, optionClass: (o) => (o.choice.ours ? 's-ours' : '') }),
  EditorView.updateListener.of((u) => { const vim = vimOf(u.view); if (vim && !vim.insertMode && completionStatus(u.state)) setTimeout(() => closeCompletion(u.view)); if (u.docChanged || u.selectionSet || selectedCompletion(u.state) !== selectedCompletion(u.startState) || completionStatus(u.state) !== completionStatus(u.startState)) help().draw(); }),
  Prec.highest(EditorView.theme({
    '.cm-tooltip.cm-tooltip-autocomplete': { background: '#23272e', color: '#e8eaed', border: '1px solid #4a505a', borderRadius: '6px', boxShadow: '0 10px 28px -8px #000' }, '.cm-tooltip.cm-tooltip-autocomplete > ul': { fontFamily: 'ui-monospace, Menlo, monospace', fontSize: '13px', maxHeight: '17.5em', minWidth: 'min(16rem, 90vw)', maxWidth: 'min(44rem, calc(var(--code-wide, 90vw) - 12px))' },
    '.cm-tooltip.cm-tooltip-autocomplete > ul > li': { display: 'flex', gap: '1.2em', padding: '2px 8px', lineHeight: '1.35' }, '.cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]': { background: '#1d5f57', color: '#fff' },
    '.cm-completionLabel': { flex: '0 0 auto' }, '.s-ours .cm-completionLabel': { color: '#7fd6ca' }, '.cm-completionMatchedText': { textDecoration: 'none', color: '#e2b866', fontWeight: '700' }, '.cm-completionDetail': { flex: '1 1 0', minWidth: '0', margin: '0', fontStyle: 'normal', color: '#aab0b8', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontFamily: 'system-ui, sans-serif' }, 'li[aria-selected] .cm-completionDetail': { color: '#e8eaed' },
  })),
];
