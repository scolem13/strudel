// SPDX-License-Identifier: AGPL-3.0-or-later
// knows.js: what the app can say about a place in the code, and what could be written there. The words come from the lists the app itself
// plays from (pedals, sounds, presets, the Explore panel, Strudel's reference), so a new pedal or preset is here without more work.
//   about(at)   -> { name, form, text, more, facts: [[name, value, is it the one at the cursor]], example, ideas: [[name, code]] } or null      at: from context.js
//   choices(at) -> { list: [{ v: what to write, label, detail, item? }], from, to, title } or null
import { ambientInfo } from './ambient.js';
import { AMP, ampNamed, BARS, DRAWBARS, KNOBS as AMP_KNOBS, knobsOf, PERCUSSION, SPEEDS } from './amps.js';
import { bassSounds, chordSounds, hasBand, lists, MIX, PARTS } from './band.js';
import { kept, rigNames } from './presets.js';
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
  deg: ['deg("1 3 5 3")', 'The notes of a scale, counted from 1. Write .scale( ) after it. 8 is home an octave up, and it goes on: 13, 15. b3 is a half step lower, #4 a half step higher. A minus means the octave below: -7 is the next note down from 1. To count in the chords instead of a scale, write .over(\'Dm7 | G7\') in place of .scale( ). Strudel\'s own n("0 2 4 2") is the same notes counted from 0.'],
  over: ['deg("1 3 5 7").over(\'Dm7 | G7 | C^7\')', 'The numbers of deg( ) counted in the chord that sounds: 1 is its root, 3 5 7 its 3rd, 5th and 7th, 2 4 6 the notes of its scale between them, 9 11 13 an octave up. b9 and #11 are a half step from the note the chord has. Give it chords, a tune in ABC, or a band: const b = band(\'…\') and then .over(b). Every 1 is the first one from c4 up; { from: \'e1\' } starts lower, for a bass line.'],
  rig: ['rig(\'my organ\', (x) => x.s("hammond").leslie("fast"))', 'Gives a sound a name, with its amp, pedals and everything else. To use it on any notes: .rig("my organ"). Keep, in the bar under the code, puts it in this browser for your other pieces. Names of one word can go in a pattern: .rig("<clean dirty>"). A copied link takes along the rigs it needs.'],
  groove: ['groove("name", "part")', 'A groove sent in by the page around the app. Without a part, all of it.'],
  part: ['.part("bass drums")', 'Only these players of the band or of a groove.'],
  amp: ['.amp("tweed", { drive: .6 })', 'Puts any sound through an amplifier, before the pedals. It takes the place of the amp the sound has already. .amp({ drive: .8 }) turns the knobs of the sound\'s own amp, and .amp("none") takes the amp away. Knobs can be patterns: { drive: "<.3 .8>" }. Notes with one amp share it and its knobs; .orbit(2) gives another. With a number, .amp(.5) is Strudel\'s own: a loudness.'],
  drawbars: ['.drawbars("888000000")', 'The nine drawbars of the organ, from left to right as on the instrument: 0 is in, 8 is all the way out. For .s("hammond") and for the band with { on: \'hammond\' }. A pattern changes them as the notes go: "<888000000 888888888>".'],
  leslie: ['.leslie("<slow fast>")', 'The speed of the organ\'s turning speaker: slow, fast or stop. It takes a moment to speed up. In the band the organist works it until you write this; "auto" gives it back. A sound without an amp goes through the speaker too; for one that has an amp, write .amp("rotary") first.'],
  swell: ['.swell(.7)', 'The organ\'s volume pedal, 0 to 1. It is never silent, and further open it also gets rougher. An organ has no touch, so this is its loud and soft. In the band the organist works it until you write this.'],
  percussion: ['.percussion("3rd")', 'A short ping at the start of the organ\'s notes: 2nd, 3rd or off. After a colon: fast or slow, soft or loud, as in "3rd:slow". Only notes struck while no other key is down have it. The highest drawbar is silent while it is on.'],
  keyclick: ['.keyclick(.5)', 'The click at the start of the organ\'s notes, 0 to 1. It is .5 unless you say.'],
  band: ["band('Dm7 | G7 | C', { style: 'bossa' })", hasBand() ? 'The Backing Track band plays these chords. Bars stand between |, and the chords in a bar share it equally. .part(\'bass\') is one player alone, for a sound, an amp or a pedal of its own: .part(\'bass\').s("sawtooth").amp("bass"). The same inside the band is mix. For sections, give the chords names: band({ A: \'Dm7 | G7\', B: \'Fm7 | Bb7\' }, { form: \'A A B A\' }). Under the code, Expand writes out what the style chose, and Players gives each player a line.' : 'The band is not in this copy of the app.'],
};
const BAND_KEYS = { style: 'The style of the whole band', bass: 'The bass line', bassOn: 'What the bass is played on. For any other sound: .part(\'bass\').s("sawtooth")', rhythm: 'The rhythm of the chords', drums: 'The drum groove', congas: 'The conga pattern', on: 'What the chords are played on', second: 'A second chord player', voicing: 'How the chords are spread', transpose: 'Up or down, in half steps', seed: 'Another number gives another performance', choruses: 'So many times through, then an ending', swing: '.5 is even, .67 is triplet swing', feel: 'Swing or even eighths', fills: 'How many drum fills', level: 'How hard they play, 0 to 1', variation: 'How much they vary, 0 to 1', rest: 'Who does not play', meter: 'Such as 3/4', loose: '0 is as exact as a machine', mix: 'The sound, amp, pedals and loudness of each player', form: 'The order of the sections', sections: 'What changes in a section: another style, another groove, other sounds', intro: 'Bars before the top, played once: a number of bars on the first chord, or chords', stops: 'Bars of the form, counted from 1, where the band hits the first beat and is silent' };
const BAND_EX = { mix: "band('Dm7 | G7', { mix: { bass: { s: 'ebass', amp: 'bass' }, chords: { level: .7 } } })", form: "band({ A: 'Dm7 | G7', B: 'Fm7 | Bb7' }, { form: 'A A B A' })", sections: "band({ A: '…', B: '…' }, { form: 'A A B A', sections: { B: { style: 'bossa', stops: '4' } } })", intro: "intro: 4     intro: 'Em7 | A7'     intro: { bars: 4, only: 'drums' }", stops: "band('Dm7 | G7 | C^7 | A7', { stops: '4' })" };
const INTRO_KEYS = { bars: 'How many bars, on the first chord', chords: 'Chords of its own, in single quotes', only: 'Who plays: drums, or bass drums' }, PLAYERS = { bass: 'The bass', chords: 'The piano, guitar or organ', chords2: 'The second chord player', drums: 'The drums', congas: 'The congas' }, NOT_TEXT = /^(transpose|seed|choruses|swing|level|variation|loose|mix|sections|intro|bars)$/;
const SECTION_KEYS = () => Object.fromEntries(Object.entries(BAND_KEYS).filter(([k]) => !/^(transpose|seed|choruses|meter|loose|mix|form|sections|intro)$/.test(k)));
// a place inside mix, sections or intro of a band -> { at: the same place as if it stood by itself, keys: the names that can go here, what }
function inBand(at) {
  const p = at.fn === 'band' && at.path?.length > 1 ? at.path : null; if (!p) return null; const key = at.kind === 'key';
  if (p[0] === 'intro') return { keys: key && { ...INTRO_KEYS, ...SECTION_KEYS() }, name: key ? at.word : p[1], band: p[1] }; if (p[0] === 'sections') return p.length === 2 ? { keys: null, what: 'sections' } : { keys: key && SECTION_KEYS(), name: key ? at.word : p[2], band: p[2] };
  if (p[0] !== 'mix') return null; if (p.length === 2) return { keys: key && PLAYERS, what: 'mix', braces: true }; if (p.length === 3 && key) return { keys: MIX, name: at.word, mix: p[1] };
  return { name: p[2], mix: p[1], at: p.length === 3 ? { ...at, fn: p[2], outer: [p[2]], arg: 0, inObject: false, key: null, path: [] } : { ...at, fn: p[2], outer: [p[2]], arg: 1, inObject: true, key: p[3], first: at.list, path: [] } };
}
const PLAY_KEYS = { bpm: 'Beats a minute, or two numbers to speed up', times: 'So many times', for: "So long, such as '2:00'", bars: 'How many bars the music has', click: 'true adds a click', name: 'What the screen says' };
const TIME_KEYS = { over: 'How long the change takes, in seconds or as 1:30', hold: 'How long to stay there' }, AMBIENT_MORE = { volume: 'The loudness of it all, 0 to 4', chord: 'The drone in ABC, in single quotes', notes: 'The notes of the melody in ABC, in single quotes' };
const SCALES = ['major', 'minor', 'dorian', 'phrygian', 'lydian', 'mixolydian', 'locrian', 'harmonic minor', 'melodic minor', 'major pentatonic', 'minor pentatonic', 'blues', 'whole tone', 'chromatic', 'bebop', 'altered', 'phrygian dominant', 'lydian dominant', 'diminished', 'augmented', 'hirajoshi', 'in-sen', 'iwato', 'kumoijoshi', 'pelog', 'flamenco', 'double harmonic major', 'hungarian minor', 'ritusen', 'egyptian'];
const SIGN = { '~': 'Rest', '[': 'Two in one place', ']': 'Two in one place', '*': 'Repeat inside', '@': 'Longer', '!': 'Again', ',': 'At the same time', '<': 'One each bar', '>': 'One each bar', '/': 'Every other time', '?': 'By chance', '|': 'Either one', '(': 'Euclid', ')': 'Euclid' };

