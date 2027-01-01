// SPDX-License-Identifier: AGPL-3.0-or-later
// band.js: the site's Backing Track band as a pattern. One bar is one cycle.
//   band('Dm7 | G7 | C^7 | A7 Eb7', { style: 'bossa' })      bars between |, a bar's chords in equal parts; . holds a chord, % repeats a bar
//   band(tune, { style: 'swing' })                           the chord symbols of   const tune = abc`...`   with its repeats and sections
//   const b = band('...', { style: 'swing' })
//   b.part('bass').s("sawtooth")                             any other sound; it keeps the feel. Amps for any player, and the organ's drawbars: amps.js
//   stack(b.part('drums'), b.part('chords').pedal("tremolo"), b.part('bass').lpf(400))        each player by itself: bass, chords, chords2, drums, congas
// Options: style, bass, rhythm, drums, congas, voicing (names in the list under Band), on (what the chords are played on), second (a second one),
// bassOn (what the bass is played on: 'bass' or 'ebass'), transpose, seed (another number, another performance), choruses (that many with an ending, then from the top; without it the band goes on and on,
// different each time), swing (.5 to .75), feel, fills ('auto', 'busy', 'none'...), level (0 to 1, how hard they play), variation, rest, meter, loose (0: like a machine).
// The notes are written by the site's own players, chorus by chorus, as its Backing Track page does. Swing and looseness are put on when a note is
// sent off, so the grid and the notation show plain eighths, as a chart would.
import { Fraction, Hap, isPattern, Pattern, TimeSpan, valueToMidi } from '@strudel/core';
import { getAudioContext, registerSound } from '@strudel/webaudio';
import { AMPS, bank, strips } from './sounds.js';
import { meterRead } from './abc.js';

export const SOUNDS = { bass: ['bass', 'ebass'], chords: ['piano', 'epiano', 'rhodes', 'wurli', 'guitar', 'aguitar', 'nguitar', 'clguitar', 'blguitar', 'twguitar', 'rkguitar', 'hgguitar', 'hammond'] };
const LAY = { bass: -.006, comp: .008, comp2: .010, drums: 0, congas: .002 }, JITTER = { bass: .003, comp: .004, comp2: .004, drums: .002, congas: .003 }; // player.js: where each player sits, in seconds
export const PARTS = { bass: 'bass', comp: 'chords', comp2: 'chords2', drums: 'drums', congas: 'congas' };
const RECORDED = ['walkrec', 'comprec']; // lines cut from recordings: their data stays on the site
const fail = (m) => { throw new Error('band: ' + m); }, norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
const words = (x) => (isPattern(x) ? x.firstCycle(true).map((h) => [h.value].flat().join(':')).join(' ') : String(x));

