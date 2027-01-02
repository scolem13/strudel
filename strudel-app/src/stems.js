// SPDX-License-Identifier: AGPL-3.0-or-later
// stems.js: every part of the piece on mixing channels of its own: while it is recorded, so that one pass gives a file for each, and while the
// Mixer of the music site has a strip for each (site.js).
// A part is a layer (drums: ...), a player of the band, or both. rig.js asks route(value) for each note; the recorder (lesson.js) listens to the channels.
// Each part has its own room, delay, amp and pedals then: parts that shared an amp are heard apart, and the files together can differ a little from the mix.
import { getSuperdoughAudioController } from '@strudel/webaudio';

const FIRST = 5000, EACH = 100; let parts = null, sinks = null, joined = null;
export const partOf = (v) => { const a = v?.layer, b = v?.part; return a && b && a !== b && !/^(band|b|players)$/i.test(a) ? `${a} ${b}` : b || a || 'the rest'; };
// the .orbit( ) the code wrote, whatever channel the part was given
export const written = (orbit) => (orbit >= FIRST ? (orbit - FIRST) % EACH || '' : orbit ?? '');
export function startStems(make) { parts ??= []; sinks = new Map(); joined = new Map(); startStems.make = make; }
export function endStems() { const all = sinks; for (const [out, tap] of joined || []) try { out.disconnect(tap); } catch { /* gone with its rig */ } sinks = joined = null; if (!strips) parts = null; return all; }
export function route(v) { // -> the same note, on its part's channel
  if (!parts || v.press || v.control === 'choke') return v; const name = partOf(v); let i = parts.indexOf(name); if (i < 0) i = parts.push(name) - 1; if (sinks && !sinks.has(name)) sinks.set(name, startStems.make(name)); if (strips && !v.control) heard.set(name, performance.now());
  const out = { ...v, orbit: FIRST + i * EACH + (Math.min(EACH - 1, Number(v.orbit)) || 0), stem: name };
  if (v.duckorbit != null) { const nodes = getSuperdoughAudioController().nodes; out.duckorbit = [v.duckorbit].flat().flatMap((n) => parts.flatMap((_, k) => [FIRST + k * EACH + Number(n), ...(Number(n) === 1 ? [FIRST + k * EACH] : [])])).filter((n) => nodes[n]); if (!out.duckorbit.length) delete out.duckorbit; }
  return out;
}

// ---- a strip for each part: its sound goes on through a fader of its own. makeTap(name) -> a node that hears the part before the fader
let strips = null, through = null; const levels = new Map(), heard = new Map();
export function startStrips(makeTap) { if (strips) return; parts ??= []; strips = new Map(); through = new WeakMap(); startStrips.tap = makeTap; }
export function setLevel(name, v) { levels.set(name, v); const s = strips?.get(name); if (s) s.gain.gain.setTargetAtTime(v, s.gain.context.currentTime, .015); }
export const levelOf = (name) => strips?.get(name)?.gain.gain.value ?? null;
export const heardSince = (ms) => [...heard].filter(([, t]) => t > performance.now() - ms).map(([n]) => n);
function stripFor(name, orbit) {
  const out = getSuperdoughAudioController().output, ctx = orbit.output.context; let s = strips.get(name);
  if (!s) { s = { gain: new GainNode(ctx, { gain: levels.get(name) ?? 1, channelCount: 2, channelCountMode: 'explicit' }), tap: startStrips.tap(name) }; strips.set(name, s); }
  if (s.to !== out.channelMerger) { s.gain.disconnect(); out.connectToDestination(s.gain, [0, 1]); s.to = out.channelMerger; } // Strudel makes a new end when its effects are reset
  if (through.has(orbit.output)) return; orbit.output.disconnect(); orbit.output.connect(s.gain); orbit.output.connect(s.tap); through.set(orbit.output, true); joined?.delete(orbit.output);
}
export function listen(name, orbitNumber) { if (!name || !(sinks || strips)) return; const o = getSuperdoughAudioController().getOrbit(orbitNumber, [0, 1]); if (strips) stripFor(name, o); if (!sinks) return; const tap = sinks.get(name); if (joined.get(o.output) === tap || !tap) return; o.output.connect(tap); joined.set(o.output, tap); }

// a .zip of files as they are, without compression: [{ name, bytes: Uint8Array }] -> Blob
const TABLE = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
export const crc = (b) => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = TABLE[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
export function zip(files) {
  const out = [], list = []; let at = 0; for (const f of files) {
    const name = new TextEncoder().encode(f.name), head = (sig, more) => { const d = new DataView(new ArrayBuffer(more ? 46 : 30)); let p = 0; const u32 = (x) => { d.setUint32(p, x, true); p += 4; }, u16 = (x) => { d.setUint16(p, x, true); p += 2; }; u32(sig); if (more) u16(20); u16(20); u16(0x800); u16(0); u16(0); u16(33); u32(crc(f.bytes)); u32(f.bytes.length); u32(f.bytes.length); u16(name.length); u16(0); if (more) { u16(0); u16(0); u16(0); u32(0); u32(at); } return new Uint8Array(d.buffer); };
    list.push(head(0x02014b50, true), name); const h = head(0x04034b50, false); out.push(h, name, f.bytes); at += h.length + name.length + f.bytes.length;
  }
  const size = list.reduce((a, x) => a + x.length, 0), d = new DataView(new ArrayBuffer(22)); d.setUint32(0, 0x06054b50, true); d.setUint16(8, files.length, true); d.setUint16(10, files.length, true); d.setUint32(12, size, true); d.setUint32(16, at, true); return new Blob([...out, ...list, d.buffer], { type: 'application/zip' });
}
