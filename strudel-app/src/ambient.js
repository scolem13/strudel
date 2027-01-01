// SPDX-License-Identifier: AGPL-3.0-or-later
// ambient.js: the site's Ambient Generator, played by code. The generator runs in a frame of its own (engines/ambient) on this app's audio.
//   ambient()                                             the default, Gentle storm
//   ambient('Night')                                      one of its presets, until Stop
//   ambient('Night', { drone: "<.1 .5>", over: 4 })       knobs as patterns; each change takes 4 seconds
//   ambient('Night', { key: 'D', chord: '[D,,A,,D,F]', notes: 'D F A c e' })      its notes in ABC
//   ambient((a) => {                                      a program, with ordinary for loops
//     a.go('Airport', { hold: '2:00' })                     start here and stay two minutes
//     for (let v = .2; v <= .8; v += .2) a.change({ verb: v, over: 20, hold: 30 })      only what changes
//     a.go('Shoreline', { over: '1:00', hold: '3:00', loops: 2 })
//   }, { loop: true })                                    without loop it ends by itself: { fade: '0:30' }, else it rings out
// Every setting can be given by the name in the list under Ambient Generator, or all of them as one object (the "v" of an exported preset).
import { Hap, isPattern, Pattern, reify, TimeSpan, Fraction } from '@strudel/core';
import { getAudioContext, getSuperdoughAudioController } from '@strudel/webaudio';
import { clock, seconds } from './practice.js';