// name -> Strudel's entry; also by its other names
const REF = new Map(); for (const r of REFERENCE) REF.set(r.n, r); for (const r of REFERENCE) for (const a of r.a.split(/,\s*/)) if (a && !REF.has(a)) REF.set(a, r);
const ITEMS = catalog(), PLAIN = new Map(); // .lpf -> our own entries that begin with it, in plain words
for (const x of ITEMS) if (!x.all && !x.pedal && x.kind !== 'band' && x.kind !== 'how') { const m = /^(?:\w+:\s*)?\.?([A-Za-z_]\w*)\(/.exec(x.code); if (m && (x.code[0] === '.' || x.at !== 'layer')) PLAIN.set(m[1], [...(PLAIN.get(m[1]) || []), x]); }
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
  if (key === 'bassOn') return bassSounds().map((e) => ({ v: e.id, detail: e.label })); const L = lists(), l = key === 'on' || key === 'second' ? chordSounds() : L[key]; if (l) return l.map((e) => ({ v: e.id, detail: e.label, text: e.desc }));
  if (key === 'only') return Object.values(PARTS).map((v) => ({ v })); return { fills: ['auto', 'busy', 'none'].map((v) => ({ v })), rest: Object.values(PARTS).map((v) => ({ v })) }[key] || null;
}

