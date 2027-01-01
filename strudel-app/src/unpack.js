// SPDX-License-Identifier: AGPL-3.0-or-later
// unpack.js: an open groove as Strudel code that can be edited, one line for each sound.
//   unpack(groove, part?) -> code, or throws when the timing does not fit an even grid
const NAMES = ['c', 'c#', 'd', 'eb', 'e', 'f', 'f#', 'g', 'ab', 'a', 'bb', 'b'];
const noteName = (m) => Number.isInteger(m) ? NAMES[m % 12] + (Math.floor(m / 12) - 1) : String(m);
const close = (x) => Math.abs(x - Math.round(x)) < 1e-6;
const GRIDS = [1, 2, 4, 6, 8, 12, 16, 24, 32, 48];
const level = (v) => String(Math.round(v * 100) / 100).replace(/^0(?=\.)/, '');

// notes one after another in each voice: a note that overlaps another of a different length goes to the next voice
function voices(events) {
  const chords = [];
  for (const e of [...events].sort((a, b) => a.start - b.start || a.end - b.end)) {
    const same = chords.find((c) => c.start === e.start && c.end === e.end && c.vel === e.vel && e.note != null && !c.notes.includes(e.note));
    if (same) same.notes.push(e.note); else chords.push({ start: e.start, end: e.end, vel: e.vel, notes: [e.note] });
  }
  const out = [];
  for (const c of chords) { const v = out.find((x) => x.at(-1).end <= c.start + 1e-9); if (v) v.push(c); else out.push([c]); }
  return out;
}

// one bar of one voice in mini-notation; text(c) is what stands for a note
function bar(list, b, drums, text) {
  const here = list.filter((c) => c.start >= b - 1e-9 && c.start < b + 1 - 1e-9);
  if (here.some((c) => !drums && c.end > b + 1 + 1e-9)) throw new Error('a note is held over the bar line');
  if (!here.length) return '~';
  const grid = GRIDS.find((n) => here.every((c) => close((c.start - b) * n) && (drums || close((c.end - b) * n))));
  if (!grid) throw new Error('its timing is too uneven for an even grid');
  const cells = []; let at = 0;
  const put = (s, n) => { if (n) cells.push(n === 1 ? s : s + '@' + n); };
  const rest = (n) => { for (let i = 0; i < n; i++) cells.push('~'); };
  for (const c of here) { const s = Math.round((c.start - b) * grid), n = drums ? 1 : Math.round((c.end - c.start) * grid); rest(s - at); put(text(c), n); at = s + n; }
  rest(grid - at);
  if (cells.length > 1 && cells.every((c) => c === cells[0] && c !== '~' && !c.includes('@'))) return cells[0] + '*' + cells.length;
  return cells.length === 1 ? cells[0].replace(/@\d+$/, '') : cells.join(' ');
}

const bars = (list, n, drums, text) => {
  const all = Array.from({ length: n }, (_, b) => bar(list, b, drums, text));
  return all.every((x) => x === all[0]) ? all[0] : '<' + all.map((x) => (/ /.test(x) ? '[' + x + ']' : x)).join(' ') + '>';
};

export function unpack(g, part) {
  if (!Number.isInteger(g.bars)) throw new Error('it does not fill whole bars');
  const lines = [], events = g.events.filter((e) => part == null || e.part === part);
  let named = null; // each part's first line says which part it is
  for (const key of [...new Set(events.map((e) => e.part + ' ' + e.sound))]) {
    const [of, sound] = key.split(' ');
    for (const v of voices(events.filter((e) => e.part === of && e.sound === sound))) {
      const drums = v.every((c) => c.notes[0] == null), vels = [...new Set(v.map((c) => c.vel))];
      const body = bars(v, g.bars, drums, (c) => drums ? sound : c.notes.length > 1 ? '[' + c.notes.map(noteName).join(',') + ']' : noteName(c.notes[0]));
      const vel = vels.length === 1 ? level(vels[0]) : '"' + bars(v, g.bars, drums, (c) => level(c.vel)) + '"';
      const label = of === named ? '' : `/* ${of} */ `; named = of;
      lines.push(label + (drums ? `s("${body}")` : `note("${body}").s("${sound}")`) + `.velocity(${vel})`);
    }
  }
  return lines.length === 1 ? lines[0] : 'stack(\n  ' + lines.join(',\n  ') + '\n)';
}

// every groove("name") and groove("name", "part") in the code, written out; not the ones in comments
// -> { code, copies: [{ call, part, indent, text }] }: what was replaced and by what, in order, so a new groove can take its place
export function unpackIn(code, name, g) {
  const copies = [];
  const out = code.replace(/\bgroove\(\s*(["'`])([\w-]+)\1\s*(?:,\s*(["'`])(\w+)\3\s*)?\)/g, (all, _q, nm, _r, part, at) => {
    const line = code.slice(code.lastIndexOf('\n', at) + 1, at);
    if (nm !== name || line.includes('//')) return all;
    const indent = /^\s*/.exec(line)[0], text = write(g, part, indent);
    copies.push({ call: all, part, indent, text }); return text;
  });
  return { code: out, copies };
}
// groove("from", ...) -> groove("to", ...), in lines that are commented out too: a part switched off for now should follow
const NAMED = /(\bgroove\(\s*)(["'`])([\w-]+)\2(?:(\s*,\s*)(["'`])(\w+)\5)?/g;
export const rename = (code, from, to) => code.replace(NAMED, (all, head, q, nm) => (nm === from ? head + q + to + q + all.slice(head.length + nm.length + 2) : all));
export const usesOf = (code, name) => [...code.matchAll(NAMED)].filter((m) => m[3] === name).map((m) => ({ part: m[6] }));
export const write = (g, part, indent) => unpack(g, part).replace(/\n/g, '\n' + indent);

// the copies in the code changed for texts[i]; null when one of them is no longer there as it was written (somebody edited it)
export function swap(code, copies, texts) {
  let out = '', at = 0;
  for (let i = 0; i < copies.length; i++) {
    const k = code.indexOf(copies[i].text, at); if (k < 0) return null;
    out += code.slice(at, k) + texts[i]; at = k + copies[i].text.length;
  }
  return out + code.slice(at);
}
