// SPDX-License-Identifier: AGPL-3.0-or-later
// fold.mjs: folding as in org-mode, for a CodeMirror 6 editor. Also copied into Strudel's own site (scripts/patch-strudel-site.py).
//   Headings are comments with stars:   // * Drums      // ** Fills
//   Tab on a heading: folded -> its headings -> all of it. Tab on the first line of code that runs over several lines: folded or open.
//   Shift+Tab, the whole code: top headings -> all headings -> everything.
//   Without vim keys, and while typing, Tab keeps its own work except on a heading. In vim's normal mode also za zc zo zM zR, and
//   j k dd yy cc gcc o p take a folded section as one line.
import { codeFolding, ensureSyntaxTree, foldEffect, foldedRanges, unfoldEffect } from '@codemirror/language';
import { Prec, StateField } from '@codemirror/state';
import { Decoration, EditorView } from '@codemirror/view';
import { getCM, Vim } from '@replit/codemirror-vim';

const HEADING = /^\s*\/\/+\s*(\*+)\s+\S/;
const CODE = /^(\w*(Statement|Declaration)|CallExpression|ArgList|ArrayExpression|ObjectExpression|ArrowFunction|TemplateString)$/;

function headings(doc) {
  const out = [];
  for (let n = 1; n <= doc.lines; n++) { const line = doc.line(n), m = HEADING.exec(line.text); if (m) out.push({ line, level: m[1].length }); }
  // each one's section ends before the next heading that is not below it; empty lines at the end stay in sight. A heading that is set in,
  // such as one among the settings of ambient(), ends where the code goes back out
  const depth = (t) => /^\s*/.exec(t)[0].length;
  const until = (h, next) => { let n = next ? next.line.number - 1 : doc.lines; const d = depth(h.line.text); if (d) for (let k = h.line.number + 1; k <= n; k++) { const t = doc.line(k).text; if (t.trim() && depth(t) < d) n = k - 1; } while (n > h.line.number && !doc.line(n).text.trim()) n--; return { from: h.line.to, to: doc.line(n).to }; };
  out.forEach((h, i) => { h.all = until(h, out.slice(i + 1).find((x) => x.level <= h.level)); h.own = until(h, out[i + 1]); });
  return out;
}
const children = (list, h) => { const out = []; for (const x of list) if (x.line.from > h.line.from && x.line.from < h.all.to && !out.some((o) => x.line.from < o.all.to || x.line.from === o.all.to)) out.push(x); return out; };
const full = (r) => r.to > r.from;

// the largest piece of code that starts on this line and ends on a later one
function codeAt(state, line) {
  let best = null; const tree = ensureSyntaxTree(state, state.doc.length, 200);
  tree?.iterate({ from: line.from, to: line.to, enter: (n) => { if (n.from >= line.from && n.from <= line.to && n.to > line.to && CODE.test(n.name) && (!best || n.to > best.to)) best = { from: line.to, to: n.to }; } });
  return best;
}
const folds = (state, from = 0, to = state.doc.length) => { const out = []; foldedRanges(state).between(from, to, (a, b) => { if (a >= from && b <= to) out.push({ from: a, to: b }); }); return out; };
const foldOn = (state, line) => folds(state).filter((f) => f.from === line.to).sort((a, b) => b.to - a.to)[0]; // the one that starts on this line
const key = (list) => [...new Set(list.map((r) => r.from + '-' + r.to))].sort().join();

// takes the folds in `within` away and puts `now` there; a cursor that would be hidden goes to the line that stays in sight
function set(view, within, now) {
  const { state } = view, old = folds(state, within.from, within.to), head = state.selection.main.head, over = now.filter((r) => head > r.from && head <= r.to).sort((a, b) => a.from - b.from)[0];
  view.dispatch({ effects: [...old.map((r) => unfoldEffect.of(r)), ...now.map((r) => foldEffect.of(r))], ...(over ? { selection: { anchor: state.doc.lineAt(over.from).from } } : {}) });
  return true;
}
const everything = (state) => ({ from: 0, to: state.doc.length });

function cycle(view, codeToo) {
  const { state } = view, line = state.doc.lineAt(state.selection.main.head), list = headings(state.doc), h = list.find((x) => x.line.from === line.from);
  if (!h) { const c = codeToo && (foldOn(state, line) || codeAt(state, line)); return c ? set(view, c, foldOn(state, line) ? [] : [c]) : false; }
  if (!full(h.all)) return true;
  const kids = children(list, h).map((x) => x.all).filter(full), here = folds(state, h.all.from, h.all.to);
  if (foldOn(state, line)) return set(view, h.all, kids);
  return set(view, h.all, kids.length && key(here) === key(kids) ? [] : [h.all]);
}
function overview(state) {
  const list = headings(state.doc), out = []; let end = -1;
  if (list.length) { for (const h of list) if (h.line.from > end) { out.push(h.all); end = h.all.to; } return out.filter(full); }
  for (let n = 1; n <= state.doc.lines; n++) { const c = codeAt(state, state.doc.line(n)); if (c) { out.push(c); n = state.doc.lineAt(c.to).number; } } // no headings: every piece of code
  return out;
}
function cycleAll(view) {
  const { state } = view, now = key(folds(state)), top = overview(state), heads = headings(state.doc).map((h) => h.own).filter(full);
  if (!top.length) return false;
  if (now === key(top) && heads.length && key(heads) !== key(top)) return set(view, everything(state), heads);
  return set(view, everything(state), now === key(top) || (heads.length && now === key(heads)) ? [] : top);
}
// zc: the smallest section or piece of code around the cursor that is not folded yet; zo: what is folded on this line
function close(view) {
  const { state } = view, at = state.doc.lineAt(state.selection.main.head), list = headings(state.doc);
  for (let n = at.number; n > 0; n--) {
    const line = state.doc.line(n), h = list.find((x) => x.line.from === line.from), r = h ? h.all : codeAt(state, line);
    if (r && full(r) && r.to >= at.from && foldOn(state, line)?.to !== r.to) return set(view, r, [r]);
  }
}
function open(view) { const f = foldOn(view.state, view.state.doc.lineAt(view.state.selection.main.head)); if (f) view.dispatch({ effects: unfoldEffect.of(f) }); return !!f; }

