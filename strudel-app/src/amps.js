// SPDX-License-Identifier: AGPL-3.0-or-later
// amps.js: amplifiers for any sound, and the controls of the tonewheel organ. The sound of both is in engines/sounds/sounds.js.
//   note("e2*4").s("sawtooth").amp("tweed", { drive: .7 })      another amp, for any sound; it takes the place of the sound's own
//   b.part('chords').amp({ drive: "<.3 .8>" })                  the knobs of the amp a sound has already
//   s("crunch").amp("none")                                     no amp: the plain string
//   note("[c4,e4,g4]").s("hammond").drawbars("888000000").leslie("<slow fast>").swell(.8).percussion("3rd").keyclick(.3)
// drive is .5 as the amp was made, bass mid and treble are flat at .5. Knobs may be patterns; one left out goes back to where it was made.
// Strudel has an .amp(number), a loudness, and a .leslie(number): with numbers both are still Strudel's.
// The amp itself is put between the notes and the pedals by rig.js.
import { isPattern, Pattern, pure, reify } from '@strudel/core';
import { AMPS, bank } from './sounds.js';

const S = globalThis.BandSounds, norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
// Two amps of our own making, from the engine's stages. Nobody has judged them by ear yet
S.define('ampbass', { family: 'amp', zones: [], chain: [{ name: 'Low cut', hp: 32, soft: true }, { name: 'Input gain', level: 1.6 }, { name: 'First valve', drive: 1, bias: 0.15, range: 6, shape: 'valve' }, { name: 'Lows', lowshelf: 110, gain: 2 }, { name: 'Scoop', peak: 500, gain: -2, q: 0.8 }, { name: 'Growl', peak: 1400, gain: 3, q: 0.9 }, { name: 'Speaker roll-off', lp: 4200, q: 0.6 }, { name: 'Output level', level: 0.55 }] });
S.define('rotary', { family: 'amp', zones: [], chain: [{ name: 'Input gain', level: 1 }, { name: 'Tube drive', drive: 1.5, bias: 0.05 }, { ...S.getAmp('hammond').find((x) => x.leslie != null) }, { name: 'Output level', level: 0.6 }] });
export const AMP = {
  tweed: ['twguitar', 'Tweed', 'A small old amp: warm, and rough when pushed'], blues: ['blguitar', 'Blues', 'On the edge of breaking up'], rock: ['rkguitar', 'Rock', 'British crunch'],
  highgain: ['hgguitar', 'High gain', 'Heavy distortion, for power chords'], clean: ['clguitar', 'Clean', 'Bright, with little distortion'], bass: ['ampbass', 'Bass amp', 'Keeps the lows, with some growl'],
  rhodes: ['rhodes', 'Rhodes amp', 'Warm and bell-like, with a slow tremolo'], wurli: ['wurli', 'Wurlitzer amp', 'Barks in the middle, with a faster tremolo'], rotary: ['rotary', 'Rotary speaker', 'The turning speaker of an organ, for any sound. .leslie("fast") speeds it up'],
  none: ['', 'No amp', 'The plain sound, without its own amp'],
};
for (const [id, [inst, name, about]] of Object.entries(AMP)) AMP[id] = { id, inst, name, about };
const LATE = { twguitar: .0108, blguitar: .0088, rkguitar: .0132, hgguitar: .0132 }; // seconds an amp takes: the engine plays its own guitars that much earlier
export const lateOf = (own, amp) => (LATE[own] || 0) - (LATE[amp] || 0);
// how hard an amp is fed by a sound that is not its own, and how loud that comes out: set by measurement (a piano, a sawtooth and a bass against the amp's own guitar)
export const FEED = { twguitar: [.7, 1.5], blguitar: [.7, 1.8], rkguitar: [.7, 1.7], hgguitar: [.7, 1.9], clguitar: [.8, 1.2], ampbass: [1, 1.2], rhodes: [.5, 1.7], wurli: [.5, 1.8], rotary: [1, 1.4] };
const has = (inst, kind) => (S.getAmp(inst) || []).some((s) => s[kind] != null);
export const KNOBS = [
  { id: 'drive', name: 'How hard the amp is pushed', min: 0, max: 1, def: .5 }, { id: 'bass', name: 'Lows', min: 0, max: 1, def: .5 }, { id: 'mid', name: 'Middle', min: 0, max: 1, def: .5 }, { id: 'treble', name: 'Highs', min: 0, max: 1, def: .5 }, { id: 'level', name: 'Loudness after the amp', min: 0, max: 2, def: 1 },
  { id: 'tremolo', name: 'How deep the tremolo is', min: 0, max: 1, def: null, kind: 'trem' }, { id: 'speed', name: 'Tremolo, times a second', min: .1, max: 14, def: null, kind: 'trem' }, { id: 'chorus', name: "The organ's chorus", min: 0, max: 1, def: null, kind: 'scanner' },
];
export const knobsOf = (inst) => KNOBS.filter((k) => !k.kind || has(inst, k.kind)).map((k) => { if (!k.kind) return k; const s = S.getAmp(inst).find((x) => x[k.kind] != null); return { ...k, def: k.id === 'speed' ? s.trem : k.id === 'tremolo' ? s.depth : s.mix * 2 }; });
// the amp's stages with its knobs put in: only the numbers that can move without a click
export function chainOf(inst, knobs) {
  const c = S.getAmp(inst), f = 10 ** ((knobs.drive - .5) * 36 / 20), first = c.find((s) => /^(Volume|Gain|Input gain)$/.test(s.name)), out = c.find((s) => s.name === 'Output level');
  first.level *= f; out.level *= f ** (f > 1 ? -.35 : -.55); // pushed harder an amp gets rougher more than louder
  for (const s of c) { if (s.trem != null) { s.trem = knobs.speed; s.depth = knobs.tremolo; } if (s.scanner != null) s.mix = knobs.chorus / 2; } return c;
}