// ---- amps and the organ
const ampOfCall = (at) => { try { return ampNamed(at.arg === 0 && at.kind === 'string' && !at.inObject ? at.all.text : at.first); } catch { return null; } };
const ampKnobs = (a) => (a ? (a.inst ? knobsOf(a.inst) : []) : AMP_KNOBS), ampRow = (key) => (k) => [k.id, `${num(k.min)} to ${num(k.max)}`, k.def == null ? 'as made' : num(k.def), k.id === key];
function ampDoc(a, key) {
  const k = key && ampKnobs(a).find((x) => x.id === key), heads = ['Knob', 'From, to', 'Unless you say'], facts = ampKnobs(a).map(ampRow(key)), ref = 'amps';
  if (k) return { ref, name: k.id, form: `.amp(${a ? `"${a.id}", ` : ''}{ ${k.id}: ${num(k.def ?? k.min)} })`, text: `${k.name}: ${num(k.min)} to ${num(k.max)}.${k.id === 'drive' ? ' .5 is the amp as it was made.' : ['bass', 'mid', 'treble'].includes(k.id) ? ' .5 changes nothing.' : ''}`, facts, heads };
  return a ? { ref, name: a.name, form: `.amp("${a.id}"${a.inst ? ', { drive: .5 }' : ''})`, text: a.about + '.', facts, heads, ideas: [], more: '' } : { ref, name: 'amp', form: OWN.amp[0], text: OWN.amp[1], facts, heads, ideas: Object.values(AMP).map((x) => [x.name, `.amp("${x.id}")`, x.about]) };
}
const ORGAN = { drawbars: () => DRAWBARS, leslie: () => Object.entries(SPEEDS), percussion: () => Object.entries(PERCUSSION) }; // -> [[what to write, what it is]]
function organDoc(id, word) { const all = ORGAN[id]?.() || [], known = all.find(([v]) => v === word), d = { ref: 'organ', name: id, form: OWN[id][0], text: OWN[id][1], facts: [], ideas: all.map(([v, t]) => [t, `.${id}("${v}")`, t]) }; if (known) { d.form = `.${id}("${word}")`; d.text = `${known[1]}. ${d.text}`; } if (id === 'drawbars') { d.heads = ['Drawbar', 'Pitch', 'Out']; d.facts = BARS.map((b, i) => [String(i + 1), b, /^\d{9}$/.test(word || '') ? word[i] : '', false]); } return d; }