// ---- sounds: band_piano, band_kick, ...
const PIECES = ['kick', 'snare', 'rim', 'hatClosed', 'hatFoot', 'hatOpen', 'ride', 'ride2', 'rideBell', 'crash', 'tomHi', 'tomMid', 'tomLo', 'tom3', 'clap', 'tamb', 'cowbell', 'stacker', 'sticks', 'brushTap', 'brushSwish', 'brushSweep'];
const HANDS = ['congaOpen', 'congaSlap', 'congaMute', 'congaHeel', 'congaToe', 'congaBass', 'tumbaOpen', 'tumbaMute', 'tumbaBass'];
export const hasBand = () => !!(globalThis.BandPlayer && globalThis.BandCatalog); // false only when engines/band is missing
let loading = null; export const loadBand = () => !hasBand() ? Promise.resolve() : (loading ??= bank().load([...SOUNDS.bass, ...SOUNDS.chords, 'kit', 'congas']).catch((e) => { loading = null; throw e; }));
export function registerBand() {
  if (!hasBand()) return;
  const reg = (name, make) => registerSound(name, (t, value, onended) => {
    const node = new GainNode(getAudioContext()), voice = make(value, t, node); if (!voice?.src) return;
    voice.src.addEventListener('ended', onended); return { node, stop: (at) => { try { voice.src.stop(at); } catch { /* already over */ } } };
  }, { type: 'sample' });
  for (const inst of [...SOUNDS.bass, ...SOUNDS.chords]) {
    const amp = !!globalThis.BandSounds.getAmp?.(inst)?.length; if (amp) AMPS['band_' + inst] = inst;
    reg('band_' + inst, (v, t, node) => bank().play(inst, { midi: valueToMidi(v, 60), vel: v.touch ?? .7, dur: v.duration, raw: amp, strip: strips.get(v.orbit), ...(v.palm ? { cutoff: 1100 } : {}) }, t, node));
  }
  for (const [kit, list] of [['kit', PIECES], ['congas', HANDS]]) for (const piece of list) reg('band_' + piece, (v, t, node) => bank().play(kit, { piece, vel: v.touch ?? .7 }, t, node));
}
export const isBand = (s) => typeof s === 'string' && s.startsWith('band_');
// how much later than its place on the page a note sounds, in seconds: swing, where the player sits, a chord rolled from low to high
export function lateness(f, cps) {
  const P = globalThis.BandPlayer, beat = 1 / (cps * f.beats), sw = f.even ? null : f.compound ? { s: 2 / 3, div: 8 } : P.swingAt(f.sw, 60 / beat);
  const swing = sw ? (P.warp(f.pos, sw.s, sw.div) - f.pos) * beat : 0, roll = f.strum ? Math.min(.028, .12 * beat) * (f.strum === 'up' ? .6 : 1) : f.roll; return swing + f.lay + f.nth * roll;
}

// ---- the chords
const PLAIN = /^(\.|%|\/|n\.?c\.?)$/i;
function chart(text, meter) {
  const T = globalThis.TuneChart, H = globalThis.BandHarmony, [n, d] = meter.split('/').map(Number), form = (abc) => H.buildForm(T.parse(abc), 0), head = `X:1\nM:${meter}\nL:1/${d}\nK:C\n`;
  const bars = text.replace(/\n\s*\n/g, '\n').split(/\||\n/).map((b) => b.trim()); while (bars.length && !bars.at(-1)) bars.pop(); while (bars.length && !bars[0]) bars.shift(); if (!bars.length) fail("there are no chords. Write band('Dm7 | G7 | C')");
  let was = null; const out = bars.filter((b, i) => b || bars[i - 1]).map((b, i) => {
    if (!b || b === '%') { if (!was) fail('the first bar has nothing to repeat'); return was; }
    const list = b.split(/\s+/); if (list.length > n) fail(`bar ${i + 1} (${b}) has more than ${n} chords`);
    const each = Fraction(n).div(list.length), z = (k) => { const f = each.mul(k); return `z${f.n}${f.d > 1 ? '/' + f.d : ''}`; };
    for (const c of list) if (!PLAIN.test(c) && !form(`${head}"${c}"z${n}|]`)[0]?.chords.length) fail(`"${c}" in bar ${i + 1} is not a chord I know. Chords look like Dm7, G7b9, C^7, Bbmaj7, F#m7b5 or C/E`);
    let s = '', k = 0; while (k < list.length) { let m = k + 1; while (m < list.length && /^[./%]$/.test(list[m])) m++; s += (/^[./%]$/.test(list[k]) ? (i ? '' : fail('the first bar starts with nothing to hold')) : `"${/^n\.?c\.?$/i.test(list[k]) ? 'N.C.' : list[k]}"`) + z(m - k); k = m; } return (was = s);
  });
  return head + out.join('|') + '|]';
}
const known = { style: 1, bass: 1, bassOn: 1, rhythm: 1, drums: 1, congas: 1, voicing: 1, on: 1, second: 1, transpose: 1, seed: 1, choruses: 1, swing: 1, feel: 1, fills: 1, level: 1, variation: 1, rest: 1, meter: 1, loose: 1, opts: 1 };
function choose(what, list, x) { // by id, by the name on the menu, or the start of it; "walk+two" is a blend
  return words(x).split('+').map((w) => { const n = norm(w), e = n && (list.find((q) => norm(q.id) === n) || list.find((q) => norm(q.label) === n) || list.find((q) => norm(q.label).startsWith(n)) || list.find((q) => norm(q.label).includes(n))); return e ? e.id : fail(`there is no ${what} called "${w}". There are: ${list.map((q) => q.id).join(', ')}`); }).join('+');
}
export const lists = () => { if (!hasBand()) return { style: [], bass: [], rhythm: [], drums: [], congas: [] }; const C = globalThis.BandCatalog, ok = (l) => l.filter((x) => !RECORDED.includes(x.id)); return { style: C.styles, bass: ok(C.bass), rhythm: ok(C.comp), drums: ok(C.drums), congas: ok(C.congas) }; };
const soundList = () => { const S = globalThis.BandSounds, names = new Map([...S.sounds('piano'), ...S.sounds('guitar')].map((x) => [x.id ?? x, x.label ?? x.id ?? x])); return SOUNDS.chords.map((id) => ({ id, label: names.get(id) || id })); };
export const bassSounds = () => [{ id: 'bass', label: 'Double bass' }, { id: 'ebass', label: 'Electric bass' }];
export const chordSounds = () => (hasBand() ? soundList() : []);

