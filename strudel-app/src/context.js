// SPDX-License-Identifier: AGPL-3.0-or-later
// context.js: what is at a place in the code, in plain data. No page and no editor here.
//   locate(code, pos) -> { kind, fn, arg, key, first, word, from, to, ... }
//     kind 'comment' | 'label' (drums:) | 'name' (a function's name) | 'string' (in quotation marks) | 'key' (a name in { }) | 'value' (after its colon) | 'call' (elsewhere in brackets) | 'none'
//     fn: the call it is in (for 'name', the name itself); arg: which argument, from 0; key: the name in { } it belongs to; first: the call's first string
//     from, to: the word; in a string also all: { from, to, text }, everything between the quotation marks, and quote
//     path: the names in { } from the call down to here, such as ['mix', 'bass', 'amp'] in band(…, { mix: { bass: { amp: 'tweed' } } }); null where a name could go. list: the last string before it in [ ]
//     outer: the calls around it, from the outside in
// It reads the text itself, not the editor's syntax tree, because half-written code is the usual case.
const ID = /[\w$]/, SPLIT = /[\s[\]<>(){},*!@?|~/:]/; // what ends a word in a string
export function locate(code, pos) {
  const stack = []; let i = 0, str = null, comment = false;
  const top = () => stack.at(-1);
  while (i < pos) {
    const c = code[i];
    if (str) {
      if (c === '\\') { i += 2; continue; }
      if (c === str.quote || (c === '\n' && str.quote !== '`')) { const f = top(); if (f?.open === '(' || f?.open === '[') f.strings[f.arg] ??= code.slice(str.from, i); else if (f?.open === '{' && f.key == null) f.last = code.slice(str.from, i); str = null; }
      i++; continue;
    }
    if (c === '/' && code[i + 1] === '/') { const end = code.indexOf('\n', i); if (end < 0 || end >= pos) { comment = true; break; } i = end; continue; }
    if (c === '/' && code[i + 1] === '*') { const end = code.indexOf('*/', i + 2); if (end < 0 || end + 2 > pos) { comment = true; break; } i = end + 2; continue; }
    if (c === '"' || c === "'" || c === '`') { str = { quote: c, from: i + 1, tag: c === '`' ? /([\w$]+)$/.exec(code.slice(Math.max(0, i - 40), i))?.[1] : null }; i++; continue; }
    if ('([{'.includes(c)) { const before = c === '(' ? /(\.\s*)?([A-Za-z_$][\w$]*)\s*$/.exec(code.slice(Math.max(0, i - 80), i)) : null; stack.push({ open: c, at: i, fn: before?.[2] ?? null, dot: !!before?.[1], arg: 0, strings: [], key: null, last: '' }); }
    else if (')]}'.includes(c)) stack.pop();
    else if (c === ',') { const f = top(); if (f) { f.arg++; f.key = null; f.last = ''; } }
    else if (c === ':') { const f = top(); if (f?.open === '{' && f.key == null) f.key = f.last; }
    else if (ID.test(c)) { const m = /^[\w$]+/.exec(code.slice(i, pos))[0], f = top(); if (f?.open === '{' && f.key == null) f.last = m; i += m.length; continue; }
    i++;
  }
  const inner = stack.findLastIndex((f) => f.open === '(' && f.fn), call = stack[inner] || null, object = call && stack.slice(inner + 1).find((f) => f.open === '{') || null;
  const outer = stack.filter((f) => f.open === '(' && f.fn).map((f) => f.fn), at = { fn: call?.fn ?? null, arg: call?.arg ?? 0, callAt: call?.at ?? null, key: object?.key ?? null, inObject: !!object, first: call?.strings[0] ?? null, outer, path: stack.slice(inner + 1).filter((f) => f.open === '{').map((f) => f.key), list: stack.slice(inner + 1).filter((f) => f.open === '[').at(-1)?.strings.filter(Boolean).at(-1) ?? null };
  if (comment) return { ...at, kind: 'comment', word: '', from: pos, to: pos };
  if (str) {
    let end = pos; while (end < code.length && code[end] !== str.quote && (code[end] !== '\n' || str.quote === '`')) end += code[end] === '\\' ? 2 : 1;
    let from = pos, to = pos; while (from > str.from && !SPLIT.test(code[from - 1])) from--; while (to < end && !SPLIT.test(code[to])) to++;
    return { ...at, kind: 'string', ...(str.tag ? { fn: str.tag, arg: 0, key: null, inObject: false } : {}), quote: str.quote, word: code.slice(from, to), from, to, char: pos < end ? code[pos] : '', all: { from: str.from, to: Math.min(end, code.length), text: code.slice(str.from, end) } };
  }
  let from = pos, to = pos; while (from > 0 && ID.test(code[from - 1])) from--; while (to < code.length && ID.test(code[to])) to++;
  const word = code.slice(from, to), span = { word, from, to }, after = /^\s*/.exec(code.slice(to))[0].length + to, dot = /[\w$)\]"'`]\s*\.$/.test(code.slice(Math.max(0, from - 20), from)) && !/(^|[^\w$])\d+\.$/.test(code.slice(Math.max(0, from - 20), from));
  const own = top()?.open === '{' && call?.fn === 'band' ? top() : object, plain = own && top() === own && own.key == null; // in band( ) lists stand inside lists
  if (plain && !dot) return { ...at, kind: 'key', ...span, colon: code[after] === ':' };
  if (word && !/^\d/.test(word)) {
    if (!stack.length && code[after] === ':' && /(^|\n)[ \t]*$/.test(code.slice(0, from))) return { ...at, kind: 'label', ...span };
    if (!(own && top() === own && !dot && /^(true|false|null)$/.test(word))) return { ...at, kind: 'name', ...span, fn: word, within: at, dot, called: code[after] === '(' ? after : null, tagged: code[to] === '`' };
  }
  if (dot && !word) return { ...at, kind: 'name', ...span, fn: '', within: at, dot, called: null };
  return { ...at, kind: !call ? 'none' : own?.key != null && top() === own ? 'value' : 'call', ...span, dot };
}