// ---- in the code
const pat = (x) => (isPattern(x) ? x : typeof x === 'string' ? pure(x) : reify(x)), now = (x) => x.queryArc(0, 16).map((h) => h.value), number = (v) => typeof v === 'number' || (typeof v === 'string' && v.trim() !== '' && !isNaN(v)), obj = (v) => (v && typeof v === 'object' ? v : { value: v });
const join = (left, x, put) => left.fmap((v) => (w) => put(v, w)).appLeft(x), list = (o) => Object.keys(o).join(', ');
export const ampNamed = (name) => { const n = norm([name].flat().join('')), a = n && (Object.values(AMP).find((x) => norm(x.id) === n || norm(x.name) === n)); if (!a) throw new Error(`There is no amp called "${[name].flat().join(':')}". Amps: ${list(AMP)}`); return a; };
const soundsIn = (p) => [...new Set(now(p).map((v) => v?.s).filter((s) => typeof s === 'string'))];
const own = (s) => AMPS[s];
const loudness = Pattern.prototype.amp, strudelLeslie = Pattern.prototype.leslie;
Pattern.prototype.amp = function (name, knobs) {
  if (arguments.length && !isPattern(name) && name && typeof name === 'object') { knobs = name; name = null; }
  if (!arguments.length || name === undefined) return loudness.call(this);
  let used;
  if (name !== null) { const seen = now(pat(name)); if (seen.every(number)) return loudness.call(this, name); used = seen.map((x) => ampNamed(x).inst); }
  else { const ss = soundsIn(this), bare = ss.find((s) => !own(s)); if (bare && !now(this).some((v) => v?.ampset)) throw new Error(`${bare} has no amp of its own. Choose one: .amp("tweed"). Amps: ${list(AMP)}`); used = [...new Set([...ss.map(own), ...now(this).map((v) => v?.ampset?.inst)].filter(Boolean))]; }
  let out = name === null ? this.fmap((v) => { v = obj(v); return { ...v, ampset: { inst: v.ampset?.inst ?? null, knobs: { ...v.ampset?.knobs } } }; }) : join(this, pat(name), (v, x) => ({ ...obj(v), ampset: { inst: ampNamed(x).inst, knobs: {} } }));
  const can = used.length ? KNOBS.filter((k) => used.some((i) => i && knobsOf(i).some((x) => x.id === k.id))) : KNOBS;
  for (const [id, v] of Object.entries(knobs || {})) {
    const k = can.find((x) => x.id === id); if (!k) throw new Error(KNOBS.some((x) => x.id === id) ? `This amp has no "${id}". It has: ${can.map((x) => x.id).join(', ') || 'no knobs'}` : `An amp has no knob called "${id}". Knobs: ${can.map((x) => x.id).join(', ')}`);
    const read = (x) => { if (!number(x)) throw new Error(`The knob "${id}" takes a number from ${k.min} to ${k.max}, not "${x}"`); return Math.max(k.min, Math.min(k.max, Number(x))); };
    now(pat(v)).forEach(read); out = join(out, pat(v), (w, x) => ({ ...w, ampset: { ...w.ampset, knobs: { ...w.ampset.knobs, [id]: read(x) } } }));
  }
  return out;
};
// which amp a note goes through, and the knobs of it
export function ampOf(v) {
  const mine = own(v.s) || null, set = v.ampset, inst = set && set.inst != null ? set.inst || null : mine || (v.organ?.leslie ? 'rotary' : null); if (!inst) return { mine, inst: null };
  const knobs = {}; for (const k of knobsOf(inst)) knobs[k.id] = set?.knobs[k.id] ?? k.def; return { mine, inst, knobs, fed: mine !== inst };
}