function settings(o) { // the page's own settings for these choices
  const C = globalThis.BandCatalog, S = globalThis.BandSounds, L = lists(), number = (k, lo, hi) => { const x = Number(o[k]); if (!Number.isFinite(x) || x < lo || x > hi) fail(`${k} goes from ${lo} to ${hi}, not "${words(o[k])}"`); return x; };
  for (const k of Object.keys(o)) if (!Object.hasOwn(known, k)) fail(`there is no option "${k}". Options: ${Object.keys(known).filter((x) => x !== 'opts').join(', ')}`);
  const style = o.style == null ? 'swing' : choose('style', L.style, o.style), on = o.on == null ? null : choose('sound for the chords', soundList(), o.on), family = on && S.family(on), out = { ...C.styleOpts(style, family || undefined).opts, styleId: style }; if (on) out.compSound = on;
  if (!SOUNDS.chords.includes(out.compSound)) out.compSound = out.comp === 'guitar' ? 'guitar' : 'piano';
  if (o.bass != null) out.bassFeel = choose('bass line', L.bass, o.bass); if (o.rhythm != null) out.compRhythm = choose('rhythm', L.rhythm, o.rhythm); if (o.drums != null) out.groove = choose('drum groove', L.drums, o.drums); if (o.congas != null) out.congas = choose('conga pattern', L.congas, o.congas);
  if (o.bassOn != null) out.bassSound = choose('sound for the bass', bassSounds(), o.bassOn) === 'ebass' ? 'electric' : 'acoustic';
  if (o.voicing != null) out.voicing = choose('voicing', Object.keys(C.voicings[out.comp]).map((id) => ({ id, label: id })), o.voicing); if (o.second != null) out.second = C.secondFor(style, choose('sound', soundList(), o.second));
  if (o.swing != null) out.swingSet = number('swing', .5, .75); if (o.feel != null) out.feel = choose('feel', C.feels, o.feel); if (o.fills != null) out.fills = words(o.fills); if (o.level != null) out.level = number('level', 0, 1); if (o.variation != null) out.variation = number('variation', 0, 1);
  if (o.rest != null) { const back = { chords: 'comp', chords2: 'comp2' }; out.rest = [o.rest].flat().flatMap((x) => words(x).split(/[\s,]+/)).map((x) => { if (!Object.values(PARTS).includes(x)) fail(`nobody is called "${x}". The players: ${Object.values(PARTS).join(', ')}`); return back[x] || x; }); }
  return Object.assign(out, o.opts || {});
}

