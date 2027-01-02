// reference-page.mjs: writes strudel-app/public/reference.html, the reference for what this app adds to Strudel, from the app's own lists.
//   node scripts/publish.mjs && node scripts/reference-page.mjs && node scripts/publish.mjs
// Run it after a change to the pedals, the band, the ambient presets or the help texts (the app test's part `reference` says when it is out of date).
// It opens the online copy, so that the page lists the band that everyone has. Every example on the page has been run without a mistake, or this stops.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { serve, online } from '../serve.mjs'; import { launch } from '../tests/chrome.mjs';
import { MOVE, PLAY, SURROUND } from '../strudel-app/src/vimdoc.js';
const here = path.dirname(fileURLToPath(import.meta.url)), server = await serve(0, online), A = 'http://localhost:' + server.address().port, b = await launch(), S = 'window.StrudelMusic';
await b.goto(A + '/'); if (!await b.until(`document.getElementById("msg").textContent === "Ready"`, A, 60000)) throw new Error('the app did not load');
await b.until(`${S}.reference().ambient.presets.length > 5`, A); await b.eval(`${S}.band.loadBand()`, A); const R = await b.eval(`${S}.reference()`, A);

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const pack = (s) => Buffer.from(s, 'utf8').toString('base64url'), examples = [];
const ex = (code, what = '') => { examples.push(code); return `<div class="ex">${what ? `<p>${what}</p>` : ''}<pre><code>${esc(code)}</code></pre><a class="open" href="/#code=${pack(code)}" target="_blank" rel="noopener">Open in the editor</a></div>`; };
const table = (heads, rows) => `<div class="wide"><table><thead><tr>${heads.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr${r.id ? ` id="${r.id}"` : ''} data-find>${r.map((c, i) => `<td>${i ? esc(c) : `<code>${esc(c)}</code>`}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const F = (k) => `<p><code>${esc(R.functions[k].form)}</code><br>${esc(R.functions[k].text)}</p>`, count = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const CHORDS = "band('Am7 | D7 | G^7 | C^7', ", tryBand = (o) => `setcpm(120/4)\n${CHORDS}${o})`;

// ---- pedals
const groups = new Map(); for (const p of R.pedals) groups.set(p.group || 'Other', [...(groups.get(p.group || 'Other') || []), p]);
const GUITAR = 'setcpm(90/4)\nnote("<[c3,g3,e4] [a2,e3,c4] [f2,c3,a3] [g2,d3,b3]>").s("crunch")\n  ';
const pedalHtml = (p) => { const [k] = p.presets; return `<details class="item" id="pedal-${p.id}" data-find><summary><strong>${esc(p.name)}</strong> <code>${esc(p.id)}</code> <span>${esc(p.text)}</span></summary>
${ex(`${GUITAR}.pedal("${p.id}"${k ? `, ${JSON.stringify(k).replace(/^"|"$/g, "'")}` : ''})`)}
${table(['Knob', 'What it is', 'From, to', 'Unless you say'], p.knobs.map((x) => [x.id, x.name, x.range, x.now]))}
${p.presets.length ? `<p>Presets: ${p.presets.map((x) => `<code>'${esc(x)}'</code>`).join(' ')}</p>` : ''}${p.buttons.length ? `<p>Buttons for <code>press</code>: ${p.buttons.map((x) => `<code>${esc(x)}</code>`).join(' ')}</p>` : ''}</details>`; };
const pedals = `<section id="pedals"><h2>Pedals</h2>${F('pedal')}
${ex(GUITAR + '.pedal("drive", { model: "klon" })\n  .pedal("tworooms", \'Slow zoom\')', 'Two pedals, one after another. The second starts from a preset.')}
${ex(GUITAR + '.pedal("worntape", { failure: .4, wow: "<.1 .8>" })', 'A knob as a pattern: it changes every bar.')}
${ex(GUITAR + ".pedal(\"tworooms\", { preset: 'Slow zoom', mix: .4 })", 'A preset with one knob changed.')}
${ex(GUITAR + '.pedal("looper", { press: "<tap tap ~ stop>" })', 'Pressing the buttons. A colon and <code>hold</code> keeps one down, as in <code>"freeze:hold"</code>, and <code>"freeze:up"</code> lets it go.')}
<p>A knob that is a menu takes a number, counted from 0, or part of a name. The pedals follow the tempo of the code.</p>
${[...groups].map(([g, l]) => `<h3>${esc(g[0].toUpperCase() + g.slice(1))}</h3>${l.map(pedalHtml).join('\n')}`).join('\n')}</section>`;

