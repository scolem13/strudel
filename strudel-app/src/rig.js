// SPDX-License-Identifier: AGPL-3.0-or-later
// rig.js: puts an amp and a pedal on one of Strudel's orbits (its mixing channels), without changing Strudel's own files.
//
//   notes (each with Strudel's own filters) -> front -> amp and its tone knobs -> pedals, one after another -> level -> orbit
//                                                                                              \-> the orbit's room and delay
//
// Strudel builds a new chain for every note. An amp and a pedal must be shared by all the notes, or chords would not distort
// together and a tape echo would forget itself. So each rig gets an orbit of its own, and four of that orbit object's methods are
// replaced on the object. Notes with the same pedals, amp and .orbit() share a rig, and so its knobs; .orbit(2) gives another one.
import { isBand, lateness } from './band.js';
import { getAudioContext, getSuperdoughAudioController, webaudioOutput } from '@strudel/webaudio';
import { FILES, PEDALS, settings } from './pedals.js';
import { ampOf, chainOf, FEED, knobsOf, lateOf } from './amps.js';
import { AMPS, bank, strips } from './sounds.js';
import { listen, route, written } from './stems.js';

const rigs = new Map();
let nextOrbit = 1000;
export const rigList = () => [...rigs.values()];
// told by the app: how many quarter notes a cycle has, and whether the running code will still use a rig
export const app = { beats: () => 4, uses: () => false };

// Loads every pedal's code once, so the first note does not wait for it.
export async function loadPedals() { (await globalThis.FxCore.node(getAudioContext(), FILES)).kill(); }

async function build(key, amp, pedals, userOrbit, fed) {
  const ctx = getAudioContext(), controller = getSuperdoughAudioController(), n = nextOrbit++;
  const orbit = controller.getOrbit(n, [0, 1]);
  const stereo = (gain = 1) => new GainNode(ctx, { gain, channelCount: 2, channelCountMode: 'explicit' });
  const rig = { key, n, orbit, pedals, pedal: pedals.join('>'), userOrbit, amp, front: stereo(), level: stereo(), room: stereo(0), delay: stereo(0), last: pedals.map(() => ({})), timers: new Set() };
  let end = rig.front;
  if (amp) { // a sound that is not the amp's own is brought to the level the amp is used to, and back (amps.js, FEED)
    const [pre, post] = fed ? FEED[amp] || [1, 1] : [1, 1], into = stereo(pre), out = stereo(post), eq = (type, frequency, Q = .7) => new BiquadFilterNode(ctx, { type, frequency, Q, gain: 0 });
    end.connect(into); into.connect(bank().amp(amp, out)); rig.out = out; strips.set(n, out);
    rig.tone = { bass: eq('lowshelf', 150), mid: eq('peaking', 700), treble: eq('highshelf', 2500), level: stereo() }; end = out; for (const x of Object.values(rig.tone)) { end.connect(x); end = x; }
  }
  if (pedals.length) {
    rig.node = await globalThis.FxCore.node(ctx, FILES);
    rig.node.onpost = (id, m) => { if (m?.error || m?.missing) console.error('pedal', rig.pedal, id, m); };
    const chain = ['in', ...pedals.map((_, i) => 'p' + i), 'out'];
    rig.node.set({ nodes: [{ id: 'in', type: 'in' }, ...pedals.map((type, i) => ({ id: 'p' + i, type })), { id: 'out', type: 'out' }],
      cables: chain.slice(1).flatMap((to, i) => ['L', 'R'].map((c) => ({ from: [chain[i], c], to: [to, c] }))) });
    rig.born = ctx.currentTime; end.connect(rig.node); end = rig.node;
  }
  end.connect(rig.level);
  rig.level.connect(orbit.summingNode);
  rig.level.connect(rig.room); rig.level.connect(rig.delay);
  // the orbit's own methods, as Strudel calls them for each note
  const send = (gain, target) => (_note, amount) => {
    const to = orbit[target];
    if (gain.to !== to) { gain.disconnect(); gain.connect(to); gain.to = to; }
    gain.gain.setTargetAtTime(amount, ctx.currentTime, 0.01);
    return new GainNode(ctx); // Strudel disconnects what it gets back when the note ends: not our shared send
  };
  orbit.connectToOutput = (node) => node.connect(rig.front);
  orbit.sendReverb = send(rig.room, 'reverbNode');
  orbit.sendDelay = send(rig.delay, 'delayNode');
  return rig;
}

