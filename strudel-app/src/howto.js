// SPDX-License-Identifier: AGPL-3.0-or-later
// howto.js: "How do I ...?" Short answers by task, in the Explore panel and on /how.html (written by scripts/how-page.mjs).
//   { topic, q: what comes after "How do I", a: the answer, code: a piece that plays as it stands, page: its place on the reference page, more: other words to find it by, bars }
// A new answer needs only a line here; then run the script. The app test (part how) plays every one.
const P = "'Am7 | D7 | G^7 | C^7'";
const T = (topic, rows) => rows.map(([q, a, code, page, more, bars]) => ({ topic, q, a, code, page, more: more || '', bars: bars || 4 }));
export const HOWTO = [
  ...T('The band', [
    ['change the bass', 'bassOn is the band\'s own electric bass. For any other sound, take the bass player alone and give it one with .s( ). It keeps the swing.', `const b = band(${P}, { style: 'swing' })\nstack(\n  b.part('bass').s("sawtooth").lpf(500).amp("bass"),\n  b.part('chords drums')\n)`, 'band', 'instrument sound electric synth ebass'],
    ['make one player louder or softer', 'Write a mix. level is the loudness after the amp and the pedals, and 1 is as it is.', `band(${P}, { style: 'swing', mix: { bass: { level: 1.3 }, chords: { level: .6 } } })`, 'mix', 'volume balance quiet'],
    ['take a player out', 'Name who rests. The players are bass, chords, chords2, drums and congas.', `band(${P}, { style: 'bossa', rest: 'drums' })`, 'band', 'mute silence without remove play along'],
    ['hear only the drums', '.part( ) keeps the players you name.', `band(${P}, { style: 'funk' }).part('drums')`, 'band', 'solo alone isolate'],
    ['put the guitar through an amp', 'Choose the guitar with on and its amp in the mix. amp takes a name, or a name and its knobs.', `band('Am7 | D7', {\n  style: 'rock',\n  mix: { chords: { s: 'rkguitar', amp: ['tweed', { drive: .8 }], pedal: 'tremolo' } }\n})`, 'amps', 'distortion overdrive tweed pedal effect'],
    ['use the organ and its drawbars', 'on: \'hammond\' puts an organist in the band. Nine numbers set the drawbars, from 0 (in) to 8 (out).', `band('Am7 | D7', {\n  style: 'funk',\n  mix: { chords: { s: 'hammond', drawbars: '888000000', leslie: "<slow fast>" } }\n})`, 'organ', 'hammond leslie tonebars rotary'],
    ['change the style in the B section', 'Give the chords names, write the order in form, and say what changes in sections. The band plays on through the change.', `band({ A: 'Dm7 | G7 | C^7 | A7', B: 'Fm7 | Bb7 | Eb^7 | A7' }, {\n  form: 'A A B A',\n  style: 'swing',\n  sections: { B: { style: 'bossa' } }\n})`, 'sections', 'bridge groove different form verse chorus', 16],
    ['start with an intro', 'A number of bars on the first chord, or chords of your own. only says who plays it.', `band(${P}, { style: 'funk', intro: { bars: 2, only: 'drums bass' } })`, 'sections', 'beginning count in drums enter', 6],
    ['make the band stop', 'stops lists bars of the form. There the band hits the first beat and is silent: a place for a fill of yours.', `band(${P}, { style: 'swing', stops: '4' })`, 'sections', 'break stop time hits silence'],
    ['make the band end', 'So many times through, then an ending.', `band(${P}, { style: 'swing', choruses: 2 })`, 'band', 'finish last ending coda', 9],
    ['get another performance of the same chords', 'Another seed. The same number always gives the same notes.', `band(${P}, { style: 'swing', seed: 7 })`, 'band', 'random variation take different'],
    ['see what a style is made of', 'Put the cursor in the band and press Expand under the code. To give each player a line of its own, press Players.', `band(${P}, { style: 'boogaloo' })`, 'band', 'expand options groove comping settings'],
  ]),
  ...T('Notes, scales and chords', [
    ['write notes as numbers of a scale', 'deg( ) counts from 1, and .scale( ) says which scale. 8 is home an octave up, and -7 is the next note down from 1.', `deg("1 3 5 8 7 5 3 -7").scale("A4:minor").s("piano")`, 'deg', 'degrees scale steps solfege'],
    ['write a line that follows the chords', 'The same numbers with .over( ): 1 is the root of each chord, 3 its 3rd. For the chords of a band, give it the band.', `const b = band('Dm7 | G7 | C^7 | A7', { style: 'swing' })\nstack(b.part('drums chords'), deg("1 3 5 7").over(b, { from: 'e2' }).s("band_bass"))`, 'over', 'chord tones arpeggio bass line improvise guide tones'],
    ['change the key', 'The home note is in the name of the scale. For anything else, .transpose( ) counts in half steps, and the band has transpose too.', `deg("1 2 3 5").scale("<C4:major Eb4:major>").s("piano")`, 'deg', 'transpose modulate'],
    ['bring in a tune in ABC', 'Paste it between the two signs after abc. One bar is one cycle, and the band can play its chord symbols.', "const tune = abc`M:4/4\nL:1/4\nK:G\n\"G\"G A B d | \"C\"e d c A | \"D7\"F A d c | \"G\"B G G2 |`\nstack(tune.s(\"piano\"), band(tune, { style: 'folk' }))", 'abc', 'notation melody import sheet'],
  ]),
  ...T('Sound', [
    ['put any sound through a pedal', 'Several go one after another. A knob you leave out stays where the pedal has it.', `note("<[a2,e3] [f2,c3]>*2").s("crunch")\n  .pedal("drive", { model: "klon" })\n  .pedal("tworooms")`, 'pedals', 'effect reverb delay distortion'],
    ['make a knob move by itself', 'A knob takes a pattern: one value each bar between < and >.', `note("a2*4").s("sawtooth").gain(.5).amp("rock", { drive: "<.1 .4 .7 1>" })`, 'amps', 'automation change sweep'],
    ['use one sound again and again', 'Give it a name with rig( ), then write .rig( ). Press Keep under the code to have it in your other pieces too.', `rig('warm', (x) => x.s("sawtooth").lpf(900).amp("tweed").room(.3))\n\nlow: note("a2 e3").rig("warm").gain(.5)\n\nhigh: note("<c5 b4>").rig("warm").gain(.3)`, 'rigs', 'preset save favorite reuse patch'],
    ['hear what sounds there are', 'Open Sounds above this list and press the triangle beside any of them. + puts its name in the code.', `s("marimba").note("c4 e4 g4 c5")`, '', 'browse list instruments samples'],
  ]),
  ...T('The form of a piece', [
    ['make a part enter later', '.mask( ) switches a layer off and on: 0 is silent, 1 plays, and !4 means four bars of it.', `drums: s("bd hh sd hh")\n\nbass: note("a1 a1 e1 g1").s("sawtooth").lpf(400).gain(.5).mask("<0!2 1!6>")`, '', 'bring in layer arrangement build', 4],
    ['play one part and then another', 'arrange( ) takes pairs: how many bars, and what plays.', `tune: arrange(\n  [2, deg("1 3 5 3")],\n  [2, deg("8 7 5 3")]\n).scale("A4:minor").s("piano")`, '', 'section order verse chorus sequence'],
    ['play two layers at once', 'Give each a name and a colon. Put _ before the name to silence it.', `drums: s("bd hh sd hh")\n\nmelody: deg("1 3 5 3").scale("A4:minor").s("piano")`, '', 'together stack simultaneous tracks'],
  ]),
  ...T('Practice', [
    ['practice something at rising tempos', 'practice( ) plays the steps in order and stops by itself. bpm with two numbers speeds up on the way.', `practice((p) => {\n  p.countIn(1)\n  for (let bpm = 80; bpm <= 120; bpm += 20) {\n    p.play(deg("1 2 3 5").scale("C4:major").s("piano"), { bpm, times: 2, bars: 1 })\n    p.rest(1, { click: true })\n  }\n})`, 'practice', 'faster metronome speed up slow loop exercise', 10],
    ['play along without the chords', 'Leave out the player you want to be.', `practice((p) => {\n  p.countIn(1)\n  p.play(band(${P}, { style: 'swing', rest: 'chords' }), { bpm: 110, bars: 4, times: 4 })\n})`, 'practice', 'minus one backing track jam', 5],
  ]),
  ...T('Keeping and sharing', [
    ['take the parts into a DAW', 'Tick "each part too" beside Record. You get a file for each layer and each player, all of one length, to put at bar 1. Set the DAW to the tempo it names.', `band(${P}, { style: 'funk', choruses: 2 })`, 'record', 'stems export wav files mix tracks download'],
    ['record what I hear', 'Set the number of bars and press Record. It plays from the top and gives you a WAV file.', `deg("1 3 5 3").scale("A4:minor").s("piano").room(.4)`, 'record', 'save audio wav export download'],
    ['send a piece to somebody', 'Press Copy link. The link holds the code, and the rigs of yours that it uses.', `note("c4 e4 g4 c5").s("piano")`, '', 'share save url'],
  ]),
];