export const testBank = bank;

// ---- the organ
export const DRAWBARS = [['888000000', 'Round: the first three'], ['888800000', 'With the octave'], ['808000000', "Hollow: 16' and 8'"], ['008000000', "The 8' alone"], ['006600000', "Soft: 8' and 4'"], ['800000888', 'Low and whistling'], ['888888888', 'Full organ: all nine out']]; // a list: an object would sort such names by their number
export const BARS = ["16'", "5 1/3'", "8'", "4'", "2 2/3'", "2'", "1 3/5'", "1 1/3'", "1'"];
const bars = (x) => { const s = typeof x === 'number' ? String(x).padStart(9, '0') : String([x].flat().join('')).replace(/\s/g, ''); if (!/^[0-8]{9}$/.test(s)) throw new Error(`drawbars( ) takes nine numbers from 0 (in) to 8 (all the way out), such as "888000000", not "${x}"`); return s; };
const oneOf = (what, all) => (x) => { const n = norm(x), a = all.find((y) => norm(y) === n); if (!a) throw new Error(`${what}( ) takes ${all.join(', ')}, not "${x}"`); return a; }, part = (what) => (x) => { if (!number(x) || x < 0 || x > 1) throw new Error(`${what}( ) goes from 0 to 1, not "${x}"`); return Number(x); };
export const SPEEDS = { slow: 'The speaker turns slowly', fast: 'The speaker turns fast. It takes a moment to get there', stop: 'The speaker stands still', auto: "The band's organist decides; on notes of your own, slow" };
export const PERCUSSION = { '2nd': 'A short ping an octave up', '3rd': 'A short ping an octave and a fifth up', off: 'No ping', '3rd:slow': 'It dies away more slowly', '3rd:loud': 'Louder, and the drawbars a little softer' };
const perc = (x) => { const [h, ...more] = [x].flat().map(norm), ok = ['2nd', '3rd', 'off'].includes(h) && more.every((m) => ['fast', 'slow', 'soft', 'loud'].includes(m)); if (!ok) throw new Error(`percussion( ) takes 2nd, 3rd or off, and after a colon fast, slow, soft or loud: "3rd:slow". Not "${[x].flat().join(':')}"`); return { perc: h !== 'off', percH: h === 'off' ? '3rd' : h, percDec: more.includes('slow') ? 'slow' : 'fast', percVol: more.includes('loud') ? 'normal' : 'soft' }; };
const isOrgan = (s) => own(s) === 'hammond';
function control(name, key, read, old) {
  Pattern.prototype[name] = function (x) {
    if (x === undefined) throw new Error(`${name}( ) needs something in the brackets`);
    const p = pat(x), seen = now(p); if (old && seen.every(number)) return old.call(this, x); seen.forEach(read);
    const ss = soundsIn(this); if (name === 'leslie') { const s = ss.find((y) => own(y) && !isOrgan(y)); if (s && !now(this).some((v) => v?.ampset)) throw new Error(`${s} has an amp of its own. Send it to the turning speaker first: .amp("rotary").leslie("fast")`); }
    else { const s = ss.find((y) => !isOrgan(y)); if (s) throw new Error(`${name}( ) is a control of the organ, and ${s} is not an organ. Use .s("hammond"), or in the band { on: 'hammond' }`); }
    return join(this, p, (v, w) => { v = obj(v); return { ...v, organ: { ...v.organ, [key]: read(w) } }; });
  };
}
control('drawbars', 'bars', bars); control('leslie', 'leslie', oneOf('leslie', Object.keys(SPEEDS)), strudelLeslie); control('swell', 'swell', part('swell')); control('keyclick', 'click', part('keyclick')); control('percussion', 'perc', perc);
