// SPDX-License-Identifier: AGPL-3.0-or-later
// knows.js: what the app can say about a place in the code, and what could be written there. The words come from the lists the app itself
// plays from (pedals, sounds, presets, the Explore panel, Strudel's reference), so a new pedal or preset is here without more work.
//   about(at)   -> { name, form, text, more, facts: [[name, value, is it the one at the cursor]], example, ideas: [[name, code]] } or null      at: from context.js
//   choices(at) -> { list: [{ v: what to write, label, detail, item? }], from, to, title } or null
import { ambientInfo } from './ambient.js';
import { chordSounds, hasBand, lists, PARTS } from './band.js';
import { catalog } from './catalog.js';
import { grooveInfo, grooveNames } from './grooves.js';
import { find as pedalNamed, PEDALS } from './pedals.js';
import REFERENCE from './reference.json';

const num = (v) => String(Math.round(v * 1000) / 1000), norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
const OWN = {
  pedal: ['.pedal("name", { knob: value })', 'Sends the sound through a pedal. Several go one after another: .pedal("drive").pedal("tworooms"). A knob you leave out stays where the pedal has it, and a knob can be a pattern: { mix: "<.1 .8>" }.'],
  ambient: ["ambient('preset', { setting: value, over: seconds })", 'Plays the Ambient Generator until Stop. Each change takes the time in over. For a piece with steps, write ambient((a) => { a.go(…) }).'],
  'ambient.go': ["a.go('preset', { over: '0:30', hold: '2:00' })", 'The next step of the program: go to this preset in the time over, and stay for the time hold.'],
  'ambient.change': ['a.change({ setting: value, over: 20, hold: 30 })', 'The next step of the program: change only these settings and keep the rest.'],
  'ambient.wait': ["a.wait('1:00')", 'Stay longer where the program is.'],
  practice: ['practice((p) => { … })', 'A practice session with repeats, breaks and tempo changes. It stops by itself. With { loop: true } it goes round.'],
  'practice.play': ['p.play(music, { bpm: 80, times: 2 })', 'Plays the music. bpm: one tempo, or two to speed up on the way, [60, 120]. times, or for: \'2:00\'. bars: how long the music is. click: true adds a click. name: what the screen says.'],
  'practice.rest': ['p.rest(bars, { click: true })', 'Bars for you to answer in, with or without a click.'],
  'practice.countIn': ['p.countIn(bars)', 'Bars of clicks, in the tempo of what comes next.'],
  'practice.break': ["p.break('1:00')", 'Time off.'],
  abc: ['abc`K:Am\\nA2 c2 e2 c2 |`', 'A melody in ABC notation. One bar is one cycle.'],
  deg: ['deg("1 3 5 3")', 'The notes of a scale, counted from 1. Write .scale( ) after it. 8 is home an octave up, and it goes on: 13, 15. b3 is a half step lower, #4 a half step higher. A minus means the octave below: -7 is the next note down from 1. Strudel\'s own n("0 2 4 2") is the same notes counted from 0.'],
  groove: ['groove("name", "part")', 'A groove sent in by the page around the app. Without a part, all of it.'],
  part: ['.part("bass drums")', 'Only these players of the band or of a groove.'],
  band: ["band('Dm7 | G7 | C', { style: 'bossa' })", hasBand() ? 'The Backing Track band plays these chords. Bars stand between |, and the chords in a bar share it equally.' : 'The band is not in this copy of the app.'],
};
const BAND_KEYS = { style: 'The style of the whole band', bass: 'The bass line', rhythm: 'The rhythm of the chords', drums: 'The drum groove', congas: 'The conga pattern', on: 'What the chords are played on', second: 'A second chord player', voicing: 'How the chords are spread', transpose: 'Up or down, in half steps', seed: 'Another number gives another performance', choruses: 'So many times through, then an ending', swing: '.5 is even, .67 is triplet swing', feel: 'Swing or even eighths', fills: 'How many drum fills', level: 'How hard they play, 0 to 1', variation: 'How much they vary, 0 to 1', rest: 'Who does not play', meter: 'Such as 3/4', loose: '0 is as exact as a machine' };
const PLAY_KEYS = { bpm: 'Beats a minute, or two numbers to speed up', times: 'So many times', for: "So long, such as '2:00'", bars: 'How many bars the music has', click: 'true adds a click', name: 'What the screen says' };
const TIME_KEYS = { over: 'How long the change takes, in seconds or as 1:30', hold: 'How long to stay there' }, AMBIENT_MORE = { volume: 'The loudness of it all, 0 to 4', chord: 'The drone in ABC, in single quotes', notes: 'The notes of the melody in ABC, in single quotes' };
const SCALES = ['major', 'minor', 'dorian', 'phrygian', 'lydian', 'mixolydian', 'locrian', 'harmonic minor', 'melodic minor', 'major pentatonic', 'minor pentatonic', 'blues', 'whole tone', 'chromatic', 'bebop', 'altered', 'phrygian dominant', 'lydian dominant', 'diminished', 'augmented', 'hirajoshi', 'in-sen', 'iwato', 'kumoijoshi', 'pelog', 'flamenco', 'double harmonic major', 'hungarian minor', 'ritusen', 'egyptian'];
const SIGN = { '~': 'Rest', '[': 'Two in one place', ']': 'Two in one place', '*': 'Repeat inside', '@': 'Longer', '!': 'Again', ',': 'At the same time', '<': 'One each bar', '>': 'One each bar', '/': 'Every other time', '?': 'By chance', '|': 'Either one', '(': 'Euclid', ')': 'Euclid' };