// ---- the band
const L = R.band.lists, TITLES = { bass: ['Bass lines', 'bass'], rhythm: ['Rhythms for the chords', 'rhythm'], drums: ['Drum grooves', 'drums'], congas: ['Conga patterns', 'congas'] };
const bandList = ([k, [title]]) => `<details class="item" id="band-${k}" data-find><summary><strong>${title}</strong> <code>${k}</code> <span>${L[k].length} of them</span></summary>${table(['Name', 'What it is', 'How it goes'], L[k].map((e) => [e.id, e.name, e.text]))}</details>`;
const band = `<section id="band"><h2>Band</h2>${F('band')}
${ex(tryBand("{ style: 'bossa' }"))}
${ex("setcpm(120/4)\nconst b = band('Dm7 | G7 | C^7 | A7', { style: 'swing' })\nstack(b.part('drums'), b.part('bass').lpf(600), b.part('chords').pedal(\"tremolo\"))", 'Each player by itself, so that one can have effects of its own. The players: ' + R.band.players.map((x) => `<code>${x}</code>`).join(' ') + '.')}
${ex("const tune = abc`M:4/4\nL:1/4\nK:G\n\"G\"G A B d | \"C\"e d c A | \"D7\"F A d c | \"G\"B G G2 |`\nsetcpm(110/4)\nstack(tune.s(\"piano\"), band(tune, { style: 'folk' }))", 'The band plays the chord symbols of a tune.')}
${ex(tryBand("{ style: 'swing', bass: 'two', drums: 'brushswing', on: 'rhodes' }"), 'A style with some parts changed. Every part can be used in every style.')}
${ex("setcpm(120/4)\nconst b = band('Dm7 | G7 | C^7 | A7', { style: 'swing' })\nstack(b.part('drums'), b.part('bass').s(\"sawtooth\").lpf(500).amp(\"bass\"), b.part('chords'))", 'Another bass: <code>.s( )</code> after a player takes any sound, and the player keeps the swing. For the electric bass, write <code>bassOn: \'ebass\'</code> in the options.')}
<h3 id="mix">Mix: each player its own sound</h3>
${ex("setcpm(120/4)\nband('Dm7 | G7 | C^7 | A7', {\n  style: 'swing',\n  mix: {\n    bass: { s: 'ebass', amp: ['bass', { drive: .7 }] },\n    chords: { level: .7, pedal: 'tremolo' },\n    drums: { room: .2 }\n  }\n})", 'One call for the whole band. In the editor, the button <strong>Players</strong> writes this out with a line for each player, and <strong>Expand</strong> writes out what the style chose.')}
<div data-find>${table(['In the mix', 'What it does'], R.mix)}</div>
<p>An amp or a pedal is a name, or a list with its knobs: <code>['tweed', { drive: .7 }]</code>. Several pedals: <code>['drive', { gain: .6 }, 'tremolo']</code>.</p>
<h3 id="sections">Sections, intro and stops</h3>
${ex("setcpm(140/4)\nband({\n  A: 'Dm7 | G7 | C^7 | A7',\n  B: 'Fm7 | Bb7 | Eb^7 | A7'\n}, {\n  form: 'A A B A',\n  style: 'swing',\n  sections: { B: { style: 'bossa', stops: '4' } },\n  intro: { bars: 2, only: 'drums bass' }\n})", 'The chords have names, <code>form</code> is their order, and <code>sections</code> says what changes. The band plays on through the change: it is one performance.')}
${ex(tryBand("{ style: 'funk', intro: 'Em7 | A7', stops: '4' }"), 'An intro with chords of its own, and a stop in bar 4: the band hits the first beat and is silent.')}
<p>A section can change ${R.sectionKeys.map((x) => `<code>${esc(x)}</code>`).join(' ')}, and has its own <code>stops</code>, counted from its first bar. A new style brings its own players. A tune in ABC with <code>P:A</code> and <code>P:B</code> in it has sections too. An intro takes ${R.intro.map(([k, t]) => `<code>${esc(k)}</code> (${esc(t[0].toLowerCase() + t.slice(1))})`).join(', ')} and the options of a section, and is played once.</p>
<p>A bar is what stands between two <code>|</code>. Chords in one bar share it equally, <code>.</code> holds a chord, and <code>%</code> repeats the bar before. Without <code>choruses</code> the band goes on, a little different each time through.</p>
<h3 id="band-options">Options</h3>${table(['Option', 'What it does'], R.band.options)}
<p>Sounds for <code>bassOn</code>: ${R.band.bassSounds.map(([id, l]) => `<code>${esc(id)}</code> ${esc(l)}`).join(', ')}.</p>
<p>Sounds for <code>on</code> and <code>second</code>: ${R.band.sounds.map(([id, l]) => `<code>${esc(id)}</code> ${esc(l)}`).join(', ')}.</p>
<p>Voicings on the piano: ${(R.band.voicings.piano || []).map((x) => `<code>${esc(x)}</code>`).join(' ')}. On the guitar: ${(R.band.voicings.guitar || []).map((x) => `<code>${esc(x)}</code>`).join(' ')}.</p>
<h3 id="band-styles">Styles</h3>${table(['Style', 'Name', 'Group', 'What it is'], L.style.map((e) => Object.assign([e.id, e.name, R.band.groups[e.id] || '', e.text], { id: 'style-' + e.id })))}
<h3>Parts</h3>${Object.entries(TITLES).map(bandList).join('\n')}</section>`;

// ---- amps and the organ
const AR = "note(\"<[a2,e3] [f2,c3] [c3,g3] [g2,d3]>*2\")";
const amps = `<section id="amps"><h2>Amps</h2>${F('amp')}
${ex(`setcpm(90/4)\n${AR}.s("sawtooth").gain(.6)\n  .amp("tweed", { drive: .7, treble: .4 })`, 'Any sound through an amp.')}
${ex(`setcpm(90/4)\n${AR}.s("crunch").amp({ drive: "<.2 .8>" })`, 'The knobs of the amp a sound has already, here as a pattern.')}
${ex("setcpm(120/4)\nconst b = band('Am7 | D7', { style: 'rock', on: 'rkguitar' })\nstack(\n  b.part('drums'),\n  b.part('bass').amp(\"bass\", { drive: .7 }),\n  b.part('chords').amp(\"tweed\").pedal(\"tremolo\")\n)", 'In the band: an amp for the bass, and another amp for the guitar.')}
${table(['Amp', 'Name', 'What it is', 'Knobs'], R.amps.map((a) => [a.id, a.name, a.text, a.knobs.join(', ')]))}
<h3>Knobs</h3>${table(['Knob', 'What it does', 'From, to', 'Unless you say'], R.ampKnobs)}
<p>Sounds that have an amp already: <code>crunch</code>, <code>hammond</code>, and in the band <code>rhodes</code>, <code>wurli</code> and the electric guitars. The order is always notes, Strudel's filters, amp, pedals, room and delay. <code>.gain( )</code> comes before the amp, so it also changes how rough it gets. <code>level</code> and <code>.postgain( )</code> come after it.</p></section>`;
const OC = 'note("<[a3,c4,e4] [a3,c4,f4] [g3,c4,e4] [g3,b3,d4]>").s("hammond")', O = (k) => F(k).replace('<p>', `<p id="organ-${k}" data-find>`);
const organ = `<section id="organ"><h2>Organ</h2><p>A tonewheel organ with nine drawbars and a turning speaker: <code>.s("hammond")</code> for notes of your own, <code>on: 'hammond'</code> in the band.</p>
${ex(`setcpm(90/4)\n${OC}\n  .drawbars("<888000000 888888888>").leslie("<slow fast>/2")`, 'Notes of your own. The drawbars change in every bar, the speaker every two.')}
${ex("setcpm(120/4)\nconst b = band('Am7 | D7', { style: 'funk', on: 'hammond' })\nstack(b.part('bass drums'), b.part('chords').drawbars(\"888000000\").percussion(\"3rd\"))", 'In the band. The organist works the pedal and the speaker, until you write <code>.swell( )</code> or <code>.leslie( )</code>.')}
${ex(`setcpm(90/4)\n${AR}.s("crunch").amp("rotary").leslie("fast")`, 'A guitar through the turning speaker.')}
${['drawbars', 'leslie', 'swell', 'percussion', 'keyclick'].map(O).join('')}
<h3>Drawbar settings</h3>${table(['Drawbars', 'Sound'], R.organ.drawbars)}
<p>The nine, from left to right: ${R.organ.bars.map((x) => `<code>${esc(x)}</code>`).join(' ')}. Any nine numbers from 0 to 8 will do. 8' sounds the note you wrote, and 16' an octave below it. Each step is 3 dB.</p>
<h3>Speaker</h3>${table(['Speed', 'What it does'], R.organ.leslie)}
<h3>Percussion</h3>${table(['Setting', 'What it does'], R.organ.percussion)}
<p>Drawbars and the other controls change when a note begins. Notes that are still sounding change with it.</p></section>`;