function remove(rig) {
  rig.timers.forEach(clearTimeout);
  rig.node?.kill(); strips.delete(rig.n); rig.tone?.level.disconnect();
  for (const x of ['front', 'level', 'room', 'delay']) rig[x].disconnect();
}

// A pedal can sound by itself (a worn tape crackles and hums), so a rig nobody plays is faded out and taken apart.
// It leaves the list at once: a note that comes later gets a new one.
function retire(rig) {
  rigs.delete(rig.key);
  rig.ready.then(() => {
    const t = getAudioContext().currentTime, g = rig.level.gain;
    g.cancelScheduledValues(t); g.setTargetAtTime(0, t, 0.4);
    setTimeout(() => remove(rig), 3000);
    setTimeout(() => { // the room and delay have had time to die away
      const nodes = getSuperdoughAudioController().nodes;
      if (nodes[rig.n] === rig.orbit) { rig.orbit.disconnect(); delete nodes[rig.n]; }
    }, 12000);
  });
}
export const retireAll = () => rigList().forEach(retire); // when Stop is pressed
setInterval(() => { // a looper goes on playing between the notes, so a rig the code comes back to stays
  const now = getAudioContext().currentTime;
  for (const r of rigList()) if (r.until && now > r.until + 8) { if (app.uses(r)) r.until = now; else retire(r); }
}, 1000);

function rigFor(amp, pedals, userOrbit, fed) {
  const key = [(amp || '') + (fed ? '*' : ''), pedals.join('>'), userOrbit ?? ''].join('|'), old = rigs.get(key);
  const nodes = getSuperdoughAudioController().nodes;
  // Strudel throws its orbits away when its effects are reset: then the rig is made again
  if (old && (!old.orbit || nodes[old.n] === old.orbit)) return old.ready;
  if (old) remove(old);
  const slot = { key, pedals, userOrbit };
  slot.ready = build(key, amp, pedals, userOrbit, fed).then((r) => Object.assign(slot, r));
  rigs.set(key, slot);
  return slot.ready;
}

function at(rig, t, fn) {
  const timer = setTimeout(() => { rig.timers.delete(timer); fn(); }, Math.max(0, (t - getAudioContext().currentTime) * 1000));
  rig.timers.add(timer);
}
function setKnobs(rig, board, t) {
  board.forEach((b, i) => { for (const [id, v] of Object.entries(settings(b))) {
    if (rig.last[i][id] === v || !Number.isFinite(v)) continue;
    rig.last[i][id] = v; at(rig, t, () => rig.node.param('p' + i, id, v));
  } });
}
// the amp's knobs, and the organ's controls, at the time of a note
const db = (x) => (x - .5) * 24;
function setAmp(rig, inst, knobs, t) {
  const was = rig.knobs || {}, T = rig.tone, go = (p, v) => p.setTargetAtTime(v, t, .01), inside = ['drive', 'tremolo', 'speed', 'chorus'], first = !rig.knobs; rig.knobs = knobs;
  for (const k of ['bass', 'mid', 'treble']) if (was[k] !== knobs[k]) go(T[k].gain, db(knobs[k])); if (was.level !== knobs.level) go(T.level.gain, knobs.level);
  if (first ? inside.some((k) => knobsOf(inst).some((x) => x.id === k && x.def !== knobs[k])) : inside.some((k) => was[k] !== knobs[k])) { const tune = () => bank().tune(inst, rig.out, chainOf(inst, knobs)); if (first) tune(); else at(rig, t, tune); }
}
const PLAIN = { bars: '888000000', click: .5, perc: { perc: false } };
function setOrgan(rig, inst, v, t) {
  const o = v.organ || {}, was = rig.organ || {}, B = bank(), band = !!v.part && isBand(v.s), to = (name, x, glide = .05) => B.control(inst, name, x, t, glide, rig.out);
  const leslie = o.leslie === 'auto' ? undefined : o.leslie, next = { leslie, swell: o.swell, bars: o.bars ?? PLAIN.bars, click: o.click ?? PLAIN.click, perc: o.perc ?? PLAIN.perc }; rig.organ = next;
  if (was.leslie !== leslie || (!leslie && !band && rig.auto)) to('leslie', leslie ?? 'slow'); if (was.swell !== o.swell || (o.swell == null && !band && rig.auto)) to('swell', o.swell ?? .7); if (!band) rig.auto = false;
  if (inst !== 'hammond') return; const key = JSON.stringify([next.bars, next.click, next.perc]); if (rig.bars === key) return; const first = rig.bars == null; rig.bars = key;
  const put = () => B.setDest(rig.out, { bars: next.bars, click: next.click, ...next.perc }); if (first) put(); else at(rig, t - .004, put);
}
// the band's organist moves the pedal or the switch: only where the code has not set it, and only on the organ
async function organist(hap, t, cps) {
  const v = hap.value, board = v.board || []; if (v.s || !(v.ampset?.inst == null || v.ampset.inst === 'hammond') || (v.organ?.[v.ctl] != null && v.organ[v.ctl] !== 'auto')) return;
  const rig = await rigFor('hammond', board.map((b) => b.id), v.orbit, false); rig.auto = true; rig.until = Math.max(rig.until || 0, t); bank().control('hammond', v.ctl, v.to, t, v.glide / cps, rig.out);
}
// the pedals' own clock: the same beat as the code, for echoes and loops in time
function setClock(rig, hap, t, cps) {
  const beats = app.beats(), bpm = cps * beats * 60, now = getAudioContext().currentTime, beat = hap.whole.begin.valueOf() * beats - (t - now) * bpm / 60, was = rig.clock;
  if (was && was.bpm === bpm && Math.abs(was.beat + (now - was.at) * bpm / 60 - beat) < 0.05) return;
  rig.clock = { bpm, beat, at: now }; rig.node.transport({ bpm, playing: true, beat });
}

