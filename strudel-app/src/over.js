// SPDX-License-Identifier: AGPL-3.0-or-later
// over.js: deg( ) counted in the chords instead of in a scale.   deg("1 3 5 7").over('Dm7 | G7 | C^7 | A7')
//   1 is the root of the chord that sounds, 3 5 7 its 3rd, 5th and 7th as they are in it, 2 4 6 the notes of its scale between them; 9 11 13 an octave up
//   b9 #11: a half step from the note the chord has, as deg( ) does with a scale      -7: note 7 in the octave below the root
//   in a sus chord, which has no 3rd, 3 is the note it has instead: the 4th or the 2nd
//   .over(b)      the chords of a band: const b = band('...'), with its sections, intro and stops      .over(tune)      of a tune in ABC
//   .over('Dm7 | G7', { from: 'e1' })      every chord's 1 is the first one from that note up; c4 unless you say
// The notes come out spelled (Gb, not F#) as notes of the chord's own letters. Where there is no chord (N.C.) there is no note.
import { isPattern, noteToMidi, Pattern } from '@strudel/core';
import { chordsOf } from './band.js';

const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }, LETTERS = 'CDEFGAB', ROOTS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'], mod = (a, b) => ((a % b) + b) % b;
// the seven notes of a chord, in half steps from its root: its own 3rd, 5th and 7th, and its scale for the rest
export function stepsOf(chord) {
  const third = chord.third ?? { 2: 2, 4: 5 }[chord.sus] ?? 4, fifth = chord.fifth ?? 7, first = (list, not, or) => list.find((x) => chord.scale.includes(x) && !not.includes(x)) ?? or;
  const seventh = chord.seventh ?? first([11, 10], [], 10); return [0, first([2, 1, 3], [third], 2), third, first([5, 6], [fifth], 5), fifth, chord.sixth ?? first([9, 8], [fifth, seventh], 9), seventh];
}
export function noteOver(chord, n, alter = 0, from = 60) { // n counts from 0, as deg( ) keeps it
  const step = mod(n, 7), m = /^([A-G])([b#♭♯]*)/.exec(chord.sym || ''), pc = (w) => mod(PC[w[0]] + [...w.slice(1)].reduce((a, c) => a + (c === '#' || c === '♯' ? 1 : -1), 0), 12);
  const root = m && pc(m[0]) === chord.root ? m[0] : ROOTS[chord.root], low = from + mod(chord.root - from, 12), midi = low + stepsOf(chord)[step] + 12 * Math.floor(n / 7) + alter, name = step === 2 && chord.third == null && chord.sus ? chord.sus - 1 : step, letter = LETTERS[(LETTERS.indexOf(root[0]) + name) % 7];
  const by = mod(midi - PC[letter] + 6, 12) - 6, octave = Math.round((midi - by - PC[letter]) / 12) - 1; return letter + (by < 0 ? 'b' : '#').repeat(Math.abs(by)) + octave;
}
Pattern.prototype.over = function (chords, { from = 'c4' } = {}) {
  const at = chordsOf(chords), low = isPattern(from) ? from.firstCycleValues[0] : from, base = typeof low === 'number' ? low : noteToMidi(String(low));
  const has = this.queryArc(0, 16).map((h) => h.value); if (has.length && !has.some((v) => typeof v?.n === 'number')) throw new Error('over( ) counts in the chords, so it needs numbers before it: deg("1 3 5 7").over(\'Dm7 | G7\')');
  return this.withHaps((haps) => haps.flatMap((h) => {
    if (typeof h.value?.n !== 'number') return []; const t = h.whole?.begin ?? h.part.begin, chord = at(t.valueOf()); if (!chord) return [];
    return [h.withValue(({ n, degLow, degAlter, ...v }) => ({ ...v, note: noteOver(chord, Math.round(n), degAlter || 0, base) }))];
  }));
};
