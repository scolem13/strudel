// SPDX-License-Identifier: AGPL-3.0-or-later
// abc.js: ABC notation as a Strudel pattern. One bar is one cycle; a pickup sits at the end of the first cycle; the tune repeats.
//   const tune = abc`K:G
//     "G"G2 BG d2 BG | "D7"A2 FA D4 |`
//   tune.s("piano")                          the melody (all voices together)      tune.voice(2)  one voice
//   tune.chords().voicing().s("piano")       its chord symbols, as chords           tune.chords().rootNotes(2).s("sawtooth")  their roots
//   setcpm(tune.cpm)                         the tempo in its Q: line (100 quarter notes a minute without one)
// Headers are optional: without them it is 4/4, eighth notes, C. abcjs reads the music: repeats, endings, ties, tuplets, grace notes, keys.
import { Fraction, Hap, Pattern, TimeSpan } from '@strudel/core';
import { registerLanguage } from '@strudel/transpiler';
import { voicingRegistry } from '@strudel/tonal';

const FIELD = /^[A-Za-z]:(?![|:\]])/, GRID = 6720; // 64ths, also in 3, 5 and 7: abcjs gives thirds as .083333
const exact = (x) => Math.round(x * GRID) / GRID;

// the text abcjs gets, and for each of its letters the place in the source (-1: added here)
function prepare(source) {
  let text = '', at = 0; const map = [], add = (s, from) => { for (let i = 0; i < s.length; i++) map.push(from < 0 ? -1 : from + i); text += s; };
  const lines = source.split('\n').map((line) => { const lead = line.length - line.trimStart().length, l = { from: at + lead, text: line.trim() }; at += line.length + 1; return l; });
  // a tune with an X: line ends at the first empty line, as in a tune book; the app decides on chords and sounds, so settings for playing are left out
  if (lines.some((l) => l.text.startsWith('X:'))) { const m = lines.findIndex((l) => /^K:/.test(l.text)), e = lines.findIndex((l, i) => i > m && m >= 0 && !l.text); if (e > 0) lines.length = e; }
  for (let i = lines.length - 1; i >= 0; i--) if (!lines[i].text || (lines[i].text[0] === '%' && !/^%%(score|staves)/.test(lines[i].text))) lines.splice(i, 1);
  const n = lines.findIndex((l) => !FIELD.test(l.text) && !l.text.startsWith('%')), head = lines.slice(0, n < 0 ? lines.length : n), has = (f) => head.some((l) => l.text.startsWith(f + ':'));
  if (!has('X')) add('X:1\n', -1); if (!has('M')) add('M:4/4\n', -1); if (!has('L') && !has('M')) add('L:1/8\n', -1);
  const put = (l) => { add(FIELD.test(l.text) || l.text[0] === '%' ? l.text : l.text.replace(/"[^"]*"|\$/g, (m) => (m === '$' ? ' ' : m)), l.from); add('\n', -1); }; // $: where a line of the score ends
  head.forEach(put); if (!has('K')) add('K:C\n', -1); (n < 0 ? [] : lines.slice(n)).forEach(put);
  return { text, map };
}
// letters of equal number, with every rest a note, no ties and no grace notes: abcjs then says when each written thing starts, repeats included
function everyStart(text) {
  return text.split('\n').map((line) => (FIELD.test(line) || line.startsWith('%') ? line
    : line.replace(/"[^"]*"|![^!]*!|\[[A-Za-z]:[^\]]*\]|%.*$|\{[^}]*\}|[zx-]/g, (m) => (m[0] === '{' ? ' '.repeat(m.length) : m === '-' ? ' ' : m === 'z' || m === 'x' ? 'C' : m)))).join('\n');
}

// "Gmaj7" as Strudel's chord lists spell it: "G^7". What they do not have loses its last extension until they do.
export function chordName(name) {
  const m = /^\(?([A-G])([b#♭♯]?)(.*?)(?:\/([A-G][b#♭♯]?))?\)?$/.exec(name.trim().replace(/6\/9/, '69')); if (!m) return null;
  const plain = (s) => (s || '').replace('♭', 'b').replace('♯', '#'), list = voicingRegistry.ireal.dictionary;
  let q = plain(m[3].replace(/♭/g, 'b').replace(/♯/g, '#')).replace(/[()\s,]/g, '');
  q = q.replace(/maj|Maj|ma(?!d)|Δ|M/g, '^').replace(/^(min|mi|m)/, '-').replace(/^\^(?=$)/, '').replace(/^dim|^°/, 'o').replace(/^ø/, 'h').replace(/^h$/, 'h7').replace(/^Δ/, '^')
    .replace(/^(aug|\+)(7|9)$/, '$2#5').replace(/^(7|9)(\+|aug)$/, '$1#5').replace(/^aug$/, '+').replace('sus4', 'sus').replace(/^sus2$/, '2').replace(/^7susb9$/, '7b9sus').replace(/^7#5([#b]9)$/, '7$1#5')
    .replace(/^\^(7|9)b5$/, '^$1#11').replace(/^7add13$/, '13').replace(/^-7add11$/, '-11').replace(/^\^$/, '');
  for (let x = q; ; x = x.replace(/(add|sus|[b#^]?\d+|[^\d])$/, '')) { if (x in list) { q = x; break; } if (!x) { q = q[0] === '-' ? '-' : ''; break; } }
  return m[1] + plain(m[2]) + q + (m[4] ? '/' + plain(m[4]) : '');
}

// -> { period, cpm, voices: [[{ note, start, len, from, to }]], chords: [{ chord, start, len, from, to }] }   times in bars; from, to: the bar it is in, in the source
export function readAbc(source) {
  const { text, map } = prepare(source), parse = (t) => globalThis.ABCJS.parseOnly(t)[0], tune = parse(text), marks = parse(everyStart(text));
  const wrong = tune.warnings?.find((w) => !/directive|decoration/i.test(w)); // %%id and other settings for a page are passed over
  if (wrong) throw new Error('abc: ' + wrong.replace(/<[^>]*>/g, '').replace(/^Music Line:\d+:\d+:\s*/, ''));
  const { num, den } = tune.getMeterFraction(), bar = num / den, sound = (t) => t.setUpAudio({ chordsOff: true }).tracks.map((l) => l.filter((e) => e.cmd === 'note'));
  // the written bars of each voice: their place in the text, the chord symbols in them
  const bars = [], names = new Map();
  for (const line of marks.lines) (line.staff || []).forEach((st, s) => st.voices.forEach((voice, v) => {
    let from = null, to = 0, edge = 'line'; const close = (end) => { if (from != null) bars.push({ v: s + ':' + v, from, to, before: edge, after: end }); from = null; };
    for (const el of voice) {
      if (el.el_type === 'bar') { close(el.type); edge = el.type; continue; } if (el.el_type !== 'note') continue;
      from ??= el.startChar; to = Math.max(to, el.endChar);
      const c = el.chord?.find((x) => x.position === 'default' && (/^\(?[A-G]/.test(x.name) || /^N\.?C/i.test(x.name))); if (c) names.set(el.startChar, c.name);
    }
    close('line');
  }));
  const place = (c) => { const b = bars.find((x) => c >= x.from && c < x.to); if (!b) return {}; let i = b.from, j = b.to - 1; while ((map[i] < 0 || /\s/.test(text[i])) && i < j) i++; while ((map[j] < 0 || /\s/.test(text[j])) && j > i) j--; return { from: map[i], to: map[j] + 1 }; };
  const starts = sound(marks), pick = exact((tune.getPickupLength() || 0) / bar), shift = pick > 0 && pick < 1 ? 1 - pick : 0;
  check(text, bars, starts, bar, num, den);
  const end = Math.max(0, ...starts.flat().map((e) => e.start + e.duration)), period = Math.max(1, Math.ceil(exact(end / bar) - 1e-6));
  const voices = sound(tune).map((list) => list.map((e, i) => {
    const c = e.startChar ?? list.slice(i).find((x) => x.startChar != null)?.startChar; // a grace note belongs to the note after it
    return { note: e.pitch, start: exact(e.start / bar) + shift, len: exact(e.duration / bar), ...place(c) };
  }).filter((e) => e.len > 0));
  const at = new Map(); for (const e of starts.flat()) if (names.has(e.startChar)) at.set(exact(e.start / bar) + shift, e.startChar);
  const said = [...at].sort((a, b) => a[0] - b[0]), chords = said.map(([start, c], i) => ({ chord: chordName(names.get(c)), start, len: (said[i + 1]?.[0] ?? exact(end / bar) + shift) - start, ...place(c) })).filter((c) => c.chord && c.len > 0);
  const q = tune.metaText?.tempo, quarter = q?.bpm ? q.bpm * (q.duration?.[0] ?? .25) * 4 : 100;
  return { text, pickup: shift > 0, period, meter: `${num}/${den}`, cpm: quarter / (bar * 4), voices, chords };
}

// a bar with too much or too little in it would put everything after it out of time, so it is an error
function check(text, bars, starts, bar, num, den) {
  if (/\[M:|\nM:[\s\S]*\nM:/.test(text)) return; // the meter changes: not checked
  const once = new Map(); for (const e of starts.flat()) if (e.startChar != null && !once.has(e.startChar)) once.set(e.startChar, e.duration);
  const count = {};
  bars.forEach((b, i) => {
    const n = (count[b.v] = (count[b.v] || 0) + 1); let sum = 0; for (const [c, d] of once) if (c >= b.from && c < b.to) sum += d; sum = exact(sum);
    const plain = (x) => /^bar_thin$/.test(x), short = sum < bar - 1e-3 && n > 1 && plain(b.before) && plain(b.after) && bars.some((x, k) => k > i && x.v === b.v);
    if (sum > bar + 1e-3 || (short && sum > 0 && !/Z/.test(text.slice(b.from, b.to)))) throw new Error(`abc: bar ${n} (${text.slice(b.from, b.to).trim()}) has ${+(sum * den).toFixed(2)} beats, not ${num}.`);
  });
}

function toPattern(events, period, offset, value) {
  return new Pattern(({ span }) => {
    const out = [], a = span.begin.valueOf(), b = span.end.valueOf();
    for (let loop = Math.max(0, Math.floor(a / period) - 1); loop * period <= b; loop++) for (const e of events) { // from 0 on: the end of the tune is not heard before its beginning
      const from = loop * period + e.start, to = from + e.len; if (from >= b && !(a === b && from === a)) continue; if (to <= a) continue;
      const whole = new TimeSpan(frac(from), frac(to)), part = whole.intersection(span); if (!part) continue;
      out.push(new Hap(whole, part, value(e), { locations: offset == null || e.from == null ? [] : [{ start: offset + e.from, end: offset + e.to }] }));
    }
    return out;
  });
}
const frac = (x) => Fraction(Math.round(x * GRID * 16)).div(GRID * 16);

// the chords the code has, for a page that wants them (site.js): [{ of: 'band' | 'abc', text, style, transpose }]
export const charts = [];
export const meterRead = { on() {} }; // the meter of the last tune read, for the grid and the notation
export function abc(code, offset) {
  const source = Array.isArray(code) ? (code.raw || code).join('') : String(code), t = readAbc(source);
  const notes = (list) => toPattern(list, t.period, offset, (e) => ({ note: e.note })), all = notes(t.voices.flat());
  all.voice = (n) => { if (!t.voices[n - 1]) throw new Error(`abc: there is no voice ${n}. Voices: ${t.voices.length}`); return notes(t.voices[n - 1]); };
  all.chords = () => { if (!t.chords.length) throw new Error('abc: no chord symbols, such as "G7" before a note'); return toPattern(t.chords, t.period, offset, (e) => ({ chord: e.chord })); };
  if (t.chords.length) charts.push({ of: 'abc', text: source.trim(), transpose: 0 });
  all.tune = { text: t.text, pickup: t.pickup, period: t.period, meter: t.meter }; all.cpm = t.cpm; meterRead.on(t.meter); return all;
}
registerLanguage('abc', { getLocations(code, offset) { // each bar lights as one
  try { const t = readAbc(code), seen = new Map(); for (const e of [...t.voices.flat(), ...t.chords]) if (e.from != null) seen.set(e.from + ':' + e.to, [offset + e.from, offset + e.to]); return [...seen.values()]; } catch { return []; } // the error is shown when abc() itself runs
} });
