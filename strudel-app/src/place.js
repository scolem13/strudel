// SPDX-License-Identifier: AGPL-3.0-or-later
// place.js: where something from the Explore panel goes in the code, wherever the cursor happens to be. No editor and no sound in here: tests/place.test.mjs
//   place(code, cursor, text, at) -> { from, to, insert, cursor } or { say }: why it cannot go in
//   at: 'chain'  .lpf(500)      after the notes or the layer the cursor is in, never inside its quotation marks
//       'number' .add(n(2))     as 'chain', but before .scale( )
//       'word'   [hh hh]        inside quotation marks
//       'sound'  piano          inside quotation marks, else as .s("piano") on the layer; what it is without a layer: text of { layer }
//       'layer'  drums: s("bd") a paragraph of its own; a name that is taken gets a number
//       'option' bass: 'two'    in the options of the band() of this layer
const spaces = /\s/;
function scan(code, to) { // the open brackets and the open quotation mark at a place
  const open = []; let quote = null;
  for (let i = 0; i < to; i++) { const c = code[i]; if (quote) { if (c === '\\') i++; else if (c === quote) quote = null; } else if (c === '/' && code[i + 1] === '/') { const n = code.indexOf('\n', i); if (n < 0 || n >= to) return { open, quote, comment: true }; i = n; } else if ('"\'`'.includes(c)) quote = c; else if ('([{'.includes(c)) open.push(i); else if (')]}'.includes(c)) open.pop(); }
  return { open, quote };
}
function past(code, i) { // i is at an opening bracket: the place after its partner
  let depth = 0, quote = null; for (; i < code.length; i++) { const c = code[i]; if (quote) { if (c === '\\') i++; else if (c === quote) quote = null; } else if ('"\'`'.includes(c)) quote = c; else if ('([{'.includes(c)) depth++; else if (')]}'.includes(c) && !--depth) return i + 1; } return code.length;
}
function chainEnd(code, i) { for (;;) { const m = /^\s*\.\s*\w+/.exec(code.slice(i)); if (!m || /\n\s*\n/.test(m[0])) return i; i += m[0].length; if (code[i] === '(') i = past(code, i); } }
export function paragraph(code, at) { let a = code.lastIndexOf('\n\n', Math.max(0, at - 1)); a = a < 0 ? 0 : a + 2; let b = code.indexOf('\n\n', at); return [a, b < 0 ? code.length : b]; }
const TUNE = /\b(s|n|deg|note|sound|band|stack|seq|cat|arrange|groove|freq|chord|abc)\s*[(`]|^\s*["']/;

export function place(code, cursor, text, at, layer) {
  const { open, quote, comment } = scan(code, cursor), [a, b] = paragraph(code, cursor), here = code.slice(a, b);
  if (at === 'word' || (at === 'sound' && quote && quote !== '`')) {
    if (!quote) return { say: `${text} goes inside quotation marks. Put the cursor between the " " of a layer first.` };
    const before = code[cursor - 1], after = code[cursor], insert = (/[\s"'[<({,]/.test(before) || /^[*!@:]/.test(text) ? '' : ' ') + text + (/[\s"'\]>)},*]/.test(after) ? '' : ' '); return { from: cursor, to: cursor, insert, cursor: cursor + insert.length };
  }
  if (at === 'option') {
    const m = /band\s*\(/.exec(here); if (!m) return place(code, cursor, layer, 'layer');
    const start = a + m.index + m[0].length - 1, end = past(code, start), call = code.slice(start, end), key = text.split(':')[0], brace = call.lastIndexOf('{'), had = new RegExp(`\\b${key}\\s*:\\s*('[^']*'|"[^"]*"|[\\w.]+)`).exec(call);
    if (had && brace >= 0 && had.index > brace) return { from: start + had.index, to: start + had.index + had[0].length, insert: text, cursor: start + had.index + text.length };
    const from = brace < 0 ? end - 1 : start + brace + 1, insert = brace < 0 ? `, { ${text} }` : /^\s*\}/.test(call.slice(brace + 1)) ? ` ${text} ` : ` ${text},`; return { from, to: from, insert, cursor: from + insert.length };
  }
  if (at === 'layer') {
    let t = text, name = /^([a-zA-Z]\w*):/.exec(t)?.[1]; if (name) { const taken = new Set([...code.matchAll(/^_?([a-zA-Z]\w*)\s*:/gm)].map((m) => m[1])); let k = name, n = 2; while (taken.has(k)) k = name + n++; t = t.replace(name, k); }
    const from = code.slice(0, b).trimEnd().length, insert = (from ? '\n\n' : '') + t + (code.slice(from).trim() ? '' : '\n'), to = code.slice(from).trim() ? from : code.length, lone = from && !/^_?[$\w]+\s*:/m.test(code.replace(/^\s*(const|let|var)\b.*$/gm, '')) && TUNE.test(code.replace(/\/\/.*$/gm, ''));
    return { from, to, insert, cursor: from + insert.trimEnd().length, ...(lone ? { note: 'Give your first line a name too, such as tune: in front of it. When one layer has a name, only the layers with names are heard.' } : {}) };
  }
  if (at === 'number') { const k = here.search(/\s*\.\s*scale\s*\(/); if (k >= 0) return { from: a + k, to: a + k, insert: text, cursor: a + k + text.length }; } // it changes the numbers, so it goes before they become notes
  // 'chain', and a sound outside quotation marks
  if (!comment && !TUNE.test(here.replace(/\/\/.*$/gm, ''))) { const only = [...code.matchAll(/(?:^|\n\n+)((?:(?!\n\n)[\s\S])+)/g)].filter((m) => TUNE.test(m[1].replace(/\/\/.*$/gm, ''))); if (only.length === 1) return place(code, only[0].index + only[0][0].length, text, at, layer); } // there is only one layer it can mean
  const add = at === 'sound' ? `.s("${text}")` : text; if (comment || !TUNE.test(here)) return at === 'sound' ? place(code, cursor, layer, 'layer') : { say: `${text} changes a layer. Put the cursor in the layer you want to change first.` };
  let i = cursor; if (quote) { while (i < code.length && code[i] !== quote) i += code[i] === '\\' ? 2 : 1; i++; }
  if (open.length) i = past(code, open.at(-1)); else if (!quote) { // on the layer itself: to the end of what it says
    const start = a + (/^(\s*(\/\/[^\n]*\n|setcpm\([^\n]*\n|(const|let)\s[^\n]*\n))*\s*/.exec(here)[0].length); i = Math.max(i, start); let depth = scan(code, i).open.length; for (let q = null; i < b; i++) { const c = code[i]; if (q) { if (c === q) q = null; } else if ('"\'`'.includes(c)) q = c; else if ('([{'.includes(c)) depth++; else if (')]}'.includes(c)) depth--; else if (c === '/' && code[i + 1] === '/') break; else if (c === '\n' && !depth && !/^\s*\./.test(code.slice(i + 1))) break; } while (i > start && spaces.test(code[i - 1])) i--;
  }
  i = chainEnd(code, i); if (code[i - 1] === ';') i--; return { from: i, to: i, insert: add, cursor: i + add.length };
}
