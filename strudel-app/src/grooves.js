// SPDX-License-Identifier: AGPL-3.0-or-later
// grooves.js: patterns sent in by the page around the app, used by name: groove("demo-a").
// They live in this variable only: never put in the code, the link, storage or a file.
//   { name, beats, beatsPerCycle?, open?, show?, events: [{ sound, part?, note?, start, length, vel? }] }     times in beats, note = MIDI number
//   part: what the event belongs to, for groove("demo-a", "bass"); left out, kick, snare and hat are "drums" and the rest go by their sound
//   open: true lets a reader turn the groove into code (Unpack), and so into a link. show: false keeps its notes off the screen too.
import { Pattern, pure, reify, silence, stack } from '@strudel/core';

const grooves = new Map();
export const grooveNames = () => [...grooves.keys()];
export const grooveInfo = (name) => grooves.get(name);
const DRUMS = ['kick', 'snare', 'hat'];

const num = (x, lo, hi, what) => { if (typeof x !== 'number' || !(x >= lo && x <= hi)) throw new Error(`Groove: ${what} should be a number from ${lo} to ${hi}`); return x; };

export function addGroove(g) {
  if (typeof g?.name !== 'string' || !/^(?=.{1,40}$)[a-z][a-z0-9_]*(-[a-z0-9_]+)*$/i.test(g.name)) throw new Error('Groove: the name should be letters, numbers, _ and -');
  const beats = num(g.beats, 1, 256, 'beats'), per = num(g.beatsPerCycle ?? 4, 1, 32, 'beatsPerCycle');
  if (!Array.isArray(g.events) || g.events.length > 4000) throw new Error('Groove: events should be a list of at most 4000');
  const made = [], list = [];
  g.events.forEach((e) => {
    if (typeof e?.sound !== 'string' || !/^[a-z][a-z0-9_]{0,40}$/i.test(e.sound)) throw new Error('Groove: an event has no proper sound name');
    const start = num(e.start, 0, beats, 'start'), end = Math.min(beats, start + num(e.length, 0.01, beats, 'length'));
    const part = e.part ?? (DRUMS.includes(e.sound) ? 'drums' : e.sound);
    if (typeof part !== 'string' || !/^[a-z][a-z0-9_]{0,40}$/i.test(part)) throw new Error('Groove: a part\'s name should be letters, numbers and _');
    const value = { s: e.sound, velocity: num(e.vel ?? 0.7, 0, 1, 'vel'), groove: g.name, part };
    if (e.note != null) value.note = num(e.note, 0, 127, 'note');
    made.push({ part, pat: pure(value).compress(start / beats, end / beats) });
    list.push({ part, sound: e.sound, note: value.note, vel: value.velocity, start: start / per, end: end / per });
  });
  const parts = {}, names = [...new Set(made.map((m) => m.part))];
  for (const n of names) parts[n] = stack(...made.filter((m) => m.part === n).map((m) => m.pat)).slow(beats / per);
  grooves.set(g.name, { parts, names, all: stack(...Object.values(parts)), bars: beats / per, open: g.open === true, show: g.show !== false, events: list });
}

// looks the groove up each time it is asked for notes, so a new version from the page is heard without pressing Play again
const live = (name, part) => new Pattern((state) => { const g = grooves.get(name); return ((part == null ? g?.all : g?.parts[part]) ?? silence).query(state); });

// groove("demo-a") or groove("demo-a", "drums"); both may be patterns: groove("<demo-a demo-b>", "drums")
export function groove(name, part) {
  const names = reify(name);
  for (const h of names.firstCycle(true)) if (!grooves.has(h.value)) {
    throw new Error(`There is no groove called "${h.value}" here. Grooves come from the page this app is shown in${grooves.size ? ': ' + grooveNames().join(', ') : ', and none has been sent'}.`);
  }
  if (part === undefined) return names.fmap((n) => live(n)).innerJoin();
  const parts = reify(part);
  for (const h of names.firstCycle(true)) { const g = grooves.get(h.value);
    for (const p of parts.firstCycle(true)) if (!g.parts[p.value]) throw new Error(`The groove "${h.value}" has no part called "${p.value}". Parts: ${g.names.join(', ')}`); }
  return names.fmap((n) => parts.fmap((p) => live(n, p)).innerJoin()).innerJoin();
}