// ---- tunes, practice, ambient
const deg = `<section id="deg"><h2>Notes of a scale or a chord, counted from 1</h2>${F('deg')}
${ex('setcpm(100/4)\ndeg("<[1 3 5 ~] [4 5 3 ~] [1 3 5 ~] [3 2 1 -7]>").scale("A4:minor").s("piano")', 'The numbers are notes of the scale. <code>-7</code> is the next note down from 1.')}
${ex('setcpm(100/4)\ndeg("1 b3 #4 5 b7 8 9 #13").scale("C4:major").s("piano")', 'Flats and sharps change the note that the scale has. In a minor scale the 3rd is low already, so it is <code>3</code> there.')}
${ex('setcpm(100/4)\ndeg("1 3 5 3").add(n("<0 1 2 3>")).scale("A4:minor").s("piano")', 'Moving up the scale. In <code>add</code> the number says how many steps to move, so 0 means no change.')}
<p>In a scale of five notes, 6 is the octave. For a run or for chance, add 1: <code>deg(run(8).add(1))</code>, <code>deg(irand(8).add(1))</code>.</p>
<h3 id="over">Counted in the chords</h3>${F('over')}
${ex("setcpm(120/4)\nconst b = band('Dm7 | G7 | C^7 | A7', { style: 'swing' })\nstack(\n  b.part('chords drums'),\n  deg(\"1 3 5 7\").over(b, { from: 'e2' }).s(\"band_bass\")\n)", 'A bass line from the chords of the band.')}
${ex("setcpm(100/4)\ndeg(\"<[7 3] [3 7]>\").over('Dm7 | G7 | C^7 | C^7').s(\"piano\")", 'The 7th and the 3rd of each chord.')}
<p>In a major 7th chord 7 is the major 7th, in G7 it is F. A flat or a sharp moves the note the chord has, so <code>b7</code> over G7 is a half step below F. 1 is the root, also in C/E. Where the chart says N.C. there is no note.</p></section>`;
const rigs = `<section id="rigs"><h2>Rigs: sounds of your own</h2>${F('rig')}
${ex("setcpm(90/4)\nrig('my organ', (x) => x.s(\"hammond\").drawbars(\"888000000\").leslie(\"<slow fast>\"))\nrig('dirty', (x) => x.s(\"sawtooth\").gain(.5).amp(\"rock\", { drive: .8 }).pedal(\"tworooms\"))\n\nchords: note(\"<[a3,c4,e4] [a3,c4,f4]>\").rig(\"my organ\")\n\nlow: note(\"a2 e2\").rig(\"dirty\")", 'Two rigs, and two layers that use them.')}
<p>With the cursor on a rig, the bar under the code has <strong>Keep</strong>, <strong>Write it here</strong> and <strong>Forget</strong>. Rigs are kept in this browser only. A rig written in the code comes before a kept one of the same name.</p></section>`;
const recording = `<section id="record"><h2>Recording, and parts for a DAW</h2>
<p data-find>Set the number of bars and press <strong>Record</strong>. The piece plays from the top, and you get a WAV file. Tick <strong>each part too</strong> for a file of every layer and every player of the band, made in the same pass.</p>
<p data-find>All the files are of one length. Put each on a track of its own at bar 1, and set the DAW to the tempo named beside the files. Each part is recorded with its own amp, pedals, room and delay. Layers that shared an amp sound a little different apart.</p>
<p data-find>The Ambient Generator is in the recording, but it is not one of the parts. It has a recorder of its own.</p></section>`;
const abc = `<section id="abc"><h2>Tunes in ABC</h2>${F('abc')}
${ex("const tune = abc`K:Am\nA2 c2 e2 c2 | d2 B2 c4 | A2 c2 e2 a2 | g2 e2 a4 |`\nsetcpm(100/4)\ntune.s(\"piano\")", 'The first lines may be headers, such as <code>M:3/4</code> for the meter, <code>L:1/8</code> for the note length and <code>K:G</code> for the key. Without them it is 4/4, eighth notes and C.')}
${ex("const tune = abc`K:G\n\"G\"G2 BG d2 BG | \"D7\"A2 FA D4 | \"G\"G2 BG d2 BG | \"D7\"A2 F2 \"G\"G4 |`\nsetcpm(100/4)\nstack(\n  tune.s(\"piano\"),\n  tune.chords().voicing().s(\"piano\").gain(.5),\n  tune.chords().rootNotes(2).s(\"sawtooth\").lpf(300)\n)", 'The chord symbols as chords, and their roots as a bass.')}
<p><code>tune.voice(2)</code> is one voice of a piece with several. <code>setcpm(tune.cpm)</code> takes the tempo from the tune's <code>Q:</code> line. For the notation itself, see the <a href="https://abcnotation.com/wiki/abc:standard:v2.1">ABC standard</a>.</p></section>`;
const practice = `<section id="practice"><h2>Practice sessions</h2>${F('practice')}
${ex("const tune = abc`K:C\nC2 E2 G2 E2 | F2 D2 C4 |`\npractice((p) => {\n  for (let bpm = 60; bpm <= 100; bpm += 20) {\n    p.countIn(1)\n    p.play(tune.s(\"piano\"), { bpm, times: 2 })\n    p.rest(2, { click: true })\n  }\n  p.break('0:30')\n  p.play(tune.s(\"piano\"), { bpm: [60, 120], times: 4 })\n})", 'Three tempos with two bars to answer in, a break, and then a speed-up.')}
${['play', 'rest', 'countIn', 'break'].map((k) => F('practice.' + k)).join('')}
<h3>Options of <code>p.play</code></h3>${table(['Option', 'What it does'], R.practice)}</section>`;
const ambient = `<section id="ambient"><h2>Ambient Generator</h2>${F('ambient')}
${ex("ambient('Night', { over: 4 })")}
${ex("ambient((a) => {\n  a.go('Airport', { hold: '1:00' })\n  for (let v = .2; v <= .8; v += .2) a.change({ verb: v, over: 20, hold: 10 })\n  a.go('Night', { over: '1:00', hold: '3:00' })\n}, { fade: '0:30' })", 'A program. It ends by itself. With <code>{ loop: true }</code> it goes round.')}
${['go', 'change', 'wait'].map((k) => F('ambient.' + k)).join('')}
<p>Presets: ${R.ambient.presets.map((x) => `<code data-find>${esc(x)}</code>`).join(' ')}</p>
<h3>Times and notes</h3>${table(['Setting', 'What it does'], [...R.ambient.times, ...R.ambient.more])}
<details class="item" id="ambient-settings" data-find><summary><strong>All settings</strong> <span>${count(R.ambient.settings.length, 'setting')}</span></summary>${table(['Setting', 'What it is', 'From, to'], R.ambient.settings.map((k) => [k.id, k.name, k.range]))}</details></section>`;
const keys = `<section id="keys"><h2>Keys</h2>${table(['Key', 'What it does'], [['Ctrl+Enter', 'Play'], ['Ctrl+.', 'Stop'], ['Alt+/, Ctrl+Space', 'Opens the suggestions while you type'], ['Space n', 'Opens the suggestions, in normal mode (with Vim keys)'], ['Ctrl+n', 'Opens the suggestions, in insert mode (with Vim keys)'], ['Ctrl+n, Ctrl+p', 'Move in the suggestions'], ['Enter, Tab', 'Take one'], ['Esc', 'Closes the suggestions']])}
<h3>With Vim keys on</h3>${table(['Key', 'What it does'], [...PLAY, ...MOVE])}<h3 id="surround">Around: s, with Vim keys on</h3>${table(['Keys', 'What it does', 'Before', 'After'], SURROUND.map((r) => [r.keys, r.what, r.before.replace('^', ''), r.after]))}<p>All the Vim keys, with folding and where they come from, are on <a href="/vim.html">their own page</a>.</p></section>`;