// name -> Strudel's entry; also by its other names
const REF = new Map(); for (const r of REFERENCE) REF.set(r.n, r); for (const r of REFERENCE) for (const a of r.a.split(/,\s*/)) if (a && !REF.has(a)) REF.set(a, r);
const ITEMS = catalog(), PLAIN = new Map(); // .lpf -> our own entries that begin with it, in plain words
for (const x of ITEMS) if (!x.all && !x.pedal && x.kind !== 'band') { const m = /^(?:\w+:\s*)?\.?([A-Za-z_]\w*)\(/.exec(x.code); if (m && (x.code[0] === '.' || x.at !== 'layer')) PLAIN.set(m[1], [...(PLAIN.get(m[1]) || []), x]); }
const MINI = new Map(ITEMS.filter((x) => x.type === 'In the quotation marks').map((x) => [x.name, x]));
let sounds = new Map(), banks = []; // told by the app when the sounds are there
export function knowSounds(items) {
  sounds = new Map(items.filter((x) => x.kind === 'sound').map((x) => [x.name.toLowerCase(), x])); const n = {};
  for (const x of sounds.values()) { const m = /^(.+)_([a-z]{2,4})$/.exec(x.name); if (m && /^(bd|sd|hh|oh|cp|rim|cr|rd|ht|mt|lt|cb|sh|tb|perc|misc|fx|brk)$/.test(m[2])) (n[m[1]] ||= []).push(m[2]); } banks = Object.entries(n).map(([v, l]) => ({ v, detail: l.join(' ') }));
}
const methodOf = (fn, outer) => { for (const o of ['practice', 'ambient']) if (outer.includes(o) && OWN[o + '.' + fn]) return o + '.' + fn; return fn; };
const pedalOf = (name) => { try { return name ? pedalNamed(name) : null; } catch { return null; } };
const knobRange = (k) => (k.opts ? k.opts.join(', ') : `${num(k.min ?? 0)} to ${num(k.max ?? 1)}${k.unit ? ' ' + k.unit : ''}`), knobNow = (k) => (k.opts ? k.opts[k.def ?? 0] : num(k.def ?? 0));
const settingRange = (k) => (k.opts ? k.opts.map((o) => o[1]).join(', ') : `${num(k.min)} to ${num(k.max)}`);
const ambientKnobs = () => Object.values(ambientInfo().w ? ambientInfo().knobs : {}), ambientPresets = () => (ambientInfo().w ? ambientInfo().presets : []);
const soundLine = (x) => [x.type, x.set, x.sound.versions > 1 ? `${x.sound.versions} versions, ${x.name}:0 to ${x.name}:${x.sound.versions - 1}` : ''].filter(Boolean).join(' · ');

function pedalDoc(p, key) {
  const k = key && p.params.find((x) => x.id === key), ref = 'pedal-' + p.id;
  if (k) return { ref, name: k.id, form: `.pedal("${p.id}", { ${k.id}: ${k.opts ? `'${k.opts[k.def ?? 0]}'` : num(k.def ?? 0)} })`, text: [k.name && norm(k.name) !== norm(k.id) ? k.name + '.' : '', `A knob of ${p.name}: ${knobRange(k)}. It is ${knobNow(k)} unless you say.`].join(' ').trim() };
  if (key === 'press') return { ref, name: 'press', form: `.pedal("${p.id}", { press: "<${p.buttons[0] || 'tap'} ~>" })`, text: p.buttons.length ? `Presses the buttons of ${p.name}: ${p.buttons.join(', ')}. ":hold" keeps one down and ":up" lets it go.` : `${p.name} has no buttons.`, facts: knobs(p) };
  if (key === 'preset') return { ref, name: 'preset', form: `.pedal("${p.id}", { preset: 'name', knob: value })`, text: 'Starts from a preset, and changes only the knobs you name.', facts: knobs(p) };
  return { ref, name: p.name, form: `.pedal("${p.id}", { ${p.params.slice(0, 2).map((x) => `${x.id}: …`).join(', ')} })`, text: p.about || '', facts: knobs(p), heads: ['Knob', 'From, to', 'Unless you say'] };
}
const knobs = (p, key) => p.params.map((k) => [k.id, knobRange(k), knobNow(k), k.id === key]);
function bandChoices(key) {
  const L = lists(), l = key === 'on' || key === 'second' ? chordSounds() : L[key]; if (l) return l.map((e) => ({ v: e.id, detail: e.label, text: e.desc }));
  return { fills: ['auto', 'busy', 'none'].map((v) => ({ v })), rest: Object.values(PARTS).map((v) => ({ v })) }[key] || null;
}

// ---- a function, by its name
function functionDoc(fn, outer = []) {
  const id = methodOf(fn, outer), own = Object.hasOwn(OWN, id) ? OWN[id] : null, r = REF.get(fn), plain = PLAIN.get(fn) || []; if (!own && !r && !plain.length) return null;
  const p = r?.p || [], chained = r ? !!r.c : plain[0]?.code[0] === '.', ours = plain.find((x) => x.about && new RegExp('^\\.?' + fn + '\\([^()]*\\)$').test(x.code) && !/^(\d+ (notes|BPM|hits|steps)|All notes|Every number|About \d)/.test(x.about)), ideas = plain.slice(0, 8).map((x) => [x.name, x.code, x.about]);
  return { name: fn, form: own?.[0] || (p.length ? `${chained ? '.' : ''}${fn}(${p.map((x) => x[0]).join(', ')})` : r?.c || plain[0]?.code || fn), text: own?.[1] || (ours || !r ? (ours || plain[0]).about + '.' : r.d), more: !own && ours ? r?.d || '' : '',
    facts: own ? [] : p.filter((x) => x[1]).map((x) => [x[0], x[1], '', false]), ideas, example: own ? '' : r?.x[0] || '', aka: r && !own ? [r.n, ...r.a.split(/,\s*/)].filter((x) => x && x !== fn).join(', ') : '' };
}
const PAGE = { ambient: 'ambient', practice: 'practice', band: 'band', abc: 'abc', part: 'band', deg: 'deg' }; // function -> its place on the reference page
export function about(at) { const d = find(at); if (d && !d.ref && at.fn) { const r = PAGE[methodOf(at.fn, (at.outer || []).slice(0, -1)).split('.')[0]]; if (r) d.ref = r; } return d; }
function find(at) {
  if (!at || at.kind === 'comment') return null;
  if (at.kind === 'label') return { name: at.word + ':', form: `${at.word}: s("bd sd")`, text: 'The name of a layer. Put _ in front of it to silence the layer.' };
  if (at.kind === 'name') return (at.fn && functionDoc(at.fn, at.within.outer)) || (at.within.fn ? find({ ...at.within, kind: at.within.inObject ? 'value' : 'call' }) : null);
  if (!at.fn) return null;
  const key = at.kind === 'key' ? at.word : at.key, id = methodOf(at.fn, at.outer.slice(0, -1));
  if (id === 'pedal') { const p = pedalOf(at.arg === 0 && at.kind === 'string' ? at.all.text : at.first); if (p) { const d = pedalDoc(p, key); if (at.kind === 'string' && at.arg === 1 && !key && p.presets[at.all.text]) d.text = `“${at.all.text}” is a preset of ${p.name}. ${d.text}`; return d; } }
  if (/^ambient/.test(id) && key) {
    const k = ambientKnobs().find((x) => x.id === key), t = TIME_KEYS[key] || AMBIENT_MORE[key];
    if (k) return { name: key, form: `{ ${key}: ${k.opts ? `'${k.opts[0][1]}'` : num(k.def ?? k.min)} }`, text: `${k.name}, a setting of the Ambient Generator: ${settingRange(k)}.`, facts: [] }; if (t) return { name: key, form: `{ ${key}: … }`, text: t + '.' };
  }
  if (id === 'band' && BAND_KEYS[key]) { const e = at.kind === 'string' && bandChoices(key)?.find((x) => norm(x.v) === norm(at.all.text)); return { name: e ? e.detail || e.v : key, form: `band('…', { ${key}: ${/^(transpose|seed|choruses|swing|level|variation|loose)$/.test(key) ? '…' : `'${e ? e.v : '…'}'`} })`, text: e?.text || BAND_KEYS[key] + '.' }; }
  if (id === 'practice.play' && PLAY_KEYS[key]) return { name: key, form: `p.play(music, { ${key}: … })`, text: PLAY_KEYS[key] + '.' };
  if (at.kind === 'string' && !/^(ambient|band|abc)/.test(id)) {
    if (/^(s|sound)$/.test(id)) { const x = sounds.get(at.word.toLowerCase()) || [...sounds.values()].find((y) => at.word && y.name.toLowerCase().endsWith('_' + at.word.toLowerCase())); if (x) return { name: x.name, form: `s("${x.name}")`, text: soundLine(x) + '.', hear: x }; }
    const sign = !at.word && at.char && MINI.get(SIGN[at.char]); if (sign) return { name: sign.code.trim() + '  ' + sign.name, form: sign.hear, text: sign.about + '.', hear: sign };
    if (id === 'scale') { const d = functionDoc('scale'); return { ...d, name: 'scale ' + at.all.text, text: 'Numbers become the notes of this scale. In deg( ) the first note is 1, in n( ) it is 0. Write the home note, a colon and the scale; in a name of two words, a colon takes the place of the space.', more: '' }; }
  }
  return functionDoc(at.fn, at.outer.slice(0, -1));
}

// ---- what could be written here
const NAMES = (() => { // every function: ours first, then Strudel's
  const out = new Map(), put = (v, detail, chain, ours) => { if (!out.has(v)) out.set(v, { v, detail, chain, ours, fn: true }); };
  for (const k of ['pedal', 'part']) put(k, k === 'pedal' ? 'Sends the sound through a pedal' : 'Only some players', true, true); for (const [k, d] of [['ambient', 'The Ambient Generator'], ['practice', 'A practice session'], ['band', 'The Backing Track band'], ['abc', 'A melody in ABC'], ['deg', 'Notes of a scale, counted from 1'], ['groove', 'A groove by its name']]) if (k !== 'band' || hasBand()) put(k, d, false, true);
  for (const [k, l] of PLAIN) put(k, l[0].about, l[0].code[0] === '.', true); for (const r of REFERENCE) { put(r.n, r.d, !!r.c, false); for (const a of r.a.split(/,\s*/)) if (/^\w+$/.test(a)) put(a, 'The same as ' + r.n, !!r.c, false); }
  return [...out.values()];
})();
const keyList = (o) => Object.entries(o).map(([v, detail]) => ({ v, detail, key: true }));
export function choices(at) {
  if (!at || at.kind === 'comment' || at.kind === 'label') return null;
  const word = { from: at.from, to: at.to }, whole = at.all && { from: at.all.from, to: at.all.to };
  if (at.kind === 'name') {
    const inside = ['practice', 'ambient'].find((o) => at.within.outer.includes(o)), steps = at.dot && inside ? Object.keys(OWN).filter((k) => k.startsWith(inside + '.')).map((k) => ({ v: k.split('.')[1], detail: OWN[k][1], fn: true, ours: true })) : [];
    return { title: at.dot ? 'What can follow' : 'Functions', list: [...steps, ...NAMES.filter((x) => (at.dot ? x.chain : true))], ...word, called: at.called != null, many: true };
  }
  const id = methodOf(at.fn, at.outer.slice(0, -1)), key = at.key;
  if (at.kind === 'key') {
    const l = id === 'pedal' ? (pedalOf(at.first) ? [...pedalOf(at.first).params.map((k) => ({ v: k.id, detail: `${knobRange(k).slice(0, 60)}`, key: true, quoted: !!k.opts })), ...(Object.keys(pedalOf(at.first).presets).length ? [{ v: 'preset', detail: 'Start from a preset', key: true, quoted: true }] : []), ...(pedalOf(at.first).buttons.length ? [{ v: 'press', detail: 'Press its buttons', key: true, quoted: true }] : [])] : null)
      : /^ambient(\.go|\.change)?$/.test(id) ? [...keyList(id === 'ambient' ? { over: TIME_KEYS.over } : TIME_KEYS), ...keyList(AMBIENT_MORE).map((x) => ({ ...x, quoted: x.v !== 'volume' })), ...ambientKnobs().map((k) => ({ v: k.id, detail: `${k.name}: ${settingRange(k).slice(0, 50)}`, key: true, quoted: !!k.opts }))]
      : id === 'band' && hasBand() ? keyList(BAND_KEYS).map((x) => ({ ...x, quoted: !/^(transpose|seed|choruses|swing|level|variation|loose)$/.test(x.v) })) : id === 'practice.play' ? keyList(PLAY_KEYS) : null;
    return l && { title: id === 'pedal' ? 'Knobs' : 'Options', list: l, ...word, called: at.colon };
  }
  if (at.kind !== 'string') return null;
  if (id === 'pedal') {
    if (at.arg === 0) return { title: 'Pedals', list: Object.values(PEDALS).map((p) => ({ v: p.id, detail: p.name + (p.about ? ': ' + p.about : '') })), ...whole }; const p = pedalOf(at.first); if (!p) return null;
    if (key === 'preset' || !at.inObject) return { title: 'Presets', list: Object.keys(p.presets).map((v) => ({ v })), ...whole }; if (key === 'press') return { title: 'Buttons', list: p.buttons.map((v) => ({ v })), ...word };
    const k = p.params.find((x) => x.id === key); return k?.opts ? { title: k.name || k.id, list: k.opts.map((v) => ({ v })), ...whole } : null;
  }
  if (/^ambient(\.go)?$/.test(id) && !at.inObject) return at.arg === 0 ? { title: 'Presets', list: ambientPresets().map((v) => ({ v })), ...whole } : null;
  if (/^ambient/.test(id)) { const k = ambientKnobs().find((x) => x.id === key); return k?.opts ? { title: k.name, list: k.opts.map((o) => ({ v: o[1] })), ...whole } : null; }
  if (id === 'band') { const l = key && bandChoices(key); return l ? { title: BAND_KEYS[key], list: l, ...whole, many: l.length > 60 } : null; }
  if (id === 'groove') return { title: at.arg ? 'Parts' : 'Grooves', list: (at.arg ? grooveInfo(at.first)?.names || [] : grooveNames()).map((v) => ({ v })), ...whole }; if (id === 'part') return { title: 'Players', list: Object.values(PARTS).map((v) => ({ v })), ...word };
  if (/^(s|sound)$/.test(id)) { const text = at.all.text.slice(0, at.from - at.all.from); return /:$/.test(text) ? null : { title: 'Sounds', list: [...sounds.values()].map((x) => ({ v: x.name, detail: soundLine(x), item: x })), ...word, many: true, near: (() => { const me = sounds.get(at.word.toLowerCase()); return me ? { title: 'More ' + me.type.toLowerCase(), list: [...sounds.values()].filter((x) => x.type === me.type).sort((a, b) => (b.set === me.set) - (a.set === me.set)).map((x) => ({ v: x.name, detail: soundLine(x) })) } : null; })() }; }
  if (id === 'bank') return { title: 'Drum machines', list: banks, ...word, many: banks.length > 60 };
  if (id === 'scale') { const from = at.all.from + at.all.text.indexOf(':') + 1, typed = at.all.text.includes(':') && at.from >= from && !/[<\s]/.test(at.all.text); return { title: 'Scales', list: SCALES.map((x) => ({ v: (typed ? '' : 'C4:') + x.replace(/ /g, ':') })), from: typed ? from : at.from, to: typed ? at.all.to : at.to }; }
  if (id === 'vowel') return { title: 'Vowels', list: [...'aeiou'].map((v) => ({ v })), ...word };
  return null;
}

// ---- everything that is ours, for the reference page (scripts/reference-page.mjs writes it)
export function reference() {
  const own = (k) => ({ id: k, name: k.split('.').pop(), form: OWN[k][0], text: OWN[k][1] }), pairs = (o) => Object.entries(o), entry = (e) => ({ id: e.id, name: e.label, text: (e.desc || '').replace(/ \(shown\)/g, '') });
  return {
    functions: Object.fromEntries(Object.keys(OWN).map((k) => [k, own(k)])),
    pedals: Object.values(PEDALS).map((p) => ({ id: p.id, name: p.name, group: p.group, text: p.about || '', presets: Object.keys(p.presets), buttons: p.buttons, knobs: p.params.map((k) => ({ id: k.id, name: k.name || k.id, range: knobRange(k), now: String(knobNow(k)) })) })),
    band: { options: pairs(BAND_KEYS), sounds: chordSounds().map((x) => [x.id, x.label]), players: Object.values(PARTS), fills: bandChoices('fills').map((x) => x.v), voicings: hasBand() ? Object.fromEntries(pairs(globalThis.BandCatalog.voicings).map(([k, v]) => [k, Object.keys(v)])) : {}, lists: Object.fromEntries(pairs(lists()).map(([k, l]) => [k, l.map(entry)])), groups: Object.fromEntries(lists().style.map((e) => [e.id, e.group])) },
    practice: pairs(PLAY_KEYS), ambient: { times: pairs(TIME_KEYS), more: pairs(AMBIENT_MORE), presets: ambientPresets(), settings: ambientKnobs().map((k) => ({ id: k.id, name: k.name, range: settingRange(k), now: k.opts ? '' : num(k.def ?? k.min) })) },
  };
}
