// SPDX-License-Identifier: AGPL-3.0-or-later
// lesson.js: the app as a composing tool inside a lesson, at ?lesson=1. Fewer controls, mistakes explained in plain words (also the silent
// ones: a sound or a scale that does not exist), a map of the whole piece, and a recording of so many bars to keep.
import { Pattern, isPattern } from '@strudel/core';
import { endStems, startStems } from './stems.js';
import { getAudioContext, getSuperdoughAudioController, soundMap } from '@strudel/webaudio';

export const LESSON = new URLSearchParams(location.search).has('lesson');
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

// ---- layers:   drums: s("bd")   becomes   s("bd").p('drums'); each note is told the name on the way
Pattern.prototype.inLayer = function (layer) { return this.withValue((v) => (v && typeof v === 'object' ? { ...v, layer } : v)); };
export const named = (transpiler) => (code, options) => { const r = transpiler(code, options); let k = 0; return { ...r, output: r.output.replace(/\.p\((['"])(\w+|\$)\1\)/g, (all, q, n) => (n === '$' && LESSON ? all : `.inLayer(${q}${n === '$' ? 'line ' + ++k : n}${q})${all}`)) }; };
const layersIn = (code) => [...code.matchAll(/^([a-zA-Z]\w*)\s*:/gm)].map((m) => m[1]);

// ---- mistakes
function near(word, list) { // the closest name, at most two letters away
  const far = (a, b) => { let row = [...Array(b.length + 1).keys()]; for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] !== b[j - 1])); row = next; } return row[b.length]; };
  let best = null, d = Math.min(2.5, word.length * .67); for (const x of list) { const k = far(word.toLowerCase(), x.toLowerCase()); if (k < d) { d = k; best = x; } } return best;
}
const meant = (x) => (x ? ` Did you mean ${x}?` : '');
const lineOf = (code, at) => code.slice(0, at).split('\n').length;
const PAIRS = { '(': ')', '[': ']', '<': '>', '{': '}' };
function unpaired(text, pairs) { // -> what is missing or left over
  const open = []; for (const c of text) { if (pairs[c]) open.push(c); else if (Object.values(pairs).includes(c)) { const o = open.pop(); if (!o) return `there is one ${c} too many`; if (pairs[o] !== c) return `${o} is open, but ${c} comes before its ${pairs[o]}`; } } return open.length ? `a ${pairs[open.pop()]} is missing` : null;
}
export function explain(message, code) {
  let m = /[“”„‟‘’]/.exec(code.replace(/\/\/.*$/gm, (c) => ' '.repeat(c.length))); if (m) return `Line ${lineOf(code, m.index)}: the quotation marks are curly. Delete them and type straight ones: "`;
  for (const p of code.matchAll(/(?:^|\n)((?:[^\n]*\S[^\n]*(?:\n|$))+)/g)) { // paragraph by paragraph: a missing ) is often only noticed further down
    const from = p.index + p[0].length - p[1].length, text = p[1].replace(/\/\/.*$/gm, ''); let bare = '';
    for (const [i, line] of text.split('\n').entries()) {
      const n = lineOf(code, from) + i; if ((line.match(/"/g) || []).length % 2) return `Line ${n}: a quotation mark " is missing. Each one needs a partner.`;
      for (const s of line.matchAll(/"([^"]*)"/g)) { const w = unpaired(s[1], { '[': ']', '<': '>', '{': '}' }); if (w) return `Line ${n}: inside the quotation marks, ${w}.`; }
      bare += line.replace(/"[^"]*"|'[^']*'/g, '') + '\n';
    }
    const w = unpaired(bare.replace(/=>/g, ''), { '(': ')', '[': ']', '{': '}' }); if (w) return `Line ${lineOf(code, from)}: ${w}.`;
    m = /^([a-zA-Z]\w*)\s+\w+\(/.exec(text); if (m && !/^(const|let|var|return|await)$/.test(m[1])) return `Line ${lineOf(code, from)}: put a colon after the name of the layer: ${m[1]}:`;
  }
  if ((m = /\.?(\w+) is not a function/.exec(message))) return `There is no .${m[1]}( ).${meant(near(m[1], TAUGHT) ?? near(m[1], names()))}`;
  if ((m = /^(\w+) is not defined/.exec(message))) return sounds().includes(m[1].toLowerCase()) ? `Put ${m[1]} in quotation marks: "${m[1]}"` : `"${m[1]}" is not a word the editor knows. Capital letters matter.${meant(near(m[1], ['s', 'n', 'deg', 'note', 'band', 'arrange', 'setcpm', 'stack']))}`;
  if ((m = /\((\d+):\d+\)/.exec(message) || /at line (\d+)/.exec(message))) return `Line ${m[1]} cannot be read. Look for a missing comma, dot or bracket, or press Undo (Ctrl or Cmd and Z).`;
  return message;
}
const TAUGHT = 'gain over rig amp lpf hpf room roomsize delay pan transpose add mul rev slow fast struct degradeBy lastOf mask scale note part sometimes'.split(' ');
const sounds = () => Object.keys(soundMap.get()), names = () => { const out = []; for (const k in Pattern.prototype) out.push(k); return [...new Set([...out, ...Object.getOwnPropertyNames(Pattern.prototype)])].filter((k) => /^[a-z]\w+$/.test(k)); };
// what runs without an error and is still silent
export function silent(pattern, code) {
  const haps = isPattern(pattern) ? pattern.queryArc(0, 64).filter((h) => h.hasOnset() && h.value && typeof h.value === 'object') : [], known = new Set(sounds());
  for (const h of haps) { const s = h.value.s; if (typeof s === 'string' && !known.has(s.toLowerCase()) && !/^[~\-_]$/.test(s)) return `There is no sound called "${s}".${meant(near(s, known))}`; const n = h.value.note; if (typeof n === 'string' && !/^[a-g][#bsf]*-?\d*$/i.test(n) && isNaN(n)) return `"${n}" is not a note. Notes go from a to g, with a number for how high: c4`; }
  const scale = [...code.matchAll(/\.scale\("([^"<\[]*)"\)/g)].find((x) => !/^[A-Ga-g][#b]?\d?(:[a-z0-9]+)+$/.test(x[1])); if (scale) return `"${scale[1]}" is not a scale. Write the home note, a colon and the kind: A4:minor`;
  if (/\bdeg\(/.test(code) && !/\.(scale|voicing|over)\(/.test(code)) return 'deg( ) needs a scale after it, such as .scale("A4:minor"), or chords: .over(\'Dm7 | G7\')';
  const heard = new Set(haps.map((h) => h.value.layer)), empty = layersIn(code).find((n) => !heard.has(n)); if (empty) return `${empty} has no notes. Check the words inside its quotation marks${/\.scale\(/.test(code) ? ', and the name of its scale' : ''}.`;
  return null;
}

// ---- the whole piece on one line for each layer: shown when the code has a form (mask, arrange)
export function createMap({ box, bars }) {
  let map = null, cells = 0;
  function draw(pattern, code) {
    map = null; box.hidden = !isPattern(pattern) || !/\.mask\(|\barrange\(/.test(code); if (box.hidden) return;
    const n = cells = bars(), rows = new Map(layersIn(code).map((x) => [x, new Set()])); for (const h of pattern.queryArc(0, n)) if (h.hasOnset() && h.value?.layer) (rows.get(h.value.layer) ?? rows.set(h.value.layer, new Set()).get(h.value.layer)).add(Math.floor(h.whole.begin.valueOf() + 1e-9));
    map = el('div', 'v-table l-map'); map.style.setProperty('--bars', n); const line = (name, fill) => { const r = el('div', 'v-row'), lane = el('div', 'v-lane'); r.append(el('span', 'v-name', name), lane); fill(lane); map.append(r); };
    line('Bar', (lane) => { for (let b = 0; b < n; b += 4) { const x = el('span', 'v-beat v-first', b + 1); x.style.left = b / n * 100 + '%'; lane.append(x); } });
    for (const [name, has] of rows) line(name, (lane) => { let from = -1; for (let b = 0; b <= n; b++) { if (has.has(b) && b < n) { if (from < 0) from = b; } else if (from >= 0) { const x = el('span', 'v-cell'); x.style.left = from / n * 100 + '%'; x.style.width = (b - from) / n * 100 + '%'; x.title = `${name}: bars ${from + 1} to ${b}`; lane.append(x); from = -1; } } });
    const light = el('div', 'v-light'); light.hidden = true; map.append(light); map.light = light; box.replaceChildren(el('p', 'v-small', `The whole piece, bars 1 to ${n}`), map);
  }
  const tick = (t) => { if (!map) return; const b = t == null || t < 0 ? -1 : Math.floor(t), on = b >= 0 && b < cells; map.light.hidden = !on; if (on) map.light.style.setProperty('--at', b); };
  return { draw, tick };
}

// ---- a recording: from bar 1, so many bars, then the last sounds die away. The app asks may(hap) before each note.
const TAP = `registerProcessor('lesson-tap', class extends AudioWorkletProcessor { process([i]) { this.port.postMessage([currentTime, (i[0] || new Float32Array(128)).slice(), (i[1] || i[0] || new Float32Array(128)).slice()]); return true; } });`;
let tapReady = null;
export const recorder = { limit: null, start: null, busy: false, may: (hap, t, cps) => { const r = recorder; if (r.limit == null) return true; const b = hap.whole.begin.valueOf(); r.start ??= { t: t - b / cps, cps }; return b < r.limit - 1e-6; } };
// each: also every part by itself (stems.js) -> parts: [{ name, blob, left, right }]
export async function record({ bars, play, stop, tell, each }) {
  const r = recorder, ctx = getAudioContext(), wait = (ms) => new Promise((ok) => setTimeout(ok, ms)); if (r.busy) return null; r.busy = true; r.cancelled = false; let tap, out;
  try {
    stop(); await wait(500); await (tapReady ??= ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([TAP], { type: 'text/javascript' })))); 
    out = getSuperdoughAudioController().output.destinationGain; tap = new AudioWorkletNode(ctx, 'lesson-tap', { numberOfOutputs: 0, channelCount: 2, channelCountMode: 'explicit' }); const got = [], parts = new Map(); tap.port.onmessage = (e) => got.push(e.data); out.connect(tap);
    if (each) startStems((name) => { const t = new AudioWorkletNode(ctx, 'lesson-tap', { numberOfOutputs: 0, channelCount: 2, channelCountMode: 'explicit' }), list = []; t.port.onmessage = (e) => list.push(e.data); parts.set(name, list); return t; });
    r.limit = bars; r.start = null; if (!(await play())) return null; for (let i = 0; !r.start && i < 60; i++) await wait(50); if (!r.start) return null;
    const { t, cps } = r.start, end = t + bars / cps; while (ctx.currentTime < end + 3) { if (r.cancelled) return null; tell(Math.min(bars, Math.max(1, Math.ceil((ctx.currentTime - t) * cps))), bars); await wait(150); }
    stop(); await wait(60); return wav(got, t, end, ctx.sampleRate, parts, cps);
  } finally { if (each) for (const t of (endStems() || new Map()).values()) t.port.onmessage = null; r.limit = null; r.busy = false; if (tap) { out.disconnect(tap); tap.port.onmessage = null; } }
}
function wav(got, t, end, rate, parts, cps) { // from the first beat to the end of the last sound; the parts are as long as the whole, and turned down with it
  const blocks = got.filter((b) => b[0] >= t - .02 && b[0] < end + 3), loud = (b) => { let m = 0; for (const c of [b[1], b[2]]) for (const v of c) m = Math.max(m, Math.abs(v)); return m; }; let last = blocks.length; while (last && blocks[last - 1][0] > end && loud(blocks[last - 1]) < 1e-3) last--;
  const use = blocks.slice(0, last), most = (list) => list.reduce((a, b) => Math.max(a, loud(b)), 1e-9), peak = most(use), from = use[0]?.[0] ?? t, n = use.length * 128, own = [...parts].map(([name, list]) => ({ name, list: list.filter((b) => b[0] >= from - 1e-6 && b[0] < from + n / rate - 1e-6) })).filter((p) => most(p.list) > 1e-4), top = Math.max(peak, ...own.map((p) => most(p.list))), g = top > .98 ? .98 / top : 1;
  const sides = (list) => { const L = new Float32Array(n), R = new Float32Array(n); for (const b of list) { const k = Math.round((b[0] - from) * rate); if (k >= 0 && k + 128 <= n) { L.set(b[1].map((x) => x * g), k); R.set(b[2].map((x) => x * g), k); } } return [L, R]; };
  const all = sides(use); return { blob: file(...all, rate), seconds: n / rate, peak, rate, cps, parts: own.map((p) => { const [left, right] = sides(p.list); return { name: p.name, left, right, blob: file(left, right, rate) }; }) };
}
function file(L, R, rate) {
  const n = L.length, d = new DataView(new ArrayBuffer(44 + n * 4)); let p = 0; const str = (s) => { for (const c of s) d.setUint8(p++, c.charCodeAt(0)); }, u32 = (x) => { d.setUint32(p, x, true); p += 4; }, u16 = (x) => { d.setUint16(p, x, true); p += 2; };
  str('RIFF'); u32(36 + n * 4); str('WAVEfmt '); u32(16); u16(1); u16(2); u32(rate); u32(rate * 4); u16(4); u16(16); str('data'); u32(n * 4); for (let i = 0; i < n; i++) for (const c of [L, R]) { d.setInt16(p, Math.max(-1, Math.min(1, c[i])) * 32767, true); p += 2; } return new Blob([d], { type: 'audio/wav' });
}