// ---- a function, by its name
function functionDoc(fn, outer = []) {
  const id = methodOf(fn, outer), own = Object.hasOwn(OWN, id) ? OWN[id] : null, r = REF.get(fn), plain = PLAIN.get(fn) || []; if (!own && !r && !plain.length) return null;
  const p = r?.p || [], chained = r ? !!r.c : plain[0]?.code[0] === '.', ours = plain.find((x) => x.about && new RegExp('^\\.?' + fn + '\\([^()]*\\)$').test(x.code) && !/^(\d+ (notes|BPM|hits|steps)|All notes|Every number|About \d)/.test(x.about)), ideas = plain.slice(0, 8).map((x) => [x.name, x.code, x.about]);
  return { name: fn, form: own?.[0] || (p.length ? `${chained ? '.' : ''}${fn}(${p.map((x) => x[0]).join(', ')})` : r?.c || plain[0]?.code || fn), text: own?.[1] || (ours || !r ? (ours || plain[0]).about + '.' : r.d), more: !own && ours ? r?.d || '' : '',
    facts: own ? [] : p.filter((x) => x[1]).map((x) => [x[0], x[1], '', false]), ideas, example: own ? '' : r?.x[0] || '', aka: r && !own ? [r.n, ...r.a.split(/,\s*/)].filter((x) => x && x !== fn).join(', ') : '' };
}
const PAGE = { ambient: 'ambient', practice: 'practice', band: 'band', abc: 'abc', part: 'band', deg: 'deg', over: 'over', rig: 'rigs', amp: 'amps', drawbars: 'organ', leslie: 'organ', swell: 'organ', percussion: 'organ', keyclick: 'organ' }; // function -> its place on the reference page
export function about(at) { const d = find(at); if (d && !d.ref && at.fn) { const r = PAGE[methodOf(at.fn, (at.outer || []).slice(0, -1)).split('.')[0]]; if (r) d.ref = r; } return d; }
function find(at) {
  if (!at || at.kind === 'comment') return null;
  if (at.kind === 'label') return { name: at.word + ':', form: `${at.word}: s("bd sd")`, text: 'The name of a layer. Put _ in front of it to silence the layer.' };
  if (at.kind === 'name' && at.fn === 'amp') return ampDoc(null); if (at.kind === 'name' && at.fn && PAGE[at.fn] === 'organ') return organDoc(at.fn);
  if (at.kind === 'name') return (at.fn && functionDoc(at.fn, at.within.outer || [])) || (at.within.fn ? find({ ...at.within, kind: at.within.inObject ? 'value' : 'call' }) : null);
  if (!at.fn) return null;
  const sub = inBand(at); if (sub) {
    if (sub.mix && /^(amp|pedal|drawbars|leslie|percussion|swell|keyclick|s)$/.test(sub.name) && (sub.at || at.kind === 'key')) { const d = sub.at && find(sub.at); if (d) return d; }
    if (sub.mix && MIX[sub.name]) return { ref: 'mix', name: sub.name, form: `mix: { ${sub.mix}: { ${sub.name}: … } }`, text: MIX[sub.name] + '.' };
    if (INTRO_KEYS[sub.name] && at.path[0] === 'intro') return { ref: 'sections', name: sub.name, form: BAND_EX.intro, text: INTRO_KEYS[sub.name] + '.' }; if (BAND_KEYS[sub.name]) return find({ ...at, path: [sub.name], key: sub.name });
    const k = at.path[0]; return { ref: k === 'mix' ? 'mix' : 'sections', name: k, form: BAND_EX[k], text: BAND_KEYS[k] + '.', ...(k === 'mix' ? { facts: Object.entries(MIX).map(([a, t]) => [a, t, '', false]) } : {}) };
  }
  const key = at.kind === 'key' ? at.word : at.key, id = methodOf(at.fn, at.outer.slice(0, -1));
  if (id === 'rig' && at.kind === 'string' && at.arg === 0) { const mine = kept()[at.all.text]; if (mine) return { ref: 'rigs', name: at.all.text, form: `.rig("${at.all.text}")`, text: 'A rig kept in this browser: ' + mine }; }
  if (id === 'pedal') { const p = pedalOf(at.arg === 0 && at.kind === 'string' ? at.all.text : at.first); if (p) { const d = pedalDoc(p, key); if (at.kind === 'string' && at.arg === 1 && !key && p.presets[at.all.text]) d.text = `“${at.all.text}” is a preset of ${p.name}. ${d.text}`; return d; } }
  if (id === 'amp') return ampDoc(ampOfCall(at), key); if (PAGE[id] === 'organ') return organDoc(id, at.kind === 'string' ? at.word : '');
  if (/^ambient/.test(id) && key) {
    const k = ambientKnobs().find((x) => x.id === key), t = TIME_KEYS[key] || AMBIENT_MORE[key];
    if (k) return { name: key, form: `{ ${key}: ${k.opts ? `'${k.opts[0][1]}'` : num(k.def ?? k.min)} }`, text: `${k.name}, a setting of the Ambient Generator: ${settingRange(k)}.`, facts: [] }; if (t) return { name: key, form: `{ ${key}: … }`, text: t + '.' };
  }
  if (id === 'band' && BAND_EX[key]) return { ref: key === 'mix' ? 'mix' : 'sections', name: key, form: BAND_EX[key], text: BAND_KEYS[key] + '.', ...(key === 'mix' ? { facts: Object.entries(MIX).map(([a, t]) => [a, t, '', false]) } : {}) };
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
  for (const [k, d] of [['pedal', 'Sends the sound through a pedal'], ['over', 'The numbers of deg counted in the chords'], ['rig', 'A sound of yours, by its name'], ['part', 'Only some players'], ['amp', 'An amplifier for any sound'], ['drawbars', 'The nine drawbars of the organ'], ['leslie', 'The turning speaker: slow, fast, stop'], ['swell', 'The volume pedal of the organ'], ['percussion', 'A ping at the start of the organ\'s notes'], ['keyclick', 'The click of the organ\'s keys']]) put(k, d, true, true); for (const [k, d] of [['ambient', 'The Ambient Generator'], ['practice', 'A practice session'], ['band', 'The Backing Track band'], ['abc', 'A melody in ABC'], ['deg', 'Notes of a scale or a chord, counted from 1'], ['groove', 'A groove by its name']]) if (k !== 'band' || hasBand()) put(k, d, false, true);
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
  const sub = inBand(at); if (sub) {
    if (sub.at) { if (sub.name === 's') { const mine = sub.mix === 'bass' ? bassSounds() : /^chords/.test(sub.mix) ? chordSounds() : [], all = choices(sub.at); return all && { ...all, list: [...mine.map((e) => ({ v: e.id, detail: 'The band: ' + e.label })), ...all.list] }; } return choices(sub.at); }
    if (at.kind === 'key') return sub.keys && { title: sub.what === 'mix' ? 'Players' : 'Options', list: keyList(sub.keys).map((x) => ({ ...x, quoted: sub.mix ? /^(s|amp|pedal|drawbars|leslie|percussion)$/.test(x.v) : !sub.braces && !NOT_TEXT.test(x.v) })), ...word, called: at.colon };
    const l = at.kind === 'string' && sub.band && bandChoices(sub.band); return l ? { title: BAND_KEYS[sub.band] || INTRO_KEYS[sub.band], list: l, ...(sub.band === 'only' || sub.band === 'rest' ? word : whole), many: l.length > 60 } : null;
  }
  const id = methodOf(at.fn, at.outer.slice(0, -1)), key = at.key;
  if (at.kind === 'key') {
    const l = id === 'pedal' ? (pedalOf(at.first) ? [...pedalOf(at.first).params.map((k) => ({ v: k.id, detail: `${knobRange(k).slice(0, 60)}`, key: true, quoted: !!k.opts })), ...(Object.keys(pedalOf(at.first).presets).length ? [{ v: 'preset', detail: 'Start from a preset', key: true, quoted: true }] : []), ...(pedalOf(at.first).buttons.length ? [{ v: 'press', detail: 'Press its buttons', key: true, quoted: true }] : [])] : null)
      : /^ambient(\.go|\.change)?$/.test(id) ? [...keyList(id === 'ambient' ? { over: TIME_KEYS.over } : TIME_KEYS), ...keyList(AMBIENT_MORE).map((x) => ({ ...x, quoted: x.v !== 'volume' })), ...ambientKnobs().map((k) => ({ v: k.id, detail: `${k.name}: ${settingRange(k).slice(0, 50)}`, key: true, quoted: !!k.opts }))]
      : id === 'band' && hasBand() ? keyList(BAND_KEYS).map((x) => ({ ...x, quoted: !NOT_TEXT.test(x.v) })) : id === 'practice.play' ? keyList(PLAY_KEYS) : null;
    if (id === 'amp') return { title: 'Knobs', list: ampKnobs(ampOfCall(at)).map((k) => ({ v: k.id, detail: `${k.name}: ${num(k.min)} to ${num(k.max)}`, key: true })), ...word, called: at.colon };
    return l && { title: id === 'pedal' ? 'Knobs' : 'Options', list: l, ...word, called: at.colon };
  }
  if (at.kind !== 'string') return null;
  if (id === 'pedal') {
    if (at.arg === 0) return { title: 'Pedals', list: Object.values(PEDALS).map((p) => ({ v: p.id, detail: p.name + (p.about ? ': ' + p.about : '') })), ...whole }; const p = pedalOf(at.first); if (!p) return null;
    if (key === 'preset' || !at.inObject) return { title: 'Presets', list: Object.keys(p.presets).map((v) => ({ v })), ...whole }; if (key === 'press') return { title: 'Buttons', list: p.buttons.map((v) => ({ v })), ...word };
    const k = p.params.find((x) => x.id === key); return k?.opts ? { title: k.name || k.id, list: k.opts.map((v) => ({ v })), ...whole } : null;
  }
  if (id === 'amp') return at.inObject || at.arg ? null : { title: 'Amps', list: Object.values(AMP).map((a) => ({ v: a.id, detail: `${a.name}: ${a.about}` })), ...word };
  if (ORGAN[id]) return { title: { drawbars: 'Drawbars', leslie: 'Speeds', percussion: 'Percussion' }[id], list: ORGAN[id]().map(([v, detail]) => ({ v, detail })), ...(id === 'percussion' ? { from: at.from - (/[\w:]*$/.exec(at.all.text.slice(0, at.from - at.all.from))[0].length), to: at.to } : word) };
  if (/^ambient(\.go)?$/.test(id) && !at.inObject) return at.arg === 0 ? { title: 'Presets', list: ambientPresets().map((v) => ({ v })), ...whole } : null;
  if (/^ambient/.test(id)) { const k = ambientKnobs().find((x) => x.id === key); return k?.opts ? { title: k.name, list: k.opts.map((o) => ({ v: o[1] })), ...whole } : null; }
  if (id === 'band') { const l = key && bandChoices(key); return l ? { title: BAND_KEYS[key], list: l, ...whole, many: l.length > 60 } : null; }
  if (id === 'groove') return { title: at.arg ? 'Parts' : 'Grooves', list: (at.arg ? grooveInfo(at.first)?.names || [] : grooveNames()).map((v) => ({ v })), ...whole }; if (id === 'part') return { title: 'Players', list: Object.values(PARTS).map((v) => ({ v })), ...word };
  if (/^(s|sound)$/.test(id)) { const text = at.all.text.slice(0, at.from - at.all.from); return /:$/.test(text) ? null : { title: 'Sounds', list: [...sounds.values()].map((x) => ({ v: x.name, detail: soundLine(x), item: x })), ...word, many: true, near: (() => { const me = sounds.get(at.word.toLowerCase()); return me ? { title: 'More ' + me.type.toLowerCase(), list: [...sounds.values()].filter((x) => x.type === me.type).sort((a, b) => (b.set === me.set) - (a.set === me.set)).map((x) => ({ v: x.name, detail: soundLine(x) })) } : null; })() }; }
  if (id === 'bank') return { title: 'Drum machines', list: banks, ...word, many: banks.length > 60 };
  if (id === 'scale') { const from = at.all.from + at.all.text.indexOf(':') + 1, typed = at.all.text.includes(':') && at.from >= from && !/[<\s]/.test(at.all.text); return { title: 'Scales', list: SCALES.map((x) => ({ v: (typed ? '' : 'C4:') + x.replace(/ /g, ':') })), from: typed ? from : at.from, to: typed ? at.all.to : at.to }; }
  if (id === 'rig') return at.arg ? null : { title: 'Rigs', list: rigNames().map((v) => ({ v, detail: v in kept() ? 'kept in this browser' : 'in this piece' })), ...whole };
  if (id === 'vowel') return { title: 'Vowels', list: [...'aeiou'].map((v) => ({ v })), ...word };
  return null;
}