// A button is pressed on every rig that has the pedal (and the same .orbit()). A press that comes before the first note waits for its rig.
let waiting = [];
function push(rig, p) {
  rig.pedals.forEach((id, i) => { if (id === p.id && written(rig.userOrbit) === written(p.orbit)) { rig.until = Math.max(rig.until || 0, p.t); rig.ready.then(() => at(rig, Math.max(p.t, rig.born + 0.06), () => rig.node.send('p' + i, p.message)) /* a new pedal needs a moment before it hears its buttons */); p.done = true; } });
}
function press(hap, t) {
  const p = { ...hap.value.press, orbit: hap.value.orbit, t }; rigList().forEach((r) => push(r, p));
  waiting = waiting.filter((x) => x.t > getAudioContext().currentTime - 1); if (!p.done) waiting.push(p);
}

// Given to Strudel's scheduler in place of webaudioOutput.
export async function output(hap, t, cps) {
  hap.ensureObjectValue();
  if (hap.value.press) return press(hap, t);
  const placed = route(hap.value); if (placed !== hap.value) hap = hap.withValue(() => placed);
  if (hap.value.control === 'choke') return void bank().choke(hap.value.group, t, hap.value.damp);
  if (hap.value.control === 'organ') return organist(hap, t, cps);
  if (hap.value.feel?.beats) { const { feel, ...v } = hap.value; t += lateness(feel, cps); hap = hap.withValue(() => v); } // the band's notes carry their own feel, whatever they are played on
  if (isBand(hap.value.s)) { const v = { ...hap.value }; v.gain ??= 1; if (!AMPS[v.s]) { v.touch = v.velocity ?? .7; delete v.velocity; } hap = hap.withValue(() => v); } // and how hard each is played
  const { mine, inst: amp, knobs, fed } = ampOf(hap.value), board = hap.value.board || [];
  if (!board.length && !amp) { if (!mine) { listen(hap.value.stem, hap.value.orbit); return webaudioOutput(hap, t, cps); } } // (a sound taken off its own amp still has its touch to read)
  t += lateOf(mine, amp);
  const rig = await rigFor(amp, board.map((b) => b.id), hap.value.orbit, fed), v = { ...hap.value, orbit: rig.n }, now = getAudioContext().currentTime; listen(v.stem, rig.n);
  rig.until = Math.max(rig.until || 0, t + hap.duration / cps);
  if (board.length) { setClock(rig, hap, t, cps); setKnobs(rig, board, t); for (const p of waiting) push(rig, p); waiting = waiting.filter((p) => !p.done); }
  if (amp) { setAmp(rig, amp, knobs, t); if (amp === 'hammond' || amp === 'rotary') setOrgan(rig, amp, v, t); }
  if (!(v.room > 0)) rig.room.gain.setTargetAtTime(0, now, 0.01);
  if (!(v.delay > 0)) rig.delay.gain.setTargetAtTime(0, now, 0.01);
  rig.level.gain.setTargetAtTime(v.postgain ?? 1, Math.max(now, t), 0.005); // the level after the amp and the pedal
  delete v.postgain; delete v.board; delete v.pedal; delete v.ampset; delete v.organ;
  if (mine) { v.touch = v.velocity ?? 0.7; delete v.velocity; } // how hard the string is struck: the sample layer, not a volume
  return webaudioOutput(hap.withValue(() => v), t, cps);
}
