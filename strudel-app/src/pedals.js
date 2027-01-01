// SPDX-License-Identifier: AGPL-3.0-or-later
// pedals.js: the pedals as code. Their sound is in engines/fx (copied from the music site by scripts/get-pedals.cjs).
//   .pedal("worntape", { failure: .6, wow: "<.1 .8>" })     a knob left out stays at its default; knobs may be patterns
//   .pedal("drive", { model: "klon" }).pedal("tworooms")    several, one after another
//   .pedal("tworooms", 'Slow zoom')                          a preset; { preset: 'Slow zoom', mix: .4 } changes a knob of it
//   .pedal("looper", { press: "<tap tap ~ stop>" })          its buttons; "freeze:hold" holds one down, "freeze:up" lets it go
// A menu knob takes a number (from 0) or part of a name. In double quotes a name is one word: "tapereel"; in single quotes as it is written.
import { isPattern, Pattern, pure, reify, stack } from '@strudel/core';

export const FILES = ['dsp', 'mods-beads-tables', 'mods-beads', 'mods-blocks', 'mods-clouds', 'mods-freeze', 'mods-loops', 'mods-models', 'mods-models-delay', 'mods-models-drive', 'mods-models-filter', 'mods-models-verb', 'mods-mood', 'mods-stretch', 'mods-texture', 'mods-wear'].map((f) => `/engines/fx/${f}.js`);
const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
const own = (o, k) => o != null && Object.hasOwn(o, k);

const types = Object.values(globalThis.FxCore.types).filter((t) => t.id !== 'abswitch' && ['ins', 'outs'].every((x) => ['L', 'R'].every((c) => t[x].some((p) => p.id === c))) && !['in', 'out'].includes(t.id));
// name -> { id, name, about, group, params, buttons, presets }
export const PEDALS = Object.fromEntries(types.map((t) => [t.id, { id: t.id, name: t.name, about: t.about, group: t.group, params: t.params.filter((p) => p.ui !== 'hide'), all: t.params, buttons: BUTTONS()[t.id] || [], presets: globalThis.FxPresets[t.id] || {} }]));
function BUTTONS() { return {
  grainstring: ['freeze', 'seed', 'forget'], grains: ['freeze', 'trigger'], freezesynth: ['press'], sustainpedal: ['full', 'half'], blkcapture: ['start', 'done', 'clear'], fourblocks: ['bypass', 'gesture'],
  livingloop: ['rec', 'right', 'undo', 'redo', 'delete', 'modA', 'modB'], memorydelay: ['loop', 'scan', 'tap', 'clear'], threeheads: ['soft'], tworooms: ['loop', 'dub', 'wet', 'freeze'], looporhold: ['on', 'rec'],
  twinloops: ['loop1', 'stop1', 'clear1', 'loop2', 'stop2', 'clear2'], timebend: ['hold', 'onoff', 'drift'], graindelay: ['freeze', 'freezeonoff'], looper: ['tap', 'stop', 'clear', 'undo', 'reverse', 'half'], worntape: ['aux', 'bypass'], badconnection: ['freeze', 'bypass'] }; }

export function find(name) {
  const n = norm(name), p = own(PEDALS, name) ? PEDALS[name] : Object.values(PEDALS).find((x) => norm(x.name) === n);
  if (!p) throw new Error(`There is no pedal called "${name}". Pedals: ${Object.keys(PEDALS).join(', ')}`);
  return p;
}
function menu(p, v) { // a name from a knob's menu -> its number
  const opts = p.opts.map(norm), n = norm(v); let i = opts.indexOf(n); if (i < 0) i = opts.findIndex((o) => n && o.startsWith(n)); if (i < 0) i = opts.findIndex((o) => n && o.includes(n));
  if (i < 0) throw new Error(`The knob "${p.id}" has no "${v}". It has: ${p.opts.join(', ')}`); return i;
}
function value(p, v) {
  if (typeof v === 'boolean') v = +v; if (Array.isArray(v)) v = v.join(' ');
  if (p.opts && typeof v === 'string' && !/^\d+$/.test(v)) return menu(p, v);
  const x = Number(v); if (!Number.isFinite(x)) throw new Error(`The knob "${p.id}" takes a number, not "${v}"`);
  return p.opts ? Math.max(0, Math.min(p.opts.length - 1, Math.round(x))) : Math.max(p.min ?? x, Math.min(p.max ?? x, x));
}
function preset(pedal, name) {
  const all = Object.keys(pedal.presets), n = norm(name), k = all.find((x) => norm(x) === n) || all.find((x) => norm(x).startsWith(n));
  if (!n || !k) throw new Error(`The pedal "${pedal.id}" has no preset called "${name}". ${all.length ? 'Presets: ' + all.join(', ') : 'It has none.'}`); return pedal.presets[k];
}
// one pedal of a note's board -> every knob's number
export function settings({ id, preset: name, knobs }) {
  const from = name == null ? {} : preset(PEDALS[id], name), out = {};
  for (const p of PEDALS[id].all) out[p.id] = own(knobs, p.id) ? knobs[p.id] : from[p.id] ?? p.def ?? 0;
  return out;
}

const pat = (x) => (isPattern(x) ? x : typeof x === 'string' ? pure(x) : reify(x));
const now = (x) => x.queryArc(0, 16).map((h) => h.value); // what a pattern has in its first cycles: mistakes are told at once, not when they come
Pattern.prototype.pedal = function (name, knobs = {}) {
  const p = find(pat(name).firstCycle(true)[0]?.value);
  if (typeof knobs === 'string' || isPattern(knobs)) knobs = { preset: knobs };
  let out = this.fmap((v) => ({ ...(v && typeof v === 'object' ? v : { value: v }), nextpedal: { id: p.id, knobs: {} } }));
  const each = (x, put) => { out = out.fmap((v) => (w) => ({ ...v, nextpedal: put(v.nextpedal, w) })).appLeft(x); };
  for (const [k, v] of Object.entries(knobs)) {
    if (k === 'press') continue;
    if (k === 'preset') { now(pat(v)).forEach((x) => preset(p, [x].flat().join(' '))); each(pat(v), (b, x) => ({ ...b, preset: [x].flat().join(' ') })); continue; }
    const knob = p.params.find((x) => x.id === k); if (!knob) throw new Error(`The pedal "${p.id}" has no knob called "${k}". Knobs: ${p.params.map((x) => x.id).join(', ')}`);
    now(pat(v)).forEach((x) => value(knob, x)); each(pat(v), (b, x) => ({ ...b, knobs: { ...b.knobs, [k]: value(knob, x) } }));
  }
  out = out.fmap(({ nextpedal, ...v }) => { const board = [...(v.board || []), nextpedal]; return { ...v, board, pedal: board.map((b) => b.id).join('>') }; });
  if (knobs.press == null) return out;
  const button = (x) => { const [what, how] = [x].flat(), b = p.buttons.find((y) => norm(y) === norm(what)); if (!b || (how && !['hold', 'up'].includes(how))) throw new Error(`The pedal "${p.id}" has no button called "${[x].flat().join(':')}". Buttons: ${p.buttons.join(', ') || 'none'}`); return { do: b, ...(how ? { [how]: true } : {}) }; };
  now(pat(knobs.press)).forEach(button);
  return stack(out, pat(knobs.press).fmap((x) => ({ press: { id: p.id, message: button(x) } })));
};