// ---- everything that is ours, for the reference page (scripts/reference-page.mjs writes it)
export function reference() {
  const own = (k) => ({ id: k, name: k.split('.').pop(), form: OWN[k][0], text: OWN[k][1] }), pairs = (o) => Object.entries(o), entry = (e) => ({ id: e.id, name: e.label, text: (e.desc || '').replace(/ \(shown\)/g, '') });
  return {
    functions: Object.fromEntries(Object.keys(OWN).map((k) => [k, own(k)])),
    pedals: Object.values(PEDALS).map((p) => ({ id: p.id, name: p.name, group: p.group, text: p.about || '', presets: Object.keys(p.presets), buttons: p.buttons, knobs: p.params.map((k) => ({ id: k.id, name: k.name || k.id, range: knobRange(k), now: String(knobNow(k)) })) })),
    amps: Object.values(AMP).map((a) => ({ id: a.id, name: a.name, text: a.about, knobs: a.inst ? knobsOf(a.inst).map((k) => k.id) : [] })), ampKnobs: AMP_KNOBS.map((k) => [k.id, k.name, `${num(k.min)} to ${num(k.max)}`, k.def == null ? 'as the amp was made' : num(k.def)]),
    organ: { bars: BARS, drawbars: DRAWBARS, leslie: pairs(SPEEDS), percussion: pairs(PERCUSSION) },
    band: { bassSounds: bassSounds().map((x) => [x.id, x.label]), options: pairs(BAND_KEYS), sounds: chordSounds().map((x) => [x.id, x.label]), players: Object.values(PARTS), fills: bandChoices('fills').map((x) => x.v), voicings: hasBand() ? Object.fromEntries(pairs(globalThis.BandCatalog.voicings).map(([k, v]) => [k, Object.keys(v)])) : {}, lists: Object.fromEntries(pairs(lists()).map(([k, l]) => [k, l.map(entry)])), groups: Object.fromEntries(lists().style.map((e) => [e.id, e.group])) },
    mix: pairs(MIX), intro: pairs(INTRO_KEYS), sectionKeys: Object.keys(SECTION_KEYS()), practice: pairs(PLAY_KEYS), ambient: { times: pairs(TIME_KEYS), more: pairs(AMBIENT_MORE), presets: ambientPresets(), settings: ambientKnobs().map((k) => ({ id: k.id, name: k.name, range: settingRange(k), now: k.opts ? '' : num(k.def ?? k.min) })) },
  };
}
