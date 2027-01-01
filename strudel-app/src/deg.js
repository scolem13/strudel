// SPDX-License-Identifier: AGPL-3.0-or-later
// deg.js: the notes of a scale counted from 1, as musicians do.   deg("1 3 5 3").scale("A4:minor")   is   n("0 2 4 2").scale("A4:minor")
//   8 is home an octave up (in a scale of seven notes), 13 the 6th above it; no upper limit      b3 #4 #13: a half step down or up from that note of the scale
//   -7 is note 7 of the octave below (the next one down from home), -5 note 5 of it, -1 home an octave down      0 is a mistake, and says so
// Only the numbers change: .add(n(1)) is still one step up and .mul(n(-1)) still upside down around home, both before .scale( ).
// n( ) itself is as in Strudel, so code from elsewhere plays as it should. scale( ) here is Strudel's, told about flats, sharps and notes below home.
// Not exact: .mul(n(-1)) keeps a flat flat, and in a scale without seven notes it misplaces the notes written with a minus.
import { Pattern, register, reify } from '@strudel/core';
import { Scale } from '@tonaljs/tonal';
import * as tonal from '@strudel/tonal';

const WORD = /^([b#]*)(-?)([b#]*)(\d+)([b#]*)$/, SEVEN = 7;
export function readDegree(v) { // -> { n, degLow?, degAlter? } or null
  if (typeof v === 'number' && !Number.isInteger(v)) return v >= 1 ? { n: v - 1 } : null; // from rand.range(1, 8)
  const m = typeof v === 'number' || typeof v === 'string' ? WORD.exec(String(v)) : null; if (!m || !+m[4]) return null;
  const alter = [...(m[1] + m[3] + m[5])].reduce((a, c) => a + (c === '#' ? 1 : -1), 0);
  return { n: +m[4] - 1 - (m[2] ? SEVEN : 0), ...(m[2] ? { degLow: 1 } : {}), ...(alter ? { degAlter: alter } : {}) };
}
const wrong = (v) => (Number(v) === 0 ? 'deg( ) counts from 1, so there is no 0. Home is 1, and the note below it is -7.' : `deg( ) cannot read "${typeof v === 'object' ? JSON.stringify(v) : v}". It takes the numbers of a scale: 1 3 5, b3, #4, or -7 for note 7 in the octave below.`);
export function deg(...args) {
  const pat = reify(args.length > 1 ? args : args[0]);
  for (const h of pat.queryArc(0, 16)) if (!readDegree(h.value)) throw new Error(wrong(h.value)); // now, where the app can say it; later it would only be silent
  return pat.withHaps((haps) => haps.flatMap((h) => { const r = readDegree(h.value); return r ? [h.withValue(() => r)] : []; }));
}
Pattern.prototype.deg = function (...args) { return args.length ? this.set(deg(...args)) : deg(this); }; // s("piano").deg("1 3 5")

// a half step up or down, with the letter kept: b3 in C major is Eb
const SIGNS = { '-2': 'bb', '-1': 'b', 0: '', 1: '#', 2: '##' };
export function alterNote(note, by) {
  if (typeof note === 'number') return note + by; const m = /^([A-Ga-g])([b#]*)(-?\d+)$/.exec(note); if (!m) return note;
  const all = [...m[2]].reduce((a, c) => a + (c === '#' ? 1 : -1), 0) + by; return m[1] + (SIGNS[all] ?? (all < 0 ? 'b' : '#').repeat(Math.abs(all))) + m[3];
}
const sizes = new Map(), sizeOf = (name) => { if (!sizes.has(name)) sizes.set(name, Scale.get(name.replaceAll(':', ' ')).intervals.length || SEVEN); return sizes.get(name); };
const strudelScale = tonal.scale;
export const scale = register('scale', function (name, pat) {
  const full = Array.isArray(name) ? name.flat().join(' ') : String(name);
  const ready = pat.withValue((v) => (v?.degLow && v.n !== undefined ? { ...v, n: v.n + SEVEN - sizeOf(full) } : v));
  return strudelScale(reify([0]).withValue(() => full), ready).withValue((v) => { if (!v || typeof v !== 'object' || !(v.degLow || v.degAlter)) return v; const { degLow, degAlter, ...rest } = v; return degAlter ? { ...rest, note: alterNote(rest.note, degAlter) } : rest; });
}, true, true);