export const tempoNow = { get: () => .5 }; // cycles a second, from the app
const roll = (a) => () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
export function band(chords, o = {}) {
  if (!hasBand()) fail('the band is not in this copy of the app. Write the chords as notes, such as note("[a3,c4,e4]").s("piano")');
  const tune = chords?.tune; if (!tune && isPattern(chords)) fail("write the chords in single quotes, band('Dm7 | G7 | C'), or give it a tune: const tune = abc`...` and then band(tune)"); if (!tune && typeof chords !== 'string') fail("which chords? band('Dm7 | G7 | C', { style: 'bossa' })");
  if (!o || typeof o !== 'object' || isPattern(o)) fail("write band('Dm7 | G7', { style: 'bossa' })");
  const meter = tune ? tune.meter : o.meter == null ? '4/4' : words(o.meter); if (!/^\d+\/(2|4|8)$/.test(meter)) fail(`"${meter}" is not a meter such as 3/4`); if (tune && o.meter != null) fail('the tune says what the meter is');
  const parsed = globalThis.TuneChart.parse(tune ? tune.text : chart(chords, meter)), opts = settings(o), transpose = o.transpose == null ? 0 : Math.round(Number(o.transpose)), seed = o.seed == null ? 1 : Math.round(Number(o.seed)), choruses = o.choruses == null ? 0 : Math.round(Number(o.choruses)), loose = o.loose == null ? 1 : Number(o.loose);
  if (![transpose, seed, choruses, loose].every(Number.isFinite) || choruses < 0 || choruses > 200) fail('transpose, seed, choruses and loose are numbers');
  const form = globalThis.BandHarmony.buildForm(parsed, transpose), F = form.length; if (!F || !form.some((b) => b.chords.length)) fail(tune ? 'the tune has no chord symbols, such as "G7" before a note' : 'there are no chords'); const beats = form[0].beats;
  if (form.some((b) => b.beats !== beats || (b.unit || 1) !== 1)) fail('the meter changes in this tune, and one bar is one cycle here: not possible yet'); if (!tune) meterRead.on(meter);
  const P = tune ? Math.max(tune.period, F) : F, off = tune?.pickup ? 1 : 0; // a tune with a pickup starts in the second cycle
  const takes = new Map(), take = (cps) => { // the performance at this tempo, to the nearest ten: the players choose differently when it is fast
    const tempo = Math.max(30, Math.min(400, Math.round(cps * 60 * beats / 10) * 10)); if (takes.has(tempo)) return takes.get(tempo);
    const player = globalThis.BandPlayer.create({ parsed, tempo, transpose, opts: { ...opts }, choruses, humanize: 0 }); player.setTake({ seed }); const kept = [], all = (k) => (kept[k] ??= player.chorusBars(k, true)); takes.set(tempo, all); return all;
  };
  const made = new Map();
  const barAt = (cps, c) => { // the notes of cycle c, as haps
    const tempo = Math.round(cps * 60 * beats / 10), key = tempo + ':' + c; if (made.has(key)) return made.get(key);
    const all = take(cps); let n = c - off, rec = null; if (n >= 0) { if (choruses) { const extra = all(choruses - 1).length > F ? 1 : 0; n %= P * choruses + extra; const k = Math.min(choruses - 1, Math.floor(n / P)); rec = all(k)[n - k * P]; } else rec = all(Math.floor(n / P))[n % P]; }
    const out = [], rnd = roll(seed * 7919 + c), sw = rec && { feel: rec.opts.feel, swing: rec.opts.swing, swingSet: rec.opts.swingSet, styleSwing: rec.opts.styleSwing };
    for (const [p, name] of Object.entries(PARTS)) for (const e of rec?.parts[p] || []) {
      if (!e || !(e.pos >= 0) || e.pos >= beats + 1e-6) continue; const start = Fraction(c).add(Fraction(Math.round(e.pos * 6720)).div(6720 * beats)), len = Math.max(.05, p === 'drums' || p === 'congas' ? .25 : e.dur || .5), whole = new TimeSpan(start, start.add(Fraction(Math.round(len * 6720)).div(6720 * beats)));
      const lay = (LAY[p] + (rnd() + rnd() - 1) * JITTER[p]) * loose + (e.late || 0) * 60 / (tempo * 10), feel = { pos: e.pos, beats, even: !!e.straight, compound: !!rec.compound, sw, lay, nth: 0, roll: 0 }, velocity = Math.max(.01, Math.min(1, (e.vel ?? .7) * (1 + (rnd() * 2 - 1) * .06 * loose)));
      const put = (v) => out.push(new Hap(whole, whole, { velocity, part: name, feel, ...v }));
      if (e.choke) { out.push(new Hap(whole, whole, { control: 'choke', group: e.choke, damp: e.damp, part: name })); continue; }
      if (e.piece) { put({ s: 'band_' + (e.piece === 'ride' && rec.opts.rideSound === 'ride2' ? 'ride2' : e.piece) }); continue; }
      if (p === 'bass') { put({ s: rec.opts.bassSound === 'electric' ? 'band_ebass' : 'band_bass', note: e.midi }); continue; }
      const sound = p === 'comp2' ? rec.opts.second?.compSound : rec.opts.compSound, inst = e.inst || 'piano', s = sound && globalThis.BandSounds.family(sound) === inst && SOUNDS.chords.includes(sound) ? sound : inst;
      const ms = [...(e.midis || [])].sort((a, b) => a - b); if (e.strum === 'up') ms.reverse(); const spread = rnd() * .01 * loose;
      ms.forEach((note, i) => put({ s: 'band_' + s, note, ...(e.mute ? { palm: true } : {}), feel: { ...feel, nth: ms.length > 1 ? i / (ms.length - 1) : 0, roll: spread, ...(e.strum && loose ? { strum: e.strum } : {}) } }));
    }
    for (const e of rec?.parts.ctl || []) { // the organist's foot and the switch of the speaker: no notes, but they go where the organ's notes go
      const start = Fraction(c).add(Fraction(Math.round(e.pos * 6720)).div(6720 * beats)), whole = new TimeSpan(start, start.add(Fraction(1, 4 * beats))); out.push(new Hap(whole, whole, { control: 'organ', ctl: e.ctl, to: e.value, glide: (e.glide || 0) / beats, part: e.sound === rec.opts.compSound ? 'chords' : 'chords2' }));
    }
    if (made.size > 600) made.clear(); made.set(key, out); return out;
  };
  for (let c = 0; c <= off; c++) barAt(tempoNow.get(), c); // mistakes are told at once
  return new Pattern((state) => {
    const { begin, end } = state.span, cps = state.controls?._cps ?? tempoNow.get(), out = [];
    for (let c = Math.max(0, Math.floor(begin.valueOf()) - 2); c <= end.valueOf(); c++) for (const h of barAt(cps, c)) { const part = h.whole.intersection(state.span); if (part && (part.begin.lt(part.end) || begin.equals(end))) out.push(new Hap(h.whole, part, { ...h.value })); }
    return out;
  });
}
// .part('bass drums'): only these players, of the band or of a groove
Pattern.prototype.part = function (names) { const want = words(names).split(/[\s,]+/); return this.filterValues((v) => want.includes(v?.part)); };

// ---- the parts that suit a style, for the Explore panel
const el = (tag, text, cls) => { const x = document.createElement(tag); if (text != null) x.textContent = text; if (cls) x.className = cls; return x; };
export function styleCard(id, onPick) {
  const card = el('div', null, 'x-card'), C = globalThis.BandCatalog, L = lists();
  for (const [k, title] of [['bass', 'Bass lines that suit it'], ['rhythm', 'Rhythms for the chords'], ['drums', 'Drum grooves'], ['congas', 'Congas']]) { const fit = L[k].filter((e) => C.fits(e, id)); if (!fit.length) continue; card.append(el('h3', title)); for (const e of fit) { const b = el('button', e.label); b.title = e.desc || ''; b.onclick = () => onPick({ code: `${k}: '${e.id}'`, at: 'option', layer: `band: band('Am | F | C | G', { style: '${id}', ${k}: '${e.id}' })` }); card.append(b); } }
  card.append(el('p', 'Everything goes together: a part from any style can be used in any other.', 'v-small')); return card;
}
