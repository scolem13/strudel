// SPDX-License-Identifier: AGPL-3.0-or-later
// surround.js: s puts signs around things, in the vim keys (vim.js). After Tim Pope's vim-surround, with s where that has ys.
//   s{motion}{sign}   siw" a word in quotes, sa") the string in brackets, s$]      ss{sign} the line, without its indent      visual: {selection}s{sign}, S too
//   ds{sign}          takes the pair around the cursor away      cs{old}{new} changes it      ys… is the same as s…
//   Signs: ) ] } > close tight, ( [ { < with a space inside; b r B a are ) ] } >; quotes and any other punctuation go on both sides as they are
//   f is a function: saWf fast Enter -> fast(…)      dsf takes the call off and keeps what is in it, csf gives it another name
//   Several whole lines go between signs on lines of their own, indented. . repeats, u undoes in one step, Esc gives up. What s did in vim is cl.
// How it works: an operator ends before its sign is known, so it leaves a mark in vim's key buffer. The next key then completes the "command" MARK + character.
// That way vim itself keeps the keys (macros, Esc). The sign is kept on the command's own arguments, where  .  finds it.
import { Vim } from '@replit/codemirror-vim';

const SIGN = '\u0001', NAME = '\u0002', OPEN = { '(': ')', '[': ']', '{': '}', '<': '>' }, CLOSE = Object.fromEntries(Object.entries(OPEN).map(([a, b]) => [b, a])), ALIAS = { b: ')', r: ']', B: '}', a: '>' };
// the two ends of a sign -> [before, after] or null when it is not one
export function ends(c) { c = ALIAS[c] || c; if (OPEN[c]) return [c + ' ', ' ' + OPEN[c]]; if (CLOSE[c]) return [CLOSE[c], c]; return c && c.length === 1 && !/[\p{L}\p{N}\s]/u.test(c) ? [c, c] : null; }
// the pair around a place -> { a, b: where the two signs begin, name: where the name of a call begins } or null
export function pairAt(text, at, c) {
  c = ALIAS[c] || c; const open = OPEN[c] ? c : CLOSE[c];
  if (open || c === 'f') {
    const o = open || '(', e = OPEN[o], closes = (i) => text[i] === e && !(e === '>' && text[i - 1] === '='); let first = at; // the > of => closes nothing
    if (c === 'f') { const m = /^[\w$]*\s*\(/.exec(text.slice(at)); if (m && /[\w$]/.test(text[at])) first = at + m[0].length - 1; } // on the name
    for (let i = first, depth = 0; i >= 0; i--) {
      if (closes(i) && i !== first) depth++; else if (text[i] === o && depth-- === 0) {
        const name = c === 'f' ? i - /[\w$]*$/.exec(text.slice(Math.max(0, i - 80), i))[0].length : i; if (c === 'f' && name === i) { depth = 0; continue; } // ( ) without a name is not a call
        for (let k = i + 1, d = 0; k < text.length; k++) if (text[k] === o) d++; else if (closes(k) && d-- === 0) return k >= at ? { a: i, b: k, name } : null; return null;
      }
    } return null;
  }
  if (!ends(c)) return null; const from = text.lastIndexOf('\n', at - 1) + 1, to = (text.indexOf('\n', at) + 1 || text.length + 1) - 1, all = []; for (let i = from; i < to; i++) if (text[i] === '\\') i++; else if (text[i] === c) all.push(i);
  for (let i = 0; i + 1 < all.length; i += 2) if (all[i + 1] >= at) return { a: all[i], b: all[i + 1] }; return null; // around the cursor, or the next pair in the line, as di" does
}
// what to change -> [{ from, to, insert }]
export function wrap(text, { from, to, lines }, [before, after]) {
  let a = from, b = to; while (b > a && /\s/.test(text[b - 1])) b--; while ((lines || a === text.lastIndexOf('\n', a - 1) + 1) && a < b && /\s/.test(text[a])) a++; if (a === b) return null;
  if (!lines || !text.slice(a, b).includes('\n')) return [{ from: a, to: a, insert: before }, { from: b, to: b, insert: after }];
  const start = text.lastIndexOf('\n', a - 1) + 1, pad = text.slice(start, a), body = text.slice(start, b).split('\n').map((l) => (l.trim() ? '  ' + l : l)).join('\n'); return [{ from: start, to: b, insert: `${pad}${before.trimEnd()}\n${body}\n${pad}${after.trimStart()}` }];
}
export function unwrap(text, p, c, put) { // put: [before, after] in place of the old ones, or null
  c = ALIAS[c] || c; let a = p.a + 1, b = p.b; if (OPEN[c]) { while (a < b && /[ \t]/.test(text[a])) a++; while (b > a && /[ \t]/.test(text[b - 1])) b--; } // ds( takes the spaces too
  return [{ from: p.name ?? p.a, to: a, insert: put?.[0] ?? '' }, { from: b, to: p.b + 1, insert: put?.[1] ?? '' }];
}

let wait = null; // what the next key is for: { run(ends, sign), keep: where . finds the sign, name }
export function surround({ say }) {
  const textOf = (cm) => cm.cm6.state.doc.toString(), there = (cm) => cm.indexFromPos(cm.getCursor('head'));
  const edit = (cm, changes) => { cm.cm6.dispatch({ changes, selection: { anchor: changes[0].from + (/^\s*/.exec(changes[0].insert)[0].length) }, scrollIntoView: true, userEvent: 'surround' }); return true; };
  const ask = (cm, keep, run, sign = SIGN) => { wait = { keep, run, name: '' }; cm.state.vim.inputState.keyBuffer = [sign]; };
  const give = (cm, w, pair) => { w.keep.sign = pair; w.run(pair); };
  const over = (cm, spots) => (pair) => { const text = textOf(cm), all = spots.map((s) => wrap(text, s, pair)).filter(Boolean).flat(); if (all.length) edit(cm, all); };

  Vim.defineOperator('surround', (cm, args, ranges, anchor) => {
    const at = (p) => cm.indexFromPos(p), spots = ranges.map((r) => { const [from, to] = [at(r.anchor), at(r.head)].sort((x, y) => x - y); return { from, to, lines: !!args.linewise }; }), back = ranges.length > 1 || cm.state.vim.visualMode ? cm.posFromIndex(Math.min(...spots.map((s) => s.from))) : anchor;
    if (args.sign) { over(cm, spots)(args.sign); return cm.getCursor(); } ask(cm, args, over(cm, spots)); return back;
  });
  // s and a letter after another operator: ds) cs"' ss" and ys
  Vim.defineMotion('surroundPair', (cm, head, args, vim, input) => {
    const c = args.selectedCharacter, text = textOf(cm), i = cm.indexFromPos(head);
    if (input.operator === 'yank') { Vim.handleKey(cm, 's', 'mapping'); Vim.handleKey(cm, c, 'mapping'); return null; }
    if (input.operator === 'surround') {
      const from = text.lastIndexOf('\n', i - 1) + 1, to = (text.indexOf('\n', i) + 1 || text.length + 1) - 1, run = over(cm, [{ from, to, lines: true }]); if (args.sign) run(args.sign); else if (c === 'f') ask(cm, args, run, NAME); else { const e = ends(c); if (e) run(e); else say(`"${c}" is not a sign to put around something.`); } return null;
    }
    if (input.operator !== 'delete' && input.operator !== 'change') return null;
    const p = pairAt(text, i, c), shown = c === 'f' ? 'call' : ends(c)?.join('').replace(/\s/g, ''); if (!p) { say(shown ? `There is no ${shown} around the cursor.` : `"${c}" is not a sign.`); return null; }
    if (input.operator === 'delete') { if (c === 'f' && text[p.name - 1] === '.') say(`.${text.slice(p.name, p.a)}( ) belongs to what is before it, so it cannot be taken off alone.`); else edit(cm, unwrap(text, p, c)); return null; }
    const run = (pair) => { const now = textOf(cm); edit(cm, c === 'f' ? [{ from: p.name, to: p.a, insert: pair[0].slice(0, -1) }] : unwrap(now, p, c, pair)); }; if (args.sign) run(args.sign); else ask(cm, args, run, c === 'f' ? NAME : SIGN); return null;
  });
  Vim.defineAction('surroundSign', (cm, { selectedCharacter: c }) => { const w = wait; wait = null; if (!w) return; if (c === 'f') return ask(cm, w.keep, w.run, NAME); const e = ends(c); if (!e) return say(`"${c}" is not a sign to put around something.`); give(cm, w, e); });
  const done = (cm) => { const w = wait; wait = null; if (w?.name) give(cm, w, [w.name + '(', ')']); };
  Vim.defineAction('surroundName', (cm, { selectedCharacter: c }) => { const w = wait; if (!w) return; if (c === '(') return done(cm); if (/^[\w$.]$/.test(c)) w.name += c; cm.state.vim.inputState.keyBuffer = [NAME]; });
  Vim.defineAction('surroundRub', (cm) => { if (!wait) return; wait.name = wait.name.slice(0, -1); cm.state.vim.inputState.keyBuffer = [NAME]; }); Vim.defineAction('surroundDone', done);
  for (const context of ['normal', 'visual']) Vim.mapCommand('s', 'operator', 'surround', {}, { context }); Vim.mapCommand('S', 'operator', 'surround', {}, { context: 'visual' });
  Vim.mapCommand('s<character>', 'motion', 'surroundPair', {}, { context: 'operatorPending' });
  Vim.mapCommand(SIGN + '<character>', 'action', 'surroundSign', {}, {}); Vim.mapCommand(NAME + '<character>', 'action', 'surroundName', {}, {}); Vim.mapCommand(NAME + '<BS>', 'action', 'surroundRub', {}, {}); Vim.mapCommand(NAME + '<CR>', 'action', 'surroundDone', {}, {});
}
// for the word beside the vim switch: what is being waited for
export const asking = (vim) => { const k = vim?.inputState.keyBuffer?.[0]; return k === SIGN ? 'AROUND: which sign?' : k === NAME ? `AROUND: ${wait?.name || ''}( ) Enter` : ''; };