// ---- vim: a folded section counts as one line
const outer = (state) => folds(state).sort((a, b) => a.from - b.from || b.to - a.to).reduce((out, f) => (out.length && f.from < out.at(-1).to ? out : [...out, f]), []);
const lineNo = (state, pos) => state.doc.lineAt(pos).number - 1; // vim counts from 0
function step(state, line, count) { // `count` lines down (or up) from `line`, over what is folded; null: there are not that many
  const hidden = outer(state).map((f) => [lineNo(state, f.from), lineNo(state, f.to)]), by = Math.sign(count);
  for (let i = 0; i < Math.abs(count); i++) {
    const f = hidden.find(([a, b]) => (by > 0 ? a === line : b === line - 1)); const to = f ? (by > 0 ? f[1] + 1 : f[0]) : line + by;
    if (to < 0 || to >= state.doc.lines) return i ? line : null; line = to;
  }
  return line;
}
Vim.defineMotion('moveByLines', function (cm, head, args, vim) {
  const same = [this.moveByLines, this.moveByDisplayLines, this.moveByScroll, this.moveToColumn, this.moveToEol].includes(vim.lastMotion);
  if (!same) vim.lastHPos = head.ch;
  const n = args.repeat + (args.repeatOffset || 0), line = step(cm.cm6.state, head.line, args.forward ? n : -n);
  if (line == null) return null;
  if (args.toFirstChar) vim.lastHPos = cm.getLine(line).search(/\S|$/);
  vim.lastHSPos = cm.charCoords({ line, ch: vim.lastHPos }, 'div').left;
  return new head.constructor(line, vim.lastHPos);
});
Vim.defineMotion('expandToLine', (cm, head, args) => { // dd, yy, cc, gcc
  const { state } = cm.cm6, last = args.repeat > 1 ? step(state, head.line, args.repeat - 1) ?? head.line : head.line, f = outer(state).find((x) => lineNo(state, x.from) === last);
  return new head.constructor(f ? lineNo(state, f.to) : last, Infinity);
});
for (const [keys, does] of [['za', (v) => (open(v) ? 0 : close(v))], ['zc', close], ['zo', open], ['zM', (v) => set(v, everything(v.state), overview(v.state))], ['zR', (v) => set(v, everything(v.state), [])]]) {
  Vim.defineAction('fold-' + keys, (cm) => { does(cm.cm6); }); Vim.mapCommand(keys, 'action', 'fold-' + keys, {}, { context: 'normal' });
}

const keydown = (e, view) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return false;
  const vim = getCM(view)?.state.vim, normal = !!vim && !vim.insertMode, { state } = view, line = state.doc.lineAt(state.selection.main.head);
  if (e.key === 'Tab') {
    const done = e.shiftKey ? (normal || HEADING.test(line.text)) && cycleAll(view) : cycle(view, normal);
    if (!done && !normal) return false;
    e.preventDefault(); return true;
  }
  // a new line under a folded heading goes after what is folded
  const f = foldOn(state, line), lines = () => Vim.getRegisterController().getRegister().linewise;
  if (f && ((normal && !vim.visualMode && !vim.inputState?.keyBuffer?.length && !vim.inputState?.operator && (e.key === 'o' || (e.key === 'p' && lines()))) || (!normal && e.key === 'Enter' && state.selection.main.head === line.to))) view.dispatch({ selection: { anchor: f.to } });
  return false;
};

const marks = (state) => Decoration.set(headings(state.doc).map((h) => Decoration.line({ class: 'cm-heading cm-heading' + ((h.level - 1) % 3 + 1) }).range(h.line.from)));
export const folding = [
  codeFolding({ placeholderText: '…' }),
  Prec.highest(EditorView.domEventHandlers({ keydown })),
  StateField.define({ create: marks, update: (v, tr) => (tr.docChanged ? marks(tr.state) : v), provide: (f) => EditorView.decorations.from(f) }),
  Prec.highest(EditorView.theme({
    '.cm-heading, .cm-heading span': { fontWeight: 'bold' }, '.cm-heading1, .cm-heading1 span': { color: '#e2b866' }, '.cm-heading2, .cm-heading2 span': { color: '#7fc8f8' }, '.cm-heading3, .cm-heading3 span': { color: '#b5d99c' },
    '.cm-foldPlaceholder, .cm-heading .cm-foldPlaceholder': { background: 'transparent', border: 'none', color: 'inherit', padding: '0 .4em' },
  })),
];