let w = null, G = null, out = null, KNOBS = {}; // the generator, its window, where its sound goes, what can be set
const norm = (s) => String(s).normalize('NFKD').toLowerCase().replace(/♭/g, 'b').replace(/♯/g, '#').replace(/[^a-z0-9#-]/g, '');
const words = (x) => (isPattern(x) ? x.firstCycle(true).map((h) => [h.value].flat().join(':')).join(' ') : [x].flat().join(' '));
const fail = (m) => { throw new Error('ambient: ' + m); };
const DEEP = /^(eq:\d|loop:\d:(inst|oct|lvl|set|ord|vel)|voice:\d+:(st|ct|lvl|r|h)|lfo:[1-8]>\w+|[nd]l:.+|cell:notes|cym:.+)$/, OWN = ['volume', 'chord', 'voices', 'notes', 'eq'], NOTMINE = /^(view|cue|trans|stopMode|stopT|energy|cymbals|cy[A-Z]\w*)$/;

export async function loadAmbient(box) {
  const context = getAudioContext(); out = new GainNode(context); window.AmbientHost = { context, out };
  const f = document.createElement('iframe'); f.title = 'Ambient Generator'; f.src = '/engines/ambient/index.html';
  await new Promise((ok, no) => { f.onload = ok; f.onerror = no; box.append(f); });
  G = f.contentWindow; const g = G.SynthKit?.widgets.find((x) => x.kind === 'ambient'); if (!g) throw new Error('The Ambient Generator could not be loaded');
  for (const [k, c] of Object.entries(g.c)) {
    if (NOTMINE.test(k)) continue; const s = c.el?.querySelector('select'), name = c.el?.querySelector('.sk-cl')?.textContent || k;
    if (s) { KNOBS[k] = { id: k, name, opts: [...s.options].map((o) => [o.value, o.textContent]) }; continue; }
    const r = c.input; if (r?.type !== 'range') continue; const was = r.value; r.value = r.min; const min = c.value; r.value = r.max; const max = c.value; r.value = was; KNOBS[k] = { id: k, name, min, max, step: r.step === '1' && r.max === '1000' ? 0 : +r.step || 0, def: g.startSettings[k] };
  }
  w = g; w.c.cue.set('now');
}
export const ambientInfo = () => ({ knobs: KNOBS, presets: names(), w });
const names = () => [...w.presetList, ...w.myPresets.list()].map((p) => p.name);
function presetOf(name) {
  const n = norm(name), all = names(), k = all.find((x) => norm(x) === n) ?? (n ? all.find((x) => norm(x).startsWith(n)) ?? all.find((x) => norm(x).includes(n)) : null);
  if (k == null) fail(`there is no preset called "${name}". Presets: ${all.join(', ')}`);
  const p = w.presetList.find((x) => x.name === k), v = p ? w.factorySettings(p) : w.fullSettings(w.myPresets.list().find((x) => x.name === k).v);
  for (const d of [2, 3]) if (v['drone' + d] != null) v[`d${d}age`] ??= 2; // presets saved before the held bell do not have it; 2 is what the generator then uses (PART, ambient-layers.js)
  return v;
}
function setting(k, v) {
  const p = KNOBS[k];
  if (p?.opts) { const x = norm(v), o = p.opts.find((q) => norm(q[0]) === x) || p.opts.find((q) => norm(q[1]) === x) || p.opts.find((q) => x && norm(q[1]).startsWith(x)) || p.opts.find((q) => x && norm(q[1]).includes(x)); return o ? o[0] : fail(`"${k}" has no "${v}". It has: ${p.opts.map((q) => q[1]).join(', ')}`); }
  if (!p && !/:lvl$|:oct$|^eq:|^lfo:|:st$|:ct$/.test(k)) return typeof v === 'number' ? v : words(v);
  const x = typeof v === 'boolean' ? +v : Number(v); if (v === '' || !Number.isFinite(x)) fail(`"${k}" takes a number, not "${v}"`); return p ? Math.max(p.min, Math.min(p.max, x)) : x;
}
const check = (k) => { if (!KNOBS[k] && !DEEP.test(k) && !OWN.includes(k)) fail(`there is no setting called "${k}". The list is under Ambient Generator, below the code`); };
function abcNotes(text, v) { const r = G.AmbientNotes.read(String(text), G.AmbientNotes.fifths(v.key, v.mode)); if (r.error || !r.notes.length) fail(r.error || `no notes in "${text}"`); return r.notes; }
const voiced = (v, list) => { for (const k of Object.keys(v)) if (/^voice:/.test(k)) delete v[k]; list.forEach((x, i) => ['st', 'ct', 'lvl', 'r', 'h'].forEach((f, j) => { if (x[j]) v[`voice:${i + 1}:${f}`] = x[j]; else if (j < 3) v[`voice:${i + 1}:${f}`] = 0; })); };

export const settingsOf = (name, set = {}) => complete({ name, set }).v;
// what the code asks for -> all the generator's settings, and the volume
function complete({ name, set }) {
  let v = name == null ? presetOf(w.presetList[0].name) : typeof name === 'object' ? w.fullSettings(name) : presetOf(name); v = { ...v };
  const has = (k) => Object.hasOwn(set, k), semis = (+(has('key') ? setting('key', set.key) : v.key) - 5 + 12) % 12;
  for (const [k, x] of Object.entries(set)) { check(k); if (!OWN.includes(k)) v[k] = setting(k, x); }
  if (has('dtype') && !has('chord') && !has('voices')) voiced(v, w.names.VOICINGS[v.dtype] || w.names.VOICINGS.saw); // each kind of drone has a chord of its own
  if (has('eq')) { const e = [set.eq].flat(); if (e.length !== 10 || e.some((x) => !Number.isFinite(+x))) fail('eq takes ten numbers, from low to high: [0, 0, 3, 0, 0, 0, 0, -6, -12, -18]'); e.forEach((x, i) => { v['eq:' + i] = Math.max(-18, Math.min(18, +x)); }); }
  if (has('voices')) voiced(v, set.voices);
  if (has('chord')) { const root = 41 + semis, n = abcNotes(set.chord, v); if (n.length > 12) fail('the drone has at most twelve notes'); if (n.some((m) => m - root < -24 || m - root > 36)) fail(`a note of "${set.chord}" is out of the drone's reach (from two octaves under its key note to three above)`); voiced(v, n.map((m, i) => [m - root, 0, i ? .3 : .5])); }
  if (has('notes')) { const root = 53 + semis, all = [set.notes].flat().map((t) => abcNotes(t, v)); if (all.flat().some((m) => Math.abs(m - root) > 48)) fail('a note is too far from the key note (four octaves at most)'); for (let i = 0; i < 9; i++) v[`loop:${i + 1}:set`] = all[i % all.length].slice(0, 32).map((m) => m - root).join(' '); }
  const volume = has('volume') ? Number(set.volume) : 1; if (!(volume >= 0 && volume <= 4)) fail(`volume goes from 0 to 4, not "${set.volume}"`); return { v, volume };
}

// ---- the music: a pattern whose notes say how the generator should be from then on
let plan = null, count = 0; export const made = { begin() { plan = null; }, take: () => plan };
const isName = (x) => typeof x === 'string' || isPattern(x);
export function ambient(what, knobs = {}, ...rest) {
  if (!w) fail('the generator did not load. Reload the page'); if (plan) fail('there is one generator, so use ambient() once in the code');
  what ??= w.presetList[0].name; if (rest.length || !knobs || typeof knobs !== 'object') fail("write ambient('Night', { drone: .4 })");
  const p = typeof what === 'function' ? program(what, knobs) : steady(what, knobs); plan = p.plan; const id = plan.id = ++count; return p.pattern.fmap((v) => ({ ...v, id }));
}
const value = (h) => { const v = h?.value; return Array.isArray(v) ? v.join(':') : v; };
function steady(what, { over = 2, ...knobs }) {
  const T = seconds(over); let title = null, name = () => what; Object.keys(knobs).forEach(check);
  if (isName(what)) { // "Rain room" is one name, "<Night Shoreline>" is two in turn
    const s = words(what), turns = isPattern(what) && new Set(Array.from({ length: 16 }, (_, c) => what.queryArc(c, c + 1).map(value).join(' '))).size > 1; try { if (turns) throw 0; presetOf(s); title = s; name = () => title; } catch (e) { const all = isPattern(what) ? what.queryArc(0, 16).map((h) => String(value(h))) : []; if (all.length < 2 || (!turns && new Set(all).size < 2)) throw e; all.forEach(presetOf); title = what; name = (t) => value(what.queryArc(t, t.add(1e-4))[0]); }
  } else if (!what || typeof what !== 'object') fail(`play what? Presets: ${names().join(', ')}`);
  const plain = {}, moving = []; for (const [k, x] of Object.entries(knobs)) if (isPattern(x) && !['chord', 'notes', 'voices'].includes(k)) moving.push([k, x]); else plain[k] = isPattern(x) ? fail(`write ${k} in single quotes, as ABC: '[F,,C,F,A]'`) : x;
  const at = (t) => { const set = { ...plain }; for (const [k, x] of moving) { const h = x.queryArc(t, t.add(1e-4))[0]; if (h) set[k] = value(h); } return { name: name(t), set }; };
  const sources = moving.map((m) => m[1]); if (isPattern(title)) sources.push(title);
  const times = (c) => { const s = new Map([['0', Fraction(c)]]); for (const x of sources) for (const h of x.queryArc(c, c + 1)) if (h.hasOnset()) s.set(h.whole.begin.sub(c).toFraction(), h.whole.begin); return [...s.values()].sort((a, b) => a.sub(b).valueOf()); };
  for (let c = 0; c < 8; c++) for (const t of times(c)) complete(at(t)); // mistakes are told at once, not when they come
  const p = { kind: 'steady' }; p.pattern = new Pattern((state) => {
    const o = [], { begin, end } = state.span; for (let c = Math.max(0, Math.floor(begin.valueOf())); c < end.valueOf(); c++) times(c).forEach((t, i, all) => { const whole = new TimeSpan(t, all[i + 1] || Fraction(c + 1)), part = whole.intersection(state.span); if (part) o.push(new Hap(whole, part, { control: 'ambient', want: at(t), over: T })); }); return o; });
  return { plan: p, pattern: p.pattern };
}
function program(write, o) {
  for (const k of Object.keys(o)) if (!['loop', 'fade'].includes(k)) fail(`a program has no option "${k}". Options: loop, fade`);
  const steps = []; let at = 0, last = { name: null, set: {} };
  const add = (want, { over = 10, hold = 60 }, title) => { if (steps.length >= 2000) fail('the program is too long (over 2000 steps). Does a loop never end?'); complete(want); const glide = seconds(over), T = steps.length ? glide : 0, s = { want, title, glide, over: T, hold: seconds(hold), start: at }; at += T + s.hold; steps.push(s); last = want; };
  const own = (x) => { const { over, hold, ...set } = x || {}; for (const k of Object.keys(set)) { check(k); if (isPattern(set[k])) set[k] = words(set[k]); } return [set, { ...(over == null ? {} : { over }), ...(hold == null ? {} : { hold }) }]; };
  const short = (v) => (typeof v === 'number' ? String(+v.toFixed(3)) : typeof v === 'string' ? v : '…');
  write({
    go(name, x) { const [set, t] = own(x), n = isName(name) ? words(name) : name; if (!n || (typeof n !== 'object' && typeof n !== 'string')) fail(`go where? Presets: ${names().join(', ')}`); add({ name: n, set }, t, typeof n === 'string' ? names().find((q) => norm(q) === norm(n)) || n : 'Your settings'); },
    change(x) { const [set, t] = own(x); if (!Object.keys(set).length) fail('change what? For example a.change({ verb: .8, over: 20 })'); add({ name: last.name, set: { ...last.set, ...set } }, t, Object.entries(set).map(([k, v]) => `${KNOBS[k]?.name || k} ${short(v)}`).join(', ')); },
    wait(time = '1:00') { if (!steps.length) fail('start with a.go'); const s = steps.at(-1), n = seconds(time); s.hold += n; at += n; },
  });
  if (!steps.length) fail('the program is empty'); if (!(at > 0)) fail('the program lasts no time at all: give a step a hold');
  const p = { kind: 'program', steps, total: at, loop: !!o.loop, fade: o.fade == null ? 0 : seconds(o.fade) };
  return { plan: p, pattern: reify({ control: 'ambient' }) };
}

// ---- the generator, following the code
let current = null, heard = false, t0 = null, was = null, step = -1, ending = false, timers = new Set(), onEnd = () => {};
function move(want, T) { // to these settings in T seconds; what the reader turns by hand in the panel stays until the code changes something
  const { v, volume } = complete(want), key = JSON.stringify([v, volume]); if (key === was && w.isPlaying()) return; const same = was && w.isPlaying() && JSON.stringify(v) === JSON.stringify(JSON.parse(was)[0]); was = key;
  const g = out.gain, t = getAudioContext().currentTime, from = g.value; g.cancelScheduledValues(t); g.setValueAtTime(from, t);
  if (!w.isPlaying()) { if (w.running) w.hardStop(); g.setValueAtTime(volume, t); connect(); w.loadSettings(v); w.c.stopMode.set('hard'); w.start(); return; }
  g.linearRampToValueAtTime(volume, t + Math.max(.05, T)); if (!same) w.morph(v, T);
}
function connect() { const to = getSuperdoughAudioController().output.destinationGain; if (out.to !== to) { out.disconnect(); out.connect(to); out.to = to; } } // Strudel makes a new one when its effects are reset
function ringOut(fade) { if (!w.isPlaying()) return; w.c.stopMode.set(fade ? 'fade' : 'ring'); if (fade) w.c.stopT.set(Math.max(1, Math.min(180, fade))); w.stop(); w.c.stopMode.set('hard'); was = null; }
const clear = () => { timers.forEach(clearTimeout); timers.clear(); };
export const engine = {
  playing: () => null, // the ambient note under way at this moment, from the app
  use(p) { if (p && p === current && t0 != null) return; current = p; step = -1; heard = false; if (!p) { clear(); t0 = null; if (w) ringOut(0); } else if (p.kind === 'program') engine.tick(); else t0 = null; },
  hap(h, t) {
    if (plan && h.id === plan.id && current !== plan) engine.use(plan); // the first note can come before the app has heard that the code ran
    if (!current || (h.id != null && h.id !== current.id)) return; heard = true; if (current.kind === 'program') { if (t0 == null) { t0 = t; step = -1; ending = false; } return; }
    const p = current, timer = setTimeout(() => { timers.delete(timer); if (current === p && h.want) move(h.want, h.over); }, Math.max(0, (t - getAudioContext().currentTime) * 1000)); timers.add(timer);
  },
  stop() { clear(); heard = false; t0 = null; step = -1; ending = false; was = null; if (w) w.hardStop(); },
  where() { if (current?.kind !== 'program' || t0 == null) return null; const e = getAudioContext().currentTime - t0, p = current; if (e < 0) return null; const x = p.loop ? e % p.total : e, i = p.steps.findLastIndex((s) => s.start <= x); return { p, e, x, i, s: p.steps[i], round: Math.floor(e / p.total), done: !p.loop && e >= p.total }; },
  tick() {
    // Strudel passes over notes it is late for, and an edit should not wait for the next bar
    if (current && !heard) { const h = engine.playing(current.id); if (h) engine.hap(h, getAudioContext().currentTime); }
    const n = engine.where(); if (!n) return n;
    if (n.done) { if (!ending) { ending = true; ringOut(n.p.fade); } else if (!w.running) { t0 = null; onEnd(); } return n; }
    ending = false; const id = n.round * n.p.steps.length + n.i; if (id !== step) { step = id; move(n.s.want, n.i ? Math.max(.1, n.s.start + n.s.over - n.x) : n.s.glide /* the first step has no way to go, but for when a program comes round */); } return n;
  },
};

// ---- the panel: the generator itself, its settings as code, and the names of everything
const el = (tag, text) => { const x = document.createElement(tag); if (text != null) x.textContent = text; return x; };
const same = (a, b) => a === b || (typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= 1e-4 * Math.max(1, Math.abs(a), Math.abs(b)));
const code = (v) => (typeof v === 'string' ? "'" + v.replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'" : Array.isArray(v) ? `[${v.map(code).join(', ')}]` : String(typeof v === 'number' ? +v.toPrecision(4) : v));
export function asCode(now = w.settings()) { // the nearest preset, and what differs from it
  const skip = (k) => /^(lv|energy|trans|stopMode|stopT|cue|view)$|^(en|cym):/.test(k), diff = (a) => [...new Set([...Object.keys(now), ...Object.keys(a)])].filter((k) => !skip(k) && !same(now[k], a[k]) && !(KNOBS[k]?.step && Math.abs(now[k] - a[k]) < KNOBS[k].step * .75) && !(k === 'cell:notes' && !(k in a) && !now.cell));
  const [name, d, base] = names().map((n) => { const a = presetOf(n); return [n, diff(a), a]; }).sort((a, b) => a[1].length - b[1].length)[0], set = {};
  const voices = d.some((k) => /^voice:/.test(k)); for (const k of d) { if (/^voice:/.test(k)) continue; if (/^eq:/.test(k)) { set.eq = Array.from({ length: 10 }, (_, i) => now['eq:' + i]); continue; } if (k in now) set[k] = now[k]; else if (/^lfo:/.test(k) && base[k]) set[k] = 0; }
  if (voices) { set.voices = []; for (let j = 1; `voice:${j}:st` in now; j++) { const x = ['st', 'ct', 'lvl', 'r', 'h'].map((f) => now[`voice:${j}:${f}`] ?? 0); while (x.length > 3 && !x.at(-1)) x.pop(); set.voices.push(x); } }
  const all = Object.entries(set).map(([k, v]) => `${/^\w+$/.test(k) ? k : code(k)}: ${code(v)}`); return `ambient(${code(name)}${all.length ? `, { ${all.join(', ')} }` : ''})`;
}
export function createAmbientPanel({ box, now, onPick, onEnd: end }) {
  onEnd = end; const put = el('button', 'Put these settings in the code'), list = el('details'), head = el('p', 'Turn the knobs until it sounds right, then put the result in the code.'); head.className = 'v-small'; list.append(el('summary', 'The name of every setting')); box.prepend(head, put); box.append(list);
  put.onclick = () => { if (w) onPick(asCode()); };
  list.ontoggle = () => { if (!list.open || !w || list.querySelector('table')) return; const t = el('table'), h = el('tr'); for (const x of ['In the code', 'Setting', 'From, to']) h.append(el('th', x)); t.append(h);
    const row = (...c) => { const r = el('tr'); c.forEach((x) => r.append(el('td', x))); t.append(r); }; row('volume', 'Volume of the whole generator', '0 to 4'); row('chord', 'Notes of the drone, in ABC', "'[F,,C,F,A]'"); row('notes', 'Notes of the loops, in ABC', "'F A c e', or a list with one for each loop"); row('eq', 'Noise EQ, ten bands from low to high', '-18 to 18 dB');
    for (const k of Object.values(KNOBS)) row(k.id, k.name, k.opts ? k.opts.map((o) => o[1]).join(', ') : `${+k.min.toPrecision(3)} to ${+k.max.toPrecision(3)}`); list.append(t); };
  box.parentElement.addEventListener('toggle', () => G?.dispatchEvent(new G.Event('resize')));
  const title = el('strong'), more = el('span'); now.append(title, ' ', more);
  setInterval(() => {
    if (!w) return; const n = engine.tick(); now.hidden = !(current?.kind === 'program'); if (now.hidden) return; const p = current;
    const next = n && !n.done && (p.steps[n.i + 1] || (p.loop ? p.steps[0] : null)), a = !n ? `Ambient program of ${clock(p.total)}` : n.done ? 'Ringing out' : n.x < n.s.start + n.s.over ? `Moving to: ${n.s.title}` : n.s.title;
    const b = !n ? `${p.steps.length} ${p.steps.length === 1 ? 'step' : 'steps'}${p.loop ? ', round and round' : ''}.` : n.done ? '' : `${clock(n.s.start + n.s.over + n.s.hold - n.x)} to go. ${next ? `Next: ${next.title}. ` : ''}${p.loop ? '' : clock(p.total - n.x) + ' left.'}`;
    if (title.textContent !== a) title.textContent = a; if (more.textContent !== b) more.textContent = b;
  }, 100);
}