const SECTIONS = [['pedals', 'Pedals'], ['band', 'Band'], ['amps', 'Amps'], ['organ', 'Organ'], ['deg', 'Notes of a scale or chord'], ['rigs', 'Rigs'], ['record', 'Recording'], ['abc', 'Tunes in ABC'], ['practice', 'Practice sessions'], ['ambient', 'Ambient Generator'], ['keys', 'Keys']];
const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Reference: Strudel with pedals</title><link rel="icon" href="data:,">
<!-- written by scripts/reference-page.mjs: do not edit by hand -->
<style>
:root{color-scheme:dark}html{scroll-padding-top:4.5rem}body{margin:0 auto;max-width:60rem;padding:0 1rem 4rem;background:#1c1f24;color:#e8eaed;font:16px/1.6 system-ui,sans-serif}a{color:#7fd6ca}h1{margin:1.5rem 0 .3rem;font-size:1.8rem}h2{margin:2.5rem 0 .5rem;font-size:1.45rem}h3{margin:1.6rem 0 .5rem;font-size:1.1rem}p{max-width:44rem}
code{color:#c3e88d;font-size:.88em;overflow-wrap:anywhere}#bar{position:sticky;top:0;z-index:2;display:flex;flex-wrap:wrap;gap:.3rem 1rem;align-items:center;padding:.6rem 0;background:#1c1f24;border-bottom:1px solid #3a4048}#bar input{font:inherit;flex:1 1 12rem;min-width:0;padding:.3rem .7rem;border:1px solid #4a505a;border-radius:8px;background:#2b3038;color:inherit}#bar nav{display:flex;flex-wrap:wrap;gap:0 .9rem;font-size:14px}
.ex{margin:.8rem 0;padding:.6rem .8rem;background:#23272e;border-radius:8px}.ex p{margin:0 0 .3rem}.ex pre{margin:0 0 .3rem;white-space:pre-wrap}.open{font-size:14px}.item{margin:.35rem 0;border:1px solid #3a4048;border-radius:8px;padding:.35rem .8rem}.item>summary{cursor:pointer}.item>summary span{color:#c4c9d0;font-size:14.5px}.item[open]>summary{margin-bottom:.5rem}
.wide{overflow-x:auto}table{border-collapse:collapse;font-size:14.5px;width:100%}th,td{text-align:left;vertical-align:top;padding:.3rem .9rem .3rem 0;border-bottom:1px solid #30353d}th{color:#aab0b8;font-weight:600}td:first-child{white-space:nowrap}tr:target td{background:#1d5f57}#none{color:#e2b866}[hidden]{display:none!important}:focus-visible{outline:2px solid #7fd6ca;outline-offset:2px}
@media print{:root{color-scheme:light}body,.ex,#bar{background:#fff;color:#000}code{color:#000}#bar,.open{display:none}}
</style></head><body>
<h1>Reference</h1>
<p>What this app adds to Strudel. The pages of Strudel itself explain the rest: the <a href="https://strudel.cc/workshop/getting-started/">lessons</a>, the <a href="https://strudel.cc/learn/mini-notation/">signs in the quotation marks</a> and the <a href="https://strudel.cc/learn/effects/">effects</a>. In the editor, the help window shows these entries for the word at the cursor.</p>
<p><a href="/">Back to the editor</a> · <a href="/how.html">How do I…?</a> · <a href="/vim.html">Vim keys</a></p>
<div id="bar"><input id="find" type="search" placeholder="Find a pedal, a knob, a style..." aria-label="Find on this page"><nav aria-label="Sections">${SECTIONS.map(([id, t]) => `<a href="#${id}">${t}</a>`).join('')}</nav></div>
<p id="none" role="status" hidden>Nothing here has all of these words.</p>
<main>${[pedals, band, amps, organ, deg, rigs, recording, abc, practice, ambient, keys].join('\n')}</main>
<script>
const find = document.getElementById('find'), none = document.getElementById('none'), all = [...document.querySelectorAll('[data-find]')], texts = new Map(all.map((e) => [e, e.textContent.toLowerCase()])), rest = [...document.querySelectorAll('.ex, section > p, section > h3, main .wide')].filter((e) => !e.closest('details')), was = new Map();
function filter() {
  const words = find.value.toLowerCase().split(/\\s+/).filter(Boolean), fits = (e) => words.every((w) => texts.get(e).includes(w));
  if (words.length && !was.size) document.querySelectorAll('details').forEach((d) => was.set(d, d.open));
  for (const e of all) { if (e.tagName === 'TR' && e.closest('details')) { const d = e.closest('details'), name = d.querySelector('summary').textContent.toLowerCase(); e.hidden = words.length > 0 && !fits(e) && !words.every((w) => name.includes(w)) && [...d.querySelectorAll('tr[data-find]')].some(fits); } else e.hidden = words.length > 0 && !fits(e); }
  for (const e of rest) e.hidden = words.length > 0 && !(e.matches('.wide, p') && e.querySelector('[data-find]:not([hidden])'));
  for (const s of document.querySelectorAll('section')) s.hidden = words.length > 0 && ![...s.querySelectorAll('[data-find]')].some((e) => !e.hidden && (e.tagName === 'DETAILS' || !e.closest('details')));
  const open = all.filter((e) => e.tagName === 'DETAILS' && !e.hidden); if (words.length) document.querySelectorAll('details').forEach((d) => { d.open = open.length <= 3 && open.includes(d); }); else { was.forEach((o, d) => { d.open = o; }); was.clear(); }
  none.hidden = !words.length || [...document.querySelectorAll('section')].some((s) => !s.hidden);
}
find.addEventListener('input', filter);
function go() { let e = null; try { e = document.getElementById(decodeURIComponent(location.hash.slice(1))); } catch { return; } if (!e) return; if (find.value) { find.value = ''; filter(); } const d = e.closest('details'); if (d) d.open = true; e.scrollIntoView(); }
addEventListener('hashchange', go); go();
</script></body></html>
`;
for (const code of examples) { const r = await b.eval(`(async () => { await ${S}.mirror.repl.evaluate(${JSON.stringify(code)}, false); const st = ${S}.mirror.repl.state; if (st.evalError) return String(st.evalError.message || st.evalError); const v = [...new Set(st.pattern.queryArc(0, 2).map((h) => h.value?.s).filter(Boolean))], m = ${S}.webaudio.soundMap.get(); return v.filter((s) => !m[String(s).toLowerCase()]).join(); })()`, A); if (r) throw new Error(`an example does not work: ${r}\n${code}`); }
await b.close(); server.close(); const to = path.join(here, '../strudel-app/public/reference.html'); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, html);
console.log(`reference.html: ${R.pedals.length} pedals, ${L.style.length} styles, ${R.ambient.settings.length} ambient settings, ${examples.length} examples run, ${Math.round(html.length / 1000)} kB`); process.exit(0);
